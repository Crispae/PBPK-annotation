from __future__ import annotations

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from .schemas import LayoutAssignmentResponse, ValidateResponse
from .service import layout_assignment_for_ttl, validate_ttl

app = FastAPI(
    title="PBPK SHACL Layout Assignment",
    description="Validate PBPK TTL models with SHACL and recommend layout profiles.",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


async def _read_ttl(file: UploadFile | None, ttl_text: str | None) -> str:
    if file is not None:
        content = await file.read()
        return content.decode("utf-8")
    if ttl_text:
        return ttl_text
    raise HTTPException(status_code=400, detail="Provide either a TTL file upload or ttl_text form field.")


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.post("/validate", response_model=ValidateResponse)
async def validate(
    file: UploadFile | None = File(default=None),
    ttl_text: str | None = Form(default=None),
) -> ValidateResponse:
    text = await _read_ttl(file, ttl_text)
    try:
        return validate_ttl(text)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/layout-assignment", response_model=LayoutAssignmentResponse)
async def layout_assignment(
    file: UploadFile | None = File(default=None),
    ttl_text: str | None = Form(default=None),
) -> LayoutAssignmentResponse:
    text = await _read_ttl(file, ttl_text)
    try:
        return layout_assignment_for_ttl(text)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
