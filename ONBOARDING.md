아래는 `wisebirds-ax/saramindareport` 레포에서 작업하기 전에 알아야 할 내용이야.
2026-08-28에 구조가 크게 바뀌었으니, 예전 방식으로 코드를 짜지 마.

## 이 레포가 뭔가

사람인 광고주에게 공유하는 매체별 광고 성과 대시보드.
라이브 주소는 https://saramindareport.wisebirds.ai 이고, 사내 EKS에 ArgoCD로 배포돼.

매체 7종을 수집해: Meta, Taboola, RTB House, 리워드 5개(Adison·CookieOven·Greenp·Pincrux·Buzzvil), Criteo, ASA(Apple Search Ads), Google Ads.

## 8/28에 바뀐 것 (브랜치 `feat/ingest-in-pod`)

수집이 **GitHub Actions → 백엔드 파드 안**으로 옮겨졌어.

| | 예전 | 지금 |
|---|---|---|
| 수집 실행 | GitHub Actions 워크플로 | 백엔드 파드가 스크립트를 서브프로세스로 실행 |
| 결과 저장 | JSON을 git에 커밋 | **PVC** (`/app/data`) |
| 화면 반영 | 커밋 → 이미지 재빌드 → 재배포 | 즉시 |
| 트리거 | GitHub Actions에서 Run workflow | 대시보드 우측 상단 **"지금 갱신"** 버튼 |
| 화면 정본 | React (`frontend/src/`) | **`frontend/index.html`** 단일 HTML |

바꾼 이유: 워크플로 두 개가 동시에 끝나면 뒤에 push하는 쪽이 튕겨서 그 회차 수집 결과가 조용히 버려졌어(8/25 Meta·Taboola 실제 사고). git을 데이터 저장소로 쓰던 구조 자체의 문제였어.

## 절대 하지 말 것

1. **`.github/workflows/`에 새 워크플로를 만들지 마.** 회사 방침으로 `sync-secrets.yml` 외에는 안 써. `schedule`이나 `workflow_dispatch` 워크플로 추가 금지.
2. **수집 결과를 git에 커밋하는 방식을 되살리지 마.** `backend/data/*.json`은 이제 동결된 초기값이고, PVC가 비었을 때만 복사하는 씨앗이야. 자동 커밋 금지.
3. **`frontend/index.html`의 `fetch` 경로를 고치지 마.** 이 파일은 마케터가 유지보수하는 정본이고, 마케터가 다시 업로드하면 고친 게 되돌아가서 화면이 깨져. 이 HTML은 `./meta.json`처럼 옆 파일을 읽는데, 그 배선은 nginx가 백엔드로 넘겨서 해결해뒀어(`frontend/default.conf.template`).
4. **`backend/scripts/fetch-*.js`의 내용을 고치지 마.** 마케터가 작성·관리하는 파일이야. 산출물 경로가 이상해 보여도 그대로 두고, 필요하면 `backend/main.py` 쪽에서 흡수해.
5. **수집을 자동화하지 마.** 정기 스케줄러는 의도적으로 뺐어. 수집 7종 중 4종(RTB House·Greenp·Pincrux·Buzzvil)이 공식 API가 아니라 ID/PW 로그인 방식이라, 매일 자동으로 로그인을 반복하면 계정 잠금·차단 위험이 있어. 자동화가 필요하면 매체별 위험을 먼저 확인해.

## 파일이 어디 있나

```
backend/
  main.py         수집 실행 + 서빙. 스케줄러 없음
                    POST /api/refresh        지금 수집 (전체 또는 매체 지정)
                    GET  /api/ingest-status  매체별 마지막 수집 시각·결과
                    GET  /api/reports/{source}
                    GET  /{source}.json      마케터 HTML이 읽는 경로
  scripts/        매체별 수집 스크립트 (Node). 마케터 소관
  data/           동결된 초기값(씨앗). 자동 커밋 안 함
  Dockerfile      python + node 20 + jsonwebtoken
frontend/
  index.html            서빙되는 정본 화면 ← 마케터가 여기에 업로드
  refresh-widget.js     "지금 갱신" 버튼. nginx가 응답에 주입
  default.conf.template nginx. envsubst로 ${BACKEND_ORIGIN} 채움
  react-entry.html, src/  보존만 — 빌드하지 않음
deploy/values.yaml      argocd-app-chart override. persistence 켜짐
```

## ★ 실제로 걸렸던 함정 (모르면 같은 데서 막혀)

**빌드 컨텍스트가 컴포넌트 폴더야.** `docker build backend/`, `docker build frontend/`. 그래서 `backend/Dockerfile`은 레포 루트나 `frontend/`의 파일을 COPY할 수 없어. 파드가 실행해야 하는 파일은 반드시 `backend/` 안에 있어야 해. 이 때문에 `scripts/`가 `backend/scripts/`로, 루트 `index.html`이 `frontend/index.html`로 옮겨졌어.

**스크립트 산출물 경로가 직관과 달라.** 스크립트를 수정하지 않기 때문에 각자 계산하는 경로가 그대로 유지돼:
- `fetch-meta/taboola/rtbhouse/reward` → `__dirname/../backend/data` = 컨테이너에서 `/app/backend/backend/data`
- `fetch-criteo/asa/google-ads` → `__dirname` = `/app/backend/scripts`

둘 다 임시 작업 공간이고, `main.py`가 실행 후 결과를 PVC로 옮겨. `Dockerfile`이 두 경로를 미리 만들어둬. 이 구조가 어색해 보여도 건드리지 마 — 스크립트 무수정을 지키기 위한 거야.

**화면에 버튼을 붙일 때 상태 표시줄의 자식으로 넣으면 안 돼.** HTML의 렌더 코드가 `statusPill.textContent = ...`로 내용을 갈아치우면서 자식 노드를 다 지워버려. `insertAdjacentElement("afterend")`로 형제로 붙여야 살아남아.

**PVC를 마운트하면 이미지에 든 `backend/data/`가 가려져.** 그래서 `main.py`가 기동 시 씨앗을 복사해(시딩). 단 **이미 있는 파일은 절대 덮지 않아** — 재배포마다 최신 데이터가 8월 초 스냅샷으로 되돌아가면 안 되니까.

**수집 실패가 데이터를 망치지 않게 막아둬.** `exit != 0`, 산출물 없음, **0행**이면 PVC를 교체하지 않고 이전 파일을 지켜. 이 방어를 빼지 마.

**`replicas`는 1이어야 해.** PVC가 ReadWriteOnce라 차트가 Deployment를 Recreate로 강제해.

**시크릿은 `values.yaml`에 절대 쓰지 마.** GitHub Actions Secrets에 `K8S_` 접두어로 등록하면 `sync-secrets.yml`이 접두어를 떼고 K8s Secret을 만들고, 차트가 자동으로 envFrom에 걸어줘. `values.yaml`에 envFrom을 쓸 필요도 없어. 값을 바꾼 뒤에는 Actions에서 "Sync secrets"를 **수동 실행**해야 반영돼 (이 레포는 push 트리거에서 그 워크플로가 실패해 — 수동 실행은 정상이야).

## 로컬에서 확인하는 법

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
DATA_DIR=$(pwd)/data uvicorn main:app --reload --port 8000
```

화면은 `frontend/index.html`을 정적으로 열고 `*.json`·`/api/*`를 8000으로 프록시하면 돼.
스크립트 하나만 돌려볼 때는 `META_ACCESS_TOKEN=... node backend/scripts/fetch-meta.js`.

## 배포

`main`에 push하면 CodeBuild가 이미지를 빌드하고 ArgoCD가 배포해. 광고주가 보는 화면이라 검증 없이 `main`에 넣지 마.

## 지금 상태 (2026-09-29 기준)

- 파드 수집 구조는 `main`에 머지돼 라이브로 돌았고, `CLAUDE.md`도 추가됐어.
- 전환 기간용 `fetch-*.yml` 5개는 **삭제됐어** — 수집은 파드 안에서만 돌고, GitHub Actions 는 `sync-secrets.yml` 하나만 남아.
- **2026-09-28 배포 종료** — 미사용 앱 정리(ALB 타깃그룹 확보)로 `argocd-managed` 토픽을 뗐어. 파드·주소는 내려갔고 코드는 그대로야. 다시 쓰려면 토픽만 다시 붙이면 되는데, PVC 데이터는 사라졌으니 첫 기동은 `backend/data/` 씨앗으로 시작해.
- 재배포 전에 볼 것: `K8S_ASA_TEAM_ID` 가 시크릿에 없어(코드 `fetch-asa.js` 는 `ASA_TEAM_ID` 를 읽어). 옛 이름 `ASA_TEAM_ID` 는 있으니 `K8S_` 붙여 하나 더 등록하고 Sync secrets 를 돌려야 ASA 수집이 돼.
- 미검증: 컨테이너 실제 빌드, `BACKEND_ORIGIN`의 실제 Service 이름, **파드에서 나가는 IP로 ID/PW 매체 4종 로그인이 되는지**.
- 알려진 별건: `fetch-google-ads.js`가 조회 대상 계정에 MCC(`9599810992`)를 쓰고 있어서 데이터가 안 나와. 사람인SA(`1525016776`) 또는 사람인_UAC(`4171436321`)여야 맞아. 이건 스크립트 작성자가 고칠 항목이야.

## 작업할 때

먼저 `git log --oneline -5`와 `backend/main.py` 상단 주석을 읽어. 왜 이렇게 만들었는지가 코드 주석에 적혀 있어서, 그걸 읽지 않고 "정리"하면 방어 로직을 지우게 돼.
