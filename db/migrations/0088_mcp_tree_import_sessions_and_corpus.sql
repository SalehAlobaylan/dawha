-- Plan 039 + Plan 040: Durable staging sessions for MCP harnesses & Tile-Joint
-- fallback workers, plus the Before/After Tree Corpus registry for vectorization
-- and future fine-tuning.
--
-- Provenance invariant:
--   Neither MCP harnesses nor automated workers ever mutate canonical `people`
--   or `relationships` directly. Sessions stage extracted graphs here and
--   commit strictly into `source_tree_suggestions` (status = 'suggested') +
--   `tree_drafts` + `triage_lane` for human review.

CREATE TABLE IF NOT EXISTS tree_import_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id uuid NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  source_file_id uuid NOT NULL REFERENCES source_files(id) ON DELETE CASCADE,
  page_number integer NOT NULL CHECK (page_number > 0),
  actor_id uuid NOT NULL,
  extractor_kind text NOT NULL
    CHECK (extractor_kind IN ('mcp_agent', 'tile_joint_worker', 'external_bundle')),
  extractor_model text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'validated', 'committed', 'abandoned')),
  visual_grammar jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(visual_grammar) = 'object'),
  nodes_json jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(nodes_json) = 'array'),
  last_validation jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(last_validation) = 'object'),
  committed_run_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tree_import_sessions_file_idx
  ON tree_import_sessions (source_file_id, page_number, updated_at DESC);

CREATE INDEX IF NOT EXISTS tree_import_sessions_status_idx
  ON tree_import_sessions (status, updated_at DESC);

-- Before/After Tree Corpus registry keyed by immutable source page checksum.
-- Default training_eligibility is 'restricted_living_privacy' so private family
-- uploads are never exported into training sets without explicit opt-in.
CREATE TABLE IF NOT EXISTS tree_corpus_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chart_sha256 text NOT NULL UNIQUE,
  source_id uuid REFERENCES sources(id) ON DELETE SET NULL,
  source_file_id uuid REFERENCES source_files(id) ON DELETE SET NULL,
  page_number integer NOT NULL DEFAULT 1 CHECK (page_number > 0),
  chart_class text NOT NULL DEFAULT '',
  storage_prefix text NOT NULL,
  training_eligibility text NOT NULL DEFAULT 'restricted_living_privacy'
    CHECK (training_eligibility IN (
      'eligible_public_archival',
      'eligible_consented',
      'restricted_living_privacy',
      'excluded'
    )),
  node_count integer NOT NULL DEFAULT 0 CHECK (node_count >= 0),
  verified_node_count integer NOT NULL DEFAULT 0 CHECK (verified_node_count >= 0),
  correction_count integer NOT NULL DEFAULT 0 CHECK (correction_count >= 0),
  has_vector_svg boolean NOT NULL DEFAULT false,
  has_embeddings boolean NOT NULL DEFAULT false,
  corpus_version text NOT NULL DEFAULT 'v1',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tree_corpus_records_eligibility_idx
  ON tree_corpus_records (training_eligibility, updated_at DESC);
