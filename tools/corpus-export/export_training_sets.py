#!/usr/bin/env python3
"""Export leakage-free training datasets from Dawha's Before/After Tree Corpus.

Plan 040 Pillar 2 (Low-priority infra prepared now for future fine-tuning).
Reads `${SOURCE_STORAGE_DIR}/tree-corpus/{chart_sha256}/` and emits deterministic
chart-level splits (80/10/10 by chart_sha256 so tiles of the same chart never
leak across train/val/test) for:
  1. ocr_sft.jsonl           (tight + context crop -> verified Arabic text)
  2. tile_graph_sft.jsonl    (gridded tile -> nodes + parent edges + (x, y))
  3. vectorization_pairs.jsonl (enhanced scan -> verified bundle + SVG)

Strictly skips any chart whose `training_eligibility` is not in
`{"eligible_public_archival", "eligible_consented"}`.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from typing import Any

ELIGIBLE_MODES = {"eligible_public_archival", "eligible_consented"}


def assign_split(chart_sha256: str) -> str:
    bucket = int(hashlib.sha256(chart_sha256.encode("utf-8")).hexdigest()[:8], 16) % 100
    if bucket < 80:
        return "train"
    if bucket < 90:
        return "val"
    return "test"


def export_corpus(corpus_root: Path, out_dir: Path) -> dict[str, int]:
    out_dir.mkdir(parents=True, exist_ok=True)
    counts = {"charts_exported": 0, "charts_skipped": 0, "ocr_rows": 0, "tile_rows": 0, "vec_rows": 0}

    writers: dict[str, dict[str, Any]] = {}
    for task in ("ocr_sft", "tile_graph_sft", "vectorization_pairs"):
        writers[task] = {
            split: (out_dir / f"{task}.{split}.jsonl").open("w", encoding="utf-8")
            for split in ("train", "val", "test")
        }

    try:
        for chart_dir in sorted(p for p in corpus_root.iterdir() if p.is_dir()):
            manifest_path = chart_dir / "manifest.json"
            if not manifest_path.exists():
                counts["charts_skipped"] += 1
                continue
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            if manifest.get("training_eligibility") not in ELIGIBLE_MODES:
                counts["charts_skipped"] += 1
                continue

            sha = str(manifest.get("chart_sha256") or chart_dir.name)
            split = assign_split(sha)
            after_dir = chart_dir / "after"
            before_dir = chart_dir / "before"
            verified_path = after_dir / "verified_bundle.v1.json"
            if not verified_path.exists():
                counts["charts_skipped"] += 1
                continue

            verified = json.loads(verified_path.read_text(encoding="utf-8"))
            counts["charts_exported"] += 1

            # Task C: scan-to-vector pair
            svg_path = after_dir / "vector_tree.svg"
            if svg_path.exists() and (before_dir / "enhanced_web.jpg").exists():
                writers["vectorization_pairs"][split].write(
                    json.dumps(
                        {
                            "chart_sha256": sha,
                            "before_image": str(before_dir / "enhanced_web.jpg"),
                            "after_bundle": str(verified_path),
                            "after_svg": str(svg_path),
                            "node_count": len(verified.get("nodes", [])),
                        },
                        ensure_ascii=False,
                    )
                    + "\n"
                )
                counts["vec_rows"] += 1

            # Task B: tile-joint graph records
            tiles_manifest = before_dir / "tiles" / "tiles_manifest.json"
            if tiles_manifest.exists():
                tm = json.loads(tiles_manifest.read_text(encoding="utf-8"))
                all_nodes = verified.get("nodes", [])
                for tile in tm.get("tiles", []):
                    x0, y0, x1, y1 = tile["x0"], tile["y0"], tile["x1"], tile["y1"]
                    in_tile = [
                        n
                        for n in all_nodes
                        if x0 <= float(n.get("x", -1)) <= x1 and y0 <= float(n.get("y", -1)) <= y1
                    ]
                    writers["tile_graph_sft"][split].write(
                        json.dumps(
                            {
                                "chart_sha256": sha,
                                "tile_id": tile["tile_id"],
                                "tile_image": str(before_dir / "tiles" / f"{tile['tile_id']}.jpg"),
                                "nodes": in_tile,
                            },
                            ensure_ascii=False,
                        )
                        + "\n"
                    )
                    counts["tile_rows"] += 1

            # Task A: verified crop records
            crops_index = after_dir / "crops" / "crops_index.jsonl"
            if crops_index.exists():
                for line in crops_index.read_text(encoding="utf-8").splitlines():
                    if not line.strip():
                        continue
                    rec = json.loads(line)
                    rec["chart_sha256"] = sha
                    writers["ocr_sft"][split].write(json.dumps(rec, ensure_ascii=False) + "\n")
                    counts["ocr_rows"] += 1
    finally:
        for task_map in writers.values():
            for fh in task_map.values():
                fh.close()

    return counts


def main() -> None:
    parser = argparse.ArgumentParser(description="Export Dawha Before/After Tree Corpus datasets")
    parser.add_argument("--corpus-root", type=Path, required=True)
    parser.add_argument("--out-dir", type=Path, required=True)
    args = parser.parse_args()
    summary = export_corpus(args.corpus_root, args.out_dir)
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
