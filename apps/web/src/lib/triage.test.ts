import { describe, expect, it } from "vitest";

import type { SourceTreeSuggestion } from "../types";
import {
  compareSuggestionsByLane,
  groupSuggestionsByLane,
  laneSortKey,
  suggestionTriageLane,
} from "./triage";

function suggestion(overrides: Partial<SourceTreeSuggestion>): SourceTreeSuggestion {
  return {
    id: "s1",
    occurrenceId: "occ-1",
    pageNumber: 1,
    kind: "name" as const,
    suggestedTextAr: "محمد",
    region: { x: 0.1, y: 0.1, width: 0.1, height: 0.02 },
    confidence: 0.9,
    viewCount: 3,
    readingMethod: "local_tesseract_crop",
    readingModel: "local_crop_reader_v9",
    status: "suggested" as const,
    reviewRevision: 0,
    geometryRevision: 0,
    superseded: false,
    ...overrides,
  };
}

describe("triage lanes", () => {
  it("sorts auto-verified before quick confirm before manual review before untriaged", () => {
    expect(laneSortKey("auto_verified")).toBeLessThan(laneSortKey("quick_confirm"));
    expect(laneSortKey("quick_confirm")).toBeLessThan(laneSortKey("manual_review"));
    expect(laneSortKey("manual_review")).toBeLessThan(laneSortKey(""));
  });

  it("orders the queue by lane then confidence", () => {
    const queue = [
      suggestion({ id: "red", triageLane: "manual_review", confidence: 0.1 }),
      suggestion({ id: "green-low", triageLane: "auto_verified", confidence: 0.6 }),
      suggestion({ id: "untriaged" }),
      suggestion({ id: "green-high", triageLane: "auto_verified", confidence: 0.95 }),
    ];
    const ordered = [...queue].sort(compareSuggestionsByLane);
    expect(ordered.map((item) => item.id)).toEqual([
      "green-high",
      "green-low",
      "red",
      "untriaged",
    ]);
  });

  it("groups the queue into the three lanes plus the untriaged tail", () => {
    const groups = groupSuggestionsByLane([
      suggestion({ id: "a", triageLane: "auto_verified" }),
      suggestion({ id: "b", triageLane: "manual_review" }),
      suggestion({ id: "c", triageLane: "auto_verified" }),
      suggestion({ id: "d" }),
    ]);
    expect(groups.map((group) => [group.lane, group.items.length])).toEqual([
      ["auto_verified", 2],
      ["manual_review", 1],
      ["", 1],
    ]);
  });

  it("reads a missing lane as the untriaged tail", () => {
    expect(suggestionTriageLane(suggestion({}))).toBe("");
  });
});
