"""Shared provider sketch: bounded payloads and the provider protocol.

Every model here is EXTRA="forbid" on input and bounded on output, matching the
chart_vision.py conventions so a provider that returns fifteen readings for a
twenty-cell sheet is refused before it can mis-map one.
"""

from __future__ import annotations

from typing import Protocol, runtime_checkable

from pydantic import BaseModel, ConfigDict, Field, model_validator

MAX_SHEET_BYTES = 12 * 1024 * 1024
MAX_BRANCH_IMAGE_BYTES = 12 * 1024 * 1024
MAX_SHEET_CELLS = 24
MAX_BRANCH_NODES = 60
MAX_READ_CANDIDATES = 12
IMAGE_PIXEL_LIMIT = 16_000_000


class SheetLayout(BaseModel):
    """The sheet's grid, sent by the caller that composed the pixels.

    The provider gets the composed PNG plus this layout: `rows`/`columns` fix
    the geometry a model must not have to guess, and `cell_ids` are the
    occurrence ids IN ROW-MAJOR ORDER from the top-left cell. A returned
    reading for an id outside this list is refused.
    """

    model_config = ConfigDict(extra="forbid")
    rows: int = Field(ge=1, le=6)
    columns: int = Field(ge=1, le=6)
    cell_ids: list[str] = Field(min_length=1, max_length=MAX_SHEET_CELLS)

    @model_validator(mode="after")
    def cells_fit_grid(self) -> "SheetLayout":
        if len(self.cell_ids) > self.rows * self.columns:
            raise ValueError("cell_ids exceed the declared grid")
        if len(set(self.cell_ids)) != len(self.cell_ids):
            raise ValueError("cell_ids must be unique")
        return self

    def badge_for(self, index: int) -> str:
        """The Latin badge printed on cell `index` (`[01]`..`[24]`)."""
        return f"[{index + 1:02d}]"


class SheetReading(BaseModel):
    model_config = ConfigDict(extra="forbid")
    cell_id: str = Field(min_length=1, max_length=80)
    status: str = Field(pattern="^(readable|partial|unreadable)$")
    text_ar: str = Field(default="", max_length=200)
    alternatives: list[str] = Field(default_factory=list, max_length=5)
    uncertain_spans: list[str] = Field(default_factory=list, max_length=20)

    @model_validator(mode="after")
    def readable_text_must_exist(self) -> "SheetReading":
        if self.status in {"readable", "partial"} and not self.text_ar.strip():
            raise ValueError("readable sheet output must contain visible Arabic text")
        if self.status == "unreadable" and self.text_ar.strip():
            raise ValueError("unreadable sheet output cannot contain a guessed transcription")
        return self


class ReadSheetResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    readings: list[SheetReading] = Field(max_length=MAX_SHEET_CELLS)


class BranchNode(BaseModel):
    """One numbered node the sheet compositor badged on the branch image."""

    model_config = ConfigDict(extra="forbid")
    badge: int = Field(ge=1, le=MAX_BRANCH_NODES)
    label: str = Field(default="", max_length=200)


class BranchEdge(BaseModel):
    model_config = ConfigDict(extra="forbid")
    parent_badge: int = Field(ge=1, le=MAX_BRANCH_NODES)
    child_badge: int = Field(ge=1, le=MAX_BRANCH_NODES)
    uncertain: bool = False

    @model_validator(mode="after")
    def not_self_parent(self) -> "BranchEdge":
        if self.parent_badge == self.child_badge:
            raise ValueError("a badge cannot be its own parent")
        return self


class ConnectBranchResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    edges: list[BranchEdge] = Field(default_factory=list, max_length=MAX_BRANCH_NODES * 4)
    notes_ar: str = Field(default="", max_length=500)


class ReadSheetRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    sheet_image_base64: str = Field(min_length=16, max_length=((MAX_SHEET_BYTES + 2) // 3) * 4)
    layout: SheetLayout


class ConnectBranchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    image_base64: str = Field(min_length=16, max_length=((MAX_BRANCH_IMAGE_BYTES + 2) // 3) * 4)
    nodes: list[BranchNode] = Field(min_length=2, max_length=MAX_BRANCH_NODES)

    @model_validator(mode="after")
    def badges_unique(self) -> "ConnectBranchRequest":
        badges = [node.badge for node in self.nodes]
        if len(set(badges)) != len(badges):
            raise ValueError("branch badges must be unique")
        return self


class NameReadingProvider(Protocol):
    """What a tier provider must answer.

    `read_sheet` is the Tier-1 batch operation; `read_crop` is the Tier-2 tight
    operation; `connect_branch` is the Stage-4 pictorial operation. `identity`
    pins provider+model into the evidence ledger.
    """

    async def read_sheet(self, image: bytes, layout: SheetLayout) -> ReadSheetResponse: ...

    async def read_crop(self, image: bytes) -> SheetReading: ...

    async def connect_branch(
        self, image: bytes, nodes: list[BranchNode]
    ) -> ConnectBranchResponse: ...


@runtime_checkable
class ProviderIdentity(Protocol):
    """A provider exposes its pinned identity for evidence provenance."""

    @property
    def provider_name(self) -> str: ...

    @property
    def model_name(self) -> str: ...
