"""Arabic dot-confusion and shape-similarity scoring for name readings.

Plan 037 §Stage 5. This module is the shared vocabulary of the genealogy-aware
re-ranker: a weighted edit distance whose substitution costs distinguish the
two failure modes an Arabic reader actually has.

  * A DOT-ONLY confusion (ب/ت/ث, ج/ح/خ, ...) costs 0.15. One lost dot must
    neither hide a match nor count as a wrong name.
  * A CALLIGRAPHIC-LIGATURE confusion (ل/ا, و/ر, م/ه ...) costs 0.25, and a
    spacing variant (عبدالله ↔ عبد الله) costs 0.09 per removed space: these
    pairs look alike in decorative fonts, so they are likelier than an
    arbitrary substitution but still worth distinguishing from a dot slip.

The distance is a SUGGESTION RANKER. It never decides truth: a caller uses it
to order candidates and to justify a triage lane, and the raw visual reading
stays immutable beside it.
"""

from __future__ import annotations

DOT_CONFUSION_GROUPS: tuple[frozenset[str], ...] = (
    frozenset("بتثني"),  # one descending dot series: ب ت ث ن ي
    frozenset("جحخ"),  # thethree-shoulder letters: ج ح خ
    frozenset("دذ"),
    frozenset("رز"),
    frozenset("سش"),
    frozenset("صض"),
    frozenset("طظ"),
    frozenset("عغ"),
    frozenset("فق"),
    frozenset("هة"),
)

LIGATURE_PAIRS: frozenset[frozenset[str]] = frozenset(
    frozenset(pair) for pair in (("ل", "ا"), ("و", "ر"), ("م", "ه"))
)

DOT_ONLY_COST = 0.15
LIGATURE_COST = 0.25
ARBITRARY_COST = 1.0
SPACE_VARIANT_COST = 0.09
_GAP_COST = 1.0


def _substitution_cost(left: str, right: str) -> float:
    if left == right:
        return 0.0
    if left == " " or right == " ":
        return SPACE_VARIANT_COST
    pair = frozenset((left, right))
    for group in DOT_CONFUSION_GROUPS:
        if left in group and right in group:
            return DOT_ONLY_COST
    if pair in LIGATURE_PAIRS:
        return LIGATURE_COST
    return ARBITRARY_COST


def weighted_edit_distance(left: str, right: str) -> float:
    """The minimal weighted edit cost from `left` to `right`.

    Insertions and deletions cost 1.0 — losing a letter is worse than losing a
    dot — while the substitutions above carry their confusion-class cost. The
    dynamic program is the classic O(len(left)*len(right)) table; name crops
    are short, so no banded optimisation is warranted.
    """
    if left == right:
        return 0.0
    previous = [float(index) for index in range(len(right) + 1)]
    for i, left_char in enumerate(left, start=1):
        current = [float(i)]
        for j, right_char in enumerate(right, start=1):
            current.append(
                min(
                    previous[j] + _GAP_COST,
                    current[j - 1] + _GAP_COST,
                    previous[j - 1] + _substitution_cost(left_char, right_char),
                )
            )
        previous = current
    return previous[-1]


def similarity(left: str, right: str) -> float:
    """1 − weighted distance, normalised so 1.0 is identical and 0.0 unrelated.

    Spacing is a display decision, not a letterform: the distance is computed
    with spaces stripped, and a spacing difference between the two —
    عبدالله ↔ عبد الله — adds the small space-variant penalty instead of a full
    gap cost. The denominator is the longer side's worst-case cost (all gaps),
    so the score never rises above 1 and a same-length dot slip stays near 0.85
    while a different name falls near 0.
    """
    left_clean = left.strip()
    right_clean = right.strip()
    if not left_clean and not right_clean:
        return 1.0
    if not left_clean or not right_clean:
        return 0.0
    stripped_left = left_clean.replace(" ", "")
    stripped_right = right_clean.replace(" ", "")
    distance = weighted_edit_distance(stripped_left, stripped_right)
    if is_spacing_variant(left_clean, right_clean):
        distance += SPACE_VARIANT_COST
    worst = max(ARBITRARY_COST * len(stripped_left), ARBITRARY_COST * len(stripped_right), 1.0)
    return round(max(0.0, 1.0 - distance / worst), 4)


def is_spacing_variant(left: str, right: str) -> bool:
    """Whether the two spellings differ only in inserted/removed spaces."""
    return left.replace(" ", "") == right.replace(" ", "") and left != right


def rank_candidates(
    reference: str, candidates: list[str], *, lexicon: set[str] | None = None
) -> list[tuple[str, float]]:
    """Order `candidates` by similarity to `reference`, best first.

    `lexicon` is the same-chart confirmed-name set: a candidate that appears in
    it receives a small additive boost so a lexicon spelling wins ties with an
    equally-similar non-lexicon variant. The boost is bounded (0.02) — the
    lexicon is a prior, never an override, and identical similarities keep a
    stable alphabetical order.
    """
    scored = [
        (
            candidate,
            similarity(reference, candidate) + (0.02 if lexicon and candidate in lexicon else 0.0),
        )
        for candidate in candidates
    ]
    scored.sort(key=lambda item: (-min(item[1], 1.0), item[0]))
    return [(candidate, round(min(score, 1.0), 4)) for candidate, score in scored]
