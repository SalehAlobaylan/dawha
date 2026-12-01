-- Plan 037: the ingestion pipeline's staged checkpoints and triage lanes.
--
-- The pipeline is a RESUMABLE state machine: preflight → localise → read_tier1
-- → read_tier2 → structure → triage. A run's stage moves through the machine
-- and pipeline_state carries the machine's own state (per-stage status,
-- counts, model names, cost) so a crashed or cancelled run restarts from its
-- last checkpoint instead of paying for its work twice.
--
-- The triage lane on a suggestion is DERIVED by the pipeline from measured
-- signals (agreement, cross-model confirmation, lexicon, structural
-- findings) and is an ADVISORY column: it decides what the review queue
-- shows first, never what is true. '' means "not yet triaged", which every
-- pre-037 row keeps.

ALTER TABLE source_name_reading_runs
  DROP CONSTRAINT IF EXISTS source_name_reading_runs_stage_check;
ALTER TABLE source_name_reading_runs
  ADD CONSTRAINT source_name_reading_runs_stage_check
  CHECK (stage IN ('queued','preparing','preflight','localising','detecting','reading','read_tier1','read_tier2','structuring','triaging','complete'));

ALTER TABLE source_name_reading_units
  DROP CONSTRAINT IF EXISTS source_name_reading_units_stage_check;
ALTER TABLE source_name_reading_units
  ADD CONSTRAINT source_name_reading_units_stage_check
  CHECK (stage IN ('detect','read','sheet','edge','triage'));

ALTER TABLE source_name_reading_runs
  ADD COLUMN IF NOT EXISTS pipeline_state jsonb NOT NULL DEFAULT '{}'::jsonb
  CHECK (jsonb_typeof(pipeline_state) = 'object');

ALTER TABLE source_tree_suggestions
  ADD COLUMN IF NOT EXISTS triage_lane text NOT NULL DEFAULT ''
    CHECK (triage_lane IN ('', 'auto_verified', 'quick_confirm', 'manual_review')),
  ADD COLUMN IF NOT EXISTS triage jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE INDEX IF NOT EXISTS source_tree_suggestions_triage_idx
  ON source_tree_suggestions (source_file_id, triage_lane, status)
  WHERE triage_lane <> '';
UPDATE source_tree_suggestions SET triage_lane = '' WHERE triage_lane IS NULL;

-- The Stage-1 preflight verdict, one per page per rendering. It is the
-- machine's own record of WHY a page was routed a way: chart class, layout,
-- feasibility, the zones it cut out of the name queue, and its Arabic note
-- for the reviewer.
CREATE TABLE IF NOT EXISTS source_chart_preflights (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_file_id uuid NOT NULL REFERENCES source_files(id) ON DELETE CASCADE,
  source_checksum text NOT NULL,
  page_number integer NOT NULL CHECK (page_number > 0),
  chart_class text NOT NULL CHECK (chart_class IN
    ('vector_boxed','painted_pictorial','drawn_leaf','calligraphic_branch','tabular','mixed_book_page')),
  layout_direction text NOT NULL CHECK (layout_direction IN
    ('top_to_bottom','bottom_to_top','radial','left_to_right','mixed')),
  reading_feasibility text NOT NULL CHECK (reading_feasibility IN
    ('high','medium','low_resolution_warning')),
  non_name_zones jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(non_name_zones) = 'array'),
  estimated_name_count integer NOT NULL DEFAULT 0 CHECK (estimated_name_count >= 0),
  notes_ar text NOT NULL DEFAULT '',
  features jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(features) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_file_id, source_checksum, page_number)
);
CREATE INDEX IF NOT EXISTS source_chart_preflights_file_idx
  ON source_chart_preflights (source_file_id, created_at DESC);
