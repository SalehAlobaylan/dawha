"""Tests for Plan 039 optical pre-conditioning, gridded tiles, loupe, and seam stitcher."""

from __future__ import annotations

import base64
import io
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from app.main import app
from app.optical_enhance import (
    crop_loupe_image,
    optical_enhance_image,
    slice_gridded_tiles,
    write_before_corpus,
)
from app.tile_extractor import AnchorNode, draw_visual_anchor_badges
from app.tile_stitcher import render_vector_tree_svg, stitch_tile_nodes, write_after_corpus


def _sample_chart_bytes(width: int = 360, height: int = 480) -> tuple[bytes, Image.Image]:
    img = Image.new("RGB", (width, height), (235, 232, 220))
    draw = ImageDraw.Draw(img)
    draw.ellipse([(140, 200), (220, 280)], fill=(45, 106, 79), outline=(27, 67, 50), width=3)
    draw.rectangle([(150, 320), (210, 440)], fill=(120, 82, 48))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=90)
    return buf.getvalue(), img


def test_optical_enhance_and_gridded_tiles_and_corpus(tmp_path: Path) -> None:
    raw, img = _sample_chart_bytes()
    hi, web, metrics = optical_enhance_image(img, upscale=2.0)
    assert hi.size == (720, 960)
    assert web.size == (360, 480)
    assert metrics["upscale"] == 2.0

    tiles = slice_gridded_tiles(hi, orig_w=360, orig_h=480, rows=2, cols=2, overlap_ratio=0.22)
    assert len(tiles) == 4
    assert all(t.jpeg_bytes and len(t.jpeg_bytes) > 500 for t in tiles)

    loupe = crop_loupe_image(
        hi, orig_w=360, orig_h=480, x=180, y=240, width=120, height=80, scale=3.5
    )
    assert len(loupe) > 500

    sha, root = write_before_corpus(tmp_path, raw, hi, web, tiles, metrics)
    assert len(sha) == 64
    assert (root / "before" / "enhanced_2x.png").exists()
    assert (root / "before" / "tiles" / "tiles_manifest.json").exists()

    bundle = {
        "schema_version": "dawha-tree-bundle.v1",
        "source": {"title_ar": "شجرة اختبار", "image_width_px": 360, "image_height_px": 480},
        "nodes": [
            {
                "id": "N1",
                "name": "جاسر",
                "parent_id": None,
                "node_type": "trunk",
                "x": 180,
                "y": 400,
                "confidence": "high",
            },
            {
                "id": "N2",
                "name": "محمد",
                "parent_id": "N1",
                "node_type": "father",
                "x": 180,
                "y": 240,
                "confidence": "high",
            },
        ],
    }
    after_path = write_after_corpus(root, bundle, verified=False)
    assert after_path.exists()
    svg = (root / "after" / "vector_tree.svg").read_text(encoding="utf-8")
    assert "<svg" in svg and "جاسر" in svg and "محمد" in svg


def test_stitch_tile_nodes_merges_overlap_and_remaps_children() -> None:
    nodes = [
        {"id": "T1_1", "name": "عبدالكريم", "parent_id": None, "x": 200, "y": 300},
        # Duplicate in adjacent tile overlap within 28px with dot/spacing variance
        {"id": "T2_1", "name": "عبد الكريم", "parent_id": None, "x": 210, "y": 305},
        {"id": "T2_2", "name": "حمد", "parent_id": "T2_1", "x": 215, "y": 220},
    ]
    stitched, remap = stitch_tile_nodes(nodes)
    assert len(stitched) == 2
    assert remap["T2_1"] == "T1_1"
    child = next(n for n in stitched if n["id"] == "T2_2")
    assert child["parent_id"] == "T1_1"


def test_visual_anchor_badges_overlay_preserves_dimensions() -> None:
    _, img = _sample_chart_bytes(200, 200)
    annotated = draw_visual_anchor_badges(
        img,
        [AnchorNode(id="M042", name="عبدالكريم", x=50, y=50)],
        tile_x0=0,
        tile_y0=0,
        tile_scale=2.0,
    )
    assert annotated.size == img.size


def test_fastapi_enhance_tiles_and_crop_loupe_routes() -> None:
    raw, _ = _sample_chart_bytes(240, 320)
    b64 = base64.b64encode(raw).decode("ascii")
    client = TestClient(app)

    r1 = client.post(
        "/v1/vision/chart/enhance-tiles",
        json={"image_base64": b64, "rows": 2, "cols": 2, "overlap_ratio": 0.22},
    )
    assert r1.status_code == 200
    body1 = r1.json()
    assert len(body1["tiles"]) == 4
    assert body1["metrics"]["enhanced_width"] == 480

    r2 = client.post(
        "/v1/vision/chart/crop-loupe",
        json={"image_base64": b64, "x": 120, "y": 160, "width": 100, "height": 80, "scale": 3.0},
    )
    assert r2.status_code == 200
    assert len(r2.json()["jpeg_base64"]) > 200

    svg = render_vector_tree_svg([{"id": "N1", "name": "جاسر", "x": 100, "y": 100}])
    assert "جاسر" in svg
