"""Tests for the Stage 1/3/4 chart pipeline endpoints and the Arabic ranker."""

from __future__ import annotations

import base64
import io

import numpy as np
import pytest
from fastapi import HTTPException
from PIL import Image

from app.arabic_similarity import (
    is_spacing_variant,
    rank_candidates,
    similarity,
    weighted_edit_distance,
)
from app.chart_preflight import PreflightRequest, classify_chart, run_preflight
from app.chart_reading import SheetLayout, validate_sheet_response
from app.image_features import encode_png, image_features
from app.vision_providers.base import ReadSheetResponse, SheetReading


def png_bytes(array: np.ndarray) -> bytes:
    return encode_png(array)


def thumbnail(width: int, height: int, painter) -> np.ndarray:  # noqa: ANN001
    array = np.full((height, width, 3), 245, dtype=np.uint8)
    painter(array)
    return array


def paint_boxed_chart(array: np.ndarray) -> None:
    height, width = array.shape[:2]
    for y in range(10, height - 10, 40):
        array[y, 10 : width - 10] = (40, 40, 40)
    for x in range(10, width - 10, 60):
        array[10 : height - 10, x] = (40, 40, 40)


def paint_painted_chart(array: np.ndarray) -> None:
    height, width = array.shape[:2]
    for y in range(height):
        for x in range(width):
            if (x - width // 2) ** 2 + (y - height // 2) ** 2 < (min(width, height) // 3) ** 2:
                array[y, x] = (110, 160, 90)  # a saturated canopy


def test_arabic_similarity_dot_slip_is_cheap() -> None:
    assert similarity("باب", "بات") > 0.9
    assert similarity("حج", "حخ") > 0.9


def test_arabic_similarity_spacing_variant_is_not_a_gap() -> None:
    assert is_spacing_variant("عبدالله", "عبد الله")
    assert similarity("عبدالله", "عبد الله") > 0.94


def test_arabic_similarity_different_names_stay_low() -> None:
    assert similarity("محمد", "خالد") < 0.4
    assert similarity("أحمد", "محمود") < 0.7


def test_weighted_edit_distance_direction_is_symmetric_on_dot_groups() -> None:
    assert weighted_edit_distance("بتب", "بتت") == weighted_edit_distance("بتت", "بتب")


def test_rank_candidates_prefers_lexicon_and_identical() -> None:
    ranked = rank_candidates("محمد", ["محمود", "محمد", "خالد"], lexicon={"محمد"})
    assert ranked[0][0] == "محمد"
    scores = [score for _, score in ranked]
    assert scores == sorted(scores, reverse=True)
    assert all(score <= 1.0 for score in scores)


def test_layout_rejects_duplicate_cell_ids() -> None:
    with pytest.raises(ValueError):
        SheetLayout(rows=2, columns=2, cell_ids=["a", "a", "b", "c"])


def test_layout_rejects_ids_beyond_grid() -> None:
    with pytest.raises(ValueError):
        SheetLayout(rows=1, columns=2, cell_ids=["a", "b", "c"])


def test_validate_sheet_response_fills_missing_cells_as_unreadable() -> None:
    layout = SheetLayout(rows=1, columns=2, cell_ids=["c1", "c2"])
    response = ReadSheetResponse(
        readings=[SheetReading(cell_id="c2", status="readable", text_ar="محمد")]
    )
    readings = validate_sheet_response(response, layout)
    by_id = {reading.cell_id: reading for reading in readings}
    assert by_id["c2"].text_ar == "محمد"
    assert by_id["c1"].status == "unreadable"


def test_validate_sheet_response_refuses_unknown_cells() -> None:
    layout = SheetLayout(rows=1, columns=1, cell_ids=["c1"])
    response = ReadSheetResponse(
        readings=[SheetReading(cell_id="zz", status="readable", text_ar="محمد")]
    )
    with pytest.raises(HTTPException) as error:
        validate_sheet_response(response, layout)
    assert error.value.status_code == 422


def test_classify_boxed_chart_is_vector_boxed() -> None:
    features = image_features(thumbnail(480, 360, paint_boxed_chart))
    decision = classify_chart(features)
    assert decision.chart_class == "vector_boxed"
    assert decision.layout_direction in {"top_to_bottom", "left_to_right", "radial"}
    assert decision.reading_feasibility in {"high", "medium"}


def test_classify_saturated_chart_is_painted_pictorial() -> None:
    features = image_features(thumbnail(320, 320, paint_painted_chart))
    decision = classify_chart(features)
    assert decision.chart_class == "painted_pictorial"
    assert any(zone.kind == "seal_or_logo" for zone in decision.non_name_zones)


def test_preflight_response_is_strict_json() -> None:
    features = image_features(thumbnail(480, 360, paint_boxed_chart))
    decision = classify_chart(features)
    payload = decision.model_dump()
    assert set(payload) == {
        "chart_class",
        "layout_direction",
        "reading_feasibility",
        "non_name_zones",
        "estimated_name_count",
        "notes_ar",
        "features",
    }


def test_run_preflight_endpoint_body() -> None:
    import asyncio

    array = thumbnail(200, 200, paint_boxed_chart)
    buffer = io.BytesIO()
    Image.fromarray(array).save(buffer, format="PNG")
    request = PreflightRequest(image_base64=base64.b64encode(buffer.getvalue()).decode("ascii"))
    response = asyncio.run(run_preflight(request))
    assert response.chart_class in {"vector_boxed", "drawn_leaf"}
    assert response.estimated_name_count >= 0
