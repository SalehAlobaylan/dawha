package evidence

import (
	"context"
	"encoding/json"
	"errors"
	"strings"

	"github.com/SalehAlobaylan/dawha/services/core-api/internal/identity"
	"github.com/google/uuid"
)

type UpdateSourceInput struct {
	TitleAR             *string `json:"title_ar"`
	AuthorAR            *string `json:"author_ar"`
	SourceType          *string `json:"source_type"`
	PublicationDateFrom *string `json:"publication_date_from"`
	PublicationDateTo   *string `json:"publication_date_to"`
	EditionAR           *string `json:"edition_ar"`
	CitationAR          *string `json:"citation_ar"`
	LocationAR          *string `json:"location_ar"`
	DependencyStatus    *string `json:"dependency_status"`
	Visibility          *string `json:"visibility"`
	License             *string `json:"license"`
	LicenseNote         *string `json:"license_note"`
}

type DeleteBlockingCounts struct {
	Claims           int `json:"claims"`
	SpatialEvidence  int `json:"spatialEvidence"`
	Questions        int `json:"questions"`
	TreeDrafts       int `json:"treeDrafts"`
	AtlasOccurrences int `json:"atlasOccurrences"`
	Dependencies     int `json:"dependencies"`
}

func (b DeleteBlockingCounts) Total() int {
	return b.Claims + b.SpatialEvidence + b.Questions + b.TreeDrafts + b.AtlasOccurrences + b.Dependencies
}

type DeleteConflictError struct {
	Blocking DeleteBlockingCounts
}

func (e *DeleteConflictError) Error() string {
	return "source is referenced by existing research records and cannot be deleted; archive it instead"
}

func (e *DeleteConflictError) Unwrap() error {
	return ErrConflict
}

func AsDeleteConflict(err error) (*DeleteConflictError, bool) {
	var conflict *DeleteConflictError
	if errors.As(err, &conflict) {
		return conflict, true
	}
	return nil, false
}

func (s *Service) UpdateSource(ctx context.Context, sourceID, actorID string, input UpdateSourceInput) (SourceDetail, error) {
	if err := s.ready(); err != nil {
		return SourceDetail{}, err
	}
	sourceUUID, actorUUID, err := parseActorResource(sourceID, actorID)
	if err != nil {
		return SourceDetail{}, err
	}
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return SourceDetail{}, err
	}
	defer tx.Rollback(ctx)

	allowed, err := canManageSource(ctx, tx, sourceUUID, actorUUID)
	if err != nil {
		return SourceDetail{}, err
	}
	if !allowed {
		return SourceDetail{}, ErrForbidden
	}

	before, err := s.sourceByIDAny(ctx, tx, sourceUUID)
	if err != nil {
		return SourceDetail{}, err
	}

	merged := CreateSourceInput{
		TitleAR:             before.TitleAR,
		AuthorAR:            before.AuthorAR,
		SourceType:          before.SourceType,
		PublicationDateFrom: before.PublicationDateFrom,
		PublicationDateTo:   before.PublicationDateTo,
		EditionAR:           before.EditionAR,
		CitationAR:          before.CitationAR,
		LocationAR:          before.LocationAR,
		DependencyStatus:    before.DependencyStatus,
	}
	if input.TitleAR != nil {
		merged.TitleAR = *input.TitleAR
	}
	if input.AuthorAR != nil {
		merged.AuthorAR = *input.AuthorAR
	}
	if input.SourceType != nil {
		merged.SourceType = *input.SourceType
	}
	if input.PublicationDateFrom != nil {
		merged.PublicationDateFrom = *input.PublicationDateFrom
	}
	if input.PublicationDateTo != nil {
		merged.PublicationDateTo = *input.PublicationDateTo
	}
	if input.EditionAR != nil {
		merged.EditionAR = *input.EditionAR
	}
	if input.CitationAR != nil {
		merged.CitationAR = *input.CitationAR
	}
	if input.LocationAR != nil {
		merged.LocationAR = *input.LocationAR
	}
	if input.DependencyStatus != nil {
		merged.DependencyStatus = *input.DependencyStatus
	}
	merged, err = validateSourceInput(merged)
	if err != nil {
		return SourceDetail{}, err
	}
	from, to, err := parseDateRange(merged.PublicationDateFrom, merged.PublicationDateTo)
	if err != nil {
		return SourceDetail{}, err
	}

	nextVisibility := before.Visibility
	if input.Visibility != nil {
		candidate := strings.TrimSpace(*input.Visibility)
		if candidate != "private" && candidate != "public" {
			return SourceDetail{}, ErrValidation
		}
		if candidate == "public" && before.Visibility != "public" {
			canPromote, roleErr := hasResearchRole(ctx, tx, actorUUID)
			if roleErr != nil {
				return SourceDetail{}, roleErr
			}
			if !canPromote {
				return SourceDetail{}, ErrForbidden
			}
		}
		nextVisibility = candidate
	}

	var rawMeta []byte
	if err := tx.QueryRow(ctx, `SELECT COALESCE(metadata, '{}'::jsonb) FROM sources WHERE id = $1 FOR UPDATE`, sourceUUID).Scan(&rawMeta); err != nil {
		return SourceDetail{}, err
	}
	metaMap := map[string]any{}
	if len(rawMeta) > 0 {
		_ = json.Unmarshal(rawMeta, &metaMap)
	}
	if input.License != nil {
		lic := strings.TrimSpace(*input.License)
		if len([]rune(lic)) > 200 {
			return SourceDetail{}, ErrValidation
		}
		if lic == "" {
			delete(metaMap, "license")
		} else {
			metaMap["license"] = lic
		}
	}
	if input.LicenseNote != nil {
		note := strings.TrimSpace(*input.LicenseNote)
		if len([]rune(note)) > 1000 {
			return SourceDetail{}, ErrValidation
		}
		if note == "" {
			delete(metaMap, "license_note")
		} else {
			metaMap["license_note"] = note
		}
	}
	encodedMeta, err := json.Marshal(metaMap)
	if err != nil {
		return SourceDetail{}, err
	}

	normTitle := identity.NormalizeArabicName(merged.TitleAR)
	normAuthor := identity.NormalizeArabicName(merged.AuthorAR)

	if _, err := tx.Exec(ctx, `
		UPDATE sources
		SET title_ar = $2,
		    normalized_title_ar = $3,
		    author_ar = NULLIF($4, ''),
		    normalized_author_ar = NULLIF($5, ''),
		    source_type = $6,
		    publication_date_from = $7,
		    publication_date_to = $8,
		    edition_ar = NULLIF($9, ''),
		    citation_ar = NULLIF($10, ''),
		    location_ar = NULLIF($11, ''),
		    dependency_status = $12,
		    visibility = $13,
		    metadata = $14::jsonb,
		    updated_at = NOW()
		WHERE id = $1
	`, sourceUUID, merged.TitleAR, normTitle, merged.AuthorAR, normAuthor, merged.SourceType, from, to, merged.EditionAR, merged.CitationAR, merged.LocationAR, merged.DependencyStatus, nextVisibility, encodedMeta); err != nil {
		return SourceDetail{}, err
	}

	after, err := s.sourceByIDAny(ctx, tx, sourceUUID)
	if err != nil {
		return SourceDetail{}, err
	}
	if err := writeAudit(ctx, tx, actorUUID, "source_updated", "source", sourceUUID, before, after); err != nil {
		return SourceDetail{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return SourceDetail{}, err
	}
	return s.GetSourceForActor(ctx, sourceUUID.String(), actorID)
}

func (s *Service) SetSourceArchived(ctx context.Context, sourceID, actorID string, archived bool) (SourceDetail, error) {
	if err := s.ready(); err != nil {
		return SourceDetail{}, err
	}
	sourceUUID, actorUUID, err := parseActorResource(sourceID, actorID)
	if err != nil {
		return SourceDetail{}, err
	}
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return SourceDetail{}, err
	}
	defer tx.Rollback(ctx)

	allowed, err := canManageSource(ctx, tx, sourceUUID, actorUUID)
	if err != nil {
		return SourceDetail{}, err
	}
	if !allowed {
		return SourceDetail{}, ErrForbidden
	}
	before, err := s.sourceByIDAny(ctx, tx, sourceUUID)
	if err != nil {
		return SourceDetail{}, err
	}

	action := "source_unarchived"
	if archived {
		action = "source_archived"
		_, err = tx.Exec(ctx, `UPDATE sources SET archived_at = COALESCE(archived_at, NOW()), updated_at = NOW() WHERE id = $1`, sourceUUID)
	} else {
		_, err = tx.Exec(ctx, `UPDATE sources SET archived_at = NULL, updated_at = NOW() WHERE id = $1`, sourceUUID)
	}
	if err != nil {
		return SourceDetail{}, err
	}
	if err := writeAudit(ctx, tx, actorUUID, action, "source", sourceUUID, map[string]any{"archivedAt": before.ArchivedAt}, map[string]any{"archived": archived}); err != nil {
		return SourceDetail{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return SourceDetail{}, err
	}
	return s.GetSourceForActor(ctx, sourceUUID.String(), actorID)
}

func (s *Service) DeleteSource(ctx context.Context, sourceID, actorID string) error {
	if err := s.ready(); err != nil {
		return err
	}
	sourceUUID, actorUUID, err := parseActorResource(sourceID, actorID)
	if err != nil {
		return err
	}
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	allowed, err := canManageSource(ctx, tx, sourceUUID, actorUUID)
	if err != nil {
		return err
	}
	if !allowed {
		return ErrForbidden
	}
	before, err := s.sourceByIDAny(ctx, tx, sourceUUID)
	if err != nil {
		return err
	}

	var blocking DeleteBlockingCounts
	if err := tx.QueryRow(ctx, `
		SELECT
			(
				(SELECT count(*) FROM claim_evidence ce
				 LEFT JOIN source_statements ss ON ss.id = ce.source_statement_id
				 LEFT JOIN source_passages sp ON sp.id = ce.source_passage_id
				 WHERE COALESCE(ss.source_id, sp.source_id) = $1)
				+
				(SELECT count(*) FROM claim_counter_evidence cce
				 LEFT JOIN source_statements ss ON ss.id = cce.source_statement_id
				 LEFT JOIN source_passages sp ON sp.id = cce.source_passage_id
				 WHERE COALESCE(ss.source_id, sp.source_id) = $1)
			)::int,
			(SELECT count(*) FROM spatial_evidence se JOIN source_passages sp ON sp.id = se.source_passage_id WHERE sp.source_id = $1)::int,
			(SELECT count(*) FROM question_sources qs WHERE qs.source_id = $1)::int,
			(SELECT count(*) FROM source_tree_drafts std JOIN source_files sf ON sf.id = std.source_file_id WHERE sf.source_id = $1)::int,
			(SELECT count(*) FROM atlas_source_occurrences aso JOIN atlas_source_item_revisions air ON air.id = aso.item_revision_id JOIN atlas_source_items asi ON asi.id = air.item_id WHERE asi.source_id = $1)::int,
			(SELECT count(*) FROM source_dependencies sd WHERE sd.source_id = $1 OR sd.depends_on_source_id = $1)::int
	`, sourceUUID).Scan(
		&blocking.Claims,
		&blocking.SpatialEvidence,
		&blocking.Questions,
		&blocking.TreeDrafts,
		&blocking.AtlasOccurrences,
		&blocking.Dependencies,
	); err != nil {
		return err
	}
	if blocking.Total() > 0 {
		return &DeleteConflictError{Blocking: blocking}
	}

	if _, err := tx.Exec(ctx, `DELETE FROM sources WHERE id = $1`, sourceUUID); err != nil {
		return err
	}
	if err := writeAudit(ctx, tx, actorUUID, "source_deleted", "source", sourceUUID, before, nil); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func hasResearchRole(ctx context.Context, q dbExecutor, actorID uuid.UUID) (bool, error) {
	var allowed bool
	err := q.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM user_roles ur
			WHERE ur.user_id = $1 AND ur.role IN ('researcher', 'moderator', 'admin')
		)
	`, actorID).Scan(&allowed)
	return allowed, err
}
