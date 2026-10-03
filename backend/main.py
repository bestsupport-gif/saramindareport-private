"""사람인 DA·CPI 통합 리포트 — 데이터 수집 + 서빙 백엔드.

수집은 이 파드 안에서 한다. `backend/scripts/fetch-*.js` 를 서브프로세스로 돌리고,
산출된 JSON 을 PVC(`DATA_DIR`, 기본 /app/data)로 옮겨 서빙한다.

**수집은 사람이 돌린다.** 정기 스케줄러는 두지 않는다 — 원래 GitHub Actions
워크플로도 workflow_dispatch 전용이었고(히스토리 전체에 schedule 이 없다),
수집 7종 중 4종이 ID/PW 로그인 방식이라 매일 자동으로 때리면 계정 잠금 위험이
있다. 화면의 '지금 갱신' 버튼(POST /api/refresh)이 유일한 트리거다.
자동화가 필요해지면 그때 매체별 위험을 확인하고 넣는다.

수집 결과를 git 에 커밋하지 않는다. 예전에는 GitHub Actions 가 수집해
`backend/data/*.json` 을 커밋했고, 그 방식이 깨진 지점은 저장이었다 — 워크플로
두 개가 동시에 끝나면 뒤에 push 하는 쪽이 튕겨 그 회차 결과가 조용히
버려졌다(2026-08-25 메타/타불라). 여기서는 파일을 PVC 에 바로 쓰므로 경합이 없다.

수동 전용이라 "아무도 안 누르면 멈춘다"는 성질은 그대로 남는다. 그래서
`GET /api/ingest-status` 로 매체별 마지막 수집 시각·결과를 노출하고, 화면
상태 표시줄이 그것을 보여준다 — 멈춘 것을 눈치채지 못하는 상황을 줄이는 게 목적이다.

`backend/data/*.json` 은 이제 **동결된 초기값**이다. PVC 가 비어 있을 때만
복사해 넣는다(시딩). 없으면 첫 배포와 PVC 재생성 직후 화면이 비기 때문이다.
"""

import io
import json
import os
import re
import shutil
import subprocess
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

import openpyxl
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

BASE_DIR = Path(__file__).resolve().parent          # /app/backend
SCRIPT_DIR = BASE_DIR / "scripts"                   # /app/backend/scripts
SEED_DIR = BASE_DIR / "data"                        # 이미지에 든 동결 초기값
DATA_DIR = Path(os.environ.get("DATA_DIR", BASE_DIR / "data"))

# 실패 사유(스크립트 stdout/stderr 마지막 줄)를 /api/ingest-status 에 그대로
# 보여줘도 안전한 매체만 여기 넣는다. Meta 처럼 access_token 을 URL 에 붙이는
# 매체는 에러 문구에 토큰이 섞일 수 있어 넣지 않는다(REQUIRED_ENV 옆 주석 참고).
# CPI MMP/DA MMP 는 구글 서비스 계정 OAuth 실패만 나오므로(응답 본문은 구글의
# 일반적인 OAuth 에러이지 우리 비밀키 값이 아니다) 노출해도 된다 — 마케터가
# kubectl 없이도 원인을 볼 수 있게 하려고 추가했다.
SAFE_TO_SHOW_OUTPUT = {"cpi-mmp", "da-mmp"}

# 스크립트가 결과를 쓰는 위치. 스크립트를 수정하지 않으므로 이쪽이 알고 있어야 한다.
#   fetch-meta/taboola/rtbhouse/reward → __dirname/../backend/data
#   fetch-criteo/asa/google-ads        → __dirname
_LEGACY_OUT = SCRIPT_DIR.parent / "backend" / "data"

# source 키 → (스크립트 파일명, 그 스크립트가 쓰는 산출물 경로)
# "지금 갱신"은 이 순서대로 하나씩 돈다(순차 실행, 병렬 아님). CPI MMP/DA MMP 를
# 맨 앞에 둔 이유: 뒤쪽(특히 로그인 방식이라 느리고 가끔 걸리는 RTBHouse)이
# 오래 걸리면 그것 때문에 이들 차례가 한참 뒤로 밀려 "영원히 수집 중"으로 보이는
# 문제가 있었다 — 디버깅 중인 매체를 먼저 돌려 빨리 확인한다.
#
# Appier/Inmobi 는 여기 없다 — 구글시트/에어브릿지 자동 연동을 계속 시도했지만
# (탭 공유·헤더 포맷 등) 문제가 반복돼, 마케터가 리포트 엑셀을 직접 올리는
# /api/upload/{source} 방식으로 바꿨다(아래 UPLOAD_SOURCES). "지금 갱신"
# 순회 대상이 아니라서 SCRIPTS 에는 안 들어가지만, /api/reports 로 읽는 건
# 똑같이 필요해서 SOURCES 에는 별도로 합친다.
SCRIPTS = {
    "cpi-mmp":        ("fetch-cpi-mmp.js",        SCRIPT_DIR / "cpi-mmp.json"),
    "da-mmp":         ("fetch-da-mmp.js",         SCRIPT_DIR / "da-mmp.json"),
    "meta":           ("fetch-meta.js",           _LEGACY_OUT / "meta.json"),
    "taboola":        ("fetch-taboola.js",        _LEGACY_OUT / "taboola.json"),
    "rtbhouse":       ("fetch-rtbhouse.js",       _LEGACY_OUT / "rtbhouse.json"),
    "reward":         ("fetch-reward.js",         _LEGACY_OUT / "reward.json"),
    "criteo":         ("fetch-criteo.js",         SCRIPT_DIR / "criteo.json"),
    "asa":            ("fetch-asa.js",            SCRIPT_DIR / "asa.json"),
    "google-ads":     ("fetch-google-ads.js",     SCRIPT_DIR / "google-ads.json"),
}
UPLOAD_SOURCES = {"appier", "inmobi"}
SOURCES = set(SCRIPTS) | UPLOAD_SOURCES

# 수집은 요청이 올 때만 돈다. 한 번에 한 회차만 돌게 막는다(_state["running"]).
INGEST_TIMEOUT_SEC = int(os.getenv("INGEST_TIMEOUT_SEC", "1800"))

_state = {"running": False, "last_run_at": "", "sources": {}}
_state_lock = threading.Lock()

# 마지막 수집 결과를 PVC 에 남긴다. 재배포해도 화면이 "언제 무엇이 실패했는지"를
# 계속 보여줄 수 있어야 한다 — 파드 로그는 마케터가 볼 수 없다.
# running 은 저장하지 않는다. 재시작 시점에 도는 프로세스는 없으므로
# True 로 복원하면 이후 요청이 전부 막힌다.
STATE_FILE = DATA_DIR / "ingest_state.json"
_STATE_KEEP = ("last_run_at", "sources")

# 화면에서 마케터가 직접 입력하는 값들(현재는 ASA 월 환율 하나뿐). ingest_state.json
# 과 같은 자리(PVC/DATA_DIR)에 같은 방식으로 저장한다 — API 연동 없이 "이번 달
# 한 번 정해지는 고정값을 수동으로 넣는" 용도라 별도 DB 를 새로 안 둔다.
SETTINGS_FILE = DATA_DIR / "settings.json"
_settings_lock = threading.Lock()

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


def _load_settings() -> dict:
    if not SETTINGS_FILE.exists():
        return {}
    try:
        with _settings_lock:
            return json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
    except Exception as e:
        print(f"[설정] 읽기 실패: {e}", flush=True)
        return {}


def _save_settings(data: dict) -> None:
    with _settings_lock:
        tmp = SETTINGS_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        tmp.replace(SETTINGS_FILE)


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

    def _tail(text: str | None) -> str:
        # 스크립트가 console.error('...:', e) 로 Error 객체를 찍으면 스택트레이스가
        # 줄줄이 딸려온다 — 실제 메시지는 항상 첫 줄이라 마지막 줄이 아니라 첫 줄을 쓴다.
        if not text:
            return ""
        lines = [ln.strip() for ln in text.strip().splitlines() if ln.strip()]
        return lines[0][:320] if lines else ""

    def _tail_lines(text: str | None, n: int = 6, limit: int = 700) -> str:
        # cpi-mmp/da-mmp 는 실패해도 예외를 안 던질 수 있다(0행으로 끝나는 경우
        # 등) — 그럴 땐 단일 에러 메시지가 없으므로 _tail() 대신 이쪽으로
        # 마지막 몇 줄(헤더 목록·매칭 실패 컬럼·channel 목록·완료 행수 등 진단
        # 정보가 순서대로 찍힌다)을 묶어 보여준다. kubectl 없이 화면에서 바로
        # 원인을 좁힐 수 있게 하려는 용도라 SAFE_TO_SHOW_OUTPUT 에서만 쓴다.
        if not text:
            return ""
        lines = [ln.strip() for ln in text.strip().splitlines() if ln.strip()]
        if not lines:
            return ""
        joined = " | ".join(lines[-n:])
        return joined[:limit]

    print(f"[수집] {source} 시작 — node scripts/{script}", flush=True)
    try:
        result = subprocess.run(
            ["node", str(SCRIPT_DIR / script)],
            cwd=str(SCRIPT_DIR),
            timeout=INGEST_TIMEOUT_SEC,
            capture_output=True,
            text=True,
        )
        rc = result.returncode
        # capture_output 은 자식 출력을 부모 stdout 으로 자동으로 흘려보내지
        # 않는다 — 지금까지처럼 파드 로그에서 볼 수 있으려면 직접 찍어야 한다.
        if result.stdout:
            print(result.stdout, end="" if result.stdout.endswith("\n") else "\n", flush=True)
        if result.stderr:
            print(result.stderr, end="" if result.stderr.endswith("\n") else "\n", flush=True)
    except subprocess.TimeoutExpired as e:
        if source in SAFE_TO_SHOW_OUTPUT:
            detail = _tail(getattr(e, "stderr", None)) or _tail(getattr(e, "stdout", None))
            return _finish(f"시간초과 ({INGEST_TIMEOUT_SEC}초)" + (f" — {detail}" if detail else ""))
        return _finish(f"시간초과 ({INGEST_TIMEOUT_SEC}초)")
    except Exception as e:
        return _finish(f"오류: {type(e).__name__}: {e}")

    if rc != 0:
        detail = _tail(result.stderr) or _tail_lines(result.stdout) if source in SAFE_TO_SHOW_OUTPUT else ""
        return _finish(f"exit {rc}" + (f" — {detail}" if detail else ""))
    if not out_path.exists():
        # exit 0 인데 파일이 없으면 스크립트가 조용히 건너뛴 경우다
        # (예: 해당 매체 시크릿 미등록 → 스킵).
        detail = _tail_lines(result.stdout) if source in SAFE_TO_SHOW_OUTPUT else ""
        return _finish("산출물 없음" + (f" — {detail}" if detail else ""))

    # 여기서만 PVC 를 건드린다. 검증에 통과한 회차만 교체한다.
    try:
        rows = len(json.loads(out_path.read_text(encoding="utf-8")).get("rows", []))
    except Exception as e:
        return _finish(f"산출물 파싱 실패: {e}")
    if rows == 0:
        # 0행으로 덮으면 화면이 빈다. 이전 파일을 지키고 실패로 남긴다. 이 경로는
        # 스크립트가 예외 없이 끝났다는 뜻이라(else 였다면 rc != 0 에서 걸림)
        # 에러 메시지가 없다 — CSV 응답은 왔지만 컬럼 매칭/날짜 파싱/필터에서
        # 전부 걸러졌을 가능성이 커서, 원인 추적엔 마지막 진단 로그 몇 줄이
        # 단일 에러 줄보다 유용하다.
        detail = _tail_lines(result.stdout) if source in SAFE_TO_SHOW_OUTPUT else ""
        return _finish("0행 — 교체하지 않음" + (f" — {detail}" if detail else ""))

    try:
        tmp = DATA_DIR / f".{source}.json.tmp"
        shutil.copy2(out_path, tmp)
        tmp.replace(DATA_DIR / f"{source}.json")
    except Exception as e:
        return _finish(f"저장 실패: {e}")
    return _finish(f"ok ({rows}행)")


def _collect(sources) -> None:
    """여러 매체를 순서대로 수집한다. 한 매체 실패가 나머지를 막지 않는다."""
    # 이번 회차에서 돌릴 매체의 이전 결과를 먼저 비운다. 안 비우면 지난 회차의
    # 실패가 현재 상태처럼 보여, 화면이 "방금 실패했다"고 잘못 알린다.
    with _state_lock:
        for source in sources:
            _state["sources"][source] = {
                "status": "수집 중", "at": time.strftime("%Y-%m-%d %H:%M:%S"), "took": "-",
            }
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


@app.on_event("startup")
def _startup() -> None:
    _seed_data_dir()
    _load_state()
    print(f"[수집] 수동 전용 — 화면의 '지금 갱신' 또는 POST /api/refresh 로 실행. "
          f"매체 {len(SOURCES)}종", flush=True)


# ---------------------------------------------------------------- API

@app.get("/api/health")
def health():
    # BUILD_MARKER: 배포가 최신 커밋을 반영했는지 확인하는 용도. 커밋할 때마다
    # 사람이 직접 바꾼다(자동 계산 아님 — 이미지에 .git 이 없을 수도 있어서
    # 커밋 SHA 를 신뢰 못 함). 이 값이 바뀌어 보이면 배포가 이 커밋까지 온 것.
    return {"status": "ok", "build": "2026-10-03-thumb-nativesize-chevron-reward-taboola-mmp-v21"}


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


@app.get("/scripts/{source}.json")
def report_scripts_path(source: str):
    """Criteo·ASA 탭이 보는 옛 경로. GitHub Pages 시절 스크립트 산출물이
    `scripts/` 안에 있었고, 그 탭들은 아직 `./scripts/criteo.json` 을 읽는다.

    HTML 을 고쳐서 경로를 맞추지 않는 이유는 위와 같다 — 마케터가 파일을 다시
    올리면 되돌아간다. 서버가 두 경로를 다 받아주는 편이 깨지지 않는다.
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


# 매체별로 스크립트가 읽는 환경변수. 값은 절대 노출하지 않고 "있다/없다"만 알린다.
#
# 왜 필요한가: 수집이 실패해도 파드 로그를 볼 수 있는 사람만 원인을 알 수 있었다.
# 마케터는 kubectl 을 쓸 수 없으므로, 키가 빠진 것과 매체 API 가 거부한 것을
# 화면에서 구분할 수 있어야 한다.
#
# 값을 담지 않는 이유: 이 엔드포인트는 대시보드와 같은 출처로 열려 있다.
# 스크립트 에러 문구를 그대로 흘리는 것도 위험하다 — 예를 들어 Meta 는
# access_token 을 URL 쿼리에 붙이므로 에러 본문에 토큰이 섞일 수 있다.
REQUIRED_ENV = {
    "meta":       ["META_ACCESS_TOKEN", "META_AD_ACCOUNT_ID"],
    "taboola":    ["TABOOLA_CLIENT_ID", "TABOOLA_CLIENT_SECRET"],
    "rtbhouse":   ["RTBHOUSE_ID", "RTBHOUSE_PW", "RTBHOUSE_HASH"],
    "reward":     ["ADISON_ACCESS_TOKEN", "GREENP_ID", "PINCRUX_ID", "BUZZVIL_ID"],
    "criteo":     ["CRITEO_CLIENT_ID", "CRITEO_CLIENT_SECRET"],
    "asa":        ["ASA_CLIENT_ID", "ASA_KEY_ID", "ASA_PRIVATE_KEY"],
    "google-ads": ["GOOGLE_ADS_DEVELOPER_TOKEN", "GOOGLE_ADS_CLIENT_ID",
                   "GOOGLE_ADS_CLIENT_SECRET", "GOOGLE_ADS_REFRESH_TOKEN",
                   "GOOGLE_ADS_LOGIN_CUSTOMER_ID", "GOOGLE_ADS_CUSTOMER_IDS"],
    # Appier/Inmobi 는 더 이상 여기 없다 — 엑셀 업로드 방식이라 시크릿이 필요
    # 없다(REQUIRED_ENV 는 SCRIPTS 에 있는 매체만 의미가 있고, env-check 는
    # 이 dict 를 그대로 순회한다).
    # 에어브릿지 쉐어링크는 구글시트 공유 권한과 무관한 공개 CSV 라 시크릿이
    # 필요 없다(빈 목록 — env-check 는 항상 ok 로 본다).
    "cpi-mmp":        [],
    # MMP_사람인스토어/MMP_DA 두 CSV 는 cpi-mmp 와 같은 이유로 시크릿이 필요
    # 없지만, MMP_DA 필터링 규칙 중 인모비 화이트리스트(MMP_INDEX 탭)만은
    # 여전히 구글시트를 읽는다 — Appier 시트와 같은 계정을 재사용한다.
    "da-mmp":         ["GOOGLE_SHEETS_CLIENT_EMAIL", "GOOGLE_SHEETS_PRIVATE_KEY"],
}


@app.get("/api/env-check")
def env_check():
    """매체별 필수 환경변수가 파드에 들어와 있는지. 이름과 유무만 돌려준다."""
    out = {}
    for source, keys in REQUIRED_ENV.items():
        missing = [k for k in keys if not (os.environ.get(k) or "").strip()]
        out[source] = {"ok": not missing, "missing": missing}
    return out


@app.get("/api/ingest-status")
def status():
    """마지막 수집이 언제 어떻게 끝났는지. 화면 상태 표시줄이 읽는다."""
    with _state_lock:
        snapshot = {"running": _state["running"], "last_run_at": _state["last_run_at"],
                    "sources": dict(_state["sources"])}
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
    return {"mode": "manual", **snapshot, "files": files}


# ---------------------------------------------------------------- 설정
# 마케터가 화면(연동 설정)에서 직접 입력하는 값. 지금은 ASA 월 환율 하나뿐이다 —
# 한국수출입은행 API 로 날짜별 매매기준율을 자동 조회하는 방식을 시도했다가,
# 인증키 발급/등록이 번거롭다는 이유로 취소되고 "그 달 고정 환율을 사람이
# 직접 입력" 하는 훨씬 단순한 방식으로 바뀌었다.

@app.get("/api/settings")
def get_settings():
    s = _load_settings()
    return {
        "asaFxRate": s.get("asaFxRate"),
        "asaFxRateUpdatedAt": s.get("asaFxRateUpdatedAt"),
        "youtubeSubscriberFallback": s.get("youtubeSubscriberFallback"),
        "youtubeSubscriberFallbackUpdatedAt": s.get("youtubeSubscriberFallbackUpdatedAt"),
    }


class AsaFxRateRequest(BaseModel):
    rate: float


@app.post("/api/settings/asa-fx-rate")
def set_asa_fx_rate(req: AsaFxRateRequest):
    if not (req.rate > 0):
        raise HTTPException(status_code=400, detail="rate must be a positive number")
    s = _load_settings()
    s["asaFxRate"] = req.rate
    s["asaFxRateUpdatedAt"] = time.strftime("%Y-%m-%d %H:%M:%S")
    _save_settings(s)
    return {"asaFxRate": s["asaFxRate"], "asaFxRateUpdatedAt": s["asaFxRateUpdatedAt"]}


class YoutubeSubscriberFallbackRequest(BaseModel):
    count: int


@app.post("/api/settings/youtube-subscriber-fallback")
def set_youtube_subscriber_fallback(req: YoutubeSubscriberFallbackRequest):
    # YOUTUBE_API_KEY 가 없거나 호출이 실패했을 때 보여줄 구독자 수를 직접
    # 입력받는다 — 하드코딩된 더미값(12000)이 실제 채널 구독자 수와 너무
    # 동떨어져 보인다는 피드백에 따라, 마케터가 아는 현재 값으로 덮어쓸 수
    # 있게 한다(ASA 환율 수동입력과 같은 패턴). API 가 정상 동작하면 이 값
    # 대신 실시간 조회값이 우선한다.
    if not (req.count > 0):
        raise HTTPException(status_code=400, detail="count must be a positive number")
    s = _load_settings()
    s["youtubeSubscriberFallback"] = req.count
    s["youtubeSubscriberFallbackUpdatedAt"] = time.strftime("%Y-%m-%d %H:%M:%S")
    _save_settings(s)
    return {
        "youtubeSubscriberFallback": s["youtubeSubscriberFallback"],
        "youtubeSubscriberFallbackUpdatedAt": s["youtubeSubscriberFallbackUpdatedAt"],
    }


# ---------------------------------------------------------------- 탭별 목표 지표(목표 CPI/CPA 등)
# "목표 대비 달성률"을 보여주려면 탭마다 다른 목표값이 필요하다 — 한 곳에
# 고정값으로 둘 수 없어 ASA 환율/유튜브 폴백과 같은 패턴으로 설정 저장소에
# prefix 별로 둔다. settings.json 의 "targets" 키 아래 { [prefix]: {...} }.
class GoalTargetRequest(BaseModel):
    value: float


@app.get("/api/settings/targets/{prefix}")
def get_goal_target(prefix: str):
    s = _load_settings()
    t = (s.get("targets") or {}).get(prefix)
    if not t:
        return {"value": None, "updatedAt": None}
    return {"value": t.get("value"), "updatedAt": t.get("updatedAt")}


@app.post("/api/settings/targets/{prefix}")
def set_goal_target(prefix: str, req: GoalTargetRequest):
    if not (req.value > 0):
        raise HTTPException(status_code=400, detail="value must be a positive number")
    s = _load_settings()
    targets = s.setdefault("targets", {})
    targets[prefix] = {"value": req.value, "updatedAt": time.strftime("%Y-%m-%d %H:%M:%S")}
    _save_settings(s)
    return {"value": targets[prefix]["value"], "updatedAt": targets[prefix]["updatedAt"]}


# ---------------------------------------------------------------- 탭별 월 예산(예산 페이싱)
class BudgetRequest(BaseModel):
    monthlyBudget: float


@app.get("/api/settings/budget/{prefix}")
def get_budget(prefix: str):
    s = _load_settings()
    b = (s.get("budgets") or {}).get(prefix)
    if not b:
        return {"monthlyBudget": None, "updatedAt": None}
    return {"monthlyBudget": b.get("monthlyBudget"), "updatedAt": b.get("updatedAt")}


@app.post("/api/settings/budget/{prefix}")
def set_budget(prefix: str, req: BudgetRequest):
    if not (req.monthlyBudget > 0):
        raise HTTPException(status_code=400, detail="monthlyBudget must be a positive number")
    s = _load_settings()
    budgets = s.setdefault("budgets", {})
    budgets[prefix] = {"monthlyBudget": req.monthlyBudget, "updatedAt": time.strftime("%Y-%m-%d %H:%M:%S")}
    _save_settings(s)
    return {"monthlyBudget": budgets[prefix]["monthlyBudget"], "updatedAt": budgets[prefix]["updatedAt"]}


# ---------------------------------------------------------------- 날짜별 메모("이날 왜 이랬는지")
# 광고주 공유용 화면이라, 급등락이 있었던 날짜에 맥락을 남겨두면 보는 사람이
# 따로 안 물어봐도 된다. "현재 필터 저장"과 같은 이유로 팀 전체 공유 저장소
# (settings.json)에 둔다 — 개인 브라우저에만 보이면 의미가 없다.
class NoteRequest(BaseModel):
    date: str
    text: str


@app.get("/api/settings/notes/{prefix}")
def get_notes(prefix: str):
    s = _load_settings()
    return (s.get("notes") or {}).get(prefix) or {}


@app.post("/api/settings/notes/{prefix}")
def set_note(prefix: str, req: NoteRequest):
    s = _load_settings()
    notes = s.setdefault("notes", {})
    tab_notes = notes.setdefault(prefix, {})
    if req.text.strip():
        tab_notes[req.date] = req.text.strip()
    else:
        tab_notes.pop(req.date, None)  # 빈 텍스트로 저장하면 그 날짜 메모 삭제
    _save_settings(s)
    return tab_notes


# ---------------------------------------------------------------- Summary 스냅샷(주간 리포트용)
# 진짜 PDF/이미지 렌더링은 헤드리스 브라우저 같은 무거운 의존성이 새로 필요해
# 이 배포 이미지 범위를 벗어난다 — 대신 "지금 상태"를 숫자로 기록해두는
# 가벼운 스냅샷 로그를 둔다. 매주 한 번 "스냅샷 저장"을 눌러두면 Summary
# 페이지에서 그 시점들을 나란히 비교할 수 있다. 최대 52개(1년치 주간)만
# 보관 — 그 이상은 가장 오래된 것부터 버린다.
SNAPSHOTS_FILE = DATA_DIR / "snapshots.json"
MAX_SNAPSHOTS = 52


def _load_snapshots() -> list:
    if not SNAPSHOTS_FILE.exists():
        return []
    try:
        with _settings_lock:
            return json.loads(SNAPSHOTS_FILE.read_text(encoding="utf-8"))
    except Exception:
        return []


def _save_snapshots(data: list) -> None:
    with _settings_lock:
        tmp = SNAPSHOTS_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        tmp.replace(SNAPSHOTS_FILE)


class SnapshotRequest(BaseModel):
    totals: dict


@app.get("/api/snapshots")
def list_snapshots():
    return _load_snapshots()


@app.post("/api/snapshots")
def create_snapshot(req: SnapshotRequest):
    snapshots = _load_snapshots()
    snapshots.append({"takenAt": time.strftime("%Y-%m-%d %H:%M:%S"), "totals": req.totals})
    snapshots = snapshots[-MAX_SNAPSHOTS:]
    _save_snapshots(snapshots)
    return snapshots


@app.delete("/api/snapshots/{index}")
def delete_snapshot(index: int):
    snapshots = _load_snapshots()
    if not (0 <= index < len(snapshots)):
        raise HTTPException(status_code=404, detail="snapshot not found")
    snapshots.pop(index)
    _save_snapshots(snapshots)
    return snapshots


# ---------------------------------------------------------------- ASA 환율(Frankfurter API)
# 위 월 단위 수동 입력은 "한국수출입은행 API 는 인증키 발급이 번거롭다"는
# 이유로 선택했던 임시 타협안이었다 — 이후 "일자별 환율을 적용해달라"는
# 요청에 따라, 인증키가 필요 없는 Frankfurter API(api.frankfurter.app, ECB
# 환율 기준)로 날짜별 USD→KRW 를 자동 조회한다. 월 수동 입력 값/엔드포인트는
# 지우지 않고 "API 호출이 통째로 실패했을 때의 최후 폴백"으로 남겨둔다 — 이
# 프로젝트에서 외부 API(에어브릿지 등)가 K8s egress 정책으로 막히는 사례를
# 이미 여러 번 봤다. 폴백 없이 이 API 하나에만 의존하면 egress 가 막히는
# 순간 ASA 탭 전체가 깨진다.
FX_CACHE_FILE = DATA_DIR / "fx_rates_cache.json"
_fx_cache_lock = threading.Lock()
DEFAULT_ASA_FX_RATE = 1400.0


def _load_fx_cache() -> dict:
    if not FX_CACHE_FILE.exists():
        return {}
    try:
        with _fx_cache_lock:
            return json.loads(FX_CACHE_FILE.read_text(encoding="utf-8"))
    except Exception as e:
        print(f"[환율] 캐시 읽기 실패: {e}", flush=True)
        return {}


def _save_fx_cache(cache: dict) -> None:
    try:
        with _fx_cache_lock:
            tmp = FX_CACHE_FILE.with_suffix(".tmp")
            tmp.write_text(json.dumps(cache, ensure_ascii=False, indent=2), encoding="utf-8")
            tmp.replace(FX_CACHE_FILE)
    except Exception as e:
        print(f"[환율] 캐시 저장 실패: {e}", flush=True)


def _date_range(start: str, end: str) -> list[str]:
    d0 = datetime.strptime(start, "%Y-%m-%d").date()
    d1 = datetime.strptime(end, "%Y-%m-%d").date()
    out = []
    d = d0
    while d <= d1:
        out.append(d.isoformat())
        d += timedelta(days=1)
    return out


def _fetch_frankfurter_range(start: str, end: str) -> dict:
    """Frankfurter 가 실제로 값을 갖고 있는 날짜(영업일)만 {date: rate} 로
    돌려준다 — 주말·공휴일은 응답에서 통째로 빠진다(호출부가 직전 영업일
    환율로 보간한다). 키 불필요, ECB 매매기준율 기반 무료 공개 API."""
    url = f"https://api.frankfurter.app/{start}..{end}?from=USD&to=KRW"
    req = urllib.request.Request(url, headers={"User-Agent": "saramindareport/1.0"})
    with urllib.request.urlopen(req, timeout=8) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    out = {}
    for date, rates in (payload.get("rates") or {}).items():
        krw = (rates or {}).get("KRW")
        if krw is not None:
            out[date] = float(krw)
    return out


@app.get("/api/fx-rates")
def get_fx_rates(start: str, end: str):
    """ASA 지출(USD)의 일자별 원화 환산용 — 요청 범위의 모든 날짜를
    채워서 돌려준다:
      - 영업일: Frankfurter 실측값(디스크 캐시에 누적 저장, 재조회 안 함)
      - 주말/공휴일(Frankfurter 에 값이 없는 날짜): 직전 영업일 환율로 보간
      - 캐시에도 없고 API 호출도 실패한 날짜: "연동 설정"에 저장된 고정
        환율(없으면 1,400원)로 채운다 — 이 경우에도 반드시 원화로 환산해서
        보여주기 위함이다. isFallback 은 "요청 범위 전체가 이 고정값으로만
        채워졌다"는 뜻이고, 일부 날짜만 폴백됐으면 partialFallbackDates 에
        그 날짜만 따로 담는다.
    """
    try:
        datetime.strptime(start, "%Y-%m-%d")
        datetime.strptime(end, "%Y-%m-%d")
    except ValueError:
        raise HTTPException(status_code=400, detail="start/end must be YYYY-MM-DD")
    if end < start:
        raise HTTPException(status_code=400, detail="end must be >= start")

    wanted_dates = _date_range(start, end)
    cache = _load_fx_cache()

    # 요청 구간 첫 날짜부터 보간이 되게, 과거 쪽으로 10일 더 넓혀 조회한다
    # (연휴가 길어도 직전 영업일을 찾을 수 있게).
    padded_start = (datetime.strptime(start, "%Y-%m-%d").date() - timedelta(days=10)).isoformat()
    missing = [d for d in _date_range(padded_start, end) if d not in cache]

    api_ok = True
    if missing:
        try:
            fetched = _fetch_frankfurter_range(padded_start, end)
            if fetched:
                cache.update(fetched)
                _save_fx_cache(cache)
        except Exception as e:
            print(f"[환율] Frankfurter 조회 실패 — 캐시/폴백으로 대체: {e}", flush=True)
            api_ok = False

    s = _load_settings()
    fallback_rate = s.get("asaFxRate") or DEFAULT_ASA_FX_RATE

    out: dict[str, float] = {}
    fallback_dates: list[str] = []
    last_rate = None
    for d in _date_range(padded_start, end):
        if d in cache:
            last_rate = cache[d]
        if d >= start:
            if last_rate is not None:
                out[d] = last_rate
            else:
                out[d] = fallback_rate
                fallback_dates.append(d)

    return {
        "rates": out,
        "source": "frankfurter" if api_ok else ("cache" if len(fallback_dates) < len(wanted_dates) else "fallback"),
        "isFallback": len(fallback_dates) == len(wanted_dates),
        "partialFallbackDates": fallback_dates,
        "fallbackRate": fallback_rate,
    }


# ---------------------------------------------------------------- VVC 탭 — 유튜브 구독자 수
# "사람인" 유튜브 채널(공식 핸들 @ch_saramin, 채널명 "채널 사람인") 실시간
# 구독자 수. 두 방법을 쓴다:
#  1) 공개 채널 페이지 HTML 스크레이핑 — API 키가 전혀 필요 없다. YouTube
#     채널 페이지는 서버사이드 렌더링된 HTML 안에 ytInitialData JSON 을
#     그대로 박아두는데, 여기 subscriberCountText 가 공개 구독자 수다.
#     K8S_YOUTUBE_API_KEY 시크릿 등록(인프라 작업이라 이 세션에서 직접 할
#     수 없다)을 안 기다려도 "실시간"이 바로 된다 — 1번을 기본 경로로 쓴다.
#  2) YouTube Data API v3 의 channels.list(forHandle=...) — 키가 설정돼
#     있으면(YOUTUBE_API_KEY 환경변수, K8S_YOUTUBE_API_KEY 로 시크릿 등록)
#     1번이 실패했을 때 공식 API 로 한 번 더 시도한다.
# 둘 다 실패하면 더미 고정값으로 폴백한다 — Frankfurter 와 같은 이유: 이 값
# 하나 때문에 VVC 탭 전체가 깨지면 안 된다.
YOUTUBE_CHANNEL_HANDLE = "ch_saramin"
YOUTUBE_SUB_CACHE_FILE = DATA_DIR / "youtube_subscribers_cache.json"
DEFAULT_YOUTUBE_SUBSCRIBERS = 12000  # 실제 연동 전부 실패 시 보여주는 더미값


def _parse_korean_subscriber_count(text: str) -> int:
    # "구독자 12.3만명", "12.3만 subscribers", "1,234명", "1.2K" 등 다양한
    # 축약 표기를 숫자로 변환한다. 쉼표는 천단위 구분자로 보고 제거한다.
    m = re.search(r"([\d]+(?:[.,]\d+)?)\s*(만|천|K|M)?", text, re.IGNORECASE)
    if not m:
        raise ValueError(f"구독자 수 숫자를 못 찾음: {text!r}")
    num = float(m.group(1).replace(",", ""))
    unit = (m.group(2) or "").upper()
    if unit == "만":
        num *= 10000
    elif unit == "천":
        num *= 1000
    elif unit == "K":
        num *= 1000
    elif unit == "M":
        num *= 1000000
    return round(num)


def _scrape_youtube_subscribers(handle: str) -> int:
    # API 키 없이 공개 채널 페이지만으로 구독자 수를 읽는다. YouTube 가 HTML
    # 구조를 바꾸면 깨질 수 있는 비공식 방법이라 실패해도 조용히 예외만
    # 던지고(호출부가 공식 API/더미값으로 폴백), 탭 전체를 막지 않는다.
    url = f"https://www.youtube.com/{handle}"
    req = urllib.request.Request(url, headers={
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
        "Accept-Language": "ko-KR,ko;q=0.9,en;q=0.8",
    })
    with urllib.request.urlopen(req, timeout=8) as resp:
        html = resp.read().decode("utf-8", errors="ignore")
    m = (
        re.search(r'"subscriberCountText":\{"accessibility":\{"accessibilityData":\{"label":"([^"]+)"', html)
        or re.search(r'"subscriberCountText":\{"simpleText":"([^"]+)"', html)
    )
    if not m:
        raise ValueError("페이지에서 subscriberCountText 를 못 찾음(구조 변경 가능성)")
    return _parse_korean_subscriber_count(m.group(1))


def _fetch_youtube_subscribers(api_key: str) -> int:
    # YouTube Data API v3 의 forHandle 파라미터는 "@" 접두어가 붙은 값을
    # 기대한다(공식 문서 예시: forHandle=@YouTube) — 접두어 없이 보내면 그
    # 채널을 못 찾아 매번 "호출 실패 → 폴백"으로 떨어질 수 있다. 여기서
    # 안전하게 보정한다(이미 "@"로 시작하면 그대로 둔다).
    handle = YOUTUBE_CHANNEL_HANDLE if YOUTUBE_CHANNEL_HANDLE.startswith("@") else f"@{YOUTUBE_CHANNEL_HANDLE}"
    url = (
        "https://www.googleapis.com/youtube/v3/channels"
        f"?part=statistics&forHandle={urllib.parse.quote(handle)}&key={urllib.parse.quote(api_key)}"
    )
    req = urllib.request.Request(url, headers={"User-Agent": "saramindareport/1.0"})
    with urllib.request.urlopen(req, timeout=8) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    items = payload.get("items") or []
    if not items:
        raise ValueError("channel not found")
    return int(items[0]["statistics"]["subscriberCount"])


@app.get("/api/youtube-subscribers")
def get_youtube_subscribers():
    """VVC 탭 요약 카드 3번째("유튜브 채널 실시간 구독자 수")용. 60분 캐싱 —
    탭을 열 때마다 호출하지 않는다. 키 없음/호출 실패는 더미값 + isFallback 로 표시."""
    api_key = os.environ.get("YOUTUBE_API_KEY")
    # 하드코딩된 더미값(12000)이 실제 채널 구독자 수와 동떨어져 보인다는
    # 피드백에 따라, settings.json 에 마케터가 입력해둔 값이 있으면 그걸
    # 기본 폴백으로 쓴다(ASA 환율 수동입력과 같은 패턴) — 입력 안 했으면
    # 기존 더미값 그대로.
    fallback_count = _load_settings().get("youtubeSubscriberFallback") or DEFAULT_YOUTUBE_SUBSCRIBERS
    cache: dict = {}
    if YOUTUBE_SUB_CACHE_FILE.exists():
        try:
            cache = json.loads(YOUTUBE_SUB_CACHE_FILE.read_text(encoding="utf-8"))
        except Exception:
            cache = {}

    fetched_at = cache.get("fetchedAt")
    is_fresh = False
    if fetched_at:
        try:
            age = (datetime.now(timezone.utc) - datetime.fromisoformat(fetched_at)).total_seconds()
            is_fresh = age < 3600
        except Exception:
            is_fresh = False

    if is_fresh and cache.get("count") is not None:
        return {"count": cache["count"], "isFallback": bool(cache.get("isFallback")), "fetchedAt": fetched_at}

    # 1) 공개 페이지 스크레이핑 — API 키가 없어도 된다(K8S_YOUTUBE_API_KEY
    # 시크릿 등록은 이 세션에서 직접 못 하는 인프라 작업이라, 이 경로가
    # 기본이다). 2) 실패하면 공식 API 키가 있을 때만 그걸로 한 번 더
    # 시도한다. 둘 다 실패하면 폴백값.
    handle = YOUTUBE_CHANNEL_HANDLE if YOUTUBE_CHANNEL_HANDLE.startswith("@") else f"@{YOUTUBE_CHANNEL_HANDLE}"
    errors: list[str] = []
    try:
        count = _scrape_youtube_subscribers(handle)
    except Exception as e:
        errors.append(f"스크레이핑 실패: {e}")
        count = None
    if count is None and api_key:
        try:
            count = _fetch_youtube_subscribers(api_key)
        except Exception as e:
            errors.append(f"공식 API 실패: {e}")

    if count is not None:
        now_iso = datetime.now(timezone.utc).isoformat()
        try:
            YOUTUBE_SUB_CACHE_FILE.write_text(
                json.dumps({"count": count, "isFallback": False, "fetchedAt": now_iso}, ensure_ascii=False),
                encoding="utf-8",
            )
        except Exception as e:
            print(f"[유튜브] 캐시 저장 실패: {e}", flush=True)
        return {"count": count, "isFallback": False, "fetchedAt": now_iso}

    reason = " / ".join(errors) if errors else "원인 불명"
    if not api_key:
        reason += " (YOUTUBE_API_KEY 미설정 — 공식 API 는 스킵)"
    print(f"[유튜브] 구독자 수 조회 실패 — 폴백으로 대체: {reason}", flush=True)
    return {
        "count": cache.get("count", fallback_count),
        "isFallback": True,
        "fetchedAt": fetched_at,
        "reason": reason[:300],
    }


# "현재 필터 저장" — 원래는 브라우저 localStorage 라 저장한 사람 자신에게만
# 보였다. 마케터들이 같은 필터를 같이 보길 원해서 이 settings.json(같은
# PVC/DATA_DIR, ASA 환율과 같은 파일)에 탭(prefix)별로 저장하는 공유 저장소로
# 바꿨다 — 누가 저장하든 접속한 모두가 같은 목록을 본다. 탭마다 필터 모양이
# 달라(campaignFilters/networkExcluded/osExcluded 등 선택적 키) 엄격한 스키마
# 대신 자유 형식 dict 리스트로 받는다.
class SavedViewsRequest(BaseModel):
    views: list[dict]


@app.get("/api/settings/views/{prefix}")
def get_saved_views(prefix: str):
    s = _load_settings()
    return {"views": (s.get("savedViews") or {}).get(prefix, [])}


@app.post("/api/settings/views/{prefix}")
def set_saved_views(prefix: str, req: SavedViewsRequest):
    s = _load_settings()
    saved = s.get("savedViews") or {}
    saved[prefix] = req.views
    s["savedViews"] = saved
    _save_settings(s)
    return {"views": saved[prefix]}


# ---------------------------------------------------------------- 엑셀 업로드 (Appier/Inmobi)
# Appier/Inmobi 는 구글시트(Apps Script 자동 누적)와 에어브릿지 CSV 직접 호출을
# 둘 다 시도했는데 계속 문제가 있었다(탭 공유, gid/이름 불일치, 연월별 탭 구조
# 등). 대신 마케터가 매체 콘솔에서 내려받은 리포트 엑셀을 직접 올리는 방식으로
# 단순화한다 — 원본 파일이 곧 데이터라 "구글시트에 안 쌓인다"는 실패 모드
# 자체가 사라진다.
#
# 업로드된 데이터는 DATA_DIR/{source}.json 에 다른 매체와 완전히 같은 모양으로
# 저장한다 — 프론트가 fetchReport("appier"/"inmobi") 로 읽는 경로(/api/reports/
# {source})는 그대로이므로 SimpleReport/mmpMerge 등 기존 렌더링 로직을 전혀
# 안 건드린다. 새로고침해도 마지막 업로드본이 계속 보이는 이유는 이 파일이
# PVC 에 남기 때문이다(다른 매체가 "지금 갱신"으로 PVC 에 저장하는 것과 동일).

# 산출 필드명 → 헤더 후보(우선순위 순, 소문자 비교). 정확히 안 맞아도 되게
# 흔한 변형을 최대한 넣었다 — 실제 업로드 파일 없이 만든 목록이라, 다 안
# 맞으면 400 응답에 실제 헤더 전체를 돌려주니 그걸 보고 후보만 추가하면 된다.
UPLOAD_FIELD_CANDIDATES = {
    "date": ["event date", "date", "일자", "날짜"],
    "channel": ["channel", "media source", "매체"],
    "os": ["os", "platform", "운영체제"],
    "cost": ["cost", "spend", "비용", "지출"],
    "impression": ["impression", "impressions", "노출"],
    "click": ["click", "clicks", "클릭"],
    "action": ["action", "install", "installs", "conversion", "conversions", "전환", "설치"],
}
_UPLOAD_DATE_RE = re.compile(r"^(\d{4})[-./]?(\d{2})[-./]?(\d{2})")


def _find_upload_col(header_map: dict, candidates: list) -> int | None:
    for c in candidates:
        idx = header_map.get(c.strip().lower())
        if idx is not None:
            return idx
    return None


def _parse_upload_date(v) -> str | None:
    if v is None:
        return None
    if isinstance(v, datetime):
        return v.strftime("%Y-%m-%d")
    if hasattr(v, "isoformat") and not isinstance(v, str):  # datetime.date
        return v.isoformat()
    s = str(v).strip()
    if not s:
        return None
    m = _UPLOAD_DATE_RE.match(s)
    if not m:
        return None
    return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"


def _parse_upload_number(v) -> float:
    if v is None:
        return 0.0
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).replace(",", "").strip()
    try:
        return float(s)
    except ValueError:
        return 0.0


@app.post("/api/upload/{source}")
async def upload_report(source: str, file: UploadFile = File(...)):
    if source not in UPLOAD_SOURCES:
        raise HTTPException(status_code=404, detail=f"unknown upload source: {source}")

    content = await file.read()
    if len(content) > 20 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="파일이 너무 큽니다(20MB 초과)")

    try:
        wb = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"엑셀 파일을 열 수 없습니다: {type(e).__name__}: {e}")

    try:
        ws = wb.worksheets[0]
        rows_iter = ws.iter_rows(values_only=True)
        header_row = next(rows_iter, None)
        if not header_row:
            raise HTTPException(status_code=400, detail="빈 파일입니다(헤더 행이 없습니다)")

        header_map: dict[str, int] = {}
        actual_headers = []
        for i, h in enumerate(header_row):
            if h is None:
                continue
            name = str(h).strip()
            actual_headers.append(name)
            header_map.setdefault(name.lower(), i)

        col = {f: _find_upload_col(header_map, cands) for f, cands in UPLOAD_FIELD_CANDIDATES.items()}
        missing_required = [f for f in ("date", "os") if col[f] is None]
        if missing_required:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"필수 컬럼을 못 찾았습니다({', '.join(missing_required)}). "
                    f"실제 헤더({len(actual_headers)}개): {' | '.join(actual_headers)}"
                ),
            )

        def cell(row, field):
            idx = col[field]
            return row[idx] if idx is not None and idx < len(row) else None

        rows = []
        dropped_by_date = 0
        dropped_by_channel = 0
        for row in rows_iter:
            if row is None or all(v is None for v in row):
                continue
            date = _parse_upload_date(cell(row, "date"))
            if not date:
                dropped_by_date += 1
                continue
            channel_val = str(cell(row, "channel") or "").strip().lower()
            if channel_val and source not in channel_val:
                dropped_by_channel += 1
                continue
            os_val = str(cell(row, "os") or "").strip()
            if not os_val:
                continue
            rows.append({
                "date": date,
                "os": os_val,
                "cost": _parse_upload_number(cell(row, "cost")),
                "impression": _parse_upload_number(cell(row, "impression")),
                "click": _parse_upload_number(cell(row, "click")),
                "action": _parse_upload_number(cell(row, "action")),
            })
    finally:
        wb.close()

    if not rows:
        raise HTTPException(
            status_code=400,
            detail=(
                f"파싱된 행이 0개입니다(날짜 인식 실패 {dropped_by_date}건, "
                f"채널 불일치 제외 {dropped_by_channel}건). "
                f"실제 헤더({len(actual_headers)}개): {' | '.join(actual_headers)}"
            ),
        )

    now = datetime.now(timezone.utc)
    output = {"updatedAt": now.strftime("%Y-%m-%dT%H:%M:%S.") + f"{now.microsecond // 1000:03d}Z", "rows": rows}
    tmp = DATA_DIR / f".{source}.json.tmp"
    tmp.write_text(json.dumps(output, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(DATA_DIR / f"{source}.json")

    detail = f"ok ({len(rows)}행, 엑셀 업로드: {file.filename or '이름없음'})"
    if dropped_by_date or dropped_by_channel:
        detail += f" — 제외: 날짜인식실패 {dropped_by_date}건, 채널불일치 {dropped_by_channel}건"
    with _state_lock:
        _state["sources"][source] = {
            "status": detail,
            "at": time.strftime("%Y-%m-%d %H:%M:%S"),
            "took": "0초",
        }
    _save_state()

    return {"ok": True, "rows": len(rows), "droppedByDate": dropped_by_date, "droppedByChannel": dropped_by_channel}
