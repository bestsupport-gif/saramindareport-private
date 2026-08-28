# saramindareport

사람인 DA·CPI 통합 리포트 대시보드. 매체 API 수집(백엔드 파드) → PVC 저장 →
FastAPI 서빙 → 단일 HTML 대시보드 구조.

## 목적

- 사람인 광고주 공유용 매체별(Meta/Taboola/RTB House/리워드/Criteo/ASA/Google Ads) 광고 성과 통합 대시보드
- 매체 API 크레덴셜은 GitHub Secrets 에 `K8S_` 접두어로 등록 → sync-secrets 가 K8s Secret 으로 옮김
- 수집은 백엔드 파드 안에서 실행. **트리거는 수동**(화면 '지금 갱신' 버튼)
- GitHub Actions 는 시크릿 동기화 외에 쓰지 않음

## 구조

```
backend/
  main.py          # FastAPI — 수집 실행 + /api/reports/{source} + /{source}.json 서빙
  scripts/         # 매체별 수집 스크립트 (Node). 파드가 서브프로세스로 실행
  data/            # 동결된 초기값. PVC 가 비었을 때만 복사(시딩). 자동 커밋 안 함
  requirements.txt
frontend/
  index.html       # 서빙되는 정본 화면 (마케터가 유지보수)
  refresh-widget.js# '지금 갱신' 버튼. nginx 가 응답에 주입
  default.conf.template # nginx (envsubst 로 BACKEND_ORIGIN 채움)
  react-entry.html, src/ # 보존만 — 빌드하지 않음
deploy/
  values.yaml      # wisebirds-ax/argocd-app-chart override (persistence 켜짐)
.github/workflows/ # sync-secrets.yml + 전환 기간 동안만 남기는 fetch-*.yml
```

규칙은 `CLAUDE.md` 참고.

## 실행

### 백엔드 (FastAPI, port 8000)

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

### 프론트엔드

빌드 단계가 없다. `frontend/index.html` 을 nginx 가 정적으로 서빙하고,
`*.json` 과 `/api/*` 만 백엔드로 넘긴다.

로컬에서는 백엔드를 띄운 뒤 `frontend/index.html` 을 정적 서버로 열고
`*.json` 요청을 8000 으로 프록시하면 된다.

### 데이터 수집

화면 우측 상단 "지금 갱신" 버튼(= `POST /api/refresh`)을 누르면 백엔드 파드가
7개 매체를 순서대로 수집한다. 정기 스케줄러는 없다 — 수집 7종 중 4종이 ID/PW
로그인 방식이라 자동 반복의 계정 잠금 위험을 확인하기 전에는 넣지 않는다.

매체별 마지막 수집 시각·결과는 `GET /api/ingest-status`.

로컬에서 스크립트 하나만 돌려볼 때:

```bash
META_ACCESS_TOKEN=... META_AD_ACCOUNT_ID=... node backend/scripts/fetch-meta.js
```
