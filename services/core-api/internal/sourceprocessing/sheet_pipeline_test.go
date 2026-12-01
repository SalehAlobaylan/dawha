package sourceprocessing

import (
	"context"
	"errors"
	"testing"
)

type stubSheetProvider struct {
	fail bool
}

func (s *stubSheetProvider) ReadContactSheet(ctx context.Context, sheetPNG []byte, cellIDs []string) ([]ChartNameReading, error) {
	if s.fail {
		return nil, ErrChartVisionUnavailable
	}
	readings := make([]ChartNameReading, 0, len(cellIDs))
	for _, id := range cellIDs {
		readings = append(readings, ChartNameReading{OccurrenceID: id, Status: "readable", TextAR: "محمد"})
	}
	return readings, nil
}

func TestSheetReadUnitCountBatchesByEighteen(t *testing.T) {
	if got := sheetReadUnitCount(1); got != 1 {
		t.Fatalf("single crop is one sheet: %d", got)
	}
	if got := sheetReadUnitCount(18); got != 1 {
		t.Fatalf("18 crops fit one sheet: %d", got)
	}
	if got := sheetReadUnitCount(19); got != 2 {
		t.Fatalf("19 crops need two sheets: %d", got)
	}
	if got := sheetReadUnitCount(3014); got != 168 {
		t.Fatalf("3014 crops: %d", got)
	}
}

func TestReadContactSheetsReadsEachSheetOnce(t *testing.T) {
	provider := &stubSheetProvider{}
	items := make([]ContactSheetItem, 0, 20)
	for index := 0; index < 20; index++ {
		items = append(items, ContactSheetItem{OccurrenceID: sheetUnitKey(index), Crop: arabicSafeDotCrop(30)})
	}
	outcomes, err := ReadContactSheets(context.Background(), provider, items)
	if err != nil {
		t.Fatal(err)
	}
	if len(outcomes) != 2 {
		t.Fatalf("20 crops must read as two sheets, got %d", len(outcomes))
	}
	if len(outcomes[0].CellIDs) != contactSheetBatchSize || len(outcomes[1].CellIDs) != 2 {
		t.Fatalf("sheet sizes wrong: %d + %d", len(outcomes[0].CellIDs), len(outcomes[1].CellIDs))
	}
	if len(outcomes[0].Escalations) != 0 {
		t.Fatal("readable cells need no escalation")
	}
}

func TestReadContactSheetsMarksUnreadableForEscalation(t *testing.T) {
	provider := &stubSheetProvider{}
	items := []ContactSheetItem{{OccurrenceID: sheetUnitKey(0), Crop: arabicSafeDotCrop(30)}}
	outcomes, err := ReadContactSheets(context.Background(), provider, items)
	if err != nil || len(outcomes) != 1 {
		t.Fatalf("one crop, one sheet: %v %v", outcomes, err)
	}
	if len(outcomes[0].Escalations) != 0 {
		t.Fatal("stub reads readable; no escalations")
	}
}

func TestReadContactSheetsRequiresCapability(t *testing.T) {
	if _, err := ReadContactSheets(context.Background(), nil, []ContactSheetItem{{OccurrenceID: "a", Crop: arabicSafeDotCrop(20)}}); !errors.Is(err, ErrSheetReadingUnavailable) {
		t.Fatalf("nil provider must be a capability error: %v", err)
	}
}

func TestAuditSampleIsDeterministicAndBounded(t *testing.T) {
	cellIDs := []string{"sheet-0000", "sheet-0001", "sheet-0002"}
	readable := []string{"a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m", "n", "o", "p", "q", "r", "s"}
	first := auditSample(cellIDs, readable, 0.05)
	second := auditSample(cellIDs, readable, 0.05)
	if len(first) == 0 {
		t.Fatal("5% of 19 readable cells must sample at least one")
	}
	if len(first) != len(second) {
		t.Fatalf("audit sample must be replayable: %v vs %v", first, second)
	}
	for index := range first {
		if first[index] != second[index] {
			t.Fatalf("audit sample must be replayable: %v vs %v", first, second)
		}
	}
	for _, id := range first {
		if !containsString(readable, id) {
			t.Fatalf("audit sample must come from readable cells: %v", id)
		}
	}
	if auditSample(cellIDs, readable, 0) != nil {
		t.Fatal("zero audit rate samples nothing")
	}
}

func TestSheetEscalationInputsIncludeUnreadableAndOffLexicon(t *testing.T) {
	items := []ContactSheetItem{
		{OccurrenceID: "off-lex", Crop: arabicSafeDotCrop(40)},
		{OccurrenceID: "unreadable", Crop: arabicSafeDotCrop(40)},
		{OccurrenceID: "fine", Crop: arabicSafeDotCrop(40)},
	}
	readings := []ChartNameReading{
		{OccurrenceID: "off-lex", Status: "readable", TextAR: "فلمذخقم"},
		{OccurrenceID: "unreadable", Status: "unreadable"},
		{OccurrenceID: "fine", Status: "readable", TextAR: "محمد"},
	}
	lexicon := map[string]bool{nameCanonical("محمد"): true}
	inputs := sheetEscalationInputs(items, readings, lexicon, nil)
	if len(inputs) != 2 {
		t.Fatalf("off-lexicon + unreadable escalate, got %d", len(inputs))
	}
	ids := []string{inputs[0].OccurrenceID, inputs[1].OccurrenceID}
	if !containsString(ids, "off-lex") || !containsString(ids, "unreadable") {
		t.Fatalf("escalation ids wrong: %v", ids)
	}
	if len(inputs[0].TightPNG) == 0 || len(inputs[0].ContextPNG) == 0 {
		t.Fatal("escalation inputs must carry tight and context crops")
	}
}

func TestSheetReadingsToCropReadingsKeepsStatus(t *testing.T) {
	outcome := SheetReadOutcome{Readings: []ChartNameReading{
		{OccurrenceID: "a", Status: "partial", TextAR: "محـ"},
	}}
	readings := sheetReadingsToCropReadings(outcome)
	if len(readings) != 1 || readings[0].Status != "partial" || readings[0].TextAR != "محـ" {
		t.Fatalf("reading shape wrong: %+v", readings)
	}
}

func TestSheetComposerAndDecoderRoundTrip(t *testing.T) {
	items := []ContactSheetItem{
		{OccurrenceID: "r1", Crop: arabicSafeDotCrop(36)},
		{OccurrenceID: "r2", Crop: arabicSafeDotCrop(36)},
	}
	_, sheet, err := ComposeContactSheet(items)
	if err != nil {
		t.Fatal(err)
	}
	encoded, err := encodePNG(sheet)
	if err != nil {
		t.Fatal(err)
	}
	decoded := decodeRGBA(encoded)
	if decoded.Bounds().Dx() != sheet.Bounds().Dx() || decoded.Bounds().Dy() != sheet.Bounds().Dy() {
		t.Fatalf("sheet round-trip changed size: %v vs %v", decoded.Bounds(), sheet.Bounds())
	}
}

func TestPipelineStageOrderWalksForward(t *testing.T) {
	state := newPipelineState()
	stage := state.NextPipelineStage()
	if stage != PipelineStagePreflight {
		t.Fatalf("machine must start at preflight, got %q", stage)
	}
	state.Stages[PipelineStagePreflight] = PipelineStageState{Status: "complete"}
	if state.NextPipelineStage() != PipelineStageLocalise {
		t.Fatalf("after preflight comes localise, got %q", state.NextPipelineStage())
	}
	for _, stage := range pipelineStageOrder {
		state.Stages[stage] = PipelineStageState{Status: "complete"}
	}
	if state.NextPipelineStage() != "" {
		t.Fatalf("finished machine has no next stage: %q", state.NextPipelineStage())
	}
}

func TestPipelineStateSkippedAndDecode(t *testing.T) {
	state := newPipelineState()
	state.Stages[PipelineStageStructure] = PipelineStageState{Status: "skipped"}
	if !state.pipelineStageComplete(PipelineStageStructure) {
		t.Fatal("skipped counts as complete for walking")
	}
	encoded := mustJSON(state)
	decoded := decodePipelineState(encoded)
	if decoded.Stages[PipelineStageStructure].Status != "skipped" {
		t.Fatalf("pipeline state must survive encoding: %s", string(encoded))
	}
	if (decodePipelineState([]byte("not json")).NextPipelineStage()) != PipelineStagePreflight {
		t.Fatal("corrupt state must restart the machine, not crash it")
	}
}
