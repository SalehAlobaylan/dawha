# Plan 040: Dawha Tree-Import MCP & Before/After Vectorized Training-Corpus Infrastructure

**Status:** PROPOSED  
**Created:** 2026-12-24  
**Builds On:** Plan 037 (`037-automated-family-tree-ingestion-pipeline.md`), Plan 039 (`039-agentic-tile-tree-ingestion-and-bundle-import.md`), `services/core-api/internal/sourceprocessing/`, `services/ai-research/app/`  
**Scope:**
1. **(High Priority)** Expose a purpose-built **Dawha Family-Tree Import MCP Server** + companion `SKILL.md` so frontier agent harnesses (Gemini, Claude Code, Codex) can drive Dawha's optical tooling, domain validators, lexicon matching, and review queue directly—combining harness reasoning power with Dawha's provenance ledger.
2. **(Low Priority / Prepare Infra Now)** Establish a lightweight, content-addressed **Before/After Tree Artifact & Vectorized Corpus Infrastructure** so every imported and human-verified tree automatically accumulates clean, leakage-free multimodal and vector training data for future fine-tuning without retroactive cleanup.

---

## 1. Strategic Architecture: Combining Two Full Powers

Plan 039's automated 3-pass worker (`services/ai-research`) is the right **self-serve and scaling fallback** for in-app uploads. However, for maximum accuracy on complex, dense, or rare Arabic family charts—and to eliminate the massive setup friction of importing new trees—rebuilding a frontier agent loop inside Go/Python will always lag behind dedicated agent harnesses.

**The optimal split of responsibilities:**

| Layer | Role | Strengths Unlocked |
| :--- | :--- | :--- |
| **Frontier Agent Harness** *(Gemini / Claude / Codex)* | **Reasoning & Visual Exploration Engine** | Adaptive multi-turn vision, dynamic zooming when calligraphy is blurry, cross-tile memory, self-correction on graph errors, and automatic upgrades every time frontier vision models improve. |
| **Dawha Tree-Import MCP** *(New Thin Control Plane)* | **Eyes, Guardrails & Ledger Bridge** | Deterministic zero-hallucination optical enhancement, coordinate-gridded tiling, 3.5× optical loupe cropping, `structure_validator.go`, Arabic dot-similarity + Dawha lexicon matching, and atomic commit to `source_tree_suggestions` + `tree_drafts`. |
| **Plan 039 Automated Worker** *(Scaling / Fallback)* | **Unattended In-App Ingestion** | Calls the **exact same** optical enhancer, tile stitcher, validator, and `dawha-tree-bundle.v1` commit path—zero duplicated business logic. |
| **Before/After Corpus Infra** *(Passive Data Flywheel)* | **Future Fine-Tuning & Vector Retrieval** | Automatically archives immutable *before* scans/tiles/crops and *after* human-verified graphs/SVGs + vector embeddings so future model training is turn-key. |

---

## 2. Pillar 1 (High Priority): Dawha Family-Tree Import MCP Server

### 2.1 Transport, Auth & Provenance Invariants
- **Endpoint:** Streamable HTTP MCP endpoint at `/api/mcp/tree-import` (plus an optional local `stdio` wrapper script for local desktop harnesses).
- **Auth:** Scoped personal/operator bearer tokens (`dawha_mcp_...`) bound to a real Dawha `actor_id` with `tree_import:stage` scope (logged on every tool call).
- **Hard Provenance Guardrail (Non-Negotiable):**
  - MCP tools **cannot** directly create, merge, or mutate canonical `people` or `relationships`.
  - MCP tools write **only** to staging `tree_import_sessions` and commit into `source_tree_suggestions` (`status = 'suggested'`, `reading_method = 'mcp_agent'`) + `tree_drafts` + `triage_lane`.
  - Every human decision still flows through `DecideSuggestion` (`tree_suggestions.go`), preserving Dawha's append-only evidence ledger.

### 2.2 Surgical 9-Tool MCP Surface

Keep the toolset narrow, composable, and payload-disciplined (never return raw 25+ MB PNGs over MCP; return tuned 250–400 KB JPEGs + on-demand 3.5× loupe crops):

#### A. Eyes — Source Inspection & Optical Tooling
1. **`list_importable_sources(query?, status?, limit?)`**
   - Lists uploaded chart `source_files` with metadata (`source_file_id`, title, page count, preflight `chart_class`, whether an import session or review draft already exists).
2. **`get_source_page_info(source_file_id, page_number)`**
   - Runs structural PDF/image inspection: native raster dimensions, estimated PPI, background grain `std`, preflight `chart_class`, `layout_direction`, and `non_name_zones`.
3. **`prepare_enhanced_tiles(source_file_id, page_number, rows?, cols?, overlap_ratio=0.22)`**
   - Executes Dawha's pure signal-processing enhancer (bilateral denoise + selective LAB CLAHE + 2× Lanczos4 + gentle unsharp mask — **zero generative AI upscaling**), stamps original-pixel `(x, y)` coordinate rulers on all four tile borders, caches artifacts in the Before/After Corpus store, and returns tile metadata (`tile_id`, `row`, `col`, `pixel_bbox`, `web_jpeg_url` / inline thumbnail) + the full downscaled macro overview image.
4. **`crop_loupe(source_file_id, page_number, x, y, width=180, height=120, scale=3.5, show_crosshair=true)`**
   - Dynamically slices a high-DPI 3.5× magnified crop centered on `(x, y)` from the 2× enhanced master image so the harness can inspect any blurry Arabic leaf, dot ambiguity, author credit, or branch junction on demand.

#### B. Memory & Guardrails — Stateful Session Checkpointing & Domain Validation
5. **`start_import_session(source_file_id, page_number, extractor_model, visual_grammar)`**
   - Creates (or resumes) a durable staging session in Postgres (`tree_import_sessions`), recording the trunk/grammar metadata so large 1,000–3,000-node trees can be extracted incrementally without overflowing harness context.
6. **`upsert_import_nodes(session_id, nodes[], tile_id?)`**
   - Idempotently upserts extracted nodes (`id`, `name`, `parent_id`, `node_type`, `major_branch`, `color`, `x`, `y`, `confidence`, `alternatives`, `notes`) into the staging session.
   - Returns current session stats (node count, branch counts, boundary anchor nodes for adjacent tiles).
7. **`validate_import_session(session_id)`**
   - Runs Dawha's real `structure_validator.go` + seam deduplication checks against the staging session:
     - Missing `parent_id` / orphan subtrees
     - Directed ancestry cycles
     - Near-duplicate nodes in tile overlap zones (`arabic_similarity` $\le 0.20$ and distance $< 28\text{ px}$)
     - Duplicate siblings under the same parent
     - Patrilineal mismatches (`X بن Y` attached to `Z`)
     - All `medium` / `low` confidence nodes
   - Returns structured anomalies with exact `(x, y)` coordinates so the harness can immediately call `crop_loupe` to verify and repair them.
8. **`match_dawha_lexicon(names[], tribe_hint?, source_family_id?)`**
   - Checks candidate names against Dawha's `name_lexicon.go`, existing confirmed `people`, and sibling editions (e.g., Jasser 1413 vs. 1432) to flag likely dot-only typos (`ح/ج/خ`, `س/ش`) without overwriting raw visual readings.

#### C. Handoff — Atomic Commit to Dawha Review & Corpus
9. **`commit_import_to_review(session_id, generate_vector_svg=true)`**
   - Runs final validation, exports a frozen `dawha-tree-bundle.v1.json` + canonical `vector_tree.svg` into the Before/After Corpus store, hydrates `source_tree_suggestions` + `tree_drafts` + `triage_lane` (`high` → `quick_confirm`, `medium`/`low` → `manual_review`), and returns the direct Dawha review queue URL.

### 2.3 Companion `dawha-tree-import` Skill (`SKILL.md`)
Ship a concise repository skill (`.agent/skills/dawha-tree-import/SKILL.md`) alongside the MCP server encoding the exact 5-step discipline:
1. Inspect page via `get_source_page_info` and generate enhanced gridded tiles via `prepare_enhanced_tiles`.
2. Read macro trunk + visual grammar first; call `start_import_session`.
3. Walk tiles **bottom-up / outward from the trunk**, checkpointing each tile with `upsert_import_nodes` and attaching across seams to existing anchor IDs.
4. Run `validate_import_session`; for every anomaly or `low`/`medium` cluster, call `crop_loupe` and fix genuine errors (marking genuinely illegible dots honestly as `medium`/`low` — **never hallucinate**).
5. Call `commit_import_to_review` and return the Dawha review URL + audit summary.

---

## 3. Pillar 2 (Low Priority Today, Prepare Infra Now): Before/After Tree Artifact & Vectorized Training-Corpus Infrastructure

Fine-tuning a dedicated Arabic family-tree model (e.g., Qwen2.5-VL / Gemini / Kraken / specialized layout+graph model) is **not** a near-term priority—frontier harnesses + MCP solve today's bottleneck. However, **retrofitting training datasets later is painful** if raw scans, tile coordinates, machine predictions, and human corrections aren't captured in a clean, aligned structure from day one.

Preparing this infrastructure passively right now means every tree imported via MCP or Plan 039 automatically builds a high-value proprietary dataset at near-zero extra engineering cost.

### 3.1 Canonical Before/After Content-Addressed Storage Layout
Stored under `${SOURCE_STORAGE_DIR}/tree-corpus/{chart_sha256}/` (keyed by immutable source-page checksum so duplicates never collide and train/val splits stay leak-free):

```text
tree-corpus/
└── {chart_sha256}/
    ├── manifest.json                     # Chart metadata, chart_class, grammar, license/privacy eligibility, schema version
    ├── before/                           # Immutable visual inputs BEFORE extraction
    │   ├── original_raster.jpg           # Native highest-res extracted page raster (untouched)
    │   ├── enhanced_2x.png               # Pure optical pre-conditioned master (bilateral + LAB CLAHE + 2x Lanczos)
    │   ├── enhanced_web.jpg              # Web/loupe working copy (1x-1.5x tuned JPEG)
    │   └── tiles/
    │       ├── tiles_manifest.json       # Exact pixel_bbox, overlap, scale, and ruler config per tile
    │       └── tile_r{r}_c{c}.jpg        # Coordinate-gridded tiles exactly as seen by the extractor
    ├── after/                            # Structured & vectorized outputs AFTER extraction & human review
    │   ├── machine_bundle.v1.json        # Frozen pre-review output from MCP agent or Plan 039 worker
    │   ├── verified_bundle.v1.json       # Snapshot regenerated after human review (gold ground truth)
    │   ├── vector_tree.svg               # Canonical, clean vectorized SVG rendering of the verified tree
    │   └── crops/
    │       ├── crops_index.jsonl         # One line per node: {occurrence_id, x, y, tight_crop, context_crop, machine_text, verified_text, decision}
    │       ├── {occ_id}_tight.png        # 64px+ Arabic-safe de-rotated tight crop
    │       └── {occ_id}_context.png      # 3.5x parent+siblings context crop (for context-aware OCR/VLM training)
    └── vectors/                          # Pre-computed embeddings & structural vectors (populated async / low-priority)
        ├── chart_style.vec.json          # Visual style & layout embedding (for few-shot retrieval of similar charts)
        ├── graph_structure.vec.json      # Normalized topological + spatial layout vector (branch depth, fan-out, density)
        └── lineage_embeddings.parquet    # Normalized Arabic name/lineage vectors for cross-edition alignment
```

### 3.2 Three Ready-to-Train Dataset Views (Derived Automatically, Zero Manual Labeling)
When Dawha is ready to train or fine-tune models later, an offline exporter (`tools/corpus-export/export_training_sets.py`) emits versioned, `chart_sha256`-grouped splits (80/10/10 by **family/chart**, never splitting tiles of the same chart across train and test) for three distinct tasks:

1. **Task A — Context-Aware Arabic Calligraphy OCR (`ocr_sft.jsonl`)**
   - **Input:** `{occ_id}_tight.png` + `{occ_id}_context.png` + `parent_name` + `chart_class`
   - **Target:** `verified_text_ar` (from `source_tree_suggestion_decisions`, including hard negatives where `machine_text != verified_text`!)
   - **Target models:** Qwen2.5-VL / Gemini Flash SFT / local Kraken Arabic reader.
2. **Task B — Tile-Joint Localization & Graph Extraction (`tile_graph_sft.jsonl`)**
   - **Input:** `tiles/tile_r{r}_c{c}.jpg` + `known_boundary_anchors` + `visual_grammar`
   - **Target:** Ground-truth JSON of all verified nodes + `(x, y)` + `parent_id` inside that tile.
   - **Target models:** Multimodal VLM fine-tuning for single-pass Arabic tree extraction.
3. **Task C — Scan-to-Vector Tree Reconstruction (`vectorization_pairs.jsonl`)**
   - **Input:** `before/enhanced_web.jpg` + `before/original_raster.jpg`
   - **Target:** `after/verified_bundle.v1.json` + `after/vector_tree.svg`
   - **Target models:** End-to-end visual-to-structured-SVG / layout-generation models.

### 3.3 Vectorization & `pgvector` Indexing (Immediate Product Value + Future Training)
Even before any model training happens, storing lightweight vector representations in Postgres (`pgvector`, already enabled in `0001_extensions.sql` and `0020_graphrag_v1.sql`) delivers immediate utility:
- **Visual Style Retrieval for MCP Harnesses:** When a new chart is uploaded, match its `chart_style_embedding` against already-verified charts in `tree_corpus_records` to auto-supply 1–2 few-shot examples of the exact visual grammar (e.g., *"this chart uses the same serrated-leaf + sphere convention as Al-Jasser 1432"*).
- **Cross-Edition Tree Diffing:** Match `lineage_embeddings` across editions (e.g., Jasser 1413 vs. 1432) to highlight confirming branches, spelling variants, and newly added generations.
- **Canonical Vectorization (`vector_tree.svg`):** Every verified tree gets a deterministic, infinitely scalable SVG vector export stored alongside its scan, enabling clean printing, side-by-side before/after comparison, and consistent downstream visual embeddings.

### 3.4 Privacy, Consent & Leakage Guardrails (Mandatory Before Any Export)
- Every `tree_corpus_records` row carries an explicit `training_eligibility` enum:
  - `eligible_public_archival` (historical/published archival charts)
  - `eligible_consented` (explicit uploader opt-in)
  - `restricted_living_privacy` (contains modern/living leaf generations — default for private family uploads)
  - `excluded` (never exported)
- Exporter enforces **living-person leaf filtering** and **chart-level split isolation** (`GROUP BY chart_sha256, family_root_id`) so no family chart leaks across training and evaluation splits.

---

## 4. Database Schema Additions (`db/migrations/0088_mcp_tree_import_sessions_and_corpus.sql`)

```sql
-- 1. Durable staging sessions for MCP harnesses and Plan 039 workers
CREATE TABLE IF NOT EXISTS tree_import_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id uuid NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  source_file_id uuid NOT NULL REFERENCES source_files(id) ON DELETE CASCADE,
  page_number integer NOT NULL CHECK (page_number > 0),
  actor_id uuid NOT NULL,
  extractor_kind text NOT NULL CHECK (extractor_kind IN ('mcp_agent', 'tile_joint_worker', 'external_bundle')),
  extractor_model text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'validated', 'committed', 'abandoned')),
  visual_grammar jsonb NOT NULL DEFAULT '{}'::jsonb,
  nodes_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  last_validation jsonb NOT NULL DEFAULT '{}'::jsonb,
  committed_run_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Before/After Tree Corpus registry for vectorization & future fine-tuning
CREATE TABLE IF NOT EXISTS tree_corpus_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chart_sha256 text NOT NULL UNIQUE,
  source_id uuid REFERENCES sources(id) ON DELETE SET NULL,
  source_file_id uuid REFERENCES source_files(id) ON DELETE SET NULL,
  page_number integer NOT NULL DEFAULT 1,
  chart_class text NOT NULL DEFAULT '',
  storage_prefix text NOT NULL,               -- relative to SOURCE_STORAGE_DIR/tree-corpus/
  training_eligibility text NOT NULL DEFAULT 'restricted_living_privacy'
    CHECK (training_eligibility IN ('eligible_public_archival', 'eligible_consented', 'restricted_living_privacy', 'excluded')),
  node_count integer NOT NULL DEFAULT 0,
  verified_node_count integer NOT NULL DEFAULT 0,
  correction_count integer NOT NULL DEFAULT 0,
  has_vector_svg boolean NOT NULL DEFAULT false,
  has_embeddings boolean NOT NULL DEFAULT false,
  corpus_version text NOT NULL DEFAULT 'v1',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
```

*(Optional vector column table `tree_corpus_vectors` can be added in Phase 3 once the embedding model dimension is locked, avoiding premature schema churn.)*

---

## 5. Phased Implementation Roadmap (Zero-Overlap Handoff with Plan 039)

> **Prerequisite:** Execute **Plan 039 Phase 1** first (`db/migrations/0088_mcp_tree_import_sessions_and_corpus.sql`, `optical_enhance.py`, `bundle_import.go`, and the `before/` + `after/` corpus archive hook). Plan 040 builds directly on those shared primitives without duplicating them.

| Phase | Priority | Deliverables | Exit Gate |
| :--- | :--- | :--- | :--- |
| **Phase 1: Dawha Tree-Import MCP Server + `SKILL.md`** | **High** | `/api/mcp/tree-import` (the 9 surgical tools above backed by Plan 039 Phase 1 primitives) with scoped bearer token auth + audit logging; `.agent/skills/dawha-tree-import/SKILL.md`; end-to-end test driving a brand-new chart from raw PDF → MCP tiles → `crop_loupe` → `validate_import_session` → `commit_import_to_review`. | Any MCP-capable harness (Gemini, Claude Code, Codex) can onboard a new Arabic family tree end-to-end with zero manual DB/script setup. |
| **Phase 2: Verified Snapshot Hook + Vectorization & Corpus Exporter** | **Low (Prep Now, Scale Later)** | Hook on review completion to write `after/verified_bundle.v1.json` + `crops/{occ_id}_{tight,context}.png` + `crops_index.jsonl`; async embedding job (`chart_style`, `lineage_embeddings`) in `pgvector`; `tools/corpus-export/export_training_sets.py` with `training_eligibility` & chart-level split isolation. | 1-command export produces validated, leak-free `ocr_sft.jsonl`, `tile_graph_sft.jsonl`, and `vectorization_pairs.jsonl` whenever Dawha is ready to fine-tune. |
