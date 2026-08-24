"""사람인 DA·CPI 통합 리포트 — 데이터 서빙 백엔드.

수집은 GitHub Actions(scripts/fetch-*.js)가 수행해 backend/data/*.json 으로
커밋하고, 이 서버는 그 파일을 읽어 /api/reports/{source} 로 서빙만 한다.
"""

import json
import os
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

DATA_DIR = Path(os.environ.get("DATA_DIR", Path(__file__).parent / "data"))

# 수집 스크립트가 만들어내는 파일만 노출 (임의 경로 접근 차단)
SOURCES = {"meta", "taboola", "rtbhouse", "reward"}

app = FastAPI(title="saramindareport-backend")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/reports/{source}")
def report(source: str):
    if source not in SOURCES:
        raise HTTPException(status_code=404, detail=f"unknown source: {source}")
    path = DATA_DIR / f"{source}.json"
    if not path.exists():
        raise HTTPException(status_code=404, detail=f"no data collected yet: {source}")
    with path.open(encoding="utf-8") as f:
        return json.load(f)
