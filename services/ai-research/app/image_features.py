"""Deterministic image analysis primitives for the chart pipeline.

Plan 037 §Stage 1 + §Stage 2. These helpers decode a PNG thumbnail into a
numpy array and compute the structural features the pre-flight classifier and
the OBB detector share: ink coverage, colour saturation, long-run orientation
histograms, and per-component geometry.

They are DETERMINISTIC: the same image always produces the same features, so a
chart class decision is auditable replayable evidence rather than a model's
one-off opinion.
"""

from __future__ import annotations

import base64
import binascii
import io
import struct

import numpy as np
from fastapi import HTTPException

MAX_THUMBNAIL_PIXELS = 2_500_000  # ~1600x1500: a caller's thumbnail, not a full page
MAX_IMAGE_PIXELS = 16_000_000


def decode_png(data: bytes, limit: int = 2_500_000) -> np.ndarray:
    """Decode bounded PNG bytes into an (H, W, 3) uint8 RGB array."""
    try:
        decoded = base64.b64decode(data, validate=True)
    except (binascii.Error, ValueError):
        decoded = b""
    if decoded[:8] != b"\x89PNG\r\n\x1a\n" and data[:8] == b"\x89PNG\r\n\x1a\n":
        decoded = data
    if len(decoded) < 24:
        raise HTTPException(status_code=422, detail="image must be a bounded PNG")
    width, height = struct.unpack(">II", decoded[16:24])
    if width < 1 or height < 1 or width * height > limit:
        raise HTTPException(status_code=422, detail="image dimensions exceed the limit")
    try:
        from PIL import Image  # local import keeps import cost off the hot path

        image = Image.open(io.BytesIO(decoded))
        image = image.convert("RGB")
    except ImportError as error:  # pragma: no cover - packaging guard
        raise HTTPException(status_code=503, detail="image decoding is unavailable") from error
    except Exception as error:  # noqa: BLE001 - a broken image is a 422, never a 500
        raise HTTPException(status_code=422, detail="image data is invalid") from error
    return np.asarray(image, dtype=np.uint8)


def encode_png(array: np.ndarray) -> bytes:
    from PIL import Image

    image = Image.fromarray(array.astype(np.uint8), mode="RGB")
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def ink_mask(rgb: np.ndarray, threshold: int = 150) -> np.ndarray:
    """Boolean mask of dark pixels (grayscale below `threshold`)."""
    gray = (
        299 * rgb[:, :, 0].astype(np.int32)
        + 587 * rgb[:, :, 1].astype(np.int32)
        + 114 * rgb[:, :, 2].astype(np.int32)
    ) // 1000
    return gray < threshold


def saturation_share(rgb: np.ndarray) -> float:
    """The share of pixels whose chroma is high — painted canopies, seals."""
    if rgb.size == 0:
        return 0.0
    maximum = rgb.max(axis=2).astype(np.int16)
    minimum = rgb.min(axis=2).astype(np.int16)
    saturated = (maximum - minimum) > 60
    return float(saturated.mean())


def image_features(rgb: np.ndarray) -> dict:
    """The deterministic Stage-1 feature bundle for one thumbnail."""
    height, width = rgb.shape[:2]
    if width < 8 or height < 8:
        raise HTTPException(status_code=422, detail="image too small to analyse")
    ink = ink_mask(rgb)
    coverage = float(ink.mean())
    saturation = saturation_share(rgb)
    # Long-run orientation histogram: a boxed chart is dominated by long
    # horizontal AND vertical dark runs; a flowing tree by diagonals the run
    # detector cannot see; a prose page by dense short runs only.
    horizontal_long = _count_long_runs(ink, axis=1)
    vertical_long = _count_long_runs(ink, axis=0)
    # Median dark-run length on rows: the text-height proxy. Names on a chart
    # are short marks separated by gaps, prose is dense lines of them.
    row_runs = _row_run_lengths(ink)
    median_run = float(np.median(row_runs)) if row_runs else 0.0
    component_estimate = _ink_component_estimate(ink)
    return {
        "width": width,
        "height": height,
        "ink_coverage": round(coverage, 4),
        "saturation_share": round(saturation, 4),
        "horizontal_long_runs": int(horizontal_long),
        "vertical_long_runs": int(vertical_long),
        "median_dark_run": median_run,
        "ink_components": int(component_estimate),
        "aspect_ratio": round(width / height, 4),
    }


def _count_long_runs(ink: np.ndarray, axis: int) -> int:
    """Rows/columns of long (>3% dimension) contiguous dark runs, bridging 1px gaps."""
    flipped = ink if axis == 1 else ink.T
    threshold = max(8, int(flipped.shape[1] * 0.03))
    count = 0
    for line in flipped:
        gaps = 0
        run = 0
        for value in line:
            if value:
                run += 1
            else:
                gaps += 1
                if gaps > 2:
                    if run >= threshold:
                        count += 1
                    run, gaps = 0, 0
        if run >= threshold:
            count += 1
    return count


def _row_run_lengths(ink: np.ndarray):
    lengths = []
    for line in ink[:: max(1, ink.shape[0] // 256)]:  # sample ≤256 rows
        run = 0
        for value in line:
            if value:
                run += 1
            elif run:
                lengths.append(run)
                run = 0
        if run:
            lengths.append(run)
    return lengths


def _ink_component_estimate(ink: np.ndarray) -> int:
    """A one-pass estimate of dark connected components via row-run tracking.

    Each row's dark runs are matched against the previous row's runs with a
    two-pointer sweep; overlapping runs join the same component, a run with no
    overlap opens a new one. It is an upper bound on true 8-connectivity (a
    component touching itself diagonally may count twice) which suits a count
    estimate and costs one linear pass.
    """
    active: list[tuple[int, int, int]] = []  # (start, end, component_id)
    next_id = 0
    for y in range(ink.shape[0]):
        runs = _row_runs(ink[y])
        merged: list[tuple[int, int, int]] = []
        cursor = 0
        for start, end in runs:
            component = None
            index = cursor
            while index < len(active) and active[index][0] <= end:
                prior_start, prior_end, prior_id = active[index]
                if start <= prior_end and prior_start <= end:
                    if component is None:
                        component = prior_id
                    else:
                        # Two prior runs both overlap: same component.
                        for position, item in enumerate(merged):
                            if item[2] == prior_id:
                                merged[position] = (item[0], item[1], component)
                index += 1
            if component is None:
                component = next_id
                next_id += 1
            merged.append((start, end, component))
        active = merged
    ids = {component for _, _, component in active}
    return len(ids)


def _row_runs(mask_line: np.ndarray) -> list[tuple[int, int]]:
    runs: list[tuple[int, int]] = []
    start = None
    for x, value in enumerate(mask_line):
        if value and start is None:
            start = x
        elif not value and start is not None:
            runs.append((start, x - 1))
            start = None
    if start is not None:
        runs.append((start, len(mask_line) - 1))
    # Bridge the sub-pixel gaps a glyph's dots leave: runs closer than 2 px
    # belong to the same letterform for the estimate's purpose.
    bridged: list[tuple[int, int]] = []
    for run in runs:
        if bridged and run[0] - bridged[-1][1] <= 2:
            bridged[-1] = (bridged[-1][0], run[1])
        else:
            bridged.append(run)
    return bridged
