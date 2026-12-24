import type { SourceMetadata } from "../types";

export type SourcesHubView = "library" | "processing" | "licenses" | "lineage";
export type SourceDetailTab = "overview" | "files" | "passages" | "lineage" | "history";
export type SourcePreset = "all" | "private" | "books" | "charts" | "maps" | "attention";
export type SourceSort = "updated" | "title" | "year" | "citations";

export interface SourcesSearch {
  view?: SourcesHubView;
  q?: string;
  type?: string;
  visibility?: "private" | "public";
  dependency?: "unknown" | "independent" | "derived" | "likely_dependent";
  processing?: "queued" | "running" | "failed" | "succeeded";
  missingLicense?: boolean;
  includeArchived?: boolean;
  preset?: SourcePreset;
  sort?: SourceSort;
  sourceId?: string;
  tab?: SourceDetailTab;
  passageId?: string;
  statementId?: string;
  create?: boolean;
}

export interface SourceDetailSearch {
  tab?: SourceDetailTab;
  passageId?: string;
  statementId?: string;
}

const VALID_VIEWS = new Set<SourcesHubView>(["library", "processing", "licenses", "lineage"]);
const VALID_TABS = new Set<SourceDetailTab>(["overview", "files", "passages", "lineage", "history"]);
const VALID_PRESETS = new Set<SourcePreset>(["all", "private", "books", "charts", "maps", "attention"]);
const VALID_SORTS = new Set<SourceSort>(["updated", "title", "year", "citations"]);

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export function parseSourcesSearch(search: Record<string, unknown>): SourcesSearch {
  const viewRaw = nonEmptyString(search.view) as SourcesHubView | undefined;
  const tabRaw = nonEmptyString(search.tab) as SourceDetailTab | undefined;
  const presetRaw = nonEmptyString(search.preset) as SourcePreset | undefined;
  const sortRaw = nonEmptyString(search.sort) as SourceSort | undefined;
  const visRaw = nonEmptyString(search.visibility);
  const depRaw = nonEmptyString(search.dependency);
  const procRaw = nonEmptyString(search.processing);
  return {
    view: viewRaw && VALID_VIEWS.has(viewRaw) && viewRaw !== "library" ? viewRaw : undefined,
    q: nonEmptyString(search.q),
    type: nonEmptyString(search.type),
    visibility: visRaw === "private" || visRaw === "public" ? visRaw : undefined,
    dependency: depRaw === "unknown" || depRaw === "independent" || depRaw === "derived" || depRaw === "likely_dependent" ? depRaw : undefined,
    processing: procRaw === "queued" || procRaw === "running" || procRaw === "failed" || procRaw === "succeeded" ? procRaw : undefined,
    missingLicense: search.missingLicense === true || search.missingLicense === "true" ? true : undefined,
    includeArchived: search.includeArchived === true || search.includeArchived === "true" ? true : undefined,
    preset: presetRaw && VALID_PRESETS.has(presetRaw) && presetRaw !== "all" ? presetRaw : undefined,
    sort: sortRaw && VALID_SORTS.has(sortRaw) && sortRaw !== "updated" ? sortRaw : undefined,
    sourceId: nonEmptyString(search.sourceId),
    tab: tabRaw && VALID_TABS.has(tabRaw) ? tabRaw : undefined,
    passageId: nonEmptyString(search.passageId),
    statementId: nonEmptyString(search.statementId),
    create: search.create === true || search.create === "true" ? true : undefined,
  };
}

export function parseSourceDetailSearch(search: Record<string, unknown>): SourceDetailSearch {
  const tabRaw = nonEmptyString(search.tab) as SourceDetailTab | undefined;
  return {
    tab: tabRaw && VALID_TABS.has(tabRaw) ? tabRaw : undefined,
    passageId: nonEmptyString(search.passageId),
    statementId: nonEmptyString(search.statementId),
  };
}

export const SOURCE_TYPE_OPTIONS = [
  ["manuscript", "مخطوط"],
  ["book", "كتاب مطبوع"],
  ["family_document", "مشجر / وثيقة عائلية"],
  ["archive_record", "سجل أرشيفي / خريطة"],
  ["historical_registry", "سجل تاريخي"],
  ["published_tree", "شجرة منشورة"],
  ["research_paper", "بحث علمي"],
  ["article", "مقالة"],
  ["newspaper", "صحيفة"],
  ["oral_testimony", "رواية شفوية"],
  ["website", "موقع"],
  ["other", "أخرى"],
] as const;

export const LICENSE_PRESETS = [
  { value: "CC0-1.0", label: "CC0 1.0 (ملكية عامة)" },
  { value: "Public Domain", label: "Public Domain (ملك عام)" },
  { value: "CC-BY-4.0", label: "CC-BY 4.0 (نسبة المصنّف)" },
  { value: "CC-BY-SA-4.0", label: "CC-BY-SA 4.0 (مشاركة بالمثل)" },
  { value: "Private Family Archive", label: "أرشيف عائلي خاص" },
  { value: "All Rights Reserved", label: "جميع الحقوق محفوظة" },
] as const;

export function sourceTypeLabel(value: string): string {
  return SOURCE_TYPE_OPTIONS.find(([key]) => key === value)?.[1] ?? value;
}

export function dependencyStatusLabel(value: string): string {
  if (value === "independent") return "مستقل";
  if (value === "derived") return "مشتق من مصدر آخر";
  if (value === "likely_dependent") return "اعتماد محتمل";
  return "غير مصنّف";
}

export function processingStatusLabel(value?: string): string {
  if (value === "queued") return "في الطابور";
  if (value === "running") return "قيد المعالجة";
  if (value === "failed") return "فشلت المعالجة";
  if (value === "succeeded") return "مُعالج";
  return "بلا ملفات";
}

export function formatArabicCitation(source: Pick<SourceMetadata, "titleAr" | "authorAr" | "editionAr" | "publicationDateFrom" | "citationAr" | "locationAr">): string {
  const parts: string[] = [];
  if (source.authorAr) parts.push(source.authorAr);
  parts.push(`«${source.titleAr}»`);
  if (source.editionAr) parts.push(source.editionAr);
  if (source.publicationDateFrom) parts.push(source.publicationDateFrom.slice(0, 4));
  if (source.citationAr) parts.push(source.citationAr);
  if (source.locationAr) parts.push(source.locationAr);
  return parts.join("، ");
}
