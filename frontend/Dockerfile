# 빌드 단계가 없다. 서빙 대상이 마케터가 유지보수하는 단일 HTML 이기 때문이다.
#
# React 소스(src/, react-entry.html)는 삭제하지 않고 남겨 두지만 빌드하지 않는다.
# 화면을 고치는 사람이 비개발자라, React 를 정본으로 두면 마케터가 HTML 로 만든
# 변경을 매번 개발자가 옮겨야 하고 그동안 광고주는 뒤처진 화면을 본다.
FROM nginx:1.27-alpine

COPY index.html         /usr/share/nginx/html/index.html
COPY refresh-widget.js  /usr/share/nginx/html/refresh-widget.js

# nginx:alpine 엔트리포인트가 기동 시 envsubst 로 ${BACKEND_ORIGIN} 을 채워
# /etc/nginx/conf.d/default.conf 를 만든다. 백엔드 Service 이름을 이미지에
# 박지 않으려는 것 — 이름이 바뀌어도 values.yaml 의 env 만 고치면 된다.
COPY default.conf.template /etc/nginx/templates/default.conf.template

EXPOSE 3000

CMD ["nginx", "-g", "daemon off;"]
