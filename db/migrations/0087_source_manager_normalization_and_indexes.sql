-- Plan 038: Unified Archival Sources Manager
-- Adds normalized Arabic search columns (closing the ة/ه and أ/إ/ا search residual
-- on sources) and soft-archiving support (archived_at) so cited sources can be
-- retired from default views without breaking provenance.

ALTER TABLE sources
  ADD COLUMN IF NOT EXISTS normalized_title_ar TEXT,
  ADD COLUMN IF NOT EXISTS normalized_author_ar TEXT,
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

-- Backfill normalized Arabic columns matching identity.NormalizeArabicName:
-- strip Arabic combining marks & tatweel, unify alef/alef-maksura/ta-marbuta,
-- fold punctuation to single spaces.
UPDATE sources
SET
  normalized_title_ar = trim(regexp_replace(
    translate(
      regexp_replace(title_ar, '[\u0640\u064B-\u065F\u0670]', '', 'g'),
      'أإآٱىة',
      'ااايه'
    ),
    '[[:punct:][:space:]]+',
    ' ',
    'g'
  )),
  normalized_author_ar = CASE
    WHEN author_ar IS NULL OR btrim(author_ar) = '' THEN NULL
    ELSE trim(regexp_replace(
      translate(
        regexp_replace(author_ar, '[\u0640\u064B-\u065F\u0670]', '', 'g'),
        'أإآٱىة',
        'ااايه'
      ),
      '[[:punct:][:space:]]+',
      ' ',
      'g'
    ))
  END
WHERE normalized_title_ar IS NULL
   OR (author_ar IS NOT NULL AND btrim(author_ar) <> '' AND normalized_author_ar IS NULL);

CREATE INDEX IF NOT EXISTS sources_normalized_title_trgm_idx
  ON sources USING gin (normalized_title_ar gin_trgm_ops);

CREATE INDEX IF NOT EXISTS sources_normalized_author_trgm_idx
  ON sources USING gin (normalized_author_ar gin_trgm_ops);

CREATE INDEX IF NOT EXISTS sources_active_updated_idx
  ON sources (updated_at DESC, id)
  WHERE archived_at IS NULL;
