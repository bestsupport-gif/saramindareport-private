# React(Vite) 앱이 정본이다. (2026-09 전환 — 그 전에는 마케터가 직접 고치는
# 정적 index.html 만 서빙했고, React 소스는 빌드하지 않았다. 마케터 수정도
# Claude 경유 코드 작업으로 바뀌면서 React 로 통일. 옛 HTML 은
# _legacy/frontend-index.html 에 보관.)
#
# 빌드 스테이지는 $BUILDPLATFORM 고정 — buildx 멀티아키 빌드에서 Vite 빌드가
# QEMU 에뮬레이션으로 도는 것을 피한다. 산출물(dist)은 정적 파일이라 아키 무관.
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:1.30.7-alpine

COPY --from=build /app/dist /usr/share/nginx/html

# nginx:alpine 엔트리포인트가 기동 시 envsubst 로 ${BACKEND_ORIGIN} 을 채워
# /etc/nginx/conf.d/default.conf 를 만든다. 백엔드 Service 이름을 이미지에
# 박지 않으려는 것 — 이름이 바뀌어도 values.yaml 의 env 만 고치면 된다.
COPY default.conf.template /etc/nginx/templates/default.conf.template

EXPOSE 3000

CMD ["nginx", "-g", "daemon off;"]
