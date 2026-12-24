"""Plan 039 FastAPI router for optical tiling, 3.5x loupe, and 3-pass Tile-Joint fallback.

Also provides the visual-anchor badge overlay helper used during Pass 2
(Wavefront BFS tile walk) so frontier VLMs visually see boundary parent IDs
across tile seams.
"""

from __future__ import annotations

import base64
import io
import os
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException
from PIL import Image, ImageDraw
from pydantic import BaseModel, Field

from app.optical_enhance import (
    crop_loupe_image,
    optical_enhance_image,
    slice_gridded_tiles,
    write_before_corpus,
)
from app.tile_stitcher import stitch_tile_nodes


class EnhanceTilesRequest(BaseModel):
    image_base64: str = Field(min_length=16)
    rows: int = Field(default=4, ge=1, le=8)
    cols: int = Field(default=3, ge=1, le=8)
    overlap_ratio: float = Field(default=0.22, ge=0.05, le=0.45)
    persist_corpus: bool = False


class CropLoupeRequest(BaseModel):
    image_base64: str = Field(min_length=16)
    x: float
    y: float
    width: int = Field(default=180, ge=32, le=640)
    height: int = Field(default=120, ge=32, le=640)
    scale: float = Field(default=3.5, ge=1.0, le=6.0)
    show_crosshair: bool = True


class AnchorNode(BaseModel):
    id: str
    name: str
    x: float
    y: float
    node_type: str = "father"


class ExtractTileRequest(BaseModel):
    tile_base64: str = Field(min_length=16)
    tile_x0: int = 0
    tile_y0: int = 0
    tile_scale: float = 2.0
    known_anchors: list[AnchorNode] = Field(default_factory=list)
    visual_grammar: dict[str, Any] = Field(default_factory=dict)
    thinking_budget: int = Field(default=4096, ge=0, le=16384)


class StitchRequest(BaseModel):
    nodes: list[dict[str, Any]]
    max_distance_px: float = 28.0
    min_name_similarity: float = 0.80


def draw_visual_anchor_badges(
    tile_img: Image.Image,
    anchors: list[AnchorNode],
    *,
    tile_x0: int,
    tile_y0: int,
    tile_scale: float,
) -> Image.Image:
    """Draw compact [ID] badges onto a tile's overlap edge so the VLM attaches seamlessly."""
    out = tile_img.copy()
    draw = ImageDraw.Draw(out)
    w, h = out.size
    for a in anchors:
        tx = int(round((a.x - tile_x0) * tile_scale))
        ty = int(round((a.y - tile_y0) * tile_scale))
        if 0 <= tx < w and 0 <= ty < h:
            tag = f"[{a.id}]"
            draw.ellipse(
                [(tx - 6, ty - 6), (tx + 6, ty + 6)],
                fill=(245, 158, 11),
                outline=(255, 255, 255),
                width=2,
            )
            draw.rectangle(
                [(tx + 8, ty - 10), (tx + 8 + len(tag) * 7 + 6, ty + 6)],
                fill=(27, 67, 50),
            )
            draw.text((tx + 11, ty - 8), tag, fill=(255, 255, 255))
    return out


def _decode_image(b64: str) -> tuple[bytes, Image.Image]:
    try:
        raw = base64.b64decode(b64, validate=True)
        img = Image.open(io.BytesIO(raw))
        img.load()
        return raw, img
    except Exception as exc:
        raise HTTPException(status_code=400, detail="invalid base64 image payload") from exc


def create_tile_joint_router(registry: Any) -> APIRouter:
    router = APIRouter(prefix="/v1/vision/chart", tags=["chart-tile-joint"])

    @router.post("/enhance-tiles")
    def enhance_tiles(req: EnhanceTilesRequest) -> dict[str, Any]:
        raw, img = _decode_image(req.image_base64)
        hi_img, web_img, metrics = optical_enhance_image(img, upscale=2.0)
        tiles = slice_gridded_tiles(
            hi_img,
            orig_w=metrics["orig_width"],
            orig_h=metrics["orig_height"],
            rows=req.rows,
            cols=req.cols,
            overlap_ratio=req.overlap_ratio,
        )
        chart_sha = None
        if req.persist_corpus:
            storage = Path(os.environ.get("SOURCE_STORAGE_DIR", ".data/source-storage"))
            chart_sha, _ = write_before_corpus(storage, raw, hi_img, web_img, tiles, metrics)

        return {
            "chart_sha256": chart_sha,
            "metrics": metrics,
            "tiles": [
                {
                    **t.metadata(),
                    "jpeg_base64": base64.b64encode(t.jpeg_bytes or b"").decode("ascii"),
                }
                for t in tiles
            ],
        }

    @router.post("/crop-loupe")
    def crop_loupe(req: CropLoupeRequest) -> dict[str, Any]:
        _, img = _decode_image(req.image_base64)
        hi_img, _, metrics = optical_enhance_image(img, upscale=2.0)
        loupe_bytes = crop_loupe_image(
            hi_img,
            orig_w=metrics["orig_width"],
            orig_h=metrics["orig_height"],
            x=req.x,
            y=req.y,
            width=req.width,
            height=req.height,
            scale=req.scale,
            show_crosshair=req.show_crosshair,
        )
        return {
            "x": req.x,
            "y": req.y,
            "scale": req.scale,
            "jpeg_base64": base64.b64encode(loupe_bytes).decode("ascii"),
        }

    @router.post("/stitch-tiles")
    def stitch_tiles(req: StitchRequest) -> dict[str, Any]:
        stitched, remap = stitch_tile_nodes(
            req.nodes,
            max_distance_px=req.max_distance_px,
            min_name_similarity=req.min_name_similarity,
        )
        return {"nodes": stitched, "id_remap": remap, "count": len(stitched)}

    @router.post("/extract-tile")
    async def extract_tile(req: ExtractTileRequest) -> dict[str, Any]:
        provider = registry.get("gemini")
        if provider is None:
            raise HTTPException(status_code=503, detail="gemini vision provider not configured")
        _, tile_img = _decode_image(req.tile_base64)
        annotated = draw_visual_anchor_badges(
            tile_img,
            req.known_anchors,
            tile_x0=req.tile_x0,
            tile_y0=req.tile_y0,
            tile_scale=req.tile_scale,
        )
        buf = io.BytesIO()
        annotated.save(buf, format="PNG")
        anchors_json = [a.model_dump() for a in req.known_anchors]
        prompt = (
            "Extract all visible Arabic family-tree nodes in this coordinate-gridded tile. "
            "Read original-pixel (x, y) coordinates from the border rulers. "
            "Do NOT re-create known_anchors already marked with [ID] badges; attach their "
            "children directly to their exact parent_id. Mark genuinely ambiguous dots as "
            "confidence='medium' or 'low'. "
            f"known_anchors={anchors_json}. visual_grammar={req.visual_grammar}. "
            'Return strict JSON: {"nodes": [{"id": str, "name": str, "parent_id": str|null, '
            '"node_type": "trunk|father|leaf", "x": float, "y": float, '
            '"confidence": "high|medium|low", "notes": str}]}.'
        )
        # Uses configurable thinking_budget on GeminiFlashVision._generate
        result = await provider._generate(
            prompt,
            buf.getvalue(),
            "tile_joint",
            thinking_budget=req.thinking_budget,
        )
        return result

    return router
