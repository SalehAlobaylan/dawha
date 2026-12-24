package sourceprocessing

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestValidateTreeBundleAndCorpusWrite(t *testing.T) {
	bundle := TreeBundle{
		SchemaVersion: TreeBundleVersion,
		Source: TreeBundleSource{
			TitleAR:       "شجرة أسرة الجاسر",
			PageNumber:    1,
			ImageWidthPx:  1708,
			ImageHeightPx: 2592,
			Extractor:     "mcp_agent",
			Model:         "gemini-2.5-pro",
		},
		Nodes: []TreeBundleNode{
			{ID: "N012", Name: "جاسر", NodeType: "trunk", X: 840, Y: 1740, Confidence: "high"},
			{ID: "M001", Name: "محمد", ParentID: "N012", NodeType: "father", X: 960, Y: 1420, Confidence: "high"},
			{ID: "M002", Name: "عبدالكريم", ParentID: "M001", NodeType: "leaf", X: 990, Y: 1200, Confidence: "medium"},
		},
	}

	report := ValidateTreeBundle(bundle)
	if !report.Valid {
		t.Fatalf("expected valid bundle, got findings=%+v dups=%v missing=%v", report.Findings, report.DuplicateIDs, report.MissingParents)
	}
	if report.NodeCount != 3 || report.QuickConfirmCount != 2 || report.ManualReviewCount != 1 {
		t.Fatalf("unexpected triage counts: %+v", report)
	}

	sug := BundleNodeToSuggestionInput(bundle, bundle.Nodes[1])
	if sug.OccurrenceID != "bundle:M001" || sug.SuggestedTextAR != "محمد" || sug.ReadingMethod != "mcp_agent" {
		t.Fatalf("unexpected suggestion conversion: %+v", sug)
	}

	tmp := t.TempDir()
	sha, wroteSVG, err := WriteBundleToCorpusStore(tmp, bundle)
	if err != nil || !wroteSVG || len(sha) != 64 {
		t.Fatalf("expected corpus write success, got sha=%q svg=%v err=%v", sha, wroteSVG, err)
	}
	svgBytes, err := os.ReadFile(filepath.Join(tmp, "tree-corpus", sha, "after", "vector_tree.svg"))
	if err != nil {
		t.Fatalf("read vector_tree.svg: %v", err)
	}
	if !strings.Contains(string(svgBytes), "جاسر") || !strings.Contains(string(svgBytes), "<line") {
		t.Fatalf("expected SVG to contain nodes and parent edges")
	}
}

func TestValidateTreeBundleDetectsCycleAndMissingParent(t *testing.T) {
	bad := TreeBundle{
		SchemaVersion: TreeBundleVersion,
		Nodes: []TreeBundleNode{
			{ID: "A", Name: "أحمد", ParentID: "B", Confidence: "high"},
			{ID: "B", Name: "صالح", ParentID: "A", Confidence: "high"},
			{ID: "C", Name: "خالد", ParentID: "MISSING", Confidence: "high"},
		},
	}
	report := ValidateTreeBundle(bad)
	if report.Valid {
		t.Fatalf("expected invalid report for cycle + missing parent")
	}
	if len(report.MissingParents) != 1 {
		t.Fatalf("expected 1 missing parent, got %v", report.MissingParents)
	}
}
