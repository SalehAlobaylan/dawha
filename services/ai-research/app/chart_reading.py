"""Stages 3 & 4: tiered sheet reading and numbered-badge branch connection.

Plan 037 §Stage 3 + §Stage 4. These endpoints are pipeline calls from Go, not
user-facing: the Go caller composes the contact-sheet pixels (crisp cell
borders, Latin badges [01]..[24]), keeps every crop immutable, and owns the
escalation policy, the audit sample and the evidence ledger. The endpoints here

  * `POST /v1/vision/chart/read-sheet`  — the Tier-1 read of one composed
    sheet: ONE model call answers for 16-20 cells. Responses are validated
    against the layout the caller declared; missing cells come back as
    explicit `unreadable` gaps, never invented.
  * `POST /v1/vision/chart/connect-branch` — Stage-4 pictorial edge recovery
    over one badged branch window: visible parent->child badge pairs only.

Neither endpoint touches storage or the database; authorization stays with the
Go caller, exactly as the existing /locate and /read contract states.
"""

from __future__ import annotations

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.chart_preflight import PreflightRequest, PreflightResponse, run_preflight
from app.image_features import decode_png
from app.vision_providers.base import (
    ConnectBranchResponse,
    ReadSheetResponse,
    SheetLayout,
    SheetReading,
)
from app.vision_providers.registry import VisionProviders


class SheetCellReading(BaseModel):
    """One cell's Tier-1 reading, exactly as the ledger should store it."""

    model_config = ConfigDict(extra="forbid")
    cell_id: str = Field(min_length=1, max_length=80)
    status: str = Field(pattern="^(readable|partial|unreadable)$")
    text_ar: str = Field(default="", max_length=200)
    alternatives: list[str] = Field(default_factory=list, max_length=5)
    uncertain_spans: list[str] = Field(default_factory=list, max_length=20)
    model: str = Field(min_length=1, max_length=80)


class ReadSheetRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    sheet_image_base64: str = Field(min_length=16, max_length=20_000_000)
    layout: SheetLayout


class ReadSheetPipelineResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    readings: list[SheetCellReading] = Field(min_length=1, max_length=24)
    sheet_cells: int = Field(ge=1, le=24)
    model: str = Field(min_length=1, max_length=80)


class ConnectBranchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    image_base64: str = Field(min_length=16, max_length=20_000_000)
    badges: list[int] = Field(min_length=2, max_length=60)

    @model_validator(mode="after")
    def badges_unique(self) -> "ConnectBranchRequest":
        if len(set(self.badges)) != len(self.badges):
            raise ValueError("badges must be unique")
        return self


class ConnectBranchPipelineResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    edges: ConnectBranchResponse
    model: str = Field(min_length=1, max_length=80)


def _resolve_cell_id(raw_id: str, allowed: set[str]) -> str | None:
    """Match a model's cell_id against caller-declared IDs, tolerating
    bracketed badges like '[01]' or 'cell-01' when '01' is declared."""
    if raw_id in allowed:
        return raw_id
    stripped = raw_id.strip().strip("[]").strip()
    if stripped in allowed:
        return stripped
    for prefix in ("cell-", "cell_", "#"):
        if stripped.lower().startswith(prefix):
            tail = stripped[len(prefix) :]
            if tail in allowed:
                return tail
    if stripped.isdigit():
        padded = f"{int(stripped):02d}"
        if padded in allowed:
            return padded
        if f"cell-{padded}" in allowed:
            return f"cell-{padded}"
    return None


def validate_sheet_response(response: ReadSheetResponse, layout: SheetLayout) -> list[SheetReading]:
    """No invented ids, no duplicates. A model that answers for a badge the Go
    caller never drew gets the whole sheet refused: a mis-mapped reading is
    worse than an unreadable cell."""
    allowed = set(layout.cell_ids)
    seen: set[str] = set()
    normalized: list[SheetReading] = []
    for reading in response.readings:
        resolved = _resolve_cell_id(reading.cell_id, allowed)
        if resolved is None:
            raise HTTPException(
                status_code=422, detail="vision sheet reading mapped an unknown cell"
            )
        if resolved in seen:
            raise HTTPException(status_code=422, detail="vision sheet reading duplicated a cell")
        seen.add(resolved)
        if resolved != reading.cell_id:
            reading = reading.model_copy(update={"cell_id": resolved})
        normalized.append(reading)
    missing = allowed - seen
    if missing:
        # Missing cells are recorded as explicit unreadable gaps rather than
        # failing the sheet: an incomplete model answer must not destroy the
        # cells it did read, and the ledger shows the gaps honestly.
        return normalized + [
            SheetReading(cell_id=cell_id, status="unreadable", text_ar="")
            for cell_id in sorted(missing)
        ]
    return normalized


async def run_read_sheet(
    request: ReadSheetRequest, providers: VisionProviders
) -> ReadSheetPipelineResponse:
    if not providers.tier1_ready:
        raise HTTPException(
            status_code=503,
            detail="tier1 sheet reader is not configured; check VISION_TIER1_PROVIDER credentials",
        )
    import base64

    decode_png(request.sheet_image_base64.encode("ascii"), limit=16_000_000)
    sheet = base64.b64decode(request.sheet_image_base64, validate=True)
    tier1_response = await providers.tier1.read_sheet(sheet, request.layout)
    readings = validate_sheet_response(tier1_response, request.layout)
    return ReadSheetPipelineResponse(
        readings=[
            SheetCellReading(
                cell_id=reading.cell_id,
                status=reading.status,
                text_ar=reading.text_ar,
                alternatives=list(reading.alternatives),
                uncertain_spans=list(reading.uncertain_spans),
                model=providers.tier1.model_name,
            )
            for reading in readings
        ],
        sheet_cells=len(request.layout.cell_ids),
        model=providers.tier1.model_name,
    )


async def run_connect_branch(
    request: ConnectBranchRequest, providers: VisionProviders
) -> ConnectBranchPipelineResponse:
    model = providers.tier1 if providers.tier1_ready else providers.tier2
    if not (getattr(model, "enabled", False) and getattr(model, "api_key", "")):
        raise HTTPException(status_code=503, detail="no branch-connection reader is configured")
    import base64

    decode_png(request.image_base64.encode("ascii"), limit=16_000_000)
    image = base64.b64decode(request.image_base64, validate=True)
    response = await model.connect_branch(image, list(request.badges))
    allowed = set(request.badges)
    for edge in response.edges:
        if edge.parent_badge not in allowed or edge.child_badge not in allowed:
            raise HTTPException(
                status_code=422, detail="vision branch edge references an unknown badge"
            )
    return ConnectBranchPipelineResponse(edges=response, model=model.model_name)


def create_chart_pipeline_router(providers: VisionProviders):
    """The Stage 1/3/4 pipeline routes, against the resolved provider pair."""
    from fastapi import APIRouter

    router = APIRouter()

    @router.post("/v1/vision/chart/preflight", response_model=PreflightResponse)
    async def preflight(request: PreflightRequest) -> PreflightResponse:
        return await run_preflight(request)

    @router.post("/v1/vision/chart/read-sheet", response_model=ReadSheetPipelineResponse)
    async def read_sheet(request: ReadSheetRequest) -> ReadSheetPipelineResponse:
        return await run_read_sheet(request, providers)

    @router.post("/v1/vision/chart/connect-branch", response_model=ConnectBranchPipelineResponse)
    async def connect_branch(request: ConnectBranchRequest) -> ConnectBranchPipelineResponse:
        return await run_connect_branch(request, providers)

    return router
