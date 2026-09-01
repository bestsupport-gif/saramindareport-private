# saramindareport 작업 규칙

## 화면(프론트엔드) 정본은 React

- **화면 수정은 `frontend/src/` 의 React 코드에서 한다.** `frontend/index.html` 은
  Vite 빌드 엔트리일 뿐, 내용을 직접 고치는 파일이 아니다.
- `_legacy/frontend-index.html` 은 2026-09 전환 전까지 서빙하던 마케터 정적 HTML 이다.
  **참고용 보관본이며 서빙되지 않는다. 여기를 고쳐도 화면에 반영되지 않는다.**
- 과거 사고: 배포 파이프라인이 정적 HTML 만 이미지에 담던 시절, React 소스만 고치고
  "빌드는 성공하는데 반영이 안 된다"며 파이프라인을 의심한 일이 있었다. 지금은 반대다 —
  React 가 정본이고 _legacy HTML 은 죽은 파일이다.

## 배포 파이프라인

- main 에 push/머지되면 **CodeBuild 가 `frontend/`·`backend/` 를 docker build → ECR
  push → ArgoCD 가 K8s 에 배포**한다. S3/CloudFront 는 쓰지 않는다.
- 반영 확인은 https://saramindareport.wisebirds.ai 에서. 커밋 후 몇 분 걸린다.
- 시크릿(K8S_*) 값 변경이 없는 커밋으로 main 에 머지할 때는 커밋 메시지에
  `[skip actions]` 를 넣어 sync-secrets 워크플로를 아낀다(배포에는 영향 없음).

## 수정 후 검증

```bash
cd frontend
npx tsc --noEmit   # 타입 체크 (vite build 는 타입을 검사하지 않는다)
npm run build      # 프로덕션 빌드가 깨지지 않는지
```

## 백엔드·데이터

- 수집은 백엔드 파드 안에서만 돈다. 트리거는 화면 좌측 "지금 갱신" 버튼
  (`POST /api/refresh`). 정기 스케줄러는 일부러 없다(ID/PW 로그인 매체의 계정 잠금 위험).
- 데이터는 PVC(`/app/data`)에 있다. `backend/data/` 는 시딩용 동결 초기값 — 갱신 커밋 금지.
- 새 매체를 붙일 때: `backend/main.py` 의 SCRIPTS + `frontend/src/lib/api.ts` 의
  ReportSource 에 같이 추가하고, 라우트는 `SimpleReport`(캠페인/차원별) 또는
  `MediaReport`(소재 이미지 포함) 재사용.
