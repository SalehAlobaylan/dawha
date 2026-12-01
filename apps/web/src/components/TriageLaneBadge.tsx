import type { TriageLane } from "../lib/triage";
import { TRIAGE_LANE_META } from "../lib/triage";

// The lane badge on a review card: a coloured dot + the lane in Arabic. A
// missing lane renders nothing — pre-037 rows carry no lane by design.

export function TriageLaneBadge({ lane }: { lane: TriageLane }) {
  if (!lane) {
    return null;
  }
  const meta = TRIAGE_LANE_META[lane];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs ${meta.classes}`}
      data-testid={`triage-lane-${lane}`}
    >
      <span aria-hidden className={`h-2 w-2 rounded-full ${meta.dot}`} />
      {meta.labelAr}
    </span>
  );
}
