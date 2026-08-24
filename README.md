# saramindareport

사람인 DA·CPI 통합 리포트 대시보드. 매체 API 수집(GitHub Actions) → JSON 적재 →
FastAPI 서빙 → React 대시보드 구조.

## 목적

- 사람인 광고주 공유용 매체별(Meta/Taboola/RTB House/리워드 등) 광고 성과 통합 대시보드
- 매체 API 크레덴셜은 GitHub 저장소 Secrets 에만 두고, 수집은 Actions 워크플로에서만 수행

## 구조

```
backend/
  main.py          # FastAPI — backend/data/*.json 을 /api/reports/{source} 로 서빙
  data/            # 수집 결과 JSON (meta/taboola/rtbhouse/reward)
  requirements.txt
frontend/          # Vite + React 19 + TanStack Router + Tailwind v4
  src/
scripts/           # 매체별 수집 스크립트 (Node, GitHub Actions 에서 실행)
  fetch-meta.js
  fetch-taboola.js
  fetch-rtbhouse.js
  fetch-reward.js
deploy/
  values.yaml      # wisebirds-ax/argocd-app-chart override
.github/workflows/ # 수동 트리거(workflow_dispatch) 수집 → data JSON 커밋
```

## 실행

### 백엔드 (FastAPI, port 8000)

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

### 프론트엔드 (Vite, port 3000)

별도 터미널에서:

```bash
cd frontend
npm install
npm run dev
```

브라우저에서 `http://localhost:3000` 접속 (`/api` 는 dev 프록시로 8000 에 연결).

### 데이터 수집 (로컬 수동 실행)

```bash
META_ACCESS_TOKEN=... META_AD_ACCOUNT_ID=... node scripts/fetch-meta.js
```

운영에서는 GitHub Actions 워크플로(수동 Run workflow)가 실행해 `backend/data/*.json` 을 커밋한다.
