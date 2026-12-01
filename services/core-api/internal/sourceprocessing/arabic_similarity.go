package sourceprocessing

import (
	"strings"
)

// The genealogy-aware re-ranker's scorer (plan 037, Stage 5), in Go at the
// triage point where the lexicon lives. This mirrors
// services/ai-research/app/arabic_similarity.py — keep the two tables in step:
// the weights (dot 0.15, ligature 0.25, spacing 0.09) are one decision and
// both implementations exist because the triage decision must not require a
// network call.

const (
	arabicDotCost       = 0.15
	arabicLigatureCost  = 0.25
	arabicSpacingCost   = 0.09
	arabicArbitraryCost = 1.0
)

// arabicDotGroups per plan §Stage 5: dot-only swap families.
var arabicDotGroups = map[rune]rune{
	// Each group gets one representative; any two members of a group compare
	// by representative.
	'ب': '١', 'ت': '١', 'ث': '١', 'ن': '١', 'ي': '١', 'ى': '١', 'ئ': '١',
	'ج': '٢', 'ح': '٢', 'خ': '٢',
	'د': '٣', 'ذ': '٣',
	'ر': '٤', 'ز': '٤',
	'س': '٥', 'ش': '٥',
	'ص': '٦', 'ض': '٦',
	'ط': '٧', 'ظ': '٧',
	'ع': '٨', 'غ': '٨',
	'ف': '٩', 'ق': '٩',
	'ه': '٠', 'ة': '٠',
}

// arabicLigaturePairs: calligraphic letterform confusions.
func arabicSubstitutionGroup(left, right rune) bool {
	if left == right {
		return true
	}
	g1, ok1 := arabicDotGroups[left]
	g2, ok2 := arabicDotGroups[right]
	if ok1 && ok2 {
		return g1 == g2
	}
	// Ligature pairs: ل/ا و/ر م/ه.
	switch left {
	case 'ل':
		return right == 'ا' || right == 'أ' || right == 'إ'
	case 'ا', 'أ', 'إ':
		return right == 'ل'
	case 'و':
		return right == 'ر'
	case 'ر':
		return right == 'و'
	case 'م':
		return right == 'ه' || right == 'ة'
	case 'ه', 'ة':
		return right == 'م'
	}
	return false
}

func arabicSubstitutionCost(left, right rune) float64 {
	if left == right {
		return 0
	}
	if arabicSubstitutionGroup(left, right) {
		if _, dot := arabicDotGroups[left]; dot {
			return arabicDotCost
		}
		return arabicLigatureCost
	}
	return arabicArbitraryCost
}

// ArabicWeightedEditDistance scores reading `left` against candidate `right`.
func ArabicWeightedEditDistance(left, right string) float64 {
	if left == right {
		return 0
	}
	leftRunes, rightRunes := squashArabicSpaces([]rune(left)), squashArabicSpaces([]rune(right))
	previous := make([]float64, len(rightRunes)+1)
	for j := range rightRunes {
		previous[j+1] = float64(j+1) * arabicArbitraryCost
	}
	for i, leftChar := range leftRunes {
		current := make([]float64, len(rightRunes)+1)
		current[0] = float64(i+1) * arabicArbitraryCost
		for j, rightChar := range rightRunes {
			gapDelete := previous[j+1] + arabicArbitraryCost
			gapInsert := current[j] + arabicArbitraryCost
			substitution := previous[j] + arabicSubstitutionCost(leftChar, rightChar)
			best := substitution
			if gapDelete < best {
				best = gapDelete
			}
			if gapInsert < best {
				best = gapInsert
			}
			current[j+1] = best
		}
		previous = current
	}
	return previous[len(rightRunes)]
}

// squashArabicSpaces removes spaces: spacing is display (عبدالله ↔ عبد الله),
// priced once per reading pair by the caller rather than per character gap.
func squashArabicSpaces(runes []rune) []rune {
	out := make([]rune, 0, len(runes))
	for _, r := range runes {
		if r != ' ' {
			out = append(out, r)
		}
	}
	return out
}

// ArabicNameSimilarity is 1 - weighted distance, normalised by the longer
// side: 1.0 is identical, a spacing variant (عبدالله ↔ عبد الله) is near 1
// with the small spacing flag priced in, and unrelated names fall toward 0.
func ArabicNameSimilarity(left, right string) float64 {
	trimmedLeft, trimmedRight := strings.TrimSpace(left), strings.TrimSpace(right)
	if trimmedLeft == "" && trimmedRight == "" {
		return 1
	}
	if trimmedLeft == "" || trimmedRight == "" {
		return 0
	}
	squashedLeft, squashedRight := squashArabicSpaces([]rune(trimmedLeft)), squashArabicSpaces([]rune(trimmedRight))
	worst := float64(maxInt(len(squashedLeft), len(squashedRight))) * arabicArbitraryCost
	if worst == 0 {
		return 1
	}
	distance := ArabicWeightedEditDistance(trimmedLeft, trimmedRight)
	if arabicSpacingVariant(trimmedLeft, trimmedRight) {
		distance += arabicSpacingCost
	}
	return max(0, 1-distance/worst)
}

func arabicSpacingVariant(left, right string) bool {
	if left == right {
		return false
	}
	return strings.ReplaceAll(left, " ", "") == strings.ReplaceAll(right, " ", "")
}
