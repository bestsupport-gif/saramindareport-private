"""사람인 DA·CPI 통합 리포트 — 데이터 수집 + 서빙 백엔드.

수집은 이 파드 안에서 한다. `backend/scripts/fetch-*.js` 를 서브프로세스로 돌리고,
산출된 JSON 을 PVC(`DATA_DIR`, 기본 /app/data)로 옮겨 서빙한다.

수집 결과를 git 에 커밋하지 않는다. 예전에는 GitHub Actions 가 수집해
`backend/data/*.json` 을 커밋했고, 그 방식은 두 가지로 깨졌다.
  - 워크플로 두 개가 동시에 끝나면 뒤에 push 하는 쪽이 튕겨 그 회차 결과가
    조용히 버려졌다 (2026-08-25 메타/타불라).
  - schedule 이 없어 사람이 눌러야 돌았고, 8월 초 이후 사실상 멈춰 있었다.

`backend/data/*.json` 은 이제 **동결된 초기값**이다. PVC 가 비어 있을 때만
복사해 넣는다(시딩). 없으면 첫 배포와 PVC 재생성 직후 화면이 비기 때문이다.
"""

import json
import os
import shutil
import subprocess
import sys
import threading
import time
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

BASE_DIR = Path(__file__).resolve().parent          # /app/backend
SCRIPT_DIR = BASE_DIR / "scripts"                   # /app/backend/scripts
SEED_DIR = BASE_DIR / "data"                        # 이미지에 든 동결 초기값
DATA_DIR = Path(os.environ.get("DATA_DIR", BASE_DIR / "data"))

# 스크립트가 결과를 쓰는 위치. 스크립트를 수정하지 않으므로 이쪽이 알고 있어야 한다.
#   fetch-meta/taboola/rtbhouse/reward → __dirname/../backend/data
#   fetch-criteo/asa/google-ads        → __dirname
_LEGACY_OUT = SCRIPT_DIR.parent / "backend" / "data"

# source 키 → (스크립트 파일명, 그 스크립트가 쓰는 산출물 경로)
SCRIPTS = {
    "meta":       ("fetch-meta.js",       _LEGACY_OUT / "meta.json"),
    "taboola":    ("fetch-taboola.js",    _LEGACY_OUT / "taboola.json"),
    "rtbhouse":   ("fetch-rtbhouse.js",   _LEGACY_OUT / "rtbhouse.json"),
    "reward":     ("fetch-reward.js",     _LEGACY_OUT / "reward.json"),
    "criteo":     ("fetch-criteo.js",     SCRIPT_DIR / "criteo.json"),
    "asa":        ("fetch-asa.js",        SCRIPT_DIR / "asa.json"),
    "google-ads": ("fetch-google-ads.js", SCRIPT_DIR / "google-ads.json"),
}
SOURCES = set(SCRIPTS)

# 수집 스케줄러.
#
# haleon-dashboard 의 bq_ingest_loop 와 같은 형태다 — 10분마다 깨어나 오늘
# 기준시각이 지났는데 아직 못 돌았으면 실행한다. cron 처럼 정각을 노리지 않는
# 이유는 파드가 그 순간에 떠 있지 않을 수 있기 때문이다.
#
# 주의: PVC 가 ReadWriteOnce 라 차트가 Deployment 를 Recreate 로 강제한다.
#       replica 는 1 이어야 한다. 늘릴 일이 생기면 INGEST=0 으로 끈다.
INGEST = os.getenv("INGEST", "1").strip().lower() not in ("0", "false", "no")
INGEST_AT = os.getenv("INGEST_AT", "10:00")                    # KST, HH:MM
INGEST_MAX_TRIES = int(os.getenv("INGEST_MAX_TRIES", "3"))
INGEST_TIMEOUT_SEC = int(os.getenv("INGEST_TIMEOUT_SEC", "1800"))
INGEST_TICK_SEC = int(os.getenv("INGEST_TICK_SEC", "600"))

_state = {
    "day": "", "tries": 0, "done_day": "",
    "running": False, "last_run_at": "", "sources": {},
}
_state_lock = threading.Lock()

# 상태를 PVC 에 남긴다. 메모리에만 두면 재배포마다 done_day 가 사라져
# 그날 이미 끝낸 수집을 처음부터 다시 돌린다(haleon 에서 실제로 겪은 문제).
# running 은 저장하지 않는다 — 재시작 시점에 도는 프로세스는 없으므로
# True 로 복원하면 영영 수집을 안 하게 된다.
STATE_FILE = DATA_DIR / "ingest_state.json"
_STATE_KEEP = ("day", "tries", "done_day", "last_run_at", "sources")

app = FastAPI(title="saramindareport-backend")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------- 저장소

def _seed_data_dir() -> None:
    """PVC 에 없는 파일만 이미지의 동결 초기값으로 채운다.

    이미 수집된 파일은 절대 덮지 않는다 — 재배포 때마다 최신 데이터가
    8월 초 스냅샷으로 되돌아가면 안 된다.
    """
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if DATA_DIR.resolve() == SEED_DIR.resolve():
        return                                      # 로컬 개발 — 시딩 불필요
    for src in sorted(SEED_DIR.glob("*.json")):
        dst = DATA_DIR / src.name
        if dst.exists():
            continue
        shutil.copy2(src, dst)
        print(f"[시딩] {src.name} → {dst}", flush=True)


def _save_state() -> None:
    try:
        with _state_lock:
            keep = {k: _state[k] for k in _STATE_KEEP}
        tmp = STATE_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(keep, ensure_ascii=False, indent=2), encoding="utf-8")
        tmp.replace(STATE_FILE)
    except Exception as e:
        print(f"[상태] 저장 실패: {e}", flush=True)


def _load_state() -> None:
    if not STATE_FILE.exists():
        return
    try:
        saved = json.loads(STATE_FILE.read_text(encoding="utf-8"))
        with _state_lock:
            for k in _STATE_KEEP:
                if k in saved:
                    _state[k] = saved[k]
        print(f"[상태] 복원 — 마지막 수집 {_state['last_run_at'] or '없음'}", flush=True)
    except Exception as e:
        print(f"[상태] 복원 실패: {e}", flush=True)


# ---------------------------------------------------------------- 수집

def _collect_one(source: str) -> bool:
    """스크립트 하나를 돌리고 산출물을 DATA_DIR 로 옮긴다. 성공 여부를 돌려준다.

    env 는 파드 것을 그대로 물려준다 — 스크립트가 읽는 이름(META_ACCESS_TOKEN 등)은
    sync-secrets 가 K8S_ 접두어를 떼고 넣어주는 이름과 같다.
    """
    script, out_path = SCRIPTS[source]
    started = time.time()

    def _finish(status: str) -> bool:
        took = f"{time.time() - started:.0f}초"
        with _state_lock:
            _state["sources"][source] = {
                "status": status,
                "at": time.strftime("%Y-%m-%d %H:%M:%S"),
                "took": took,
            }
        print(f"[수집] {source} — {status} ({took})", flush=True)
        return status == "ok"

    # 이전 회차 산출물이 남아 있으면 실패해도 성공으로 오인한다. 먼저 지운다.
    try:
        out_path.unlink(missing_ok=True)
    except Exception as e:
        return _finish(f"준비 실패: {e}")

    print(f"[수집] {source} 시작 — node scripts/{script}", flush=True)
    try:
        rc = subprocess.run(
            ["node", str(SCRIPT_DIR / script)],
            cwd=str(SCRIPT_DIR),
            timeout=INGEST_TIMEOUT_SEC,
        ).returncode
    except subprocess.TimeoutExpired:
        return _finish(f"시간초과 ({INGEST_TIMEOUT_SEC}초)")
    except Exception as e:
        return _finish(f"오류: {type(e).__name__}: {e}")

    if rc != 0:
        return _finish(f"exit {rc}")
    if not out_path.exists():
        # exit 0 인데 파일이 없으면 스크립트가 조용히 건너뛴 경우다
        # (예: 해당 매체 시크릿 미등록 → 스킵).
        return _finish("산출물 없음")

    # 여기서만 PVC 를 건드린다. 검증에 통과한 회차만 교체한다.
    try:
        rows = len(json.loads(out_path.read_text(encoding="utf-8")).get("rows", []))
    except Exception as e:
        return _finish(f"산출물 파싱 실패: {e}")
    if rows == 0:
        # 0행으로 덮으면 화면이 빈다. 이전 파일을 지키고 실패로 남긴다.
        return _finish("0행 — 교체하지 않음")

    try:
        tmp = DATA_DIR / f".{source}.json.tmp"
        shutil.copy2(out_path, tmp)
        tmp.replace(DATA_DIR / f"{source}.json")
    except Exception as e:
        return _finish(f"저장 실패: {e}")
    return _finish(f"ok ({rows}행)")


def _collect(sources) -> None:
    """여러 매체를 순서대로 수집한다. 한 매체 실패가 나머지를 막지 않는다."""
    for source in sources:
        try:
            _collect_one(source)
        except Exception as e:
            import traceback
            with _state_lock:
                _state["sources"][source] = {
                    "status": f"오류: {type(e).__name__}: {e}"[:160],
                    "at": time.strftime("%Y-%m-%d %H:%M:%S"), "took": "-",
                }
            traceback.print_exc()
    with _state_lock:
        _state["running"] = False
        _state["last_run_at"] = time.strftime("%Y-%m-%d %H:%M:%S")
    _save_state()


def _start_collect(sources) -> bool:
    """수집을 백그라운드로 띄운다. 이미 돌고 있으면 False."""
    with _state_lock:
        if _state["running"]:
            return False
        _state["running"] = True
    threading.Thread(target=_collect, args=(list(sources),), daemon=True).start()
    return True


def _ingest_once() -> None:
    """오늘 몫을 돌려야 하는지 판단하고 필요하면 돌린다."""
    import datetime
    now = datetime.datetime.now()               # 컨테이너 TZ=Asia/Seoul
    today = now.strftime("%Y-%m-%d")

    with _state_lock:
        if _state["day"] != today:
            _state.update(day=today, tries=0)
        tries, done_day, running = _state["tries"], _state["done_day"], _state["running"]

    hh, _, mm = INGEST_AT.partition(":")
    after = now.replace(hour=int(hh), minute=int(mm or 0), second=0, microsecond=0)
    if now < after or running or done_day == today or tries >= INGEST_MAX_TRIES:
        return

    with _state_lock:
        _state["tries"] = tries + 1
        _state["running"] = True
        _state["sources"] = {}
    print(f"[수집] 오늘({today}) 정기 수집 시작 "
          f"({tries + 1}/{INGEST_MAX_TRIES}회차)", flush=True)

    try:
        _collect_sync_all()
    finally:
        with _state_lock:
            _state["running"] = False
            _state["last_run_at"] = time.strftime("%Y-%m-%d %H:%M:%S")
            ok = [s for s, v in _state["sources"].items() if v["status"].startswith("ok")]
            # 한 매체라도 성공하면 그날은 끝난 것으로 본다. 전부 실패면
            # done_day 를 비워 다음 회차에 재시도한다.
            if ok:
                _state["done_day"] = today
        _save_state()
        print(f"[수집] 오늘 회차 종료 — 성공 {len(ok)}/{len(SOURCES)}", flush=True)


def _collect_sync_all() -> None:
    for source in SCRIPTS:
        try:
            _collect_one(source)
        except Exception:
            import traceback
            traceback.print_exc()


def _ingest_loop() -> None:
    # 무슨 일이 있어도 이 스레드는 죽지 않는다. 조용히 멈추면 수집이 멈춘 것을
    # 아무도 모르는 상태로 되돌아간다 — 그게 이 작업의 출발점이었다.
    while True:
        try:
            _ingest_once()
        except Exception as e:
            import traceback
            print(f"[수집] 점검 중 오류: {type(e).__name__}: {e}", flush=True)
            traceback.print_exc()
        try:
            time.sleep(INGEST_TICK_SEC)
        except Exception:
            return


@app.on_event("startup")
def _startup() -> None:
    _seed_data_dir()
    _load_state()
    if not INGEST:
        print("[수집] 꺼져 있습니다 (INGEST=0)", flush=True)
        return
    print(f"[수집] 켜짐 — 매일 {INGEST_AT}(KST) 이후, {INGEST_TICK_SEC}초 간격 확인, "
          f"하루 최대 {INGEST_MAX_TRIES}회. 매체 {len(SOURCES)}종", flush=True)
    threading.Thread(target=_ingest_loop, daemon=True).start()


# ---------------------------------------------------------------- API

@app.get("/api/health")
def health():
    return {"status": "ok"}


def _read(source: str):
    if source not in SOURCES:
        raise HTTPException(status_code=404, detail=f"unknown source: {source}")
    path = DATA_DIR / f"{source}.json"
    if not path.exists():
        raise HTTPException(status_code=404, detail=f"no data collected yet: {source}")
    with path.open(encoding="utf-8") as f:
        return json.load(f)


@app.get("/api/reports/{source}")
def report(source: str):
    return _read(source)


@app.get("/{source}.json")
def report_flat(source: str):
    """마케터 HTML 이 `./meta.json` 처럼 옆 파일을 읽는 구조라서 같은 모양으로 열어준다.

    HTML 을 고치지 않는 이유는, 마케터가 파일을 다시 올릴 때마다 고친 부분이
    되돌아가 화면이 깨지기 때문이다.
    """
    return _read(source)


class RefreshRequest(BaseModel):
    sources: list[str] | None = None


@app.post("/api/refresh")
def refresh(req: RefreshRequest | None = None):
    """지금 수집한다. 화면의 '지금 갱신' 버튼이 이걸 부른다."""
    wanted = list(SCRIPTS) if not req or not req.sources else req.sources
    unknown = [s for s in wanted if s not in SOURCES]
    if unknown:
        raise HTTPException(status_code=400, detail=f"unknown source: {', '.join(unknown)}")

    if not _start_collect(wanted):
        return {"started": False, "reason": "이미 수집이 돌고 있습니다", **status()}
    return {"started": True, "sources": wanted}


@app.get("/api/ingest-status")
def status():
    """마지막 수집이 언제 어떻게 끝났는지. 화면 상태 표시줄이 읽는다."""
    with _state_lock:
        snapshot = {k: _state[k] for k in ("running", "last_run_at", "done_day", "tries")}
        snapshot["sources"] = dict(_state["sources"])
    files = {}
    for source in sorted(SOURCES):
        path = DATA_DIR / f"{source}.json"
        if not path.exists():
            files[source] = None
            continue
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            files[source] = {"updatedAt": data.get("updatedAt"),
                             "rows": len(data.get("rows", []))}
        except Exception as e:
            files[source] = {"error": str(e)[:120]}
    return {"enabled": INGEST, "at": INGEST_AT, **snapshot, "files": files}
