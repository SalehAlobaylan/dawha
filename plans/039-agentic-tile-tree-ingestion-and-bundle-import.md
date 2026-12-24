# Plan 039: Shared Tree-Ingestion Primitives, Bundle Importer & Automated Tile-Joint Fallback

**Status:** READY FOR IMPLEMENTATION  
**Created:** 2026-12-24  
**Updated:** 2026-12-24 (Aligned with Plan 040 MCP + Before/After Corpus Architecture)  
**Builds On:** Plan 037 (`037-automated-family-tree-ingestion-pipeline.md`), `services/core-api/internal/sourceprocessing/`, `services/ai-research/app/`  
**Paired With:** Plan 040 (`040-dawha-tree-import-mcp-and-training-corpus-infra.md`)  

---

## 1. Strategic Role & Boundary with Plan 040

Dawha uses a **two-engine, one-foundation** architecture for importing family trees:

- **Primary High-Accuracy Engine (Plan 040 — Dawha Tree-Import MCP + Frontier Harnesses):** Frontier agent harnesses (Gemini, Claude Code, Codex) drive Dawha's optical tools, validators, and staging sessions interactively over MCP for complex, dense, or rare Arabic charts.
- **Unattended / Self-Serve Scaling Fallback (This Plan — Plan 039):** An automated 3-pass stateful Tile-Joint worker inside `services/ai-research` + `services/core-api` for one-click in-app uploads without an external harness.

**Plan 039 owns the shared foundation that BOTH engines call**, ensuring zero duplicated business logic:
1. Deterministic optical pre-conditioning & coordinate-gridded tiling (`optical_enhance.py`).
2. Canonical `dawha-tree-bundle.v1.json` contract + `core-api` bundle importer (`bundle_import.go`).
3. Passive **Before/After Corpus** archiving (`tree-corpus/{chart_sha256}/before/` & `after/` + `vector_tree.svg`) so every imported tree is automatically structured for Plan 040's future vectorization & fine-tuning flywheel.
4. The automated 3-pass stateful Tile-Joint worker (for unattended scaling/fallback) and the web UI's synchronized **3.5× Optical Loupe**.

---

## 2. Why Plan 037 Alone Cannot Reach Frontier Accuracy

Live evaluation on dense pictorial/calligraphic charts (e.g., *Al-Jasser 1432* — 816 nodes, embossed canvas grain `std=38.41`) exposed five root causes in the current Plan 037 stack:

1. **CV localization fails before vision runs:** `carrier_localiser.go` and `line_detector.go` drop leaves on embossed textures and uniform canopies before `arabic_safe.go` ever upscales crops.
2. **Isolated contact sheets strip genealogical context:** `contact_sheet.go` packs 18 isolated crops per sheet and forbids context use; on 15–22px painted calligraphy, Arabic dots (`ب/ت/ث/ن/ي`, `ج/ح/خ`, `س/ش`) are physically ambiguous without branch flow and sibling context.
3. **Reasoning is disabled (`gemini.py:77`):** `GeminiFlashVision` hardcodes `gemini-2.5-flash` with `"thinkingConfig": {"thinkingBudget": 0}`, forcing greedy decoding on degraded script.
4. **Stateless passes break at seams and never self-correct:** Separate reading (`read-sheet`) and edge (`connect-branch`) calls create orphans and never re-zoom into ambiguous clusters.
5. **No decoupled import contract:** Every new tree must run the full multi-stage async pipeline just to reach `tree_drafts` and the review queue.

---

## 3. Shared Foundation Contracts (Used by Plan 039 & Plan 040)

### 3.1 `dawha-tree-bundle.v1.json` (Universal Handoff Schema)
Every extractor (Plan 040 MCP harness, Plan 039 automated worker, or offline script) emits this exact JSON schema:

```json
{
  "schema_version": "dawha-tree-bundle.v1",
  "source": {
    "title_ar": "شجرة أسرة الجاسر",
    "hijri_date": "ربيع الآخر 1432هـ",
    "author_ar": "عبدالعزيز بن جاسر بن عبدالكريم بن حمد بن إبراهيم الجاسر",
    "page_number": 1,
    "image_width_px": 1708,
    "image_height_px": 2592,
    "extractor": "mcp_agent | tile_joint_worker | external_bundle",
    "model": "gemini-2.5-pro"
  },
  "visual_grammar": {
    "layout_direction": "bottom_to_top",
    "node_types": ["trunk", "father", "leaf"],
    "non_name_zones": []
  },
  "nodes": [
    {
      "id": "N012",
      "name": "جاسر",
      "parent_id": "N011",
      "node_type": "trunk",
      "major_branch": "الجذع",
      "color": "brown",
      "x": 840,
      "y": 1740,
      "region": { "x": 0.47, "y": 0.66, "width": 0.04, "height": 0.02 },
      "confidence": "high",
      "confidence_score": 0.98,
      "alternatives": [],
      "notes": ""
    }
  ]
}
```

### 3.2 Hard Dawha Provenance Invariants (`tree_suggestions.go`)
- Importing a bundle **never** creates or mutates canonical `people` directly.
- Every node maps to a `source_tree_suggestions` row (`status = 'suggested'`, immutable `suggested_text_ar`, normalized `region`, `reading_method` in `{'mcp_agent', 'tile_joint_worker', 'external_bundle'}`).
- Parent-child edges hydrate a linked `tree_drafts` record using the exact `occurrence_id`s.
- Triage lane assignment:
  - `confidence == "high"` + 0 `structure_validator.go` flags → `quick_confirm` (or `auto_verified` only after `tools/ocr-eval` passes the $\ge 0.98$ held-out gate).
  - `confidence == "medium"` or seam/patrilineal flag → `manual_review`.
  - `confidence == "low"` or orphan/cycle → `manual_review` (critical priority).

### 3.3 Passive Before/After Corpus Hook (Aligns with Plan 040)
Whenever `optical_enhance.py` or `bundle_import.go` runs, it writes immutable artifacts under `${SOURCE_STORAGE_DIR}/tree-corpus/{chart_sha256}/`:
- `before/`: `original_raster.jpg`, `enhanced_2x.png`, `enhanced_web.jpg`, `tiles/tile_r{r}_c{c}.jpg`, `tiles/tiles_manifest.json`.
- `after/`: `machine_bundle.v1.json`, `vector_tree.svg` (deterministic SVG built from verified coordinates & parent edges).
- Registers/updates a `tree_corpus_records` row (migration `0088`, shared with Plan 040) defaulting to `training_eligibility = 'restricted_living_privacy'`.

---

## 4. Technical Specification: Shared Primitives & 3-Pass Fallback Worker

### 4.1 Stage 0 — Optical Pre-Conditioner (`services/ai-research/app/optical_enhance.py`)
Pure signal processing only (zero generative upscaling):
1. Extract native highest-res raster from PDF (avoid downsampling embedded JPEGs).
2. Measure background grain `std` on low-gradient patches; if `std > 20`, apply bilateral denoise (`d=5, sigmaColor=28, sigmaSpace=28`).
3. Selective LAB `L`-channel CLAHE (`clipLimit=2.2`, `tileGridSize=(8,8)`), blended 55% enhanced / 45% denoised.
4. Upscale 2× with `cv2.INTER_LANCZOS4` + mild unsharp mask (`sigma=1.6`, `1.55 / -0.55`).
5. Expose reusable Python functions + FastAPI routes (consumed by both Plan 039 worker and Plan 040 MCP):
   - `POST /v1/vision/chart/enhance-tiles` → produces `before/` artifacts + coordinate-gridded overlapping tiles (`overlap=0.22`, stamped original-pixel `(x, y)` ruler ticks).
   - `POST /v1/vision/chart/crop-loupe` → returns a 3.5× magnified JPEG crop centered on `(x, y)` with optional crosshair.

### 4.2 Configurable Reasoning in `vision_providers/gemini.py`
- Remove the hardcoded `"thinkingBudget": 0` lock for tile-joint calls.
- Add an explicit `thinking_budget: int = 0` parameter on `GeminiFlashVision._generate()` (default `0` preserves backwards compatibility for legacy `read_sheet` calls; tile-joint routes pass `model="gemini-2.5-pro"` and `thinking_budget=4096..8192`).

### 4.3 Automated 3-Pass Stateful Tile-Joint Worker (Scaling / Unattended Fallback)
For `painted_pictorial`, `drawn_leaf`, and `calligraphic_branch` charts routed by `chart_preflight.py`:

1. **Pass 1 — Macro Skeleton (`POST /v1/vision/chart/macro-skeleton`, 1 call):**
   - Full downscaled enhanced image (max `2048px`) with coordinate grid → returns `layout_direction`, `canopy_bbox`, `trunk_nodes`, `major_branches`, and `visual_grammar`.
2. **Pass 2 — Wavefront BFS Tile Walk (`POST /v1/vision/chart/extract-tile`, ~10–16 calls):**
   - Walk tiles outward from the trunk (bottom-to-top for rooted trees, top-to-bottom for inverted trees).
   - **Visual Anchor Badge Injection:** Before calling the VLM on tile `T`, draw compact high-contrast `[ID]` anchor badges onto a working copy of `T` for every already-extracted node in the 22% overlap band, AND pass `known_anchors: [{id, name, x, y, node_type}]` in JSON.
   - Extract `{name, parent_id, x, y, node_type, confidence, alternatives}` jointly per tile.
3. **Deterministic Seam Stitching & Validation (`tile_stitcher.py` + `structure_validator.go`):**
   - Merge overlap duplicates when `arabic_similarity` $\le 0.20$ and Euclidean distance $< 28\text{ px}$ (preferring the detection closer to its tile center).
   - Run `structure_validator.go` for orphans, cycles, duplicate siblings, patrilineal mismatches, and `medium`/`low` confidence nodes.
4. **Pass 3 — Targeted 3×–4× Context Re-Zoom (`POST /v1/vision/chart/verify-cluster`, ~2–5 calls):**
   - Cluster flagged nodes within `120px`, slice 3×–4× context crops showing **the node + immediate parent + siblings**, and run a focused verification pass (optional Tier-2 `openai_provider.py` second opinion on remaining `low` items).
5. **Emit & Commit:** Package into `dawha-tree-bundle.v1.json`, write `vector_tree.svg` + `tree-corpus/{sha256}/`, and call `bundle_import.go`.

---

## 5. Harness-Ready Implementation Checklist & Verification Gates

Designed so a coding harness can execute each phase independently with clear file targets and automated tests:

### Phase 1 — Shared Foundation & Universal Bundle Importer *(Prerequisite for Plan 040 MCP)*
- [ ] **DB Migration:** Create `db/migrations/0088_mcp_tree_import_sessions_and_corpus.sql` (`tree_import_sessions` + `tree_corpus_records`, shared with Plan 040).
- [ ] **Optical Enhancer:** Implement `services/ai-research/app/optical_enhance.py` + unit tests `services/ai-research/tests/test_optical_enhance.py` + endpoints `/v1/vision/chart/enhance-tiles` and `/v1/vision/chart/crop-loupe`.
- [ ] **Bundle Importer & Vector SVG Writer:** Implement `services/core-api/internal/sourceprocessing/bundle_import.go` + `bundle_import_test.go`:
  - `POST /v1/sources/{sourceID}/files/{fileID}/import-tree-bundle`
  - CLI target `make import-tree-bundle FILE=... BUNDLE=...`
  - Validates via `structure_validator.go`, writes `source_tree_suggestions` + `tree_drafts` + `triage_lane`, and persists `tree-corpus/{chart_sha256}/after/machine_bundle.v1.json` + `vector_tree.svg`.
- **Phase 1 Verification Gate:**
  - `go test ./internal/sourceprocessing -run TestBundleImport` passes.
  - `pytest services/ai-research/tests/test_optical_enhance.py` passes.
  - Smoke test imports Al-Jasser 1432 (`816` nodes) into local Postgres in `< 5s` with `0` validator errors and `55` items routed to `manual_review`.

### Phase 2 — Automated 3-Pass Stateful Tile-Joint Fallback (`services/ai-research`)
- [ ] **Thinking Config:** Update `services/ai-research/app/vision_providers/gemini.py` to support configurable `model` and `thinking_budget` without breaking existing `read_sheet` tests.
- [ ] **3-Pass Extractor & Stitcher:** Implement `services/ai-research/app/tile_extractor.py`, `tile_stitcher.py`, and endpoints `/v1/vision/chart/macro-skeleton`, `/v1/vision/chart/extract-tile`, `/v1/vision/chart/verify-cluster`.
- [ ] **Worker Routing:** Wire `chart_preflight.py` classes (`painted_pictorial`, `drawn_leaf`, `calligraphic_branch`) in `name_reading_worker.go` behind a feature flag (`DAWHA_TILE_JOINT_ENABLED=true`) to call the 3-pass fallback and commit via `bundle_import.go`.
- **Phase 2 Verification Gate:**
  - `pytest services/ai-research/tests/` passes.
  - Benchmark in `tools/ocr-eval` on Al-Jasser 1432, Al-Balihi, and Al-Faraj achieves $\ge 90\%$ node recall, $\ge 92\%$ parent-edge accuracy, and $\le 25$ VLM calls per chart.

### Phase 3 — Synchronized 3.5× Optical Loupe in Web Review UI (`apps/web`)
- [ ] Add a docked **3.5× Optical Loupe** component reading `enhanced_web.jpg` centered on each suggestion's `(x, y)` with crosshair + lineage breadcrumb + keyboard triage (`Enter` accept, `E` edit, `Space` defer).
- [ ] Add color-coded `(x, y)` pin overlay (`green` / `amber` / `red`) on the chart canvas.
- **Phase 3 Verification Gate:**
  - Playwright E2E verifies clicking a `manual_review` item pans the pin-map, updates the 3.5× loupe, and records an append-only `DecideSuggestion` event.
