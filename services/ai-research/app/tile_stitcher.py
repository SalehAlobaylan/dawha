"""Deterministic seam stitcher, graph validator, and canonical SVG vector writer.

Plan 039 (Stage 3/4) & Plan 040 (Before/After Corpus).
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any
from xml.sax.saxutils import escape

from app.arabic_similarity import similarity


def stitch_tile_nodes(
    tile_nodes: list[dict[str, Any]],
    *,
    max_distance_px: float = 28.0,
    min_name_similarity: float = 0.80,
) -> tuple[list[dict[str, Any]], dict[str, str]]:
    """Deduplicate overlapping tile detections and remap child parent_ids cleanly.

    Returns (stitched_nodes, id_remap).
    """
    kept: list[dict[str, Any]] = []
    id_remap: dict[str, str] = {}

    for node in tile_nodes:
        nid = str(node["id"])
        name = str(node.get("name", "")).strip()
        nx = float(node.get("x", 0))
        ny = float(node.get("y", 0))

        matched_id: str | None = None
        for existing in kept:
            if existing["id"] == nid:
                matched_id = existing["id"]
                break
            dist = math.hypot(nx - float(existing.get("x", 0)), ny - float(existing.get("y", 0)))
            if dist <= max_distance_px:
                sim = similarity(name, str(existing.get("name", "")))
                if sim >= min_name_similarity:
                    matched_id = existing["id"]
                    break

        if matched_id is not None:
            id_remap[nid] = matched_id
            continue

        copy_node = dict(node)
        copy_node["id"] = nid
        kept.append(copy_node)
        id_remap[nid] = nid

    # Remap parent references to canonical kept IDs
    for node in kept:
        pid = node.get("parent_id")
        if pid and str(pid) in id_remap:
            remapped = id_remap[str(pid)]
            if remapped != node["id"]:
                node["parent_id"] = remapped

    return kept, id_remap


def render_vector_tree_svg(
    nodes: list[dict[str, Any]],
    *,
    width: int = 1708,
    height: int = 2592,
    title_ar: str = "شجرة العائلة — خريطة متجهة",
) -> str:
    """Render a deterministic, infinitely scalable vector SVG from verified nodes."""
    by_id = {str(n["id"]): n for n in nodes}
    edges_svg: list[str] = []
    nodes_svg: list[str] = []

    for n in nodes:
        pid = n.get("parent_id")
        if pid and str(pid) in by_id:
            p = by_id[str(pid)]
            stroke_w = "4" if n.get("node_type") == "trunk" else "1.3"
            edges_svg.append(
                f'<line x1="{p.get("x", 0)}" y1="{p.get("y", 0)}" '
                f'x2="{n.get("x", 0)}" y2="{n.get("y", 0)}" '
                f'stroke="#74a88e" stroke-width="{stroke_w}" opacity="0.7"/>'
            )

    for n in nodes:
        ntype = n.get("node_type", "leaf")
        conf = n.get("confidence", "high")
        if ntype == "trunk":
            fill, r, fsize = "#6b4423", 18, 12
        elif conf == "low":
            fill, r, fsize = "#b91c1c", 10, 9
        elif conf == "medium":
            fill, r, fsize = "#b45309", 10, 9
        else:
            fill, r, fsize = "#1b4332", (12 if ntype == "father" else 8), 9
        x = n.get("x", 0)
        y = n.get("y", 0)
        label = escape(str(n.get("name", "")))
        nodes_svg.append(
            f'<g data-id="{escape(str(n["id"]))}">'
            f'<circle cx="{x}" cy="{y}" r="{r}" fill="{fill}" stroke="#ffffff" stroke-width="1.5"/>'
            f'<text x="{x}" y="{float(y) + 3}" text-anchor="middle" '
            f'font-family="Arial, Tahoma, sans-serif" font-size="{fsize}" fill="#ffffff">'
            f"{label}</text></g>"
        )

    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" '
        f'width="{width}" height="{height}" direction="rtl">\n'
        '<rect width="100%" height="100%" fill="#f6f4ee"/>\n'
        f'<text x="{width // 2}" y="70" text-anchor="middle" '
        'font-family="Arial, Tahoma, sans-serif" font-size="34" font-weight="bold" fill="#1b4332">'
        f"{escape(title_ar)}</text>\n"
        + "\n".join(edges_svg)
        + "\n"
        + "\n".join(nodes_svg)
        + "\n</svg>\n"
    )


def write_after_corpus(
    corpus_root: Path,
    bundle: dict[str, Any],
    *,
    verified: bool = False,
) -> Path:
    """Persist after/ machine or verified bundle + canonical vector_tree.svg."""
    after_dir = corpus_root / "after"
    after_dir.mkdir(parents=True, exist_ok=True)
    fname = "verified_bundle.v1.json" if verified else "machine_bundle.v1.json"
    bundle_path = after_dir / fname
    bundle_path.write_text(json.dumps(bundle, ensure_ascii=False, indent=2), encoding="utf-8")

    src = bundle.get("source", {})
    svg = render_vector_tree_svg(
        bundle.get("nodes", []),
        width=int(src.get("image_width_px", 1708)),
        height=int(src.get("image_height_px", 2592)),
        title_ar=str(src.get("title_ar", "شجرة العائلة")),
    )
    (after_dir / "vector_tree.svg").write_text(svg, encoding="utf-8")
    return bundle_path
