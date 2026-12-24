import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Crosshair,
  GitBranch,
  PenLine,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { TriageLane } from "../lib/triage";
import { TriageLaneBadge } from "./TriageLaneBadge";

export interface OpticalLoupeNode {
  id: string;
  textAr: string;
  parentId?: string | null;
  lineageAr: string[];
  /** Horizontal coordinate as percentage of enhanced image width (0..100). */
  xPct: number;
  /** Vertical coordinate as percentage of enhanced image height (0..100). */
  yPct: number;
  /** Model/stitch confidence in 0..1. */
  confidence: number;
  lane: TriageLane;
  tileId?: string;
  findings?: string[];
  notes?: string;
}

export type OpticalLoupeDecision = "accept" | "edit" | "defer";

export interface OpticalLoupeDecisionState {
  decision: OpticalLoupeDecision;
  textAr: string;
  decidedAt: string;
}

export interface OpticalLoupeReviewWorkbenchProps {
  chartTitle: string;
  schemaVersion?: string;
  sourceLabel?: string;
  enhancedImageUrl: string;
  nodes: OpticalLoupeNode[];
  initialSelectedId?: string;
  initialDecisions?: Record<string, OpticalLoupeDecisionState>;
  onDecide?: (nodeId: string, decision: OpticalLoupeDecision, textAr: string) => void;
}

type LaneFilter = "all" | "manual_review" | "quick_confirm" | "auto_verified";

const FILTER_TABS: { key: LaneFilter; labelAr: string }[] = [
  { key: "all", labelAr: "الكل" },
  { key: "manual_review", labelAr: "مراجعة يدوية" },
  { key: "quick_confirm", labelAr: "تأكيد سريع" },
  { key: "auto_verified", labelAr: "محقَّق آلياً" },
];

function pinColorForLane(lane: TriageLane): string {
  switch (lane) {
    case "auto_verified":
      return "#3f6a3b";
    case "quick_confirm":
      return "#c79d62";
    case "manual_review":
      return "#994438";
    default:
      return "#6e6257";
  }
}

function decisionLabelAr(decision: OpticalLoupeDecision): string {
  switch (decision) {
    case "accept":
      return "تم القبول";
    case "edit":
      return "تم التصحيح";
    case "defer":
      return "مؤجَّل";
  }
}

export function OpticalLoupeReviewWorkbench({
  chartTitle,
  schemaVersion = "dawha-tree-bundle.v1",
  sourceLabel = "حزمة MCP موثّقة",
  enhancedImageUrl,
  nodes,
  initialSelectedId,
  initialDecisions,
  onDecide,
}: OpticalLoupeReviewWorkbenchProps) {
  const [laneFilter, setLaneFilter] = useState<LaneFilter>("all");
  const [decisions, setDecisions] = useState<Record<string, OpticalLoupeDecisionState>>(
    () => initialDecisions ?? {},
  );
  const [selectedId, setSelectedId] = useState<string>(
    () => initialSelectedId ?? nodes[0]?.id ?? "",
  );
  const [mapZoom, setMapZoom] = useState<number>(1);
  const [draftText, setDraftText] = useState<string>("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  const filteredNodes = useMemo(() => {
    if (laneFilter === "all") {
      return nodes;
    }
    return nodes.filter((node) => node.lane === laneFilter);
  }, [nodes, laneFilter]);

  const activeNode = useMemo(() => {
    return (
      filteredNodes.find((n) => n.id === selectedId) ??
      nodes.find((n) => n.id === selectedId) ??
      filteredNodes[0] ??
      nodes[0] ??
      null
    );
  }, [filteredNodes, nodes, selectedId]);

  useEffect(() => {
    if (!activeNode) {
      setDraftText("");
      return;
    }
    const existing = decisions[activeNode.id];
    setDraftText(existing ? existing.textAr : activeNode.textAr);
  }, [activeNode, decisions]);

  const countsByLane = useMemo(() => {
    const counts: Record<LaneFilter, number> = {
      all: nodes.length,
      manual_review: 0,
      quick_confirm: 0,
      auto_verified: 0,
    };
    for (const node of nodes) {
      if (node.lane === "manual_review") counts.manual_review += 1;
      else if (node.lane === "quick_confirm") counts.quick_confirm += 1;
      else if (node.lane === "auto_verified") counts.auto_verified += 1;
    }
    return counts;
  }, [nodes]);

  const reviewedCount = useMemo(() => {
    return Object.values(decisions).filter((d) => d.decision !== "defer").length;
  }, [decisions]);

  const commitDecision = useCallback(
    (decision: OpticalLoupeDecision) => {
      if (!activeNode) return;
      const finalText = draftText.trim() || activeNode.textAr;
      const nextState: OpticalLoupeDecisionState = {
        decision,
        textAr: finalText,
        decidedAt: new Date().toISOString(),
      };
      setDecisions((prev) => ({
        ...prev,
        [activeNode.id]: nextState,
      }));
      onDecide?.(activeNode.id, decision, finalText);
    },
    [activeNode, draftText, onDecide],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditingInput =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;

      if (isEditingInput) {
        return;
      }

      if (event.key === "Enter") {
        event.preventDefault();
        commitDecision("accept");
      } else if (event.key.toLowerCase() === "e") {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      } else if (event.key === " ") {
        event.preventDefault();
        commitDecision("defer");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [commitDecision]);

  const handleSelectFilter = (nextFilter: LaneFilter) => {
    setLaneFilter(nextFilter);
    const nextList =
      nextFilter === "all" ? nodes : nodes.filter((node) => node.lane === nextFilter);
    if (nextList.length > 0 && !nextList.some((n) => n.id === selectedId)) {
      setSelectedId(nextList[0].id);
    }
  };

  const activeDecision = activeNode ? decisions[activeNode.id] : undefined;
  const activeConfidencePct = activeNode ? Math.round(activeNode.confidence * 100) : 0;

  return (
    <section
      dir="rtl"
      data-testid="optical-loupe-workbench"
      className="w-full rounded-xl border border-[#cdbfa9] bg-[#f3ebdd] text-[#2d2520] shadow-sm"
      style={{ fontFamily: '"IBM Plex Sans Arabic", "Noto Kufi Arabic", sans-serif' }}
    >
      {/* Top Provenance & Filter Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#cdbfa9] bg-[#fbf5e9] px-5 py-4 rounded-t-xl">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold tracking-tight text-[#2d2520]">{chartTitle}</h2>
            <span
              data-testid="bundle-provenance-badge"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#c79d62]/60 bg-[#f3ebdd] px-2.5 py-0.5 text-xs font-medium text-[#7e332c]"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#994438]" />
              <bdi>{sourceLabel}</bdi>
              <span dir="ltr" className="font-mono text-[11px] text-[#6e6257]">
                {schemaVersion}
              </span>
            </span>
          </div>
          <p className="text-xs text-[#6e6257]">
            مراجعة مكانية بالعدسة البصرية 3.5× — اختر أي دبوس على المخطوطة أو استخدم اختصارات لوحة المفاتيح
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            data-testid="reviewed-counter"
            className="inline-flex items-center gap-2 rounded-lg border border-[#cdbfa9] bg-[#f3ebdd] px-3 py-1.5 text-xs font-semibold text-[#2d2520]"
          >
            <CheckCircle2 className="h-4 w-4 text-[#3f6a3b]" />
            <span>
              تمت مراجعة {reviewedCount} من {nodes.length}
            </span>
          </div>

          <div className="inline-flex items-center gap-1 rounded-lg border border-[#cdbfa9] bg-[#eadfc9] p-1">
            {FILTER_TABS.map((tab) => {
              const isActive = laneFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  data-testid={`filter-lane-${tab.key}`}
                  onClick={() => handleSelectFilter(tab.key)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    isActive
                      ? "bg-[#2d2520] text-[#fbf5e9] shadow-xs"
                      : "text-[#2d2520] hover:bg-[#f3ebdd]"
                  }`}
                >
                  {tab.labelAr} ({countsByLane[tab.key]})
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Split Workspace: Interactive Pin-Map + Docked 3.5x Optical Loupe */}
      <div className="grid grid-cols-1 gap-4 p-4 lg:grid-cols-12">
        {/* Right Pane (RTL primary): Enhanced Chart Pin-Map */}
        <div className="flex flex-col rounded-xl border border-[#cdbfa9] bg-[#fbf5e9] lg:col-span-7">
          <div className="flex items-center justify-between border-b border-[#cdbfa9]/70 px-4 py-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#2d2520]">
              <Crosshair className="h-4 w-4 text-[#994438]" />
              <span>خريطة الدبابيس على المخطوطة المحسّنة</span>
              <span className="text-[#6e6257]">({filteredNodes.length} عقدة ظاهرة)</span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="تصغير الخريطة"
                onClick={() => setMapZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                className="inline-flex h-7 w-7 items-center justify-center rounded border border-[#cdbfa9] bg-[#f3ebdd] text-[#2d2520] hover:bg-[#eadfc9]"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-[36px] text-center font-mono text-xs text-[#6e6257]">
                {mapZoom.toFixed(1)}×
              </span>
              <button
                type="button"
                aria-label="تكبير الخريطة"
                onClick={() => setMapZoom((z) => Math.min(2.5, Number((z + 0.5).toFixed(1))))}
                className="inline-flex h-7 w-7 items-center justify-center rounded border border-[#cdbfa9] bg-[#f3ebdd] text-[#2d2520] hover:bg-[#eadfc9]"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="relative flex-1 overflow-auto bg-[#e9dfc9] p-3" style={{ maxHeight: 620 }}>
            <div
              className="relative mx-auto overflow-hidden rounded-lg border border-[#cdbfa9] bg-[#fbf5e9] shadow-inner transition-transform duration-200"
              style={{
                width: `${mapZoom * 100}%`,
                maxWidth: mapZoom === 1 ? "100%" : "none",
              }}
            >
              <img
                src={enhancedImageUrl}
                alt={chartTitle}
                data-testid="enhanced-chart-image"
                className="block h-auto w-full select-none"
              />

              {/* Coordinate Pins Overlay */}
              {filteredNodes.map((node) => {
                const isSelected = activeNode?.id === node.id;
                const decided = decisions[node.id];
                const pinColor = pinColorForLane(node.lane);
                return (
                  <button
                    key={node.id}
                    type="button"
                    data-testid={`chart-pin-${node.id}`}
                    aria-label={`تحديد ${node.textAr}`}
                    onClick={() => setSelectedId(node.id)}
                    style={{
                      left: `${node.xPct}%`,
                      top: `${node.yPct}%`,
                      backgroundColor: pinColor,
                    }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#fbf5e9] transition-all focus:outline-none ${
                      isSelected
                        ? "z-20 h-5 w-5 ring-4 ring-[#c79d62] scale-110"
                        : "z-10 h-3.5 w-3.5 opacity-90 hover:scale-125"
                    }`}
                  >
                    {decided && decided.decision !== "defer" ? (
                      <Check className="mx-auto h-2.5 w-2.5 text-[#fbf5e9]" strokeWidth={3} />
                    ) : null}
                  </button>
                );
              })}

              {/* Floating Tag for Active Node */}
              {activeNode ? (
                <div
                  style={{
                    left: `${Math.min(Math.max(activeNode.xPct, 14), 86)}%`,
                    top: `${Math.max(activeNode.yPct - 4, 4)}%`,
                  }}
                  className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md border border-[#c79d62] bg-[#2d2520]/95 px-2.5 py-1 text-xs font-semibold text-[#fbf5e9] shadow-md"
                >
                  {decisions[activeNode.id]?.textAr ?? activeNode.textAr}
                  {activeNode.tileId ? (
                    <span className="mr-1.5 font-mono text-[10px] text-[#c79d62]">
                      {activeNode.tileId}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          {/* Map Legend Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#cdbfa9]/70 px-4 py-2 text-[11px] text-[#6e6257]">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#3f6a3b]" />
                محقَّق آلياً
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#c79d62]" />
                تأكيد سريع
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#994438]" />
                مراجعة يدوية
              </span>
            </div>
            <span className="font-mono">Enter قبول · E تعديل · Space تأجيل</span>
          </div>
        </div>

        {/* Left Pane (RTL inspector): Docked 3.5x Optical Loupe + Triage Controls */}
        <div className="flex flex-col gap-3 lg:col-span-5">
          {activeNode ? (
            <>
              {/* 3.5x Optical Loupe Card */}
              <div className="overflow-hidden rounded-xl border border-[#cdbfa9] bg-[#fbf5e9]">
                <div className="flex items-center justify-between border-b border-[#cdbfa9]/70 px-4 py-2.5">
                  <span className="text-xs font-bold text-[#2d2520]">العدسة البصرية 3.5×</span>
                  <span className="font-mono text-[11px] text-[#6e6257]">
                    x:{activeNode.xPct.toFixed(1)}% · y:{activeNode.yPct.toFixed(1)}%
                    {activeNode.tileId ? ` · ${activeNode.tileId}` : ""}
                  </span>
                </div>

                {/* High-magnification optical crop viewport */}
                <div
                  data-testid="optical-loupe-viewport"
                  className="relative h-56 w-full overflow-hidden bg-[#2d2520]"
                >
                  <img
                    src={enhancedImageUrl}
                    alt={`تكبير ${activeNode.textAr}`}
                    data-testid="loupe-magnified-image"
                    className="pointer-events-none absolute left-1/2 top-1/2 max-w-none select-none"
                    style={{
                      width: "350%",
                      height: "auto",
                      transform: `translate(-${activeNode.xPct}%, -${activeNode.yPct}%)`,
                    }}
                  />

                  {/* Golden Crosshair Reticle */}
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="h-full w-px bg-[#c79d62]/70" />
                  </div>
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="h-px w-full bg-[#c79d62]/70" />
                  </div>
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="h-10 w-10 rounded-full border-2 border-[#c79d62] shadow-[0_0_0_2px_rgba(45,37,32,0.45)]" />
                  </div>

                  {/* Magnification Watermark */}
                  <div className="pointer-events-none absolute bottom-2 left-2 rounded bg-[#2d2520]/85 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#fbf5e9]">
                    3.5× LOUPE
                  </div>
                </div>
              </div>

              {/* Active Node Metadata & Triage Actions */}
              <div className="flex flex-col gap-3 rounded-xl border border-[#cdbfa9] bg-[#fbf5e9] p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3
                      data-testid="active-node-name"
                      className="text-base font-bold text-[#2d2520]"
                    >
                      {activeDecision?.textAr ?? activeNode.textAr}
                    </h3>
                    <p className="text-xs text-[#6e6257]">
                      درجة الثقة:{" "}
                      <span className="font-mono font-semibold text-[#2d2520]">
                        {activeConfidencePct}%
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <TriageLaneBadge lane={activeNode.lane} />
                    {activeDecision ? (
                      <span
                        data-testid="active-decision-status"
                        className="inline-flex items-center gap-1 rounded border border-[#3f6a3b]/40 bg-[#3f6a3b]/10 px-2 py-0.5 text-xs font-semibold text-[#2d522a]"
                      >
                        <Check className="h-3 w-3" />
                        {decisionLabelAr(activeDecision.decision)}
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* Full Lineage Breadcrumb */}
                <div
                  data-testid="lineage-breadcrumb"
                  className="rounded-lg border border-[#cdbfa9]/70 bg-[#f3ebdd] px-3 py-2 text-xs text-[#2d2520]"
                >
                  <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-[#6e6257]">
                    <GitBranch className="h-3.5 w-3.5 text-[#747153]" />
                    <span>سلسلة النسب الموضعية</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1 leading-relaxed">
                    {activeNode.lineageAr.map((ancestor, idx) => (
                      <span key={`${ancestor}-${idx}`} className="inline-flex items-center gap-1">
                        {idx > 0 ? <span className="text-[#b66f4d]">←</span> : null}
                        <span
                          className={
                            idx === activeNode.lineageAr.length - 1
                              ? "font-bold text-[#7e332c]"
                              : "text-[#2d2520]"
                          }
                        >
                          {ancestor}
                        </span>
                      </span>
                    ))}
                  </div>
                </div>

                {/* Validator Findings Banner */}
                {activeNode.findings && activeNode.findings.length > 0 ? (
                  <div
                    data-testid="validator-findings"
                    className="rounded-lg border border-[#994438]/40 bg-[#994438]/10 px-3 py-2 text-xs text-[#7e332c]"
                  >
                    <div className="mb-1 flex items-center gap-1.5 font-semibold">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>ملاحظات الفاحص البنيوي</span>
                    </div>
                    <ul className="list-disc space-y-0.5 pr-4">
                      {activeNode.findings.map((finding, idx) => (
                        <li key={idx}>{finding}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {/* Inline Arabic Correction Input */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="loupe-arabic-correction"
                    className="block text-xs font-semibold text-[#2d2520]"
                  >
                    النص العربي المعتمد (قابل للتصحيح المباشر)
                  </label>
                  <input
                    id="loupe-arabic-correction"
                    ref={inputRef}
                    data-testid="correction-input"
                    type="text"
                    value={draftText}
                    onChange={(e) => setDraftText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        const changed = draftText.trim() !== activeNode.textAr;
                        commitDecision(changed ? "edit" : "accept");
                      }
                    }}
                    className="w-full rounded-lg border border-[#cdbfa9] bg-white px-3 py-2 text-sm font-medium text-[#2d2520] focus:border-[#994438] focus:outline-none focus:ring-2 focus:ring-[#994438]/20"
                  />
                </div>

                {/* Keyboard-First Triage Action Bar */}
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <button
                    type="button"
                    data-testid="btn-accept"
                    onClick={() => commitDecision("accept")}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#3f6a3b] px-3 py-2 text-xs font-semibold text-[#fbf5e9] transition-colors hover:bg-[#32562f]"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>قبول</span>
                  </button>
                  <button
                    type="button"
                    data-testid="btn-save-edit"
                    onClick={() => commitDecision("edit")}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#994438] px-3 py-2 text-xs font-semibold text-[#fbf5e9] transition-colors hover:bg-[#7e332c]"
                  >
                    <PenLine className="h-3.5 w-3.5" />
                    <span>اعتماد التصحيح</span>
                  </button>
                  <button
                    type="button"
                    data-testid="btn-defer"
                    onClick={() => commitDecision("defer")}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#cdbfa9] bg-[#eadfc9] px-3 py-2 text-xs font-semibold text-[#2d2520] transition-colors hover:bg-[#e1d3b7]"
                  >
                    <Clock className="h-3.5 w-3.5" />
                    <span>تأجيل</span>
                  </button>
                </div>
              </div>

              {/* Compact Queue List */}
              <div className="rounded-xl border border-[#cdbfa9] bg-[#fbf5e9] p-3">
                <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[#6e6257]">
                  <span>قائمة المراجعة الحالية</span>
                  <span>{filteredNodes.length} عنصر</span>
                </div>
                <div className="flex max-h-40 flex-col gap-1.5 overflow-y-auto">
                  {filteredNodes.map((node) => {
                    const isSelected = node.id === activeNode.id;
                    const decided = decisions[node.id];
                    return (
                      <button
                        key={node.id}
                        type="button"
                        data-testid={`queue-item-${node.id}`}
                        onClick={() => setSelectedId(node.id)}
                        className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-right text-xs transition-colors ${
                          isSelected
                            ? "border-[#994438] bg-[#f3ebdd] font-bold text-[#2d2520]"
                            : "border-transparent bg-transparent text-[#2d2520] hover:bg-[#f3ebdd]/60"
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: pinColorForLane(node.lane) }}
                          />
                          <span className="truncate">{decided?.textAr ?? node.textAr}</span>
                        </span>
                        <span className="shrink-0 font-mono text-[11px] text-[#6e6257]">
                          {decided ? decisionLabelAr(decided.decision) : `${Math.round(node.confidence * 100)}%`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <div className="flex h-64 items-center justify-center rounded-xl border border-[#cdbfa9] bg-[#fbf5e9] text-sm text-[#6e6257]">
              لا توجد عقد في هذه الفئة حالياً.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
