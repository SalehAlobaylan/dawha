package sourceprocessing

import (
	"context"
	"encoding/json"

	"github.com/jackc/pgx/v5"
)

// Triage application (plan 037, Stage 5): derive each suggestion's lane from
// measured signals and persist it with its reasons. The lane is ADVISORY —
// it re-orders the review queue and pre-checks Lane-1 rows in the UI; it
// never writes a person and never hides evidence. The suggested TEXT stays
// exactly as the reading produced it.

const triageLaneVersion = "triage-lane-v1"

type triageCandidateRow struct {
	suggestionID string
	outcome      string
	textAR       string
	agreement    float64
	viewCount    int
	alternatives []string
}

// applyNameRunTriage computes and persists lanes for every suggestion this
// run read. It runs as its OWN transaction per batch so a large run's triage
// is itself resumable (the stage checkpoint in pipeline_state records the
// lane histogram).
func (s *Service) applyNameRunTriage(ctx context.Context, work *nameReadingWork, run NameReadingRun) error {
	if s == nil || s.Pool == nil {
		return ErrDatabaseUnavailable
	}
	return s.nameTransaction(ctx, work, func(tx pgx.Tx) error {
		candidates, err := runTriageCandidates(ctx, tx, run.ID)
		if err != nil {
			return err
		}
		lexicon, err := loadNameLexicon(ctx, tx, run.FileID)
		if err != nil {
			return err
		}
		lexiconKeys := nameLexiconKeySet(lexicon)
		lanes := map[string]int{}
		for _, candidate := range candidates {
			signals := triageSignalsFor(candidate, lexiconKeys)
			lane, reasons := TriageLane(signals)
			lanes[lane]++
			payload := mustJSON(map[string]any{
				"version": triageLaneVersion,
				"reasons": reasons,
				"signals": map[string]any{
					"agreements":   signals.Agreements,
					"agreement":    candidate.agreement,
					"lexiconMatch": signals.LexiconMatch,
					"outcome":      candidate.outcome,
					"crossModel":   signals.CrossModel,
				},
			})
			if _, err := tx.Exec(ctx, `UPDATE source_tree_suggestions SET triage_lane=$2, triage=$3, updated_at=now() WHERE id=$1 AND status='suggested' AND superseded_at IS NULL`,
				candidate.suggestionID, lane, payload); err != nil {
				return err
			}
		}
		// The lane histogram lands in the stage checkpoint the caller marks.
		return s.recordTriageHistogram(ctx, tx, run, lanes)
	})
}

func (s *Service) recordTriageHistogram(ctx context.Context, tx pgx.Tx, run NameReadingRun, lanes map[string]int) error {
	var raw []byte
	if err := tx.QueryRow(ctx, `SELECT pipeline_state FROM source_name_reading_runs WHERE id=$1 FOR UPDATE`, run.ID).Scan(&raw); err != nil {
		return err
	}
	state := decodePipelineState(raw)
	state.Lanes = lanes
	if state.Stages == nil {
		state.Stages = map[string]PipelineStageState{}
	}
	state.Stages[PipelineStageTriage] = PipelineStageState{Status: "complete", Counts: lanes}
	encoded, err := json.Marshal(state)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `UPDATE source_name_reading_runs SET pipeline_state=$2, updated_at=now() WHERE id=$1`, run.ID, encoded)
	return err
}

// runTriageCandidates reads the run's latest reading per suggestion.
func runTriageCandidates(ctx context.Context, tx pgx.Tx, runID string) ([]triageCandidateRow, error) {
	rows, err := tx.Query(ctx, `
 SELECT u.suggestion_id::text, r.outcome, COALESCE(r.text_ar,''), COALESCE(r.measured_agreement,0), COALESCE(jsonb_array_length(r.alternatives),0)
 FROM source_name_reading_units u
 JOIN source_name_readings r ON r.unit_id=u.id
 WHERE u.run_id=$1 AND u.stage='read' AND u.suggestion_id IS NOT NULL AND r.attempt=(SELECT MAX(attempt) FROM source_name_readings WHERE unit_id=u.id)`, runID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	candidates := []triageCandidateRow{}
	for rows.Next() {
		var candidate triageCandidateRow
		var alternatives int
		if err := rows.Scan(&candidate.suggestionID, &candidate.outcome, &candidate.textAR, &candidate.agreement, &alternatives); err != nil {
			return nil, err
		}
		candidate.viewCount = max(1, alternatives)
		candidates = append(candidates, candidate)
	}
	return candidates, rows.Err()
}

// triageSignalsFor maps a candidate row to the lane signals.
func triageSignalsFor(candidate triageCandidateRow, lexiconKeys map[string]bool) TriageSignals {
	readable := candidate.outcome == "readable"
	return TriageSignals{
		Agreements:        candidate.viewCount,
		CrossModel:        false, // cross-model agreement requires a hosted tier read; local views are one model
		ConsensusText:     candidate.textAR,
		LexiconMatch:      readable && lexiconKeys[nameCanonical(candidate.textAR)],
		ReadOnly:          true,
		ReadingUnreadable: !readable && candidate.outcome != "manual_review",
	}
}

// nameLexiconKeySet reduces the lexicon entries to canonical keys.
func nameLexiconKeySet(lexicon NameLexicon) map[string]bool {
	keys := make(map[string]bool, len(lexicon.Entries))
	for _, entry := range lexicon.Entries {
		keys[nameCanonical(entry.Value)] = true
	}
	return keys
}
