"""Pure signal-processing optical enhancer, coordinate-gridded tiler, and 3.5x loupe.

Plan 039 (Stage 0) & Plan 040 (MCP Eyes + Before/After Corpus).
Uses only Pillow + NumPy (no generative AI upscaling, zero risk of hallucinating
Arabic diacritics or dots).
"""

from __future__ import annotations

import hashlib
import io
import json
import math
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw, ImageFilter


@dataclass(frozen=True)
class TileSpec:
    tile_id: str
    row: int
    col: int
    x0: int
    y0: int
    x1: int
    y1: int
    scale: float
    width: int
    height: int
    jpeg_bytes: bytes | None = None

    def metadata(self) -> dict[str, Any]:
        d = asdict(self)
        d.pop("jpeg_bytes", None)
        return d


def measure_background_grain(image: Image.Image) -> float:
    """Estimate background paper/canvas texture noise via low-gradient patch std."""
    gray = np.asarray(image.convert("L"), dtype=np.float32)
    h, w = gray.shape
    patch = max(16, min(64, h // 16, w // 16))
    stds: list[float] = []
    # Sample top and side margins where sky/background dominates
    for y in range(0, min(h - patch, patch * 4), patch):
        for x in range(0, w - patch, patch * 2):
            block = gray[y : y + patch, x : x + patch]
            stds.append(float(np.std(block)))
    if not stds:
        return float(np.std(gray))
    stds.sort()
    return round(stds[len(stds) // 3], 2)


def _selective_local_contrast(rgb: np.ndarray, blend: float = 0.55) -> np.ndarray:
    """Lift dark foliage / low-contrast ink without clipping bright leaves."""
    f = rgb.astype(np.float32)
    lum = 0.299 * f[..., 0] + 0.587 * f[..., 1] + 0.114 * f[..., 2]
    p2, p98 = np.percentile(lum, [2.0, 98.0])
    span = max(float(p98 - p2), 1.0)
    stretched = np.clip((lum - p2) * (255.0 / span), 0.0, 255.0)
    # Mild gamma lift on darker midtones (preserves Arabic calligraphy strokes)
    lifted = 255.0 * np.power(stretched / 255.0, 0.90)
    ratio = (lifted + 1.0) / (lum + 1.0)
    ratio = np.clip(ratio, 0.65, 1.85)[..., None]
    enhanced = np.clip(f * ratio, 0.0, 255.0)
    out = blend * enhanced + (1.0 - blend) * f
    return np.clip(out, 0, 255).astype(np.uint8)


def optical_enhance_image(
    image: Image.Image,
    *,
    upscale: float = 2.0,
) -> tuple[Image.Image, Image.Image, dict[str, Any]]:
    """Return (enhanced_2x, enhanced_web, metrics) using deterministic signal processing."""
    rgb_img = image.convert("RGB")
    orig_w, orig_h = rgb_img.size
    grain_std = measure_background_grain(rgb_img)

    # Edge-preserving denoise when embossed paper/canvas grain is present
    working = rgb_img
    denoised = False
    if grain_std > 20.0:
        # MedianFilter(3) suppresses fine canvas grain without smearing Arabic dots
        working = working.filter(ImageFilter.MedianFilter(size=3))
        denoised = True

    # Selective luminance contrast lift
    arr = _selective_local_contrast(np.asarray(working), blend=0.55)
    web_img = Image.fromarray(arr)

    # 2x Lanczos upscale + gentle unsharp mask
    target_w = max(1, int(round(orig_w * upscale)))
    target_h = max(1, int(round(orig_h * upscale)))
    hi_img = web_img.resize((target_w, target_h), Image.Resampling.LANCZOS)
    hi_img = hi_img.filter(ImageFilter.UnsharpMask(radius=1.6, percent=115, threshold=3))

    metrics = {
        "orig_width": orig_w,
        "orig_height": orig_h,
        "enhanced_width": target_w,
        "enhanced_height": target_h,
        "grain_std": grain_std,
        "denoised": denoised,
        "upscale": upscale,
    }
    return hi_img, web_img, metrics


def stamp_coordinate_rulers(
    tile_img: Image.Image,
    *,
    x0: int,
    y0: int,
    scale: float,
    step_orig_px: int = 100,
) -> Image.Image:
    """Stamp crisp original-pixel (x, y) ruler ticks along tile borders."""
    out = tile_img.copy()
    draw = ImageDraw.Draw(out)
    tw, th = out.size

    # Light grid lines and tick labels in original-image pixel coordinates
    x_start = int(math.ceil(x0 / step_orig_px) * step_orig_px)
    x_end = int(x0 + tw / scale)
    for ox in range(x_start, x_end + 1, step_orig_px):
        tx = int(round((ox - x0) * scale))
        if 0 <= tx < tw:
            draw.line([(tx, 0), (tx, 14)], fill=(20, 90, 50), width=2)
            draw.line([(tx, th - 14), (tx, th)], fill=(20, 90, 50), width=2)
            draw.text((min(tx + 3, tw - 36), 2), f"x={ox}", fill=(20, 90, 50))

    y_start = int(math.ceil(y0 / step_orig_px) * step_orig_px)
    y_end = int(y0 + th / scale)
    for oy in range(y_start, y_end + 1, step_orig_px):
        ty = int(round((oy - y0) * scale))
        if 0 <= ty < th:
            draw.line([(0, ty), (14, ty)], fill=(20, 90, 50), width=2)
            draw.line([(tw - 14, ty), (tw, ty)], fill=(20, 90, 50), width=2)
            draw.text((2, min(ty + 2, th - 14)), f"y={oy}", fill=(20, 90, 50))

    return out


def slice_gridded_tiles(
    enhanced_2x: Image.Image,
    *,
    orig_w: int,
    orig_h: int,
    rows: int = 4,
    cols: int = 3,
    overlap_ratio: float = 0.22,
    jpeg_quality: int = 86,
) -> list[TileSpec]:
    """Slice enhanced master into overlapping coordinate-gridded JPEG tiles."""
    scale_x = enhanced_2x.width / max(orig_w, 1)
    scale_y = enhanced_2x.height / max(orig_h, 1)
    scale = (scale_x + scale_y) / 2.0

    step_x = orig_w / max(cols, 1)
    step_y = orig_h / max(rows, 1)
    pad_x = step_x * overlap_ratio * 0.5
    pad_y = step_y * overlap_ratio * 0.5

    tiles: list[TileSpec] = []
    for r in range(rows):
        for c in range(cols):
            x0 = max(0, int(round(c * step_x - pad_x)))
            y0 = max(0, int(round(r * step_y - pad_y)))
            x1 = min(orig_w, int(round((c + 1) * step_x + pad_x)))
            y1 = min(orig_h, int(round((r + 1) * step_y + pad_y)))

            crop = enhanced_2x.crop(
                (
                    int(round(x0 * scale_x)),
                    int(round(y0 * scale_y)),
                    int(round(x1 * scale_x)),
                    int(round(y1 * scale_y)),
                )
            )
            gridded = stamp_coordinate_rulers(crop, x0=x0, y0=y0, scale=scale)
            buf = io.BytesIO()
            gridded.save(buf, format="JPEG", quality=jpeg_quality, optimize=True)
            tiles.append(
                TileSpec(
                    tile_id=f"tile_r{r + 1}_c{c + 1}",
                    row=r + 1,
                    col=c + 1,
                    x0=x0,
                    y0=y0,
                    x1=x1,
                    y1=y1,
                    scale=round(scale, 3),
                    width=gridded.width,
                    height=gridded.height,
                    jpeg_bytes=buf.getvalue(),
                )
            )
    return tiles


def crop_loupe_image(
    enhanced_2x: Image.Image,
    *,
    orig_w: int,
    orig_h: int,
    x: float,
    y: float,
    width: int = 180,
    height: int = 120,
    scale: float = 3.5,
    show_crosshair: bool = True,
) -> bytes:
    """Slice a magnified context loupe crop centered on original (x, y) coordinates."""
    sx = enhanced_2x.width / max(orig_w, 1)
    sy = enhanced_2x.height / max(orig_h, 1)

    half_w = width / 2.0
    half_h = height / 2.0
    x0 = max(0.0, min(orig_w - width, x - half_w))
    y0 = max(0.0, min(orig_h - height, y - half_h))
    x1 = min(float(orig_w), x0 + width)
    y1 = min(float(orig_h), y0 + height)

    crop = enhanced_2x.crop(
        (int(round(x0 * sx)), int(round(y0 * sy)), int(round(x1 * sx)), int(round(y1 * sy)))
    )
    out_w = max(32, int(round((x1 - x0) * scale)))
    out_h = max(32, int(round((y1 - y0) * scale)))
    zoomed = crop.resize((out_w, out_h), Image.Resampling.LANCZOS)

    if show_crosshair:
        draw = ImageDraw.Draw(zoomed)
        cx = int(round((x - x0) * (out_w / max(x1 - x0, 1.0))))
        cy = int(round((y - y0) * (out_h / max(y1 - y0, 1.0))))
        r = 16
        draw.ellipse([(cx - r, cy - r), (cx + r, cy + r)], outline=(245, 158, 11), width=3)
        draw.line([(cx - r - 8, cy), (cx - r + 4, cy)], fill=(245, 158, 11), width=2)
        draw.line([(cx + r - 4, cy), (cx + r + 8, cy)], fill=(245, 158, 11), width=2)
        draw.line([(cx, cy - r - 8), (cx, cy - r + 4)], fill=(245, 158, 11), width=2)
        draw.line([(cx, cy + r - 4), (cx, cy + r + 8)], fill=(245, 158, 11), width=2)

    buf = io.BytesIO()
    zoomed.save(buf, format="JPEG", quality=92, optimize=True)
    return buf.getvalue()


def write_before_corpus(
    storage_dir: Path,
    raw_bytes: bytes,
    enhanced_2x: Image.Image,
    enhanced_web: Image.Image,
    tiles: list[TileSpec],
    metrics: dict[str, Any],
) -> tuple[str, Path]:
    """Persist immutable before/ artifacts under tree-corpus/{chart_sha256}/."""
    sha = hashlib.sha256(raw_bytes).hexdigest()
    root = storage_dir / "tree-corpus" / sha
    before_dir = root / "before"
    tiles_dir = before_dir / "tiles"
    tiles_dir.mkdir(parents=True, exist_ok=True)

    (before_dir / "original_raster.jpg").write_bytes(raw_bytes)
    enhanced_2x.save(before_dir / "enhanced_2x.png", format="PNG")
    enhanced_web.save(before_dir / "enhanced_web.jpg", format="JPEG", quality=88, optimize=True)

    manifest_tiles = []
    for t in tiles:
        if t.jpeg_bytes:
            (tiles_dir / f"{t.tile_id}.jpg").write_bytes(t.jpeg_bytes)
        manifest_tiles.append(t.metadata())

    (tiles_dir / "tiles_manifest.json").write_text(
        json.dumps({"chart_sha256": sha, "metrics": metrics, "tiles": manifest_tiles}, indent=2),
        encoding="utf-8",
    )
    return sha, root
