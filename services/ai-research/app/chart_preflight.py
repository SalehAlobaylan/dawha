"""Stage 1: pre-flight intake, chart-class router and zone masking.

Plan 037 §Stage 1. Runs ONCE PER PAGE on a caller-supplied 1,024px-class
thumbnail and returns the strict JSON contract the rest of the pipeline keys
off:

    chart_class          vector_boxed | painted_pictorial | drawn_leaf |
                         calligraphic_branch | tabular | mixed_book_page
    layout_direction     top_to_bottom | bottom_to_top | radial |
                         left_to_right | mixed
    reading_feasibility  high | medium | low_resolution_warning
    non_name_zones       [{kind, box}] — prose_panel | title_banner | legend |
                         seal_or_logo | manuscript_facsimile
    estimated_name_count int, and notes_ar quoting the reason a reviewer
                         should prefer a better original.

The classifier is DETERMINISTIC: the same thumbnail always yields the same
class, so a stored preflight can be replayed to explain why a page was routed
the way it was. It is a gate, not ground truth: a misrouted page still flows
through the hybrid localiser, which re-checks every candidate.
"""

from __future__ import annotations

from typing import Literal  # noqa: F401 - the response schema's vocabulary, pinned for reviewers

import numpy as np  # noqa: F401 - the module's analysis vocabulary
from fastapi import HTTPException
from PIL import Image  # noqa: F401 - the documented decoding stack
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.image_features import decode_png, image_features
from app.vision_providers.registry import VisionProviders

CHART_CLASSES = (
    "vector_boxed",
    "painted_pictorial",
    "drawn_leaf",
    "calligraphic_branch",
    "tabular",
    "mixed_book_page",
)
LAYOUT_DIRECTIONS = ("top_to_bottom", "bottom_to_top", "radial", "left_to_right", "mixed")
FEASIBILITY = ("high", "medium", "low_resolution_warning")
ZONE_KINDS = (
    "prose_panel",
    "title_banner",
    "legend",
    "seal_or_logo",
    "manuscript_facsimile",
)

# Median glyph height below which Arabic dots are at risk. The gate is
# NON-BLOCKING: a low-resolution chart still flows to review, with a warning.
MIN_TEXT_HEIGHT_PX = 18


class ZoneBox(BaseModel):
    model_config = ConfigDict(extra="forbid")
    x: float = Field(ge=0, le=1)
    y: float = Field(ge=0, le=1)
    width: float = Field(gt=0, le=1)
    height: float = Field(gt=0, le=1)

    @field_validator("width", "height")
    @classmethod
    def not_degenerate(cls, value: float) -> float:
        if value <= 0:
            raise ValueError("zone extent must be positive")
        return value


class NonNameZone(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: str = Field(
        pattern="^(prose_panel|title_banner|legend|seal_or_logo|manuscript_facsimile)$"
    )
    box: ZoneBox
    confidence: float = Field(ge=0, le=1)


class PreflightResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    chart_class: str = Field(pattern="^(" + "|".join(CHART_CLASSES) + ")$")
    layout_direction: str = Field(pattern="^(" + "|".join(LAYOUT_DIRECTIONS) + ")$")
    reading_feasibility: str = Field(pattern="^(high|medium|low_resolution_warning)$")
    non_name_zones: list[NonNameZone] = Field(default_factory=list, max_length=40)
    estimated_name_count: int = Field(ge=0, le=20000)
    notes_ar: str = Field(default="", max_length=2000)
    features: dict = Field(default_factory=dict)


class PreflightRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    image_base64: str = Field(min_length=16, max_length=8_000_000)
    page_number: int = Field(default=1, ge=1, le=200)


def classify_chart(features: dict) -> PreflightResponse:
    """The deterministic Stage-1 decision over the feature bundle.

    The thresholds come from the corpus the problem statement measures: painted
    pictorial trees carry saturated colour canopies (Al-Balihi), boxed charts
    carry many long horizontal AND vertical runs (Jasser), leaf trees carry
    moderate saturation with few long lines, and book pages carry dense short
    runs without long structure.
    """
    coverage = features["ink_coverage"]
    saturation = features["saturation_share"]
    horizontal = features["horizontal_long_runs"]
    vertical = features["vertical_long_runs"]
    median_run = features["median_dark_run"]
    aspect = features["aspect_ratio"]

    if horizontal >= 8 and vertical >= 8 and coverage < 0.30:
        chart_class = "vector_boxed"
    elif saturation >= 0.25:
        chart_class = "painted_pictorial"
    elif median_run >= 14 and coverage >= 0.12:
        chart_class = "calligraphic_branch"
    elif horizontal >= 4 or vertical >= 4:
        chart_class = "drawn_leaf"
    elif coverage >= 0.35:
        chart_class = "mixed_book_page"
    else:
        chart_class = "tabular" if _looks_tabular(features) else "drawn_leaf"

    if vertical >= horizontal * 1.5:
        layout_direction = "top_to_bottom"
    elif horizontal >= vertical * 1.5:
        layout_direction = "left_to_right"
    elif aspect < 0.5 or aspect > 2.0:
        layout_direction = "top_to_bottom"
    elif horizontal >= 4 and vertical >= 4:
        layout_direction = "radial"
    else:
        layout_direction = "mixed"

    estimated = _estimated_name_count(features, chart_class)
    zones = _non_name_zones(features)
    feasibility = (
        "low_resolution_warning"
        if median_run and median_run * 0.24 < MIN_TEXT_HEIGHT_PX and chart_class != "vector_boxed"
        else ("medium" if coverage > 0.55 or (horizontal + vertical) < 3 else "high")
    )
    notes_ar = _notes_ar(features, chart_class, feasibility)
    return PreflightResponse(
        chart_class=chart_class,
        layout_direction=layout_direction,
        reading_feasibility=feasibility,
        non_name_zones=zones,
        estimated_name_count=estimated,
        notes_ar=notes_ar,
        features={key: features[key] for key in sorted(features)},
    )


def _looks_tabular(features: dict) -> bool:
    # A table is many near-equal cell runs in a regular rhythm; approximated by
    # a high run count with low saturation.
    return features["ink_components"] >= 40 and features["saturation_share"] < 0.10


def _estimated_name_count(features: dict, chart_class: str) -> int:
    # Names are mid-sized dark components: assume the component estimate counts
    # letters (~4 per name on calligraphic charts, ~6 on boxed ones).
    letters_per_name = (
        4 if chart_class in {"painted_pictorial", "calligraphic_branch", "drawn_leaf"} else 6
    )
    return int(features["ink_components"] / max(1, letters_per_name))


def _non_name_zones(features: dict) -> list[NonNameZone]:
    zones: list[NonNameZone] = []
    height, width = features["height"], features["width"]
    # Title banner: the top 8% band of a chart is a title far more often than a
    # name row; masked but kept as searchable evidence.
    if features["ink_coverage"] > 0.02:
        zones.append(
            NonNameZone(
                kind="title_banner", box=ZoneBox(x=0, y=0, width=1, height=0.08), confidence=0.4
            )
        )
    # Legend: a bottom strip narrower than the page with regular run rhythm.
    if features["horizontal_long_runs"] >= 4:
        zones.append(
            NonNameZone(
                kind="legend",
                box=ZoneBox(x=0, y=0.9, width=1.0 if width >= height else 0.6, height=0.1),
                confidence=0.35,
            )
        )
    # Seal: heavy saturation concentrated in the bottom corner is a family seal.
    if features["saturation_share"] > 0.18:
        zones.append(
            NonNameZone(
                kind="seal_or_logo",
                box=ZoneBox(x=0.72, y=0.74, width=0.28, height=0.26),
                confidence=0.3,
            )
        )
    return zones


def _notes_ar(features: dict, chart_class: str, feasibility: str) -> str:
    if feasibility == "low_resolution_warning":
        return (
            "ارتفاع النص التقديري أقل من 18 بكسل؛ يُنصح برفع نسخة بدقة أعلى للحفاظ على "
            "نقاط الحروف العربية قبل المراجعة."
        )
    if chart_class == "painted_pictorial":
        return "مخطط ملوّن بغطاء موحّد؛ التوطين اللوني قد يفشل ويُعتمد الكاشف الموجّه."
    if features["ink_coverage"] > 0.5:
        return "كثافة حبر عالية؛ قد تدخل لوحات الشرح في قائمة الأسماء ويُستثنى من المراجعة."
    return ""


async def run_preflight(
    request: PreflightRequest, providers: VisionProviders | None = None
) -> PreflightResponse:
    """The endpoint body: decode, measure, classify. Deterministic."""
    try:
        rgb = decode_png(request.image_base64.encode("ascii"), limit=2_500_000)
    except HTTPException:
        raise
    except Exception as error:  # noqa: BLE001
        raise HTTPException(status_code=422, detail="image data is invalid") from error
    features = image_features(rgb)
    return classify_chart(features)
