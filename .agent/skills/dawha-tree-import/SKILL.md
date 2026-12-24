---
name: dawha-tree-import
description: Extract, validate, and stage scanned Arabic family-tree charts into Dawha via the Dawha Tree-Import MCP server (/api/mcp/tree-import) with zero hallucination and full provenance.
---

# Dawha Tree-Import Operating Protocol

Use this skill whenever onboarding a new scanned PDF or image family tree into Dawha via `/api/mcp/tree-import`.

## Hard Guardrails
- **Zero generative upscaling:** Never pass scans through AI super-resolution that can hallucinate Arabic dots (`ب/ت/ث/ن/ي`, `ج/ح/خ`, `س/ش`). Always use `prepare_enhanced_tiles` and `crop_loupe`.
- **Zero silent mutation:** MCP commits strictly to `source_tree_suggestions` (`status = 'suggested'`) + `tree_drafts` + `triage_lane`. Never bypass human review.
- **Honest confidence:** Mark any genuinely degraded or dot-ambiguous name as `medium` or `low` with candidate `alternatives` so it routes to `manual_review`.

## 5-Step Workflow
1. **Inspect & Enhance:** Call `get_source_page_info` then `prepare_enhanced_tiles(source_file_id, page_number, rows=4, cols=3, overlap_ratio=0.22)`.
2. **Macro Trunk & Grammar:** Inspect the macro overview first to identify the trunk chain, major branches, visual grammar (e.g., circles = fathers, leaves = terminal sons), and non-name zones. Call `start_import_session`.
3. **Wavefront Bottom-Up Tile Walk:** Process tiles outward from the trunk (never blindly in parallel). Checkpoint every tile with `upsert_import_nodes`, attaching children across tile seams to existing anchor `parent_id`s.
4. **Closed-Loop Validation & 3.5× Loupe Repair:** Call `validate_import_session`. For every orphan, cycle, patrilineal mismatch, or `medium`/`low` cluster, call `crop_loupe(x, y, scale=3.5)` to inspect the original calligraphy closely, cross-check with `match_dawha_lexicon`, and upsert verified corrections.
5. **Commit to Review:** Call `commit_import_to_review(session_id, generate_vector_svg=true)` and return the Dawha review queue URL + audit summary (total nodes, `quick_confirm` vs `manual_review` count).
