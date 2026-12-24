package evidence

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/SalehAlobaylan/dawha/services/core-api/internal/identity"
	"github.com/SalehAlobaylan/dawha/services/core-api/internal/visibility"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
)

type ListSourcesFilter struct {
	Query            string
	SourceType       string
	Visibility       string
	DependencyStatus string
	ProcessingStatus string
	MissingLicense   *bool
	IncludeArchived  bool
	Sort             string
	Limit            int
	Offset           int
}

type SourceListSummary struct {
	Total                  int `json:"total"`
	PrivateCount           int `json:"privateCount"`
	ProcessingActiveCount  int `json:"processingActiveCount"`
	FailedCount            int `json:"failedCount"`
	PendingCandidatesCount int `json:"pendingCandidatesCount"`
	MissingLicenseCount    int `json:"missingLicenseCount"`
	DerivedCount           int `json:"derivedCount"`
	ArchivedCount          int `json:"archivedCount"`
}

type SourceListResult struct {
	Items   []SourceView      `json:"items"`
	Summary SourceListSummary `json:"summary"`
}

type SourceUsageClaim struct {
	ID          string `json:"id"`
	Predicate   string `json:"predicate"`
	Status      string `json:"status"`
	NotesAR     string `json:"notesAr,omitempty"`
	SubjectType string `json:"subjectType"`
	Relation    string `json:"relation"`
}

type SourceUsageQuestion struct {
	ID      string `json:"id"`
	TitleAR string `json:"titleAr"`
	Status  string `json:"status"`
}

type SourceUsageDraft struct {
	ID      string `json:"id"`
	FileID  string `json:"fileId"`
	TitleAR string `json:"titleAr"`
	State   string `json:"state"`
	TreeID  string `json:"treeId,omitempty"`
}

type SourceUsageView struct {
	SourceID             string                `json:"sourceId"`
	Claims               []SourceUsageClaim    `json:"claims"`
	Questions            []SourceUsageQuestion `json:"questions"`
	ChartDrafts          []SourceUsageDraft    `json:"chartDrafts"`
	SpatialEvidenceCount int                   `json:"spatialEvidenceCount"`
	AtlasOccurrenceCount int                   `json:"atlasOccurrenceCount"`
	AtlasPlateKey        string                `json:"atlasPlateKey,omitempty"`
}

type SourceHistoryItem struct {
	ID          string          `json:"id"`
	ActorID     string          `json:"actorId,omitempty"`
	Action      string          `json:"action"`
	EntityType  string          `json:"entityType"`
	EntityID    string          `json:"entityId"`
	BeforeValue json.RawMessage `json:"beforeValue,omitempty"`
	AfterValue  json.RawMessage `json:"afterValue,omitempty"`
	CreatedAt   time.Time       `json:"createdAt"`
}

type ArchiveDependencyEdge struct {
	ID                   string    `json:"id"`
	SourceID             string    `json:"sourceId"`
	SourceTitleAR        string    `json:"sourceTitleAr"`
	DependsOnSourceID    string    `json:"dependsOnSourceId"`
	DependsOnSourceTitle string    `json:"dependsOnSourceTitle"`
	DependencyType       string    `json:"dependencyType"`
	Status               string    `json:"status"`
	Confidence           float64   `json:"confidence"`
	EvidenceAR           string    `json:"evidenceAr,omitempty"`
	UpdatedAt            time.Time `json:"updatedAt"`
}

type ArchiveReuseCluster struct {
	ID              string   `json:"id"`
	MemberCount     int      `json:"memberCount"`
	SourceCount     int      `json:"sourceCount"`
	SourceIDs       []string `json:"sourceIds"`
	SourceTitlesAR  []string `json:"sourceTitlesAr"`
	SamplePassageAR string   `json:"samplePassageAr,omitempty"`
}

type LineageOverviewView struct {
	Dependencies  []ArchiveDependencyEdge `json:"dependencies"`
	ReuseClusters []ArchiveReuseCluster   `json:"reuseClusters"`
}

func normalizeListFilter(filter ListSourcesFilter) (ListSourcesFilter, error) {
	filter.Query = strings.TrimSpace(filter.Query)
	filter.SourceType = strings.TrimSpace(filter.SourceType)
	filter.Visibility = strings.TrimSpace(filter.Visibility)
	filter.DependencyStatus = strings.TrimSpace(filter.DependencyStatus)
	filter.ProcessingStatus = strings.TrimSpace(filter.ProcessingStatus)
	filter.Sort = strings.TrimSpace(filter.Sort)
	if filter.SourceType != "" && !validSourceType(filter.SourceType) {
		return ListSourcesFilter{}, ErrValidation
	}
	if filter.Visibility != "" && filter.Visibility != "public" && filter.Visibility != "private" {
		return ListSourcesFilter{}, ErrValidation
	}
	if filter.DependencyStatus != "" && !validDependencyStatus(filter.DependencyStatus) {
		return ListSourcesFilter{}, ErrValidation
	}
	if filter.ProcessingStatus != "" {
		switch filter.ProcessingStatus {
		case "queued", "running", "failed", "succeeded", "none":
		default:
			return ListSourcesFilter{}, ErrValidation
		}
	}
	switch filter.Sort {
	case "", "updated":
		filter.Sort = "updated"
	case "title", "year", "citations":
	default:
		return ListSourcesFilter{}, ErrValidation
	}
	if filter.Limit <= 0 || filter.Limit > 200 {
		filter.Limit = 200
	}
	if filter.Offset < 0 {
		filter.Offset = 0
	}
	return filter, nil
}

func (s *Service) ListSourcesFiltered(ctx context.Context, actorID string, filter ListSourcesFilter) (SourceListResult, error) {
	if err := s.ready(); err != nil {
		return SourceListResult{}, err
	}
	filter, err := normalizeListFilter(filter)
	if err != nil {
		return SourceListResult{}, err
	}
	var actorUUID *uuid.UUID
	if strings.TrimSpace(actorID) != "" {
		parsed, parseErr := uuid.Parse(strings.TrimSpace(actorID))
		if parseErr != nil {
			return SourceListResult{}, ErrForbidden
		}
		actorUUID = &parsed
	}

	visClause := `s.visibility = 'public'`
	baseArgs := []any{}
	if actorUUID != nil {
		baseArgs = append(baseArgs, *actorUUID)
		visClause = fmt.Sprintf(`(s.visibility = 'public' OR s.created_by = $%d OR EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = $%d AND ur.role IN ('researcher', 'moderator', 'admin')))`, len(baseArgs), len(baseArgs))
	}

	var summary SourceListSummary
	summaryQuery := `
		WITH visible_sources AS (
			` + sourceListQuery + `
			WHERE ` + visClause + `
		)
		SELECT
			count(*) FILTER (WHERE archived_at IS NULL)::int,
			count(*) FILTER (WHERE archived_at IS NULL AND visibility = 'private')::int,
			count(*) FILTER (WHERE archived_at IS NULL AND latest_processing_status IN ('queued', 'running'))::int,
			count(*) FILTER (WHERE archived_at IS NULL AND latest_processing_status = 'failed')::int,
			COALESCE(SUM(pending_candidate_count) FILTER (WHERE archived_at IS NULL), 0)::int,
			count(*) FILTER (WHERE archived_at IS NULL AND COALESCE(license, '') = '')::int,
			count(*) FILTER (WHERE archived_at IS NULL AND dependency_status IN ('derived', 'likely_dependent'))::int,
			count(*) FILTER (WHERE archived_at IS NOT NULL)::int
		FROM visible_sources`
	if err := s.Pool.QueryRow(ctx, summaryQuery, baseArgs...).Scan(
		&summary.Total,
		&summary.PrivateCount,
		&summary.ProcessingActiveCount,
		&summary.FailedCount,
		&summary.PendingCandidatesCount,
		&summary.MissingLicenseCount,
		&summary.DerivedCount,
		&summary.ArchivedCount,
	); err != nil {
		return SourceListResult{}, err
	}

	args := append([]any{}, baseArgs...)
	where := []string{"true"}
	if !filter.IncludeArchived {
		where = append(where, "archived_at IS NULL")
	}
	if filter.Query != "" {
		normQ := identity.NormalizeArabicName(filter.Query)
		args = append(args, "%"+normQ+"%", "%"+filter.Query+"%")
		nIdx := len(args) - 1
		rIdx := len(args)
		where = append(where, fmt.Sprintf(`(
			COALESCE(normalized_title_ar, '') ILIKE $%d
			OR COALESCE(normalized_author_ar, '') ILIKE $%d
			OR title_ar ILIKE $%d
			OR COALESCE(author_ar, '') ILIKE $%d
			OR COALESCE(citation_ar, '') ILIKE $%d
			OR COALESCE(location_ar, '') ILIKE $%d
		)`, nIdx, nIdx, rIdx, rIdx, rIdx, rIdx))
	}
	if filter.SourceType != "" {
		args = append(args, filter.SourceType)
		where = append(where, fmt.Sprintf("source_type = $%d", len(args)))
	}
	if filter.Visibility != "" {
		args = append(args, filter.Visibility)
		where = append(where, fmt.Sprintf("visibility = $%d", len(args)))
	}
	if filter.DependencyStatus != "" {
		args = append(args, filter.DependencyStatus)
		where = append(where, fmt.Sprintf("dependency_status = $%d", len(args)))
	}
	if filter.ProcessingStatus != "" {
		args = append(args, filter.ProcessingStatus)
		where = append(where, fmt.Sprintf("latest_processing_status = $%d", len(args)))
	}
	if filter.MissingLicense != nil {
		if *filter.MissingLicense {
			where = append(where, "COALESCE(license, '') = ''")
		} else {
			where = append(where, "COALESCE(license, '') <> ''")
		}
	}

	orderBy := "updated_at DESC, id"
	switch filter.Sort {
	case "title":
		orderBy = "title_ar ASC, id"
	case "year":
		orderBy = "publication_date_from ASC NULLS LAST, title_ar ASC, id"
	case "citations":
		orderBy = "claim_count DESC, statement_count DESC, updated_at DESC, id"
	}

	args = append(args, filter.Limit, filter.Offset)
	limitIdx := len(args) - 1
	offsetIdx := len(args)

	listSQL := `
		WITH visible_sources AS (
			` + sourceListQuery + `
			WHERE ` + visClause + `
		)
		SELECT ` + sourceSelectColumns + `
		FROM visible_sources
		WHERE ` + strings.Join(where, " AND ") + `
		ORDER BY ` + orderBy + fmt.Sprintf(" LIMIT $%d OFFSET $%d", limitIdx, offsetIdx)

	rows, err := s.Pool.Query(ctx, listSQL, args...)
	if err != nil {
		return SourceListResult{}, err
	}
	defer rows.Close()
	items := make([]SourceView, 0)
	for rows.Next() {
		item, scanErr := scanSource(rows)
		if scanErr != nil {
			return SourceListResult{}, scanErr
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return SourceListResult{}, err
	}
	return SourceListResult{Items: items, Summary: summary}, nil
}

func (s *Service) GetSourceUsage(ctx context.Context, sourceID, actorID string) (SourceUsageView, error) {
	if err := s.ready(); err != nil {
		return SourceUsageView{}, err
	}
	sourceUUID, err := uuid.Parse(strings.TrimSpace(sourceID))
	if err != nil {
		return SourceUsageView{}, ErrNotFound
	}
	var actorUUID *uuid.UUID
	if strings.TrimSpace(actorID) != "" {
		parsed, parseErr := uuid.Parse(strings.TrimSpace(actorID))
		if parseErr != nil {
			return SourceUsageView{}, ErrForbidden
		}
		actorUUID = &parsed
	}
	var source SourceView
	if actorUUID == nil {
		source, err = s.sourceByID(ctx, s.Pool, sourceUUID)
	} else {
		source, err = s.sourceByIDAny(ctx, s.Pool, sourceUUID)
		if err == nil && source.Visibility != "public" {
			allowed, accessErr := canViewSource(ctx, s.Pool, sourceUUID, *actorUUID)
			if accessErr != nil {
				return SourceUsageView{}, accessErr
			}
			if !allowed {
				return SourceUsageView{}, ErrForbidden
			}
		}
	}
	if err != nil {
		return SourceUsageView{}, err
	}

	policy, err := visibility.Load(ctx, s.Pool, actorID)
	if err != nil {
		return SourceUsageView{}, err
	}
	usage := SourceUsageView{
		SourceID:      sourceUUID.String(),
		Claims:        make([]SourceUsageClaim, 0),
		Questions:     make([]SourceUsageQuestion, 0),
		ChartDrafts:   make([]SourceUsageDraft, 0),
		AtlasPlateKey: source.AtlasPlateKey,
	}

	claimParams := visibility.NewParams()
	srcRef := claimParams.Add(sourceUUID)
	claimPred := policy.ClaimPredicate(claimParams, "c.id")
	claimRows, err := s.Pool.Query(ctx, `
		SELECT DISTINCT ON (c.id) c.id::text, c.predicate, c.status, COALESCE(c.notes_ar, ''), c.subject_type, ev.relation
		FROM (
			SELECT ce.claim_id, ce.relation
			FROM claim_evidence ce
			LEFT JOIN source_statements ss ON ss.id = ce.source_statement_id
			LEFT JOIN source_passages sp ON sp.id = ce.source_passage_id
			WHERE COALESCE(ss.source_id, sp.source_id) = `+srcRef+`
			UNION ALL
			SELECT cce.claim_id, 'contradicts'
			FROM claim_counter_evidence cce
			LEFT JOIN source_statements ss ON ss.id = cce.source_statement_id
			LEFT JOIN source_passages sp ON sp.id = cce.source_passage_id
			WHERE COALESCE(ss.source_id, sp.source_id) = `+srcRef+`
		) ev
		JOIN claims c ON c.id = ev.claim_id
		WHERE `+claimPred+`
		ORDER BY c.id
		LIMIT 50
	`, claimParams.Args()...)
	if err != nil {
		return SourceUsageView{}, err
	}
	defer claimRows.Close()
	for claimRows.Next() {
		var row SourceUsageClaim
		if err := claimRows.Scan(&row.ID, &row.Predicate, &row.Status, &row.NotesAR, &row.SubjectType, &row.Relation); err != nil {
			return SourceUsageView{}, err
		}
		usage.Claims = append(usage.Claims, row)
	}
	if err := claimRows.Err(); err != nil {
		return SourceUsageView{}, err
	}

	qRows, err := s.Pool.Query(ctx, `
		SELECT q.id::text, q.title_ar, q.status
		FROM question_sources qs
		JOIN open_questions q ON q.id = qs.question_id
		WHERE qs.source_id = $1
		ORDER BY q.updated_at DESC
		LIMIT 50
	`, sourceUUID)
	if err != nil {
		return SourceUsageView{}, err
	}
	defer qRows.Close()
	for qRows.Next() {
		var row SourceUsageQuestion
		if err := qRows.Scan(&row.ID, &row.TitleAR, &row.Status); err != nil {
			return SourceUsageView{}, err
		}
		usage.Questions = append(usage.Questions, row)
	}
	if err := qRows.Err(); err != nil {
		return SourceUsageView{}, err
	}

	if actorUUID != nil {
		canReview, revErr := canManageSource(ctx, s.Pool, sourceUUID, *actorUUID)
		if revErr != nil {
			return SourceUsageView{}, revErr
		}
		if canReview {
			dRows, err := s.Pool.Query(ctx, `
				SELECT d.id::text, d.source_file_id::text, d.title_ar, d.state, COALESCE(d.tree_id::text, '')
				FROM source_tree_drafts d
				JOIN source_files f ON f.id = d.source_file_id
				WHERE f.source_id = $1
				ORDER BY d.updated_at DESC
				LIMIT 20
			`, sourceUUID)
			if err != nil {
				return SourceUsageView{}, err
			}
			defer dRows.Close()
			for dRows.Next() {
				var row SourceUsageDraft
				if err := dRows.Scan(&row.ID, &row.FileID, &row.TitleAR, &row.State, &row.TreeID); err != nil {
					return SourceUsageView{}, err
				}
				usage.ChartDrafts = append(usage.ChartDrafts, row)
			}
			if err := dRows.Err(); err != nil {
				return SourceUsageView{}, err
			}
		}
	}

	if err := s.Pool.QueryRow(ctx, `
		SELECT
			(SELECT count(*) FROM spatial_evidence se JOIN source_passages sp ON sp.id = se.source_passage_id WHERE sp.source_id = $1)::int,
			(SELECT count(*) FROM atlas_source_occurrences aso JOIN atlas_source_item_revisions air ON air.id = aso.item_revision_id JOIN atlas_source_items asi ON asi.id = air.item_id WHERE asi.source_id = $1)::int
	`, sourceUUID).Scan(&usage.SpatialEvidenceCount, &usage.AtlasOccurrenceCount); err != nil {
		return SourceUsageView{}, err
	}
	return usage, nil
}

func (s *Service) GetSourceHistory(ctx context.Context, sourceID, actorID string) ([]SourceHistoryItem, error) {
	if err := s.ready(); err != nil {
		return nil, err
	}
	sourceUUID, actorUUID, err := parseActorResource(sourceID, actorID)
	if err != nil {
		return nil, err
	}
	allowed, err := canManageSource(ctx, s.Pool, sourceUUID, actorUUID)
	if err != nil {
		return nil, err
	}
	if !allowed {
		return nil, ErrForbidden
	}
	rows, err := s.Pool.Query(ctx, `
		SELECT id::text, actor_id, action, entity_type, entity_id::text, before_value, after_value, created_at
		FROM audit_log
		WHERE (entity_type = 'source' AND entity_id = $1)
		   OR (entity_type IN ('source_passage', 'source_statement') AND after_value->>'source_id' = $1::text)
		ORDER BY created_at DESC, id DESC
		LIMIT 100
	`, sourceUUID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]SourceHistoryItem, 0)
	for rows.Next() {
		var item SourceHistoryItem
		var actor pgtype.UUID
		var beforeRaw, afterRaw []byte
		if err := rows.Scan(&item.ID, &actor, &item.Action, &item.EntityType, &item.EntityID, &beforeRaw, &afterRaw, &item.CreatedAt); err != nil {
			return nil, err
		}
		item.ActorID = uuidString(actor)
		if len(beforeRaw) > 0 {
			item.BeforeValue = json.RawMessage(beforeRaw)
		}
		if len(afterRaw) > 0 {
			item.AfterValue = json.RawMessage(afterRaw)
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (s *Service) GetLineageOverview(ctx context.Context, actorID string) (LineageOverviewView, error) {
	if err := s.ready(); err != nil {
		return LineageOverviewView{}, err
	}
	policy, err := visibility.Load(ctx, s.Pool, actorID)
	if err != nil {
		return LineageOverviewView{}, err
	}
	result := LineageOverviewView{
		Dependencies:  make([]ArchiveDependencyEdge, 0),
		ReuseClusters: make([]ArchiveReuseCluster, 0),
	}

	depParams := visibility.NewParams()
	srcPred := policy.SourcePredicate(depParams, "s1.id")
	depPred := policy.SourcePredicate(depParams, "s2.id")
	depRows, err := s.Pool.Query(ctx, `
		SELECT sd.id::text, sd.source_id::text, s1.title_ar, sd.depends_on_source_id::text, s2.title_ar,
		       sd.dependency_type, sd.status,
		       CASE WHEN (sd.signal_data->>'confidence') ~ '^[0-9]+(\.[0-9]+)?$' THEN (sd.signal_data->>'confidence')::double precision ELSE 0 END,
		       COALESCE(sd.evidence_ar, ''),
		       COALESCE(sd.reviewed_at, sd.created_at)
		FROM source_dependencies sd
		JOIN sources s1 ON s1.id = sd.source_id
		JOIN sources s2 ON s2.id = sd.depends_on_source_id
		WHERE `+srcPred+` AND `+depPred+`
		ORDER BY CASE sd.status WHEN 'confirmed' THEN 0 WHEN 'needs_review' THEN 1 ELSE 2 END, COALESCE(sd.reviewed_at, sd.created_at) DESC
		LIMIT 100
	`, depParams.Args()...)
	if err != nil {
		return LineageOverviewView{}, err
	}
	defer depRows.Close()
	for depRows.Next() {
		var row ArchiveDependencyEdge
		if err := depRows.Scan(&row.ID, &row.SourceID, &row.SourceTitleAR, &row.DependsOnSourceID, &row.DependsOnSourceTitle, &row.DependencyType, &row.Status, &row.Confidence, &row.EvidenceAR, &row.UpdatedAt); err != nil {
			return LineageOverviewView{}, err
		}
		result.Dependencies = append(result.Dependencies, row)
	}
	if err := depRows.Err(); err != nil {
		return LineageOverviewView{}, err
	}

	reuseParams := visibility.NewParams()
	rSrcPred := policy.SourcePredicate(reuseParams, "s.id")
	clusterRows, err := s.Pool.Query(ctx, `
		SELECT c.id::text,
		       count(m.passage_id)::int AS member_count,
		       count(DISTINCT s.id)::int AS source_count,
		       ARRAY_AGG(DISTINCT s.id::text) AS source_ids,
		       ARRAY_AGG(DISTINCT s.title_ar) AS source_titles,
		       COALESCE(MIN(LEFT(sp.text_ar, 180)), '') AS sample_passage
		FROM text_reuse_clusters c
		JOIN text_reuse_members m ON m.cluster_id = c.id
		JOIN source_passages sp ON sp.id = m.passage_id
		JOIN sources s ON s.id = sp.source_id
		WHERE `+rSrcPred+`
		GROUP BY c.id
		HAVING count(DISTINCT s.id) >= 2
		ORDER BY source_count DESC, member_count DESC, c.id
		LIMIT 50
	`, reuseParams.Args()...)
	if err != nil {
		return LineageOverviewView{}, err
	}
	defer clusterRows.Close()
	for clusterRows.Next() {
		var row ArchiveReuseCluster
		if err := clusterRows.Scan(&row.ID, &row.MemberCount, &row.SourceCount, &row.SourceIDs, &row.SourceTitlesAR, &row.SamplePassageAR); err != nil {
			return LineageOverviewView{}, err
		}
		result.ReuseClusters = append(result.ReuseClusters, row)
	}
	if err := clusterRows.Err(); err != nil {
		return LineageOverviewView{}, err
	}
	return result, nil
}
