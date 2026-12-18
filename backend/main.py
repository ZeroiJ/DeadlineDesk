"""DeadlineDesk FastAPI backend.

Run from the repository root:
    uvicorn backend.main:app --reload --port 8000
"""

from __future__ import annotations

import os
from datetime import date
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from backend.deduplication import finalize_tasks
from backend.extractor import extract
from backend.fireworks_client import FireworksClient, FireworksError
from backend.models import ExtractRequest, ExtractResponse, HealthResponse

ROOT_DIR = Path(__file__).resolve().parent.parent
SAMPLES_PATH = ROOT_DIR / "samples" / "notices.txt"

app = FastAPI(
    title="DeadlineDesk API",
    description=(
        "Turns messy college notices into deduplicated, deadline-sorted tasks. "
        "Ambiguous dates (tomorrow, kaal, next week, ASAP) are flagged, never guessed."
    ),
    version="1.0.0",
)

_origins_raw = os.getenv("FRONTEND_ORIGINS", "*").strip()
_origins = [o.strip() for o in _origins_raw.split(",") if o.strip()] or ["*"]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/", include_in_schema=False)
async def root() -> dict:
    return {"name": "DeadlineDesk API", "health": "/api/health", "docs": "/docs"}


@app.get("/api/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    client = FireworksClient()
    return HealthResponse(status="ok", model_configured=client.configured, model=client.model)


@app.get("/api/samples")
async def samples() -> dict:
    if not SAMPLES_PATH.exists():
        return {"text": ""}
    return {"text": SAMPLES_PATH.read_text(encoding="utf-8")}


@app.post("/api/extract", response_model=ExtractResponse)
async def extract_notices(payload: ExtractRequest) -> ExtractResponse:
    today = payload.today or date.today()
    try:
        drafts, actual_mode, model_id, warnings = await extract(
            payload.text,
            today=today,
            mode=payload.mode,
        )
    except FireworksError as exc:
        # Only reached in strict mode="model"; auto falls back offline.
        raise HTTPException(status_code=502, detail=f"Fireworks extraction failed: {exc}") from exc

    tasks, duplicates_merged, dedupe_warnings = finalize_tasks(drafts, today)
    warnings.extend(dedupe_warnings)

    return ExtractResponse(
        mode=actual_mode,  # type: ignore[arg-type]
        model=model_id,
        today=today.isoformat(),
        tasks=tasks,
        duplicates_merged=duplicates_merged,
        warnings=warnings,
    )
