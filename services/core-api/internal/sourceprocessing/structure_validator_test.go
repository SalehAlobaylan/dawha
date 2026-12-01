package sourceprocessing

import "testing"

func chain() []StructureNode {
	return []StructureNode{
		{ID: "root", FullAr: "صالح"},
		{ID: "son", FullAr: "محمد بن صالح"},
		{ID: "grandson", FullAr: "خالد بن محمد"},
	}
}

func TestValidateStructureCleanChainHasNoFindings(t *testing.T) {
	nodes := chain()
	edges := []StructureEdge{
		{ParentID: "root", ChildID: "son"},
		{ParentID: "son", ChildID: "grandson"},
	}
	findings := ValidateStructure(nodes, edges)
	if len(findings) != 0 {
		t.Fatalf("clean chain must have no findings: %+v", findings)
	}
}

func TestValidateStructureCycles(t *testing.T) {
	nodes := []StructureNode{
		{ID: "a", FullAr: "أ"},
		{ID: "b", FullAr: "ب"},
	}
	edges := []StructureEdge{
		{ParentID: "a", ChildID: "b"},
		{ParentID: "b", ChildID: "a"},
	}
	findings := ValidateStructure(nodes, edges)
	if !containsFinding(findings, FindingCycle) {
		t.Fatalf("cycle must be flagged: %+v", findings)
	}
}

func TestValidateStructureDegreeAnomalies(t *testing.T) {
	nodes := []StructureNode{{ID: "child", FullAr: "ولد"}}
	edges := []StructureEdge{
		{ParentID: "p1", ChildID: "child"},
		{ParentID: "p2", ChildID: "child"},
		{ParentID: "p3", ChildID: "child"},
	}
	nodes = append(nodes, StructureNode{ID: "p1"}, StructureNode{ID: "p2"}, StructureNode{ID: "p3"})
	findings := ValidateStructure(nodes, edges)
	if !containsFinding(findings, FindingTooManyParents) {
		t.Fatalf("3 parents must be flagged: %+v", findings)
	}
}

func TestValidateStructureOrphanSubtree(t *testing.T) {
	names := chain()
	orphans := []StructureNode{
		{ID: "isolated1", FullAr: "غ"},
		{ID: "isolated2", FullAr: "ع"},
	}
	edges := []StructureEdge{
		{ParentID: "root", ChildID: "son"},
		{ParentID: "isolated1", ChildID: "isolated2"},
	}
	findings := ValidateStructure(append(names, orphans...), edges)
	if !containsFinding(findings, FindingOrphanSubtree) {
		t.Fatalf("orphan subtree must be flagged: %+v", findings)
	}
}

func TestValidateStructurePatrilinealMismatch(t *testing.T) {
	nodes := []StructureNode{
		{ID: "father", FullAr: "خالد"},
		{ID: "son", FullAr: "محمد بن صالح"},
	}
	edges := []StructureEdge{{ParentID: "father", ChildID: "son"}}
	findings := ValidateStructure(nodes, edges)
	if !containsFinding(findings, FindingPatrilineal) {
		t.Fatalf("patrilineal mismatch must be flagged: %+v", findings)
	}
}

func TestValidateStructurePatrilineMatchWhenNamesAgree(t *testing.T) {
	nodes := []StructureNode{
		{ID: "father", FullAr: "صالح"},
		{ID: "son", FullAr: "محمد بن صالح"},
	}
	edges := []StructureEdge{{ParentID: "father", ChildID: "son"}}
	findings := ValidateStructure(nodes, edges)
	if containsFinding(findings, FindingPatrilineal) {
		t.Fatalf("a matching patronymic must pass: %+v", findings)
	}
}

func TestTriageLanePolicyOrder(t *testing.T) {
	// Unreadable is lane 3, always.
	lane, _ := TriageLane(TriageSignals{ReadingUnreadable: true, CrossModel: true, LexiconMatch: true})
	if lane != TriageLaneManualReview {
		t.Fatalf("unreadable must be manual review: %s", lane)
	}
	// Structural flags override agreement.
	lane, _ = TriageLane(TriageSignals{CrossModel: true, LexiconMatch: true, StructuralFlags: []string{FindingCycle}})
	if lane != TriageLaneManualReview {
		t.Fatalf("cycle must be manual review: %s", lane)
	}
	// Cross-model + lexicon = auto-verified.
	lane, _ = TriageLane(TriageSignals{CrossModel: true, LexiconMatch: true, Agreements: 2, ConsensusText: "محمد"})
	if lane != TriageLaneAutoVerified {
		t.Fatalf("cross-model + lexicon must auto-verify: %s", lane)
	}
	// Single model with lexicon = quick confirm.
	lane, _ = TriageLane(TriageSignals{Agreements: 3, LexiconMatch: true, ReadOnly: true})
	if lane != TriageLaneQuickConfirm {
		t.Fatalf("single-model reading must stay in quick confirm: %s", lane)
	}
	// Weak signals = manual review, never auto.
	lane, _ = TriageLane(TriageSignals{Agreements: 1})
	if lane == TriageLaneAutoVerified {
		t.Fatal("single weak reading must never auto-verify")
	}
	// High-impact root is manual even when everything agrees.
	lane, _ = TriageLane(TriageSignals{CrossModel: true, LexiconMatch: true, HighImpactRoot: true})
	if lane != TriageLaneManualReview {
		t.Fatalf("high-impact root must be manual review: %s", lane)
	}
}

func containsFinding(findings []StructureFinding, code string) bool {
	for _, finding := range findings {
		if finding.Code == code {
			return true
		}
	}
	return false
}

func TestHighImpactRootDetection(t *testing.T) {
	nodes := []StructureNode{{ID: "root"}}
	edges := make([]StructureEdge, 0, 26)
	for index := 0; index < 26; index++ {
		nodes = append(nodes, StructureNode{ID: nodeID("child", index)})
		edges = append(edges, StructureEdge{ParentID: "root", ChildID: nodeID("child", index)})
	}
	findings := ValidateStructure(nodes, edges)
	if !containsFinding(findings, FindingHighImpactRoot) {
		t.Fatalf("a fanout over %d must flag the root: %+v", nodeHighImpactFanout, findings)
	}
	if !containsFinding(findings, FindingTooManyChildren) {
		t.Fatal("fanout over the degree cap must also flag the degree anomaly")
	}
}

func nodeID(prefix string, index int) string {
	return prefix + "-" + string(rune('a'+index%26)) + string(rune('a'+index/26))
}
