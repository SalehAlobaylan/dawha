package sourceprocessing

import (
	"context"
	"encoding/json"
	"time"

	"github.com/jackc/pgx/v5"
)

// The pipeline's resumable stage machine (plan 037, Stage 6 item 2).
//
// A run walks preflight → localise → read_tier1 → read_tier2 → structure →
// triage, and every transition is CHECKPOINTED into
// source_name_reading_runs.pipeline_state in the same transaction as the
// work it describes. A crashed run restarts at its last checkpoint instead
// of re-paying for work it already did; the front end reads the same state
// for live progress and the cost preview.

const (
	PipelineStagePreflight = "preflight"
	PipelineStageLocalise  = "localise"
	PipelineStageReadT1    = "read_tier1"
	PipelineStageReadT2    = "read_tier2"
	PipelineStageStructure = "structure"
	PipelineStageTriage    = "triage"
)

// pipelineStageOrder is the machine's fixed order. A stage may only be
// marked complete after its predecessors; on restart the walker skips
// completed stages.
var pipelineStageOrder = []string{
	PipelineStagePreflight,
	PipelineStageLocalise,
	PipelineStageReadT1,
	PipelineStageReadT2,
	PipelineStageStructure,
	PipelineStageTriage,
}

// PipelineStageState is one stage's checkpoint.
type PipelineStageState struct {
	Status    string          `json:"status"` // running | complete | skipped
	Counts    map[string]int  `json:"counts,omitempty"`
	Models    map[string]bool `json:"models,omitempty"`
	DurationMS int64          `json:"durationMs,omitempty"`
	Error     string          `json:"error,omitempty"`
}

// PipelineState is the machine as persisted on the run row.
type PipelineState struct {
	Stages        map[string]PipelineStageState `json:"stages"`
	RoutePlan     string                        `json:"routePlan,omitempty"`   // chart_class from preflight
	Feasibility   string                        `json:"feasibility,omitempty"`
	Lanes         map[string]int                `json:"lanes,omitempty"`
	StructuredFindings []StructureFinding       `json:"structureFindings,omitempty"`
}

func newPipelineState() PipelineState {
	return PipelineState{Stages: map[string]PipelineStageState{}}
}

func decodePipelineState(raw []byte) PipelineState {
	state := newPipelineState()
	if len(raw) == 0 {
		return state
	}
	if err := json.Unmarshal(raw, &state); err != nil {
		return newPipelineState()
	}
	if state.Stages == nil {
		state.Stages = map[string]PipelineStageState{}
	}
	return state
}

// pipelineStageComplete reports whether a stage's checkpoint is complete.
func (s PipelineState) pipelineStageComplete(stage string) bool {
	return s.Stages[stage].Status == "complete" || s.Stages[stage].Status == "skipped"
}

// NextPipelineStage walks the machine; "" means the machine has finished.
func (s PipelineState) NextPipelineStage() string {
	for _, stage := range pipelineStageOrder {
		if !s.pipelineStageComplete(stage) {
			return stage
		}
	}
	return ""
}

// markPipelineStage writes one stage's checkpoint in the caller's
// transaction, guarding the state merge behind the run's row lock in the
// same transaction the work runs in.
func markPipelineStage(ctx context.Context, tx pgx.Tx, runID, stage string, mutate func(*PipelineStageState)) error {
	var raw []byte
	if err := tx.QueryRow(ctx, `SELECT pipeline_state FROM source_name_reading_runs WHERE id=$1 FOR UPDATE`, runID).Scan(&raw); err != nil {
		return err
	}
	state := decodePipelineState(raw)
	stageState := state.Stages[stage]
	if mutate != nil {
		mutate(&stageState)
	}
	state.Stages[stage] = stageState
	encoded, err := json.Marshal(state)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `UPDATE source_name_reading_runs SET pipeline_state=$2, updated_at=now() WHERE id=$1`, runID, encoded)
	return err
}

// PipelineStageRunner runs one stage's work under its checkpoint, recording
// start, duration, and error into the machine.
func (s *Service) runPipelineStage(ctx context.Context, work *nameReadingWork, run NameReadingRun, stage string, body func(tx pgx.Tx) error) error {
	started := time.Now()
	err := s.nameTransaction(ctx, work, func(tx pgx.Tx) error {
		if markErr := markPipelineStage(ctx, tx, run.ID, stage, func(state *PipelineStageState) {
			state.Status = "running"
		}); markErr != nil {
			return markErr
		}
		return body(tx)
	})
	var errorText string
	if err != nil {
		errorText = nameRunErrorCode(err)
	}
	finishErr := s.nameTransaction(ctx, work, func(tx pgx.Tx) error {
		return markPipelineStage(ctx, tx, run.ID, stage, func(state *PipelineStageState) {
			if err != nil {
				state.Status = "running" // stay resumable: the stage failed, the run failed
				state.Error = errorText
				state.DurationMS = time.Since(started).Milliseconds()
				return
			}
			state.Status = "complete"
			state.DurationMS = time.Since(started).Milliseconds()
		})
	})
	if err != nil {
		return err
	}
	return finishErr
}
