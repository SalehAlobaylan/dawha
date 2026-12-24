import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import {
  Activity,
  Archive,
  ArrowLeft,
  BadgeCheck,
  BookOpen,
  Check,
  Copy,
  FilePlus2,
  FileStack,
  FileText,
  GitBranch,
  Lock,
  MapPin,
  Network,
  Plus,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Unlock,
  UploadCloud,
  X,
} from "lucide-react";
import { FormEvent, useMemo, useState } from "react";
import { createSource, fetchResearchAccess, fetchSourcesList } from "../lib/api";
import {
  dependencyStatusLabel,
  formatArabicCitation,
  LICENSE_PRESETS,
  processingStatusLabel,
  SOURCE_TYPE_OPTIONS,
  sourceTypeLabel,
  type SourceDetailTab,
  type SourcePreset,
  type SourceSort,
  type SourcesSearch,
} from "../lib/sources-navigation";
import { SectionHeading } from "../components/SectionHeading";
import { SourceDetailWorkspace } from "../components/SourceDetailWorkspace";
import { SourceLicensesView } from "../components/SourceLicensesView";
import { SourceLineageOverview } from "../components/SourceLineageOverview";
import { SourceProcessingStatus } from "../components/SourceProcessingStatus";
import { StatusBadge } from "../components/StatusBadge";
import { TopBar } from "../components/TopBar";
import type { SourceListSummary, SourceMetadata } from "../types";

const PRESETS: Array<{ value: SourcePreset; label: string }> = [
  { value: "all", label: "الكل" },
  { value: "private", label: "مصادري الخاصة" },
  { value: "books", label: "كتب ومخطوطات" },
  { value: "charts", label: "مشجرات عائلية" },
  { value: "maps", label: "خرائط وأرشيف" },
  { value: "attention", label: "تحتاج متابعة" },
];

const DEPENDENCY_OPTIONS: Array<{ value: "" | "independent" | "derived" | "likely_dependent" | "unknown"; label: string }> = [
  { value: "", label: "كل حالات الاعتماد" },
  { value: "independent", label: "مستقل" },
  { value: "derived", label: "مشتق" },
  { value: "likely_dependent", label: "اعتماد محتمل" },
  { value: "unknown", label: "غير مصنّف" },
];

const SORT_LABELS: Record<SourceSort, string> = {
  updated: "الأحدث تعديلاً",
  title: "الأبجدية",
  year: "تاريخ النشر",
  citations: "الأكثر استشهاداً",
};

export function SourcesPage() {
  const search = useSearch({ from: "/sources" });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [queryInput, setQueryInput] = useState(search.q ?? "");
  const [createOpen, setCreateOpen] = useState(Boolean(search.create));
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const updateSearch = (next: Partial<SourcesSearch>) => {
    void navigate({
      to: "/sources",
      search: { ...search, ...next },
      replace: true,
      resetScroll: false,
    });
  };

  const showLegacyDetail = Boolean(search.sourceId && search.view !== "processing");
  const activeView = search.view ?? "library";
  const preset = search.preset ?? "all";
  const activeSort: SourceSort = search.sort ?? "updated";

  const accessQuery = useQuery({
    queryKey: ["research-access"],
    queryFn: fetchResearchAccess,
    staleTime: 60_000,
    enabled: !showLegacyDetail,
  });

  const listQuery = useQuery({
    queryKey: [
      "sources-list",
      search.q ?? "",
      search.type ?? "",
      search.visibility ?? "",
      search.dependency ?? "",
      search.processing ?? "",
      Boolean(search.missingLicense),
      Boolean(search.includeArchived),
      activeSort,
    ],
    queryFn: () =>
      fetchSourcesList({
        q: search.q,
        type: search.type,
        visibility: search.visibility,
        dependencyStatus: search.dependency,
        processingStatus: search.processing,
        missingLicense: search.missingLicense,
        includeArchived: search.includeArchived,
        sort: search.sort,
      }),
    enabled: !showLegacyDetail && activeView === "library",
  });

  const rawItems = useMemo(() => listQuery.data?.items ?? [], [listQuery.data?.items]);

  const items = useMemo(() => applyPreset(rawItems, preset), [rawItems, preset]);

  const effectiveSummary = useMemo<SourceListSummary>(() => {
    if (listQuery.data?.summary) return listQuery.data.summary;
    return computeFallbackSummary(rawItems);
  }, [listQuery.data?.summary, rawItems]);

  const typeCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of rawItems) {
      counts.set(s.sourceType, (counts.get(s.sourceType) ?? 0) + 1);
    }
    return counts;
  }, [rawItems]);

  // Backward compatibility: /sources?sourceId=<id> opens the dedicated 5-tab workspace directly.
  if (showLegacyDetail && search.sourceId) {
    const activeTab: SourceDetailTab =
      search.tab ?? (search.passageId || search.statementId ? "passages" : "overview");
    return (
      <div className="page-stack">
        <SourceDetailWorkspace
          sourceId={search.sourceId}
          activeTab={activeTab}
          passageId={search.passageId}
          statementId={search.statementId}
          onTabChange={(tab) => updateSearch({ tab })}
          onDeleted={() => void navigate({ to: "/sources", search: {} })}
        />
      </div>
    );
  }

  const hasActiveFilters = Boolean(
    search.q ||
      search.type ||
      search.visibility ||
      search.dependency ||
      search.processing ||
      search.missingLicense ||
      search.includeArchived ||
      preset !== "all",
  );

  const resetFilters = () => {
    setQueryInput("");
    void navigate({ to: "/sources", search: {} });
  };

  const navigation = (
    <nav className="workbench-tabs" aria-label="أقسام المصادر">
      <Link
        to="/sources"
        search={{}}
        className={activeView === "library" ? "is-current" : ""}
        activeOptions={{ exact: true, includeSearch: true }}
      >
        <BookOpen size={14} /> المكتبة والمصادر{" "}
        {!listQuery.isPending ? <span>{effectiveSummary.total.toLocaleString("ar-SA")}</span> : null}
      </Link>
      <Link
        to="/sources"
        search={{ view: "processing" }}
        className={activeView === "processing" ? "is-current" : ""}
        activeOptions={{ includeSearch: true }}
      >
        <Activity size={14} /> طابور المعالجة{" "}
        {effectiveSummary.failedCount + effectiveSummary.processingActiveCount > 0 ? (
          <span>{(effectiveSummary.failedCount + effectiveSummary.processingActiveCount).toLocaleString("ar-SA")}</span>
        ) : null}
      </Link>
      {accessQuery.data?.canMerge ? (
        <Link
          to="/sources"
          search={{ view: "licenses" }}
          className={activeView === "licenses" ? "is-current" : ""}
          activeOptions={{ includeSearch: true }}
        >
          <BadgeCheck size={14} /> التراخيص والنظافة{" "}
          {effectiveSummary.missingLicenseCount > 0 ? (
            <span>{effectiveSummary.missingLicenseCount.toLocaleString("ar-SA")}</span>
          ) : null}
        </Link>
      ) : null}
      <Link
        to="/sources"
        search={{ view: "lineage" }}
        className={activeView === "lineage" ? "is-current" : ""}
        activeOptions={{ includeSearch: true }}
      >
        <Network size={14} /> شبكة الاعتماد
      </Link>
    </nav>
  );

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    updateSearch({ q: queryInput.trim() || undefined });
  };

  return (
    <div className="page-stack">
      <TopBar
        eyebrow="المكتبة / المصادر"
        title="المصدر أولاً"
        description="ما الذي يقوله النص بالضبط؟ افتح الاقتباس، ثم احكم على الادعاء الذي بُني فوقه."
      />

      {navigation}

      {activeView === "processing" ? (
        <section className="source-library-section" aria-label="طابور معالجة المصادر">
          <SectionHeading
            eyebrow="التجهيز والقراءة"
            title="طابور معالجة الملفات"
            description="راقب استخراج الصفحات وقراءة الأسماء عبر كل مصادرك، وأعد المحاولة أو استأنف التشغيل دون مغادرة المكتبة."
          />
          <SourceProcessingStatus />
        </section>
      ) : activeView === "licenses" ? (
        <section className="source-library-section" aria-label="تراخيص المصادر والنظافة">
          <SectionHeading
            eyebrow="الحوكمة والنظافة"
            title="التراخيص وإتاحة النشر"
            description="راجع المصادر التي تفتقد ترخيصاً صريحاً وحدّث شروط استخدامها مباشرة مع تسجيل الأثر."
          />
          <SourceLicensesView />
        </section>
      ) : activeView === "lineage" ? (
        <section className="source-library-section" aria-label="شبكة اعتماد المصادر">
          <SectionHeading
            eyebrow="الاعتماد والأصالة"
            title="شبكة الاعتماد والاستنساخ النصي"
            description="تتبّع المصادر المشتقة ومجموعات النصوص المشتركة حتى لا تُحسب الرواية الواحدة شواهد مستقلة."
          />
          <SourceLineageOverview />
        </section>
      ) : (
        <>
          <section className="source-library-hero" aria-label="مكتبة المصادر">
            <div className="source-library-copy">
              <span className="eyebrow">مكتبة المصادر</span>
              <h2>
                لا نخلط بين النص
                <br />
                <em>وما استنتجناه منه.</em>
              </h2>
              <p>
                كل مصدر يحتفظ بموضعه ونصه وملفاته وتراخيصه، ويظل الاقتباس جزءاً من قوة الدليل، لا عنصراً ثانوياً.
              </p>
              <div className="library-hero-actions">
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => setCreateOpen((open) => !open)}
                >
                  <Plus size={15} /> مصدر جديد
                </button>
                <Link className="secondary-button" to="/import">
                  <UploadCloud size={15} /> استيراد مشجر
                </Link>
                <span>
                  <BookOpen size={13} /> {effectiveSummary.total.toLocaleString("ar-SA")} مصدراً محفوظاً
                </span>
              </div>
            </div>
            <div className="source-stack-visual" aria-hidden="true">
              <div className="source-sheet source-sheet-back" />
              <div className="source-sheet source-sheet-middle" />
              <div className="source-sheet source-sheet-front">
                <span>المصدر</span>
                <strong>ما ورد فيه</strong>
                <i />
              </div>
              <span className="source-visual-caption">
                طبقة النص
                <br />
                أصل الحجة
              </span>
            </div>
          </section>

          {createOpen ? (
            <SourceIntakeModal
              onClose={() => {
                setCreateOpen(false);
                if (search.create) updateSearch({ create: undefined });
              }}
              onCreated={async (sourceId) => {
                setCreateOpen(false);
                await queryClient.invalidateQueries({ queryKey: ["sources-list"] });
                await queryClient.invalidateQueries({ queryKey: ["sources"] });
                void navigate({ to: "/sources/$sourceId", params: { sourceId }, search: { tab: "files" } });
              }}
            />
          ) : null}

          <section className="source-stats-row" aria-label="ملخص صحة المكتبة">
            <button
              type="button"
              className={`source-stat-cell${!hasActiveFilters ? " is-active" : ""}`}
              onClick={resetFilters}
            >
              <strong>{effectiveSummary.total.toLocaleString("ar-SA")}</strong>
              <span>إجمالي المصادر المحفوظة</span>
            </button>
            <button
              type="button"
              className="source-stat-cell"
              onClick={() =>
                void navigate({
                  to: "/sources",
                  search: { view: "processing", processing: effectiveSummary.failedCount > 0 ? "failed" : undefined },
                })
              }
            >
              <strong>
                {(effectiveSummary.processingActiveCount + effectiveSummary.failedCount).toLocaleString("ar-SA")}
              </strong>
              <span>معالجة نشطة أو متعثرة</span>
            </button>
            <button
              type="button"
              className={`source-stat-cell${search.missingLicense ? " is-active" : ""}`}
              onClick={() =>
                accessQuery.data?.canMerge
                  ? void navigate({ to: "/sources", search: { view: "licenses" } })
                  : updateSearch({ missingLicense: search.missingLicense ? undefined : true })
              }
            >
              <strong>{effectiveSummary.missingLicenseCount.toLocaleString("ar-SA")}</strong>
              <span>مصادر بلا ترخيص</span>
            </button>
            <button
              type="button"
              className={`source-stat-cell${search.dependency === "derived" ? " is-active" : ""}`}
              onClick={() => updateSearch({ dependency: search.dependency === "derived" ? undefined : "derived" })}
            >
              <strong>{effectiveSummary.derivedCount.toLocaleString("ar-SA")}</strong>
              <span>مصادر مشتقة / معتمدة</span>
            </button>
            <StatusBadge tone="source">المصدر لا يصبح حقيقة تلقائياً</StatusBadge>
          </section>

          <section className="source-library-section" aria-label="فهرس المصادر المحفوظة">
            <SectionHeading
              eyebrow="الفهرس"
              title="تصفّح المصادر"
              description="افتح أي مصدر لإدارة ملفاته ومقاطعه وتراخيصه وسجل اعتماده."
              action={
                hasActiveFilters ? (
                  <button type="button" className="text-button" onClick={resetFilters}>
                    إعادة ضبط الفلاتر
                  </button>
                ) : undefined
              }
            />

            <div className="source-library-toolbar">
              <form className="source-search-inline" onSubmit={submitSearch}>
                <label className="library-search">
                  <Search size={14} />
                  <input
                    aria-label="البحث في المصادر المحفوظة"
                    value={queryInput}
                    onChange={(e) => {
                      setQueryInput(e.target.value);
                      if (!e.target.value.trim() && search.q) updateSearch({ q: undefined });
                    }}
                    placeholder="ابحث بالعنوان، المؤلف، الاقتباس، أو مكان الحفظ…"
                  />
                </label>
              </form>

              <div className="source-type-tabs" role="group" aria-label="مجموعات سريعة">
                {PRESETS.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    className={preset === item.value ? "source-type-active" : ""}
                    onClick={() => updateSearch({ preset: item.value === "all" ? undefined : item.value })}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <select
                className="source-sort-select"
                aria-label="الترتيب"
                value={activeSort}
                onChange={(e) =>
                  updateSearch({
                    sort: (e.target.value === "updated" ? undefined : e.target.value) as SourceSort | undefined,
                  })
                }
              >
                <option value="updated">الأحدث تعديلاً</option>
                <option value="title">الأبجدية</option>
                <option value="year">تاريخ النشر</option>
                <option value="citations">الأكثر استشهاداً</option>
              </select>

              <button
                type="button"
                className={`secondary-button source-mobile-filter-toggle${mobileFiltersOpen ? " is-active" : ""}`}
                aria-expanded={mobileFiltersOpen}
                onClick={() => setMobileFiltersOpen((open) => !open)}
              >
                <SlidersHorizontal size={14} /> تصفية الفهرس
              </button>
            </div>

            <div className="source-library-layout">
              <aside className={`source-filter-aside${mobileFiltersOpen ? " is-mobile-open" : ""}`} aria-label="تصفية المصادر">
                <span className="eyebrow">تصفية الفهرس</span>
                <h3>نوع المصدر</h3>
                <label className="aside-check">
                  <input
                    type="radio"
                    name="source-type-filter"
                    checked={!search.type}
                    onChange={() => updateSearch({ type: undefined })}
                  />
                  كل الأنواع
                  <span>{rawItems.length.toLocaleString("ar-SA")}</span>
                </label>
                {SOURCE_TYPE_OPTIONS.map(([val, lbl]) => {
                  const count = typeCounts.get(val) ?? 0;
                  if (count === 0 && search.type !== val) return null;
                  return (
                    <label className="aside-check" key={val}>
                      <input
                        type="radio"
                        name="source-type-filter"
                        checked={search.type === val}
                        onChange={() => updateSearch({ type: val })}
                      />
                      {lbl}
                      <span>{count.toLocaleString("ar-SA")}</span>
                    </label>
                  );
                })}

                <div className="aside-rule" />
                <h3>الظهور والنظافة</h3>
                <label className="aside-check">
                  <input
                    type="checkbox"
                    checked={search.visibility === "private"}
                    onChange={(e) => updateSearch({ visibility: e.target.checked ? "private" : undefined })}
                  />
                  مصادري الخاصة فقط
                </label>
                <label className="aside-check">
                  <input
                    type="checkbox"
                    checked={Boolean(search.missingLicense)}
                    onChange={(e) => updateSearch({ missingLicense: e.target.checked ? true : undefined })}
                  />
                  بلا ترخيص فقط
                </label>
                <label className="aside-check">
                  <input
                    type="checkbox"
                    checked={Boolean(search.includeArchived)}
                    onChange={(e) => updateSearch({ includeArchived: e.target.checked ? true : undefined })}
                  />
                  إظهار المؤرشفة
                </label>

                <div className="aside-rule" />
                <h3>الاعتماد والأصالة</h3>
                {DEPENDENCY_OPTIONS.map((opt) => (
                  <label className="aside-check" key={opt.value || "all"}>
                    <input
                      type="radio"
                      name="source-dependency-filter"
                      checked={(search.dependency ?? "") === opt.value}
                      onChange={() =>
                        updateSearch({ dependency: (opt.value || undefined) as SourcesSearch["dependency"] })
                      }
                    />
                    {opt.label}
                  </label>
                ))}
              </aside>

              <div className="source-results">
                <div className="results-summary">
                  <span>عرض {items.length.toLocaleString("ar-SA")} مصدر</span>
                  <span>مرتّب حسب {SORT_LABELS[activeSort]}</span>
                </div>

                {listQuery.error ? (
                  <div className="evidence-workspace-error" role="alert">
                    تعذر تحميل مكتبة المصادر. {listQuery.error instanceof Error ? listQuery.error.message : ""}
                  </div>
                ) : listQuery.isPending ? (
                  <p className="evidence-empty" role="status">
                    جارٍ تحميل المصادر المحفوظة…
                  </p>
                ) : items.length === 0 ? (
                  <div className="empty-search">
                    <FileStack size={22} />
                    <strong>لا توجد مصادر مطابقة لهذه التصفية</strong>
                    <span>جرّب توسيع البحث أو إزالة بعض المرشحات، أو أضف مصدراً جديداً.</span>
                    {hasActiveFilters ? (
                      <button type="button" className="secondary-button" onClick={resetFilters}>
                        إعادة ضبط الفلاتر
                      </button>
                    ) : null}
                  </div>
                ) : (
                  items.map((source) => <EditorialSourceCard key={source.id} source={source} />)
                )}
              </div>
            </div>
          </section>

          <section className="source-principles" aria-label="قاعدة المكتبة">
            <div className="principle-mark" aria-hidden="true">
              <BookOpen size={17} />
            </div>
            <div>
              <span className="eyebrow">قاعدة المكتبة</span>
              <h3>المصدر قد يكون قديماً أو مشتقاً، ولا يزال يستحق الفهم.</h3>
              <p>
                لذلك تحفظ دَوْحة النص والملف والترخيص وسلسلة الاعتماد في سجل واحد، وتفصلها عن الادعاءات والنتائج في مكتب البحث.
              </p>
            </div>
            <Link className="inline-link" to="/research">
              افتح مكتب البحث <ArrowLeft size={13} />
            </Link>
          </section>
        </>
      )}
    </div>
  );
}

function EditorialSourceCard({ source }: { source: SourceMetadata }) {
  const [copied, setCopied] = useState(false);
  const procStatus = source.latestProcessingStatus ?? "none";
  const year = source.publicationDateFrom?.slice(0, 4);
  const metaLine = [source.authorAr, source.editionAr, source.locationAr].filter(Boolean).join(" · ");
  const counts = [
    source.fileCount ? `${source.fileCount.toLocaleString("ar-SA")} ملف` : null,
    source.passageCount ? `${source.passageCount.toLocaleString("ar-SA")} مقطع` : null,
    source.statementCount ? `${source.statementCount.toLocaleString("ar-SA")} عبارة` : null,
    source.claimCount ? `${source.claimCount.toLocaleString("ar-SA")} استشهاد` : null,
  ].filter(Boolean);

  const copyCitation = async () => {
    try {
      await navigator.clipboard.writeText(formatArabicCitation(source));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard permission denial silently
    }
  };

  return (
    <article className={`source-card source-editorial-card${source.archivedAt ? " is-archived" : ""}`}>
      <div className="source-card-top">
        <div className="source-type-icon" aria-hidden="true">
          {source.hasAtlasPlate ? (
            <MapPin size={15} />
          ) : source.sourceType === "family_document" || source.sourceType === "published_tree" ? (
            <GitBranch size={15} />
          ) : source.sourceType === "book" || source.sourceType === "manuscript" ? (
            <BookOpen size={15} />
          ) : (
            <FileText size={15} />
          )}
        </div>

        <div className="source-card-heading">
          <div className="source-card-kicker">
            <span>
              {sourceTypeLabel(source.sourceType)}
              {year ? ` · ${year}` : ""}
            </span>
            <span className="source-card-kicker-pills">
              <span className={`source-pill ${source.visibility === "private" ? "source-pill-muted" : "source-pill-ok"}`}>
                {source.visibility === "private" ? <Lock size={10} /> : <Unlock size={10} />}
                {source.visibility === "private" ? "خاص" : "عام"}
              </span>
              {source.archivedAt ? (
                <span className="source-pill source-pill-warn">
                  <Archive size={10} /> مؤرشف
                </span>
              ) : null}
            </span>
          </div>

          <h3>
            <Link to="/sources/$sourceId" params={{ sourceId: source.id }} className="source-editorial-title">
              {source.titleAr}
            </Link>
          </h3>
          {metaLine ? <p>{metaLine}</p> : null}
        </div>
      </div>

      {source.citationAr ? <blockquote>{source.citationAr}</blockquote> : null}

      <div className="source-card-footer">
        <div className="source-card-signals">
          {source.license ? (
            <span className="source-pill source-pill-ok">
              <BadgeCheck size={10} /> {source.license}
            </span>
          ) : (
            <span className="source-pill source-pill-warn">
              <ShieldAlert size={10} /> بلا ترخيص
            </span>
          )}
          {source.dependencyStatus === "derived" || source.dependencyStatus === "likely_dependent" ? (
            <StatusBadge tone="disputed" compact>
              {dependencyStatusLabel(source.dependencyStatus)}
            </StatusBadge>
          ) : null}
          {procStatus !== "none" ? (
            <span className={`source-pill ${procStatus === "failed" ? "source-pill-warn" : "source-pill-muted"}`}>
              {processingStatusLabel(procStatus)}
            </span>
          ) : null}
          {(source.pendingCandidateCount ?? 0) > 0 ? (
            <span className="source-pill source-pill-warn">
              {source.pendingCandidateCount?.toLocaleString("ar-SA")} مرشح للمراجعة
            </span>
          ) : null}
          {counts.length > 0 ? <span className="source-derived-note">{counts.join(" · ")}</span> : null}
        </div>

        <div className="source-card-links">
          <button
            type="button"
            className="text-button source-copy-citation"
            onClick={() => void copyCitation()}
            title="نسخ صيغة الاستشهاد"
          >
            {copied ? <Check size={12} /> : <Copy size={12} />}
            {copied ? "نُسخ" : "استشهاد"}
          </button>
          {source.sourceType === "family_document" && source.chartFileId ? (
            <Link className="inline-link" to="/tree/charts/$fileId" params={{ fileId: source.chartFileId }}>
              <GitBranch size={12} /> المشجر
            </Link>
          ) : null}
          {source.hasAtlasPlate ? (
            <Link className="inline-link" to="/places" search={{}}>
              <MapPin size={12} /> الخريطة
            </Link>
          ) : null}
          <Link
            className="inline-link"
            to="/sources/$sourceId"
            params={{ sourceId: source.id }}
            aria-label={`فتح سجل المصدر ${source.titleAr}`}
          >
            إدارة المصدر <ArrowLeft size={12} />
          </Link>
        </div>
      </div>
    </article>
  );
}

function SourceIntakeModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (sourceId: string) => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [sourceType, setSourceType] = useState("book");
  const [edition, setEdition] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [citation, setCitation] = useState("");
  const [location, setLocation] = useState("");
  const [license, setLicense] = useState("");
  const [licenseNote, setLicenseNote] = useState("");
  const [error, setError] = useState("");

  const createMutation = useMutation({
    mutationFn: () =>
      createSource({
        title_ar: title,
        author_ar: author || undefined,
        source_type: sourceType,
        edition_ar: edition || undefined,
        publication_date_from: dateFrom || undefined,
        citation_ar: citation || undefined,
        location_ar: location || undefined,
        license: license || undefined,
        license_note: licenseNote || undefined,
      }),
    onSuccess: async (created) => {
      await onCreated(created.source.id);
    },
    onError: (err) => setError(err instanceof Error ? err.message : "تعذر إنشاء المصدر."),
  });

  return (
    <section className="evidence-source-form source-intake-card" aria-label="إضافة مصدر جديد">
      <div className="source-card-panel-head">
        <div className="evidence-form-title">
          <FilePlus2 size={16} />
          <strong>إضافة مصدر جديد إلى المكتبة</strong>
        </div>
        <button type="button" className="icon-button" aria-label="إغلاق" onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      {error ? (
        <div className="evidence-workspace-error" role="alert">
          {error}
        </div>
      ) : null}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          createMutation.mutate();
        }}
      >
        <div className="evidence-form-grid">
          <label className="composer-label">
            العنوان
            <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="اسم المصدر بالعربية" />
          </label>
          <label className="composer-label">
            المؤلف
            <input value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="اختياري" />
          </label>
          <label className="composer-label">
            النوع
            <select value={sourceType} onChange={(e) => setSourceType(e.target.value)}>
              {SOURCE_TYPE_OPTIONS.map(([val, lbl]) => (
                <option key={val} value={val}>
                  {lbl}
                </option>
              ))}
            </select>
            {sourceType === "family_document" ? (
              <small>بعد الحفظ يمكنك رفع PDF المشجر ومتابعة مراجعة الأسماء من أشجاري.</small>
            ) : null}
          </label>
          <label className="composer-label">
            الطبعة
            <input value={edition} onChange={(e) => setEdition(e.target.value)} placeholder="اختياري" />
          </label>
          <label className="composer-label">
            تاريخ النشر
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          </label>
          <label className="composer-label">
            موضع الاقتباس
            <input value={citation} onChange={(e) => setCitation(e.target.value)} placeholder="الجزء، الصفحة، أو الرمز" />
          </label>
          <label className="composer-label">
            مكان الحفظ / الأرشيف
            <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="مكتبة، أرشيف، أو رابط" />
          </label>
          <label className="composer-label">
            الترخيص
            <input
              list="dawha-intake-license-presets"
              value={license}
              onChange={(e) => setLicense(e.target.value)}
              placeholder="مثال: CC-BY-4.0 أو أرشيف عائلي خاص"
            />
            <datalist id="dawha-intake-license-presets">
              {LICENSE_PRESETS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </datalist>
          </label>
          <label className="composer-label">
            ملاحظة الترخيص
            <input value={licenseNote} onChange={(e) => setLicenseNote(e.target.value)} placeholder="اختياري" />
          </label>
        </div>
        <div className="evidence-form-actions">
          <button type="button" className="secondary-button" onClick={onClose}>
            إلغاء
          </button>
          <button type="submit" className="primary-button" disabled={createMutation.isPending}>
            {createMutation.isPending ? "جارٍ الحفظ…" : "حفظ المصدر والمتابعة للملفات"}
          </button>
        </div>
      </form>
    </section>
  );
}

function applyPreset(items: SourceMetadata[], preset: SourcePreset): SourceMetadata[] {
  switch (preset) {
    case "private":
      return items.filter((s) => s.visibility === "private");
    case "books":
      return items.filter(
        (s) =>
          s.sourceType === "book" ||
          s.sourceType === "manuscript" ||
          s.sourceType === "research_paper" ||
          s.sourceType === "article",
      );
    case "charts":
      return items.filter((s) => s.sourceType === "family_document" || s.sourceType === "published_tree");
    case "maps":
      return items.filter(
        (s) => s.hasAtlasPlate || s.sourceType === "archive_record" || s.sourceType === "historical_registry",
      );
    case "attention":
      return items.filter(
        (s) => s.latestProcessingStatus === "failed" || (s.pendingCandidateCount ?? 0) > 0 || !s.license,
      );
    default:
      return items;
  }
}

function computeFallbackSummary(items: SourceMetadata[]): SourceListSummary {
  let privateCount = 0;
  let processingActiveCount = 0;
  let failedCount = 0;
  let pendingCandidatesCount = 0;
  let missingLicenseCount = 0;
  let derivedCount = 0;
  let archivedCount = 0;

  for (const s of items) {
    if (s.visibility === "private") privateCount += 1;
    if (s.latestProcessingStatus === "queued" || s.latestProcessingStatus === "running") processingActiveCount += 1;
    if (s.latestProcessingStatus === "failed") failedCount += 1;
    pendingCandidatesCount += s.pendingCandidateCount ?? 0;
    if (!s.license) missingLicenseCount += 1;
    if (s.dependencyStatus === "derived" || s.dependencyStatus === "likely_dependent") derivedCount += 1;
    if (s.archivedAt) archivedCount += 1;
  }

  return {
    total: items.length,
    privateCount,
    processingActiveCount,
    failedCount,
    pendingCandidatesCount,
    missingLicenseCount,
    derivedCount,
    archivedCount,
  };
}
