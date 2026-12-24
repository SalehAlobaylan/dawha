// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import {
  OpticalLoupeReviewWorkbench,
  type OpticalLoupeNode,
} from "./OpticalLoupeReviewWorkbench";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SAMPLE_NODES: OpticalLoupeNode[] = [
  {
    id: "n-1",
    textAr: "عبدالله بن عبدالعزيز",
    lineageAr: ["جاسر", "سليمان", "عبدالعزيز", "عبدالله"],
    xPct: 48.2,
    yPct: 35.6,
    confidence: 0.96,
    lane: "auto_verified",
    tileId: "R1C2",
  },
  {
    id: "n-2",
    textAr: "محمد بن إبراهيم",
    lineageAr: ["جاسر", "فهد", "إبراهيم", "محمد"],
    xPct: 62.4,
    yPct: 54.1,
    confidence: 0.81,
    lane: "quick_confirm",
    tileId: "R2C3",
  },
  {
    id: "n-3",
    textAr: "عبدالرحمن بن ناصر",
    lineageAr: ["جاسر", "صالح", "ناصر", "عبدالرحمن"],
    xPct: 31.8,
    yPct: 71.5,
    confidence: 0.62,
    lane: "manual_review",
    tileId: "R3C1",
    findings: ["تداخل حدود الشريحة R3C1 — يلزم مطابقة الاسم على المخطوطة"],
  },
];

describe("OpticalLoupeReviewWorkbench", () => {
  it("renders pin-map, 3.5x loupe, filters by lane, and records Arabic corrections", () => {
    const onDecide = vi.fn();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
      root.render(
        <OpticalLoupeReviewWorkbench
          chartTitle="شجرة أسرة الجاسر ١٤٣٢هـ"
          enhancedImageUrl="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
          nodes={SAMPLE_NODES}
          onDecide={onDecide}
        />,
      );
    });

    expect(container.textContent).toContain("شجرة أسرة الجاسر ١٤٣٢هـ");
    expect(container.querySelector('[data-testid="reviewed-counter"]')?.textContent).toContain(
      "تمت مراجعة 0 من 3",
    );

    // Filter to manual_review lane
    const manualFilter = container.querySelector(
      '[data-testid="filter-lane-manual_review"]',
    ) as HTMLButtonElement;
    act(() => {
      manualFilter.click();
    });

    expect(container.querySelector('[data-testid="active-node-name"]')?.textContent).toBe(
      "عبدالرحمن بن ناصر",
    );
    expect(container.querySelector('[data-testid="validator-findings"]')?.textContent).toContain(
      "تداخل حدود الشريحة",
    );

    // Edit Arabic text and save correction
    const input = container.querySelector('[data-testid="correction-input"]') as HTMLInputElement;
    const saveBtn = container.querySelector('[data-testid="btn-save-edit"]') as HTMLButtonElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;

    act(() => {
      setter?.call(input, "عبدالرحمن بن ناصر الجاسر");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => {
      saveBtn.click();
    });

    expect(onDecide).toHaveBeenCalledWith("n-3", "edit", "عبدالرحمن بن ناصر الجاسر");
    expect(container.querySelector('[data-testid="reviewed-counter"]')?.textContent).toContain(
      "تمت مراجعة 1 من 3",
    );

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});
