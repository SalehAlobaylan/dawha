import type { SourceTreeSuggestion } from "../types";

// The 3-lane triage (plan 037, Stage 5) — the shared vocabulary for the
// review queue. Go derives the lane server-side; these helpers only render
// and group what the server recorded. A suggestion with no lane ('') sits in
// the un-triaged tail, which is every pre-037 row.

export type TriageLane = "auto_verified" | "quick_confirm" | "manual_review" | "";

export const TRIAGE_LANES: readonly Exclude<TriageLane, "">[] = [
  "auto_verified",
  "quick_confirm",
  "manual_review",
] as const;

export interface TriageLaneMeta {
  key: Exclude<TriageLane, "">;
  /** The Arabic queue section label; the dot-colour carries the lane. */
  labelAr: string;
  /** Tailwind classes for the badge. */
  classes: string;
  dot: string;
}

export const TRIAGE_LANE_META: Record<Exclude<TriageLane, "">, TriageLaneMeta> = {
  auto_verified: {
    key: "auto_verified",
    labelAr: "محقَّق آلياً — موافقة بضغطة",
    classes: "bg-green-50 text-green-900 border-green-700",
    dot: "bg-green-700",
  },
  quick_confirm: {
    key: "quick_confirm",
    labelAr: "تأكيد سريع",
    classes: "bg-amber-50 text-amber-900 border-amber-700",
    dot: "bg-amber-500",
  },
  manual_review: {
    key: "manual_review",
    labelAr: "مراجعة يدوية مطلوبة",
    classes: "bg-red-50 text-red-900 border-red-700",
    dot: "bg-red-700",
  },
};

export function suggestionTriageLane(suggestion: SourceTreeSuggestion): TriageLane {
  return suggestion.triageLane ?? "";
}

/** Lane order: green first, then amber, then red, then the un-triaged tail. */
export function laneSortKey(lane: TriageLane): number {
  switch (lane) {
    case "auto_verified":
      return 0;
    case "quick_confirm":
      return 1;
    case "manual_review":
      return 2;
    default:
      return 3;
  }
}

/** Stable queue order: lane first, then the server's confidence order. */
export function compareSuggestionsByLane(
  left: SourceTreeSuggestion,
  right: SourceTreeSuggestion,
): number {
  const laneDelta = laneSortKey(suggestionTriageLane(left)) - laneSortKey(suggestionTriageLane(right));
  if (laneDelta !== 0) {
    return laneDelta;
  }
  if (right.confidence !== left.confidence) {
    return right.confidence - left.confidence;
  }
  return left.occurrenceId.localeCompare(right.occurrenceId);
}

/** Group the queue into lane sections for the triage header rows. */
export function groupSuggestionsByLane(
  suggestions: readonly SourceTreeSuggestion[],
): { lane: TriageLane; items: SourceTreeSuggestion[] }[] {
  const buckets = new Map<TriageLane, SourceTreeSuggestion[]>();
  for (const suggestion of suggestions) {
    const lane = suggestionTriageLane(suggestion);
    const bucket = buckets.get(lane);
    if (bucket) {
      bucket.push(suggestion);
    } else {
      buckets.set(lane, [suggestion]);
    }
  }
  const lanes: TriageLane[] = [...TRIAGE_LANES, ""];
  return lanes
    .filter((lane) => buckets.has(lane))
    .map((lane) => ({ lane, items: buckets.get(lane) ?? [] }));
}
