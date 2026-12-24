# Plan 038: Unified Archival Sources Manager (`/sources`)

**Status:** IMPLEMENTED — 2026-12-01 (frontend lint, 209/209 Vitest, and 688 doc-links passing; apply migration `0087` and run `make verify-full` against PostgreSQL + Go 1.25)
**Created:** 2026-12-01  
**Priority:** P1  
**Effort:** L  
**Depends on:** 001, 002, 007, 013, 028 (A2), 034, 037  
**Scope:** End-to-end redesign and consolidation of source management across `db/migrations`, `services/core-api` (`internal/evidence`, `internal/sourceprocessing`, `internal/datahygiene`, `internal/httpapi`), and `apps/web` (`routes/sources.tsx`, `route-tree.tsx`, `AppShell.tsx`, and cross-page links).

---

## 1. Objective & Problem Statement

Dawha's **المصادر (`/sources`)** page is the foundational evidence registry for the entire platform (archival map plates, family-tree charts, classical books, manuscripts, gazetteers, registries, and oral/web records). Today it suffers from six structural defects:

1. **Demo clutter overwhelms real data:** `apps/web/src/routes/sources.tsx` renders a static demo banner, giant editorial hero artwork, hardcoded fake counts (`1,248 مصدراً مفهرساً`, `842`, `211`, `17`, `94%`), and a second fake browse/filter catalogue backed by `data/demo.ts` with inert checkboxes—pushing the user's real saved sources (`<SourceEvidenceWorkspace />`) below the fold with two conflicting search bars.
2. **No real source lifecycle management (CRUD):** `services/core-api/internal/httpapi/router.go` exposes only `GET/POST /api/v1/sources` and `GET /api/v1/sources/{sourceID}`. Users cannot edit bibliographic metadata, change visibility, assign/fix licenses, or safely archive/delete unused sources.
3. **Broken redirect & non-global processing queue (`/jobs` → `/sources?view=processing`):** `SourceProcessingStatus.tsx` forces the user to pick one source from a dropdown, shows its file status, and links back to `/sources?sourceId=...`, duplicating `SourceProcessingPanel.tsx` instead of providing a cross-source processing queue.
4. **Severe boundary overlap with `/tree` and `/import`:** The `/sources` hero primary CTA is `استيراد مشجر` (linking to `/import`, which highlights `أشجاري` in the sidebar), while `SourceProcessingPanel.tsx` embeds four duplicate chart-review modals (`SourceSuggestionReview`, `SourceTreeDraftDialog`, `SourceChartAnalysisDialog`, `NameReadingRunStatus`) inside `<details>` panels.
5. **Orphaned governance & misplaced claim form:** `/data-hygiene` (the moderator license report) is unreachable from the sidebar and tells users to fix licenses on `/sources` even though `/sources` cannot edit licenses. Meanwhile, `SourceEvidenceWorkspace.tsx` embeds a developer-era raw-UUID claim composer (`10000000-0000-0000-0000-000000000001`) that belongs in `/research`.
6. **Lossy deep links & incomplete Arabic search:** `route-tree.tsx` only accepts `{ sourceId?, view? }` on `/sources`, dropping `passageId`/`statementId` from `/search` and `/research`. `AtlasInspector.tsx:268` links to `view=processing` instead of the source's passages. `sources` lacks `normalized_title_ar` / `normalized_author_ar`, causing `ة/ه` and `أ/إ/ا` search mismatches (the known residual in `docs/phase-status.md`).

**Goal:** Make `/sources` a fast, archival-grade, researcher-first **Sources Manager** (preserving Dawha's warm ivory/terracotta editorial palette and strict epistemic guardrails) with zero page conflicts, complete audited CRUD, a true cross-source processing queue, inline license remediation, and clean handoffs to `/tree`, `/places`, and `/research`.

---

## 2. Domain Ownership & Route Contract

### 2.1 Clear Responsibility Boundaries

| Concern | Authoritative Surface | Interaction with `/sources` |
| :--- | :--- | :--- |
| Source bibliographic metadata, visibility, licenses, file uploads, OCR/text processing, page transcription, book quote assertions, passages, statements, dependencies & text-reuse lineage | **`/sources` (المصادر)** | Single source of truth; full audited lifecycle management. |
| Family chart name review, 3-lane triage, connector drafting & tree import | **`/tree` (أشجاري)** & `/import` | `/sources` owns the raw `family_document` source record, file, license, and processing health, and renders a single handoff card to `/tree/charts/$fileId`. All duplicate chart modals are removed from `SourceProcessingPanel.tsx`. |
| Map plate georeferencing, caption review & spatial polygons | **`/places`** & `/region-workbench` | `/sources` owns the map's bibliographic record, scan file, and license, and links out to `/places?plate=...`. |
| Claims, counter-evidence, disputes & open questions | **`/research` (مكتب البحث)** | `/sources` removes the raw-UUID claim composer; instead shows read-only **Reverse Citations** ("أين استُشهد بهذا المصدر؟") and a 1-click **"استشهد في مكتب البحث"** handoff from any passage or statement. |
| Background processing queue (`/jobs`) & license audits (`/data-hygiene`) | **Consolidated into `/sources`** | `/jobs` redirects to `/sources?view=processing` (upgraded to a real cross-source queue); `/data-hygiene` redirects to `/sources?view=licenses` (upgraded with inline license editing). |

### 2.2 Sidebar & URL Contract

* **Sidebar (`apps/web/src/components/AppShell.tsx`):** Move **المصادر (`/sources`)** from **اكتشف** into **مساحتك** alongside `الرئيسية`, `أشجاري`, and `الخريطة الجغرافية` (leaving `تصفح الأشجار` under **اكتشف**). Update `AppShell` active-route matching so `/sources`, `/sources/$sourceId`, `/jobs`, and `/data-hygiene` all highlight **المصادر**.
* **Canonical Routes (`apps/web/src/route-tree.tsx`):**
  * `/sources` — Hub shell with validated search params:
    ```ts
    {
      view?: "library" | "processing" | "licenses" | "lineage";
      q?: string;
      type?: string;
      visibility?: "private" | "public";
      dependency?: "unknown" | "independent" | "derived" | "likely_dependent";
      processing?: "queued" | "running" | "failed" | "succeeded";
      missingLicense?: boolean;
      preset?: "all" | "private" | "books" | "charts" | "maps" | "attention";
      sort?: "updated" | "title" | "year" | "citations";
      sourceId?: string;       // backward-compatible deep link (redirects or opens workspace)
      tab?: "overview" | "files" | "passages" | "lineage" | "history";
      passageId?: string;
      statementId?: string;
      create?: boolean;
    }
    ```
  * `/sources/$sourceId` — Dedicated full-width Source Workspace (5 tabs: `overview`, `files`, `passages`, `lineage`, `history`), preserving `?tab=&passageId=&statementId=`. Legacy `/sources?sourceId=<id>` links seamlessly route into or render the exact same workspace so zero existing bookmarks or tests break.
  * `/jobs` → `302/replace` redirect to `/sources?view=processing`.
  * `/data-hygiene` → `302/replace` redirect to `/sources?view=licenses`.

---

## 3. Database Schema & Migration (`0087`)

Create `db/migrations/0087_source_manager_normalization_and_indexes.sql` (idempotent, checksummed, applied via `make db-migrate`):

1. **Normalized Arabic search columns on `sources`** (closes the `docs/phase-status.md` residual for `sources.title_ar`):
   * `ALTER TABLE sources ADD COLUMN IF NOT EXISTS normalized_title_ar TEXT;`
   * `ALTER TABLE sources ADD COLUMN IF NOT EXISTS normalized_author_ar TEXT;`
   * `ALTER TABLE sources ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;`
   * Backfill existing rows using PostgreSQL normalization matching `identity.NormalizeArabicName` (and keep Go `CreateSource` / `UpdateSource` writing both normalized columns on every insert/update).
   * Add GIN trigram indexes (`gin_trgm_ops`) on `normalized_title_ar` and `normalized_author_ar`, plus a partial index on `sources (updated_at DESC, id) WHERE archived_at IS NULL`.
2. **License Storage Alignment (zero schema conflict):**
   * Reuse the existing `sources.metadata` JSONB keys (`metadata->>'license'` and `metadata->>'license_note'`) already read by `internal/datahygiene/service.go`, so license updates made via `PATCH /api/v1/sources/{sourceID}` immediately reflect in both `/sources?view=licenses` and `GET /api/v1/admin/data-hygiene`.
3. **Regenerate `sqlc`** if any `sqlc` queries reference `sources` (`make sqlc && make generated-check`).

---

## 4. Backend API Specification (`services/core-api`)

All new/updated endpoints enforce `visibility.Policy` and transactional `audit_log` writes.

### 4.1 Enriched, Filterable Library: `GET /api/v1/sources`
* **Query parameters:** `q`, `type`, `visibility`, `dependency_status`, `processing_status`, `missing_license=true|false`, `include_archived=true|false`, `sort=updated|title|year|citations`, `limit` (default 100, max 200), `offset`.
* **Enriched `SourceView` fields** (set-based/LATERAL SQL—no N+1 queries, following Plan 007):
  * Existing bibliographic fields + `license`, `licenseNote`, `archivedAt`.
  * Live counts: `fileCount`, `passageCount`, `statementCount`, `pendingCandidateCount`, `claimCount`, `reuseClusterCount`.
  * Workflow pointers: `latestProcessingStatus` (`queued|running|failed|succeeded|none`), `hasAtlasPlate` (`bool`), `atlasPlateKey` (`string`), `chartFileId` (`string`).
* **Response envelope:** Preserve backward compatibility for existing consumers expecting `{ sources: [...] }` while adding a `summary` object (`total`, `privateCount`, `processingActiveCount`, `failedCount`, `pendingCandidatesCount`, `missingLicenseCount`, `derivedCount`) computed over the actor's visible non-archived sources.

### 4.2 Audited Source Update: `PATCH /api/v1/sources/{sourceID}`
* **Authorization:** `canManageSource` (creator or `collaborator`/`researcher`/`moderator`/`admin`). Promoting `visibility` from `private` to `public` or editing `license` on another user's public source requires `researcher`/`moderator`/`admin`.
* **Editable fields:** `title_ar`, `author_ar`, `source_type`, `publication_date_from`, `publication_date_to`, `edition_ar`, `citation_ar`, `location_ar`, `dependency_status`, `visibility`, `license`, `license_note`.
* **Behavior:** Validates all fields via `validateSourceInput`, updates `normalized_title_ar` and `normalized_author_ar`, merges `license`/`license_note` into `sources.metadata` (never clobbering unrelated keys such as `hostedChartVisionApproved`), bumps `updated_at`, and writes `source_updated` with `before_value` and `after_value` to `audit_log` in the same transaction.

### 4.3 Safe Archive & Reference-Checked Delete
* **`POST /api/v1/sources/{sourceID}/archive`** (and `/unarchive`): Sets/clears `archived_at` with an `audit_log` entry (`source_archived`/`source_unarchived`). Archiving hides the source from default library views while keeping all historical citations intact and readable via direct link.
* **`DELETE /api/v1/sources/{sourceID}`:** Checks references across `claim_evidence`, `claim_counter_evidence`, `spatial_evidence`, `question_sources`, `source_tree_drafts`, `atlas_source_occurrences`, and `source_dependencies`.
  * If any reference exists → returns **`409 Conflict`** with `{ error, blocking: { claims, spatialEvidence, questions, treeDrafts, atlasOccurrences, dependencies } }` and suggests archiving instead.
  * If zero references exist → deletes source and associated unreferenced files/passages in one transaction with an `audit_log` entry (`source_deleted`).

### 4.4 Cross-Source Processing Queue: `GET /api/v1/source-processing/queue`
* **Query parameters:** `status=queued|running|failed|succeeded`, `kind=file|name_reading`, `source_id`, `limit` (default 50, max 200).
* **Authorization:** Visibility-scoped (`canViewSource` / `canManageSource` predicate in SQL).
* **Returns:** Unified list of recent/active `source_files` + latest `source_processing_runs` + latest `source_name_reading_runs` (including Plan 037 `pipeline_state` stage and counts), ordered by active/failed first then `updated_at DESC, id`.

### 4.5 Reverse Usage, Audit Timeline & Archive Lineage
* **`GET /api/v1/sources/{sourceID}/usage`:** Visibility-scoped backlinks grouped into `claims` (with status & predicate), `questions`, `atlasPlates` / `spatialEvidenceCount`, and `chartDrafts` / `trees`.
* **`GET /api/v1/sources/{sourceID}/history`:** Bounded (LIMIT 100) `audit_log` entries where `(entity_type = 'source' AND entity_id = $1)` or child passage/statement/file events for this source (visible to managers/moderators).
* **`GET /api/v1/sources/lineage-overview`:** Bounded archive-wide summary of `source_dependencies` edges and `text_reuse_clusters` (`independence_v1`) scoped by `visibility.Policy`.

---

## 5. Frontend Architecture & UX Design (`apps/web`)

Preserve Dawha's warm ivory paper (`#f5f0e6`), deep ink, terracotta accent (`#8c3d2b`), and Arabic RTL typography—while removing all decorative bloat above the fold.

### 5.1 Hub Shell (`apps/web/src/routes/sources.tsx`)
* **Delete** `import { sources } from "../data/demo"`, the static `demo-banner`, the giant `.source-library-hero` with fake `1,248` counts, the fake `.source-stats-row`, and the inert `.source-library-section` checkboxes.
* **Compact Workspace Header:** Title (`المصادر`), concise subtitle, primary **`+ مصدر جديد`** button (opens a clean **Source Intake Modal** with type-specific guidance for Books/Manuscripts, Archival Maps/Records, Family Charts, and Oral/Web), and a secondary quick link to `/import` specifically labeled for guided family-chart import.
* **Live Health Strip (5 clickable filter pills backed by `summary`):**
  1. `إجمالي المصادر`
  2. `قيد المعالجة / فاشلة` → switches to `view=processing&processing=failed`
  3. `مرشحات للمراجعة` → filters to sources with `pendingCandidateCount > 0`
  4. `بلا ترخيص` → switches to `view=licenses` (for moderators) or filters `missingLicense=true`
  5. `مصادر مشتقة` → filters `dependency=derived`
* **4 Top-Level Tabs:**
  1. **المكتبة (`library`):**
     * Preset chips (`الكل` · `مصادري الخاصة` · `كتب ومخطوطات` · `مشجرات عائلية` · `خرائط وأرشيف` · `تحتاج متابعة`).
     * Single unified Arabic search bar + facet dropdowns (Type, Visibility, Dependency, Processing, Sort).
     * Rich scannable list/table rows showing Title, Author/Era, Type pill, Visibility icon, License indicator, Independence/Reuse badge, Processing status dot, and live counters (`ملفات · مقاطع · عبارات · استشهادات`).
  2. **طابور المعالجة (`processing`):**
     * Powered by `GET /api/v1/source-processing/queue` with 3s polling while any job is `queued`/`running`.
     * Displays source title, filename, run kind/DPI or Plan 037 stage progress, status badge, expandable error details, and direct actions (**إعادة المحاولة** / **OCR 400 DPI** / **إيقاف/استئناف** / **فتح الملف**).
  3. **التراخيص والنظافة (`licenses`):**
     * Absorbs `DataHygienePage` (role-gated for `moderator`/`admin`, honest refusal for other roles).
     * Adds an inline **تعديل الترخيص** popover/row editor calling `PATCH /api/v1/sources/{id}` (`license` preset selector e.g. `CC0-1.0`, `CC-BY-4.0`, `Public Domain`, `Private Family Archive`, `All Rights Reserved` + custom input + `license_note`).
  4. **شبكة الاعتماد (`lineage`):**
     * Archive-wide view of confirmed/suspected `source_dependencies` and `text_reuse_clusters`, with 1-click jump into either source's Lineage tab.

### 5.2 Dedicated 5-Tab Source Workspace (`apps/web/src/routes/source-detail.tsx`)
Sticky header (Breadcrumb `المصادر / <Title>`, Type/Visibility/License/Dependency badges, **نسخ الاستشهاد العربي** button, **تعديل البيانات** button, and contextual jump button to **أشجاري** or **الخريطة** when applicable) + 5 focused tabs:

1. **البيانات والأثر (`overview`):**
   * Structured bibliographic card + inline edit form (`PATCH /api/v1/sources/{id}`).
   * **Reverse Impact panel** (`GET /api/v1/sources/{id}/usage`): clickable links to citing claims, open questions, atlas plates, and digital trees.
2. **الملفات والصفحات (`files`):**
   * Drag-and-drop file uploader with client-side type hint and server SHA-256 duplicate warning.
   * File cards with checksum, size, processing status, **Side-by-Side PDF/Image + Human Transcription** button (promoting `SourcePageReviewDialog` out of `<details>`), Book Quote Assertion flow, and 400-DPI re-OCR button.
   * For `family_document` visual files: a clean **Chart Workflow Card** linking to `/tree/charts/$fileId`, `/tree/charts/$fileId/names`, and `/import?sourceId=...&fileId=...`—with **zero** duplicate inline chart modals.
3. **المقاطع والعبارات (`passages`):**
   * Unified searchable workspace for `source_passages`, `source_statements`, and pending OCR `source_candidates` (Accept/Reject with note).
   * Deep-link support: `?passageId=` or `?statementId=` scrolls to and highlights the exact row.
   * Each passage/statement offers **«استشهد في مكتب البحث»** linking to `/research?view=evidence&sourceId=...&passageId=...` (replacing the removed raw-UUID claim composer).
4. **الاعتماد والتوصيف (`lineage`):**
   * Mounts `SourceDependencyPanel` and `SourceCharacterizationPanel` cleanly with reuse-cluster lineage badges.
5. **السجل والحوكمة (`history`):**
   * `audit_log` timeline for the source.
   * **Archive / Delete zone:** Explains impact, shows blocking citation counts if `DELETE` returns `409`, and offers safe **أرشفة المصدر**.

### 5.3 Cross-Page Link & Redirect Cleanup
* `apps/web/src/components/AtlasInspector.tsx:268` → change `search={{ sourceId: row.sourceId, view: "processing" }}` to `to="/sources/$sourceId"` with `search={{ tab: "passages" }}` (or `tab: "files"`).
* `apps/web/src/components/SearchPage.tsx:115` → pass `passageId` / `statementId` when `item.kind === "passage"` or `"statement"` and set `tab: "passages"`.
* `apps/web/src/components/EvidencePanels.tsx:24` → pass `sourceId` when linking to a source.
* `apps/web/src/components/DictionaryPage.tsx:57,91` → link directly to `/sources/$sourceId`.

---

## 6. Phased Implementation Plan

| Phase | Deliverables | Key Files | Exit Gate |
| :--- | :--- | :--- | :--- |
| **Phase A: DB & Core API** | Migration `0087` (`normalized_title_ar`, `normalized_author_ar`, `archived_at`, trigram indexes); enriched `GET /api/v1/sources` with filters & summary; `PATCH`/`DELETE`/`archive` `/api/v1/sources/{id}`; `GET /api/v1/source-processing/queue`; `GET /api/v1/sources/{id}/usage` & `history`; `GET /api/v1/sources/lineage-overview`. | `db/migrations/0087_*.sql`, `services/core-api/internal/evidence/*`, `internal/sourceprocessing/*`, `internal/httpapi/router.go` & handlers | Real-PostgreSQL acceptance tests pass via `dbtestguard` (CRUD, role gates, 409 delete guard, `ة/ه` normalized search, visibility isolation on queue & usage); `make generated-check` green. |
| **Phase B: Hub Shell & Library UI** | Remove demo hero/catalogue from `sources.tsx`; build compact header, live health strip, intake modal, faceted library + smart presets; build `/sources/$sourceId` 5-tab workspace (`overview`, `files`, `passages`, `lineage`, `history`); move `المصادر` to `مساحتك` in `AppShell.tsx`. | `apps/web/src/routes/sources.tsx`, `routes/source-detail.tsx`, `route-tree.tsx`, `components/AppShell.tsx`, `components/sources/*`, `lib/api.ts`, `types.ts` | `npm run typecheck`, `lint`, `build`, and Vitest unit tests pass (updating `tree-library.test.tsx` sidebar assertion). |
| **Phase C: Queue, Licenses & Boundary Cleanup** | Upgrade `/sources?view=processing` to cross-source queue; fold `/data-hygiene` into `/sources?view=licenses` with inline license editing; add `/sources?view=lineage`; remove duplicate chart modals from `SourceProcessingPanel.tsx` and raw-UUID claim form from `SourceEvidenceWorkspace.tsx`; fix incoming links in `AtlasInspector`, `SearchPage`, `DictionaryPage`, `EvidencePanels`. | `components/SourceProcessingStatus.tsx`, `components/SourceProcessingPanel.tsx`, `routes/data-hygiene.tsx`, `components/AtlasInspector.tsx`, `components/SearchPage.tsx`, `components/EvidencePanels.tsx` | `/jobs` and `/data-hygiene` redirects verified; zero duplicate chart modals in `/sources`; passage deep-links highlight target passage. |
| **Phase D: Verification & Docs** | Update E2E journeys (`05-attach-source.spec.ts`, `11-name-bench.spec.ts`) + add new E2E tests for source edit, license edit, safe delete refusal, and cross-source queue; update `docs/phase-status.md` and `plans/README.md`. | `apps/web/e2e/journeys/05-attach-source.spec.ts`, `apps/web/src/routes/research-tools.test.tsx`, `docs/phase-status.md`, `plans/README.md` | `make verify`, `make verify-full`, and `make e2e` (for source journeys) all green. |

---

## 7. Verification & Acceptance Gates

Before marking Plan 038 `DONE`:
1. **Visibility & Privacy Parity:** Private sources, their files, processing runs, usage counts, and audit history never leak to anonymous or unauthorized users (tested in Go acceptance suite).
2. **Epistemic Integrity:** Editing or archiving a source never mutates or deletes existing `claim_evidence`, `spatial_evidence`, or `source_statements`; `DELETE` returns `409 Conflict` whenever any downstream reference exists; every mutation commits atomically with its `audit_log` row.
3. **Arabic Search Parity:** Searching `فاطمة` and `فاطمه` (or `أحمد` and `احمد`) returns identical results in `GET /api/v1/sources`.
4. **Zero Regressions:** `make verify`, `COMPOSE_PROJECT_NAME=dawha POSTGRES_DB=<scratch> make verify-full`, and Playwright `05-attach-source.spec.ts` + `11-name-bench.spec.ts` pass cleanly.

---

## 8. Explicit Non-Goals / STOP Conditions

* **No new infrastructure:** Do not add OpenSearch, Redis, or external job queues; PostgreSQL trigram indexes and the existing leased job system handle all filtering and queue reads.
* **No automatic promotion:** Accepting an OCR candidate or editing a source never auto-creates a canonical person, merges identities, or publishes a digital tree.
* **No silent breaking of existing URLs:** Keep `/jobs`, `/data-hygiene`, and `/sources?sourceId=...` working via clean redirects/handling.
* **No calendar conversion:** Source publication dates continue to follow the existing `internal/dates` display contract without Hijri/Gregorian conversion.
