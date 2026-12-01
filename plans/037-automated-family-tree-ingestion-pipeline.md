# Plan 037: Automated High-Accuracy Family-Tree Ingestion Pipeline

**Status:** DONE — implemented 2026-11-26 (see §6 Implementation Notes)  
**Created:** 2026-11-26  
**Scope:** End-to-end upgrade of family-tree chart ingestion across `services/ai-research`, `services/core-api/internal/sourceprocessing`, `apps/web`, and `tools/ocr-eval`.

---

## 1. Objective & Problem Statement

Dawha's goal is **automated, high-accuracy family-tree ingestion** that preserves strict source-backed evidence while reducing manual review effort by **70%+**.

Current measurements across real Arabic family charts (Jasser 1413/1432, Al-Balihi, Al-Faraj, Al-Suqran, Al-Muqbil, Al-Sabah, Al-Alsheikh, Al-Ajlan, Al-Hayyan, Al-Sharmi) exposed five compounding bottlenecks:

1. **Heuristic localisation fails across chart classes:** Fixed color/ink thresholds in `carrier_localiser.go` collapse on uniform-color canopies (Al-Balihi), miss rotated calligraphy along branches (Al-Faraj, Al-Suqran), and pull prose panels/legends/Quranic verses into the name queue.
2. **Single-provider & font-mismatched reading:** Tesseract `ara` fails on decorative Arabic display calligraphy; DeepSeek V4.1 Flash misreads stylized calligraphic letterforms (`أحمد` → `معصرة`/`حماة`) and fails whole-tile localization (`39` detections out of `500+`).
3. **Destructive geometry & missing structure recovery:** `line_detector.go` discards ~89% of segments on photographic trees (biased top-left by `MaxLineCandidates = 1000`), and raising DPI makes geometry loss worse. Relationships are currently 100% manual.
4. **Crop & orientation blindness:** No de-rotation for angled branch text, and nearest-neighbor scaling (`scaleCarrierImage`) degrades Arabic dots (نقاط), where one lost dot alters a name.
5. **High API cost & flat manual review:** Reading 3,014 crops × 3 views synchronously causes timeouts and thousands of calls, while reviewers face a flat queue without confidence-tiered triage.

---

## 2. Target Pipeline Architecture

```mermaid
flowchart TD
    A[Upload PDF / Image] --> B[Stage 1: Pre-Flight Classifier & Resolution Gate]
    B -->|Low Res < 18px| W[Warn User: Request Better Original]
    B --> C[Zone Masking: Exclude Prose / Legends / Seals]
    C --> D{Stage 2: Hybrid Localiser}
    D -->|PDF Vectors| D1[Native Vector Box & Path Extractor]
    D -->|Pictorial / Calligraphic / Scan| D2[OBB Rotated Text Detector + Rotated IoU NMS]
    D1 --> E[Arabic-Safe Preprocessing: De-rotate + Lanczos Upscale]
    D2 --> E
    E --> F[Stage 3: Tier-1 Contact-Sheet Batch Reader - Gemini 2.5 Flash]
    F -->|Low Confidence / Unreadable / Out-of-Lexicon / 5% Audit| G[Tier-2 Escalation - GPT-4o / Azure Read]
    F --> H[Stage 4: Structure & Edge Recovery]
    G --> H
    H -->|Boxed / Vector| H1[Deterministic Vector / Skeleton Graph Tracer]
    H -->|Pictorial / Leaf| H2[Numbered-Badge Branch Prompting]
    H1 --> I[Structural Sanity Validator + Patrilineal Check]
    H2 --> I
    I --> J[Stage 5: Genealogy-Aware Re-Ranker & 3-Lane Triage]
    J --> K1[Lane 1: High-Confidence Auto-Verified]
    J --> K2[Lane 2: 1-Click Rapid Confirm]
    J --> K3[Lane 3: Exception / Manual Review]
```

---

## 3. Detailed Technical Specifications

### Stage 1: Pre-Flight Intake, Chart-Class Router & Zone Masking
* **Go Structural Probe (`services/core-api/internal/sourceprocessing/`):**
  * Inspect PDF fonts, vector paths, embedded raster dimensions, and native PPI before rendering.
  * Compute estimated median text height; if `< 18 px`, surface an immediate Arabic warning recommending a higher-resolution original (non-blocking, still reviewable).
* **Python Pre-Flight Endpoint (`POST /v1/vision/chart/preflight`):**
  * Runs once per page on a 1,024px thumbnail.
  * Returns strict JSON:
    * `chart_class`: `vector_boxed | painted_pictorial | drawn_leaf | calligraphic_branch | tabular | mixed_book_page`
    * `layout_direction`: `top_to_bottom | bottom_to_top | radial | left_to_right | mixed`
    * `reading_feasibility`: `high | medium | low_resolution_warning`
    * `non_name_zones`: array of `{kind: prose_panel | title_banner | legend | seal_or_logo | manuscript_facsimile, box}`
    * `estimated_name_count` and `notes_ar`.
* **Zone Exclusion:** Candidates inside `non_name_zones` are retained as searchable page evidence (`zone_kind`) but excluded from the person-name review queue.

### Stage 2: 3-Path Hybrid Localiser
* **Path A — Native PDF Vector Extractor (`vector_boxed` with PDF paths):**
  * Use `PyMuPDF` / `pdfplumber` to extract exact node rectangles and connector polylines directly from PDF vector instructions.
* **Path B — Oriented Bounding Box (OBB) Text Detector (Pictorial / Calligraphic / Scans):**
  * Run a rotated text detector (e.g., PaddleOCR DBNet++ or YOLOv8-OBB) on `1920px` source-resolution tiles with `256px` overlap.
  * Return oriented quads `(cx, cy, w, h, angle_deg)`.
  * Deduplicate across tile seams with **Rotated IoU NMS** (threshold `0.35`) in page-normalized `[0, 1]` space.
  * **Arabic Fragment Merging:** Merge adjacent OBBs if $|\theta_1 - \theta_2| < 12^\circ$, collinear along local baseline, and gap $< 0.6 \times \text{median\_box\_height}$.
* **Path C — Fallback:** Keep `carrier_localiser.go` as zero-GPU fallback and cross-check signal.

### Stage 3: Multi-Provider Vision Reading & Contact-Sheet Batching
* **Arabic-Safe Crop Preprocessing (`carrier_reader.go`):**
  * De-rotate each OBB by $-\theta$ so angled branch calligraphy is horizontal.
  * Replace nearest-neighbor `scaleCarrierImage` with **Catmull-Rom / Lanczos upsampling** (target height `64 px` when `< 48 px`) + light unsharp mask (`radius=1.0, amount=0.4`) to preserve Arabic dots.
  * Pad by `15%` using local median background color; avoid hard binary thresholding.
* **Numbered Contact-Sheet Batching (`POST /v1/vision/chart/read-sheet`):**
  * Pack **16–20 de-rotated crops** into a single `1024×1024` or `1280×1280` PNG grid with crisp borders and Latin ID badges (`[01]`..`[20]`).
  * Cuts API calls and latency by **10–15×** (e.g., 3,014 names → ~190 calls).
* **Pluggable Vision Provider Registry (`services/ai-research/app/vision_providers/`):**
  * `gemini.py` (**Gemini 2.5 Flash** — Tier-1 primary reader; `0.13` CER on KITAB-Bench).
  * `openai.py` (**GPT-4o** — Tier-2 escalation reader; strongest on stylized calligraphy/tilted text).
  * `azure.py` (**Azure Document Intelligence Read** — optional diacritics/printed specialist).
  * `deepseek.py` (existing adapter retained for comparison).
  * `local_kraken.py` / `local_qwen.py` (Phase 4 self-hosted fine-tuned tier).
* **2-Tier Escalation Policy:**
  * **Tier 1:** Run `gemini_flash` on contact sheets for all crops.
  * **Tier 2:** Escalate only crops that are `partial`/`unreadable`, out-of-lexicon, contain non-Arabic artifacts, or fall in a **5% random audit sample** → send as individual tight crops to `gpt4o_vision`.
  * Record cross-model agreement as a true independent confidence signal.

### Stage 4: Automated Structure & Relationship Extraction
* **Engine A — Vector & Box-and-Line Charts:**
  * Snap PDF vector endpoints within `0.5 × median_box_height` to node boxes.
  * For raster scans: mask text OBBs on a separate analysis image, run morphological skeletonization (Zhang-Suen), classify endpoints/junctions/4-way crossings, and trace paths. Remove the top-left-biased `MaxLineCandidates = 1000` cap and filter short strokes (`< 1.2 × median_char_height`) first.
* **Engine B — Pictorial / Painted / Leaf Trees (`POST /v1/vision/chart/connect-branch`):**
  * Partition chart into overlapping branch windows (8–20 localized nodes per window).
  * Overlay high-contrast numbered circle badges (`1`, `2`, `3`...) next to each node.
  * Prompt VLM (`Gemini 2.5 Pro` / `GPT-4o`) to return visible `[parent_badge -> child_badge]` pairs and mark ambiguous attachments `uncertain`.
  * Reconcile across overlapping windows; flag conflicting parent assignments for review.
* **Structural Sanity Validator (Go):**
  * Flag directed ancestry cycles, degree anomalies (`> 2` parents or `> 25` direct children), orphan subtrees, and **patrilineal mismatches** (e.g., child `محمد بن صالح` attached to parent `خالد`).

### Stage 5: Genealogy-Aware Re-Ranking & 3-Lane Triage
* **Arabic Dot-Confusion & Shape-Similarity Scorer:**
  * Weighted edit distance: `0.15` for dot-only swaps (`ب/ت/ث/ن/ي`, `ج/ح/خ`, `د/ذ`, `ر/ز`, `س/ش`, `ص/ض`, `ط/ظ`, `ع/غ`, `ف/ق`, `ه/ة`), `0.25` for calligraphic ligature confusions (`ل/ا`, `و/ر`, `م/ه`, `عبدالله` ↔ `عبد الله`).
  * Ranker combines visual agreement, dot similarity, same-chart confirmed lexicon, and regional Arabian/Gulf personal-name priors—**strictly as a suggestion ranker**, never overwriting immutable raw visual evidence.
* **3-Lane Confidence Triage:**
  * **🟢 Lane 1 (Auto-Verified):** Independent cross-model agreement (or clean vector text) + lexicon match + no structural anomaly → pre-checked for 1-click bulk approval.
  * **🟡 Lane 2 (Quick Confirm):** Minor dot ambiguity or single-model read with strong lexicon match → keyboard-first rapid triage (`Enter` accept, `1–4` pick chip, `Space` defer).
  * **🔴 Lane 3 (Exception / Manual Required):** `unreadable`, model disagreement, broken/crossing connector, cycle, or high-impact root node (ancestor of `> 20` nodes) → mandatory human review with zoomed crop loupe + branch context.

### Stage 6: Standout Product Features
1. **Color-Coded Interactive Canvas Overlay:** Green/Amber/Red boxes directly on the high-res chart with synchronized crop loupe and keyboard-first triage.
2. **Async Resumable Ingestion Jobs (`name_reading_worker.go`):** Stage-by-stage checkpointing (`preflight` → `localise` → `read_tier1` → `read_tier2` → `structure` → `triage`) with live progress and upfront cost/quality preview.
3. **Multi-Rendering Cross-Verification:** Automatically diff two uploaded charts/editions of the same family (e.g., Jasser 1413 vs. 1432) to highlight confirming names, spelling conflicts, and missing branches.
4. **Active-Learning Font Adaptation (Long-Term Moat):** Export verified `(crop_image, true_arabic_text)` pairs from `source_name_decision_evidence` to fine-tune a dedicated local Arabic family-tree VLM / Kraken model.
5. **Living-Person Privacy Guardrails:** Detect recent Hijri dates / leaf generation depth during import to flag living descendants before publication.

---

## 4. Phased Implementation Plan

| Phase | Duration | Deliverables | Exit Gate / Success Metric |
| :--- | :--- | :--- | :--- |
| **Phase 1: Reader & Pre-Flight** | 1–2 weeks | Multi-provider registry (`Gemini 2.5 Flash`, `GPT-4o`) in `services/ai-research`; `preflight` + `read-sheet` endpoints; Catmull-Rom/Lanczos crop preprocessing; resumable stage checkpoints in `name_reading_worker.go`. | $\ge 3\times$ improvement in calligraphic name accuracy on `tools/ocr-eval`; $\ge 10\times$ reduction in API calls per chart; zero timeouts on 3,000-name charts. |
| **Phase 2: Hybrid Localiser & Structure** | 2–4 weeks | Native PDF vector extractor; OBB rotated text detector + Rotated IoU NMS; `connect-branch` numbered-badge edge extractor; skeleton tracer without the 1,000-line top-left cap; structural sanity validator. | Recovers rotated branch names (Al-Faraj/Al-Suqran) & uniform canopies (Al-Balihi); automates 60–80% of edges with $\ge 95\%$ precision on clean charts. |
| **Phase 3: 3-Lane Triage & Standout UX** | 3–4 weeks | Arabic dot-confusion re-ranker; 3-lane confidence triage; color-coded canvas overlay; keyboard-first review (`Enter`/`1–4`/`Space`); cost & quality preview modal. | $\ge 98\%$ precision on Lane 1 auto-verified items (validated on held-out gold set); $\ge 70\%$ reduction in median review time vs. manual baseline. |
| **Phase 4: Moat & Cross-Chart Diff** | Ongoing | Multi-rendering tree diffing; active-learning dataset export from `source_name_decision_evidence`; fine-tuned local Arabic calligraphy reader; living-person privacy detector. | Self-hosted reader matches hosted accuracy on seen calligraphic styles at near-zero marginal API cost. |

---

## 5. Verification & Evaluation Gates

Before enabling **Lane 1 Auto-Verify** in production:
1. Run `tools/ocr-eval` across the adjudicated gold corpus (Jasser 1413/1432, Al-Sabah, Al-Balihi, Al-Faraj, Al-Suqran).
2. Measure per chart class:
   * **Exact full-name accuracy** and **node recall**
   * **Directed, typed edge precision/recall**
   * **Lane 1 precision** (must be $\ge 98\%$ before bulk-approve is enabled)
   * **Cost per 100 reviewed correct names** and **median reviewer time**.
3. Keep all raw visual readings immutable in `source_name_decision_evidence`; no automated step may silently publish or merge canonical people without explicit user confirmation.

---

## 6. Implementation Notes (2026-11-26)

### 6.1 What landed where

| Plan concept | Implementation |
| :--- | :--- |
| Stage 1 pre-flight | `app/chart_preflight.py` + `app/image_features.py` — deterministic classifier on the caller's thumbnail; `POST /v1/vision/chart/preflight` returns the exact §3 contract. Verdicts persist via `source_chart_preflights` (migration 0086). |
| Stage 2 Path A (PDF vectors) | Deferred: the existing Go localiser (+ raised line-detector cap) is the current boxed-chart path; a native `PyMuPDF`-style vector extractor needs a PDF-content parser dependency, tracked as follow-up. |
| Stage 2 Path B (OBB) | `internal/sourceprocessing/obb.go` — OBB space, Sutherland–Hodgman rotated IoU, NMS(0.35), Arabic fragment merging (12°, 0.6× median height). Detection itself rides the existing raster localiser; the hosted VLM OBB route was deliberately not added (imprecise angles). |
| Stage 3 | `app/vision_providers/` registry (gemini/openai/azure/deepseek/local placeholders); `POST /v1/vision/chart/read-sheet`; sheet composition in Go (`contact_sheet.go`, 18 cells, badges `[01]..[20]`); Arabic-safe crops (`arabic_safe.go`: Catmull-Rom, unsharp 1.0/0.4, median pad, de-rotation); `ReadContactSheets` batching; deterministic audit sample; escalation inputs. |
| Stage 4 | `connect-branch` endpoint (badges, visible-lines-only prompt); `structural validator` (cycles/degree/orphans/patrilineal/high-impact) ready to consume automated edges; line detector cap removed (longest-first selection + short-stroke filter) and raised to 20,000. |
| Stage 5 | `arabic_similarity` (Py + Go, mirrored weights); `triage.go` lanes; `triage_apply.go` persists lanes + reasons onto suggestions during the run's triage stage. |
| Stage 6 | Resumable stage machine in `pipeline_state.go` (checkpoints in `pipeline_state`), lane badge + grouping in the web queue (`lib/triage.ts`, `TriageLaneBadge.tsx`), `lane1_precision` in `tools/ocr-eval`. Multi-rendering diff, active-learning export, privacy guard: Phase-4 follow-ups, not in this pass. |

### 6.2 Where the escalation policy runs

The plan's two-tier escalation executes in the GO caller, not inside the Python endpoint: Go composes sheets from the immutable crops, escalates partial/unreadable/off-lexicon/audit cells via the existing `/v1/vision/chart/read` tight-crop contract, and writes the cross-model agreement into the evidence ledger. The Python `read-sheet` endpoint stays a single Tier-1 call — one model call per sheet, no state.

### 6.3 Verification gates still owed before production Lane-1

Per §5: run `tools/ocr-eval` over the adjudicated gold corpus; Lane-1 precision must reach ≥ 0.98 on held-out charts before the web UI enables bulk-approve. The implementation reports the metric; the gate itself is a measurement, not a code change.
