# saramindareport

사람인 DA·CPI 통합 리포트 대시보드. 매체 API 수집(백엔드 파드) → PVC 저장 →
FastAPI 서빙 → React(Vite) 대시보드 구조.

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
  index.html       # Vite 엔트리 (React 앱이 정본)
  src/             # 라우트(탭)·컴포넌트·공통 로직 — 화면 수정은 여기서
  default.conf.template # nginx (envsubst 로 BACKEND_ORIGIN 채움, /api 프록시 + SPA 라우팅)
deploy/
  values.yaml      # wisebirds-ax/argocd-app-chart override (persistence 켜짐)
_legacy/
  frontend-index.html # 2026-09 까지 서빙하던 마케터 정적 HTML (참고용, 서빙 안 함)
.github/workflows/ # sync-secrets.yml 하나뿐 (옛 fetch-*.yml 은 파드 수집 전환 완료로 삭제)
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

### 프론트엔드 (React + Vite, port 3000)

```bash
cd frontend
npm ci
npm run dev   # /api 는 vite 가 localhost:8000 으로 프록시
```

프로덕션은 Dockerfile 이 `npm run build` 산출물(dist)을 nginx 로 서빙하고,
`/api/*` 만 백엔드로 넘긴다.

### 데이터 수집

화면 우측 상단 "지금 갱신" 버튼(= `POST /api/refresh`)을 누르면 백엔드 파드가
7개 매체를 순서대로 수집한다. 정기 스케줄러는 없다 — 수집 7종 중 4종이 ID/PW
로그인 방식이라 자동 반복의 계정 잠금 위험을 확인하기 전에는 넣지 않는다.

매체별 마지막 수집 시각·결과는 `GET /api/ingest-status`.

로컬에서 스크립트 하나만 돌려볼 때:

```bash
META_ACCESS_TOKEN=... META_AD_ACCOUNT_ID=... node backend/scripts/fetch-meta.js
```
