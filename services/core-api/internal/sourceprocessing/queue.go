package sourceprocessing

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
)

// ProcessingQueueItem represents a single source file and its latest processing
// and name-reading runs across all sources visible to the actor.
type ProcessingQueueItem struct {
	FileID             string    `json:"fileId"`
	SourceID           string    `json:"sourceId"`
	SourceTitleAR      string    `json:"sourceTitleAr"`
	SourceType         string    `json:"sourceType"`
	OriginalFilenameAR string    `json:"originalFilenameAr"`
	MimeType           string    `json:"mimeType"`
	ByteSize           int64     `json:"byteSize"`
	FileStatus         string    `json:"fileStatus"`
	ProcessingError    string    `json:"processingError,omitempty"`
	RunID              string    `json:"runId,omitempty"`
	RunKind            string    `json:"runKind,omitempty"`
	RunStatus          string    `json:"runStatus,omitempty"`
	PageCount          int       `json:"pageCount"`
	PassageCount       int       `json:"passageCount"`
	CandidateCount     int       `json:"candidateCount"`
	NameReadingRunID   string    `json:"nameReadingRunId,omitempty"`
	NameReadingStatus  string    `json:"nameReadingStatus,omitempty"`
	NameReadingStage   string    `json:"nameReadingStage,omitempty"`
	DetectedNames      int       `json:"detectedNames"`
	NamedCount         int       `json:"namedCount"`
	UpdatedAt          time.Time `json:"updatedAt"`
}

func (s *Service) ListProcessingQueue(ctx context.Context, actorID, statusFilter, sourceIDFilter string, limit int) ([]ProcessingQueueItem, error) {
	if err := s.databaseReady(); err != nil {
		return nil, err
	}
	actorUUID, err := uuid.Parse(strings.TrimSpace(actorID))
	if err != nil {
		return nil, ErrForbidden
	}
	statusFilter = strings.TrimSpace(statusFilter)
	if statusFilter != "" {
		switch statusFilter {
		case "queued", "running", "failed", "succeeded":
		default:
			return nil, ErrValidation
		}
	}
	if limit <= 0 {
		limit = 100
	}
	if limit > 200 {
		limit = 200
	}

	args := []any{actorUUID}
	where := []string{`(s.created_by = $1 OR EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = $1 AND ur.role IN ('collaborator', 'researcher', 'moderator', 'admin')))`}

	if sourceIDFilter = strings.TrimSpace(sourceIDFilter); sourceIDFilter != "" {
		parsedSource, parseErr := uuid.Parse(sourceIDFilter)
		if parseErr != nil {
			return nil, ErrValidation
		}
		args = append(args, parsedSource)
		where = append(where, fmt.Sprintf("s.id = $%d", len(args)))
	}
	if statusFilter != "" {
		args = append(args, statusFilter)
		idx := len(args)
		where = append(where, fmt.Sprintf("(f.processing_status = $%d OR COALESCE(nr.status, '') = $%d)", idx, idx))
	}
	args = append(args, limit)
	limitIdx := len(args)

	query := `
		SELECT f.id::text, s.id::text, s.title_ar, s.source_type,
		       COALESCE(f.original_filename_ar, ''), COALESCE(f.mime_type, ''), COALESCE(f.byte_size, 0),
		       f.processing_status, COALESCE(f.processing_error, ''),
		       COALESCE(r.id::text, ''), COALESCE(r.run_kind, ''), COALESCE(r.status, ''),
		       COALESCE(r.page_count, 0), COALESCE(r.passage_count, 0), COALESCE(r.candidate_count, 0),
		       COALESCE(nr.id::text, ''), COALESCE(nr.status, ''), COALESCE(nr.stage, ''),
		       COALESCE(nr.detected, 0), COALESCE(nr.named, 0),
		       GREATEST(
		           COALESCE(f.processed_at, f.created_at),
		           COALESCE(r.updated_at, COALESCE(f.processed_at, f.created_at)),
		           COALESCE(nr.updated_at, COALESCE(f.processed_at, f.created_at))
		       ) AS effective_updated_at
		FROM source_files f
		JOIN sources s ON s.id = f.source_id
		LEFT JOIN LATERAL (
			SELECT id, run_kind, status, page_count, passage_count, candidate_count, updated_at
			FROM source_processing_runs
			WHERE source_file_id = f.id
			ORDER BY created_at DESC, id DESC
			LIMIT 1
		) r ON true
		LEFT JOIN LATERAL (
			SELECT id, status, stage, detected, named, updated_at
			FROM source_name_reading_runs
			WHERE source_file_id = f.id
			ORDER BY created_at DESC, id DESC
			LIMIT 1
		) nr ON true
		WHERE ` + strings.Join(where, " AND ") + `
		ORDER BY
			CASE
				WHEN f.processing_status = 'failed' OR nr.status = 'failed' THEN 0
				WHEN f.processing_status IN ('running', 'queued') OR nr.status IN ('running', 'queued') THEN 1
				ELSE 2
			END,
			effective_updated_at DESC,
			f.id
		LIMIT $` + fmt.Sprintf("%d", limitIdx)

	rows, err := s.Pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]ProcessingQueueItem, 0)
	for rows.Next() {
		var item ProcessingQueueItem
		if err := rows.Scan(
			&item.FileID, &item.SourceID, &item.SourceTitleAR, &item.SourceType,
			&item.OriginalFilenameAR, &item.MimeType, &item.ByteSize,
			&item.FileStatus, &item.ProcessingError,
			&item.RunID, &item.RunKind, &item.RunStatus,
			&item.PageCount, &item.PassageCount, &item.CandidateCount,
			&item.NameReadingRunID, &item.NameReadingStatus, &item.NameReadingStage,
			&item.DetectedNames, &item.NamedCount,
			&item.UpdatedAt,
		); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}
