package sourceprocessing

import (
	"testing"
)

func TestArabicSimilarityDotSlipStaysHigh(t *testing.T) {
	if got := ArabicNameSimilarity("باب", "بات"); got < 0.9 {
		t.Fatalf("dot slip similarity too low: %v", got)
	}
	if got := ArabicNameSimilarity("حج", "حخ"); got < 0.9 {
		t.Fatalf("single dot slip too low: %v", got)
	}
	if got := ArabicNameSimilarity("جح", "حخ"); got < 0.8 {
		t.Fatalf("double dot slip too low: %v", got)
	}
}

func TestArabicSimilaritySpacingVariantStaysNearOne(t *testing.T) {
	if got := ArabicNameSimilarity("عبدالله", "عبد الله"); got < 0.94 {
		t.Fatalf("spacing variant too low: %v", got)
	}
	if got := ArabicNameSimilarity("عبدالله", "عبد الله"); got > 1.0 {
		t.Fatalf("similarity above 1: %v", got)
	}
}

func TestArabicSimilarityDifferentNamesStayLow(t *testing.T) {
	if got := ArabicNameSimilarity("محمد", "خالد"); got > 0.45 {
		t.Fatalf("different names too similar: %v", got)
	}
}

func TestArabicWeightedEditDistanceIsSymmetricOverDotGroups(t *testing.T) {
	forward := ArabicWeightedEditDistance("بتب", "بتت")
	backward := ArabicWeightedEditDistance("بتت", "بتب")
	if forward != backward {
		t.Fatalf("dot-group distance is asymmetric: %v vs %v", forward, backward)
	}
}

func TestPatronymExtraction(t *testing.T) {
	if got := ArabicPatronymOf("محمد بن صالح"); got != "صالح" {
		t.Fatalf("patronym wrong: %q", got)
	}
	if got := ArabicPatronymOf("فاطمة بنت محمد"); got != "محمد" {
		t.Fatalf("bint patronym wrong: %q", got)
	}
	if got := ArabicNameHead("محمد بن صالح"); got != "محمد" {
		t.Fatalf("head wrong: %q", got)
	}
	if got := ArabicNameHead("صالح"); got != "صالح" {
		t.Fatalf("headless name wrong: %q", got)
	}
}
