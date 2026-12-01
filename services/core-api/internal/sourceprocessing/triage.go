package sourceprocessing

import "strings"

// The 3-lane confidence triage (plan 037, Stage 5).
//
// A lane is DERIVED, never self-reported: it is a function of measured
// signals only — how many independent views/models agreed, whether the
// reading matches the same-chart lexicon, and what the structural validator
// found. The lane decides how much attention a reading asks for; it never
// writes a person, and Lane-1 readings stay one click from undo.

const (
	TriageLaneAutoVerified = "auto_verified" // 🟢 Lane 1
	TriageLaneQuickConfirm = "quick_confirm" // 🟡 Lane 2
	TriageLaneManualReview = "manual_review" // 🔴 Lane 3
)

// TriageSignals is everything the lane decision is allowed to look at.
type TriageSignals struct {
	// Agreements is the number of INDEPENDENT readings that produced the
	// consensus text (multi-view views or cross-model reads).
	Agreements int
	// CrossModel marks independent MODEL families agreeing, not just views of
	// one model.
	CrossModel bool
	// ConsensusText is the consensus reading; LexiconMatch reports an
	// exact/one-flag match in the same-chart lexicon.
	ConsensusText   string
	LexiconMatch    bool
	ReadOnly        bool // single model, no second reading source at all
	StructuralFlags []string
	// HighImpactRoot marks a node whose subtree is large enough that a wrong
	// reading propagates genuinely far.
	HighImpactRoot    bool
	ReadingUnreadable bool
}

// TriageLane maps signals to a lane. The order of the rules IS the policy:
// anything structurally broken or unreadable can never auto-verify, no
// matter how much the models agree.
func TriageLane(signals TriageSignals) (string, []string) {
	reasons := []string{}
	if signals.ReadingUnreadable {
		reasons = append(reasons, "unreadable")
		return TriageLaneManualReview, reasons
	}
	if len(signals.StructuralFlags) > 0 {
		reasons = append(reasons, signals.StructuralFlags...)
		return TriageLaneManualReview, reasons
	}
	if signals.HighImpactRoot {
		reasons = append(reasons, "high_impact_root")
		return TriageLaneManualReview, reasons
	}
	if signals.CrossModel && signals.LexiconMatch {
		reasons = append(reasons, "cross_model_lexicon")
		return TriageLaneAutoVerified, reasons
	}
	if signals.Agreements >= 3 && signals.LexiconMatch && !signals.ReadOnly {
		reasons = append(reasons, "multiview_lexicon")
		return TriageLaneAutoVerified, reasons
	}
	if signals.LexiconMatch || signals.Agreements >= 2 {
		reasons = append(reasons, "partial_agreement_or_lexicon")
		return TriageLaneQuickConfirm, reasons
	}
	reasons = append(reasons, "single_model_no_lexicon")
	return TriageLaneQuickConfirm, reasons
}

// LaneIsAutoVerified reports whether a lane-string is the auto-verified lane.
func LaneIsAutoVerified(lane string) bool {
	return lane == TriageLaneAutoVerified
}

// ArabicNameHead extracts the head (given name) of a full name: the first
// field before the first بن/بنت connector.
func ArabicNameHead(fullName string) string {
	fields := splitArabicNameFields(fullName)
	if len(fields) == 0 {
		return ""
	}
	return fields[0]
}

// splitArabicNameFields splits on whitespace, keeping standalone بن / بنت
// connectors as their own tokens without corrupting names that begin with
// those letters (such as بندر or بنيان).
func splitArabicNameFields(fullName string) []string {
	return strings.Fields(strings.TrimSpace(fullName))
}

// ArabicPatronymOf extracts the ancestor segment a patronymic references:
// in "محمد بن صالح", the reference is صالح; in "فاطمة بنت محمد" it is محمد.
func ArabicPatronymOf(fullName string) string {
	fields := splitArabicNameFields(fullName)
	for index, field := range fields {
		if field != "بن" && field != "بنت" {
			continue
		}
		if index+1 < len(fields) {
			return fields[index+1]
		}
		return ""
	}
	return ""
}
