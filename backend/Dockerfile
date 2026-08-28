FROM python:3.12-slim

# node 는 수집 스크립트(backend/scripts/fetch-*.js) 실행용.
# 스크립트는 Node 20 기준으로 작성돼 있고 fetch/AbortController 를 쓴다.
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl ca-certificates gnupg \
    && curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && apt-get purge -y --auto-remove gnupg \
    && rm -rf /var/lib/apt/lists/*

# UID 1000 — 차트가 persistence.enabled 일 때 podSecurityContext
# { runAsUser: 1000, runAsGroup: 1000, fsGroup: 1000 } 을 자동 적용한다.
RUN useradd -m -u 1000 appuser
WORKDIR /app/backend

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# fetch-asa.js 가 애플 토큰 JWT 서명에 쓰는 유일한 외부 의존.
# GHA 워크플로가 `npm install jsonwebtoken` 하던 것과 같은 조건을 만든다.
RUN npm install --no-save --no-audit --no-fund jsonwebtoken@9 \
    && chown -R appuser:appuser /app/backend/node_modules

COPY --chown=appuser:appuser . ./

# 스크립트 산출물 경로를 미리 확보한다. 스크립트를 수정하지 않기 때문에
# 각 스크립트가 자기 기준으로 계산하는 경로가 그대로 존재해야 한다.
#
#   fetch-meta/taboola/rtbhouse/reward → __dirname/../backend/data
#       = /app/backend/scripts/../backend/data = /app/backend/backend/data
#   fetch-criteo/asa/google-ads        → __dirname
#       = /app/backend/scripts
#
# 둘 다 임시 작업 공간이다. main.py 가 실행 후 결과를 PVC(/app/data)로 옮긴다.
# PVC mount 는 root:root 로 들어오므로 /app/data 는 미리 만들고 소유권을 정리한다.
RUN mkdir -p /app/backend/backend/data /app/data \
    && chown -R appuser:appuser /app

ENV TZ=Asia/Seoul \
    PYTHONUNBUFFERED=1 \
    DATA_DIR=/app/data

EXPOSE 8000

USER appuser

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
