import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  BadgeCheck,
  BookOpen,
  Check,
  Copy,
  Edit3,
  FileText,
  GitBranch,
  History,
  Lock,
  MapPin,
  Network,
  Plus,
  Quote,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  Unlock,
} from "lucide-react";
import { FormEvent, useEffect, useRef, useState } from "react";
import {
  ApiError,
  archiveSource,
  createSourcePassage,
  createSourceStatement,
  deleteSource,
  fetchSource,
  fetchSourceHistory,
  fetchSources,
  fetchSourceUsage,
  SourceDeleteConflictError,
  updateSource,
} from "../lib/api";
import {
  dependencyStatusLabel,
  formatArabicCitation,
  LICENSE_PRESETS,
  SOURCE_TYPE_OPTIONS,
  sourceTypeLabel,
  type SourceDetailTab,
} from "../lib/sources-navigation";
import { SourceCharacterizationPanel } from "./SourceCharacterizationPanel";
import { SourceDependencyPanel } from "./SourceDependencyPanel";
import { SourceProcessingPanel } from "./SourceProcessingPanel";
import { StatusBadge } from "./StatusBadge";
import type { DeleteBlockingCounts, SourceDetail, UpdateSourceInput } from "../types";

interface SourceDetailWorkspaceProps {
  sourceId: string;
  activeTab: SourceDetailTab;
  passageId?: string;
  statementId?: string;
  onTabChange: (tab: SourceDetailTab) => void;
  onDeleted?: () => void;
}

export function SourceDetailWorkspace({
  sourceId,
  activeTab,
  passageId,
  statementId,
  onTabChange,
  onDeleted,
}: SourceDetailWorkspaceProps) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState("");
  const [blockingDelete, setBlockingDelete] = useState<DeleteBlockingCounts | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const sourceQuery = useQuery({
    queryKey: ["source", sourceId],
    queryFn: () => fetchSource(sourceId),
    enabled: Boolean(sourceId),
  });
  const allSourcesQuery = useQuery({
    queryKey: ["sources"],
    queryFn: fetchSources,
    enabled: activeTab === "lineage",
  });
  const usageQuery = useQuery({
    queryKey: ["source-usage", sourceId],
    queryFn: () => fetchSourceUsage(sourceId),
    enabled: Boolean(sourceId) && (activeTab === "overview" || activeTab === "history"),
  });
  const historyQuery = useQuery({
    queryKey: ["source-history", sourceId],
    queryFn: () => fetchSourceHistory(sourceId),
    enabled: Boolean(sourceId) && activeTab === "history",
  });

  const updateMutation = useMutation({
    mutationFn: (input: UpdateSourceInput) => updateSource(sourceId, input),
    onSuccess: async (updated) => {
      queryClient.setQueryData(["source", sourceId], updated);
      setEditing(false);
      setNotice("حُفظت تعديلات المصدر وسُجلت في سجل التغييرات.");
      await queryClient.invalidateQueries({ queryKey: ["sources"] });
      await queryClient.invalidateQueries({ queryKey: ["sources-list"] });
      await queryClient.invalidateQueries({ queryKey: ["data-hygiene"] });
      await queryClient.invalidateQueries({ queryKey: ["source-history", sourceId] });
    },
    onError: (err) => setNotice(err instanceof Error ? err.message : "تعذر حفظ التعديلات."),
  });

  const archiveMutation = useMutation({
    mutationFn: (archived: boolean) => archiveSource(sourceId, archived),
    onSuccess: async (updated, archived) => {
      queryClient.setQueryData(["source", sourceId], updated);
      setNotice(archived ? "أُرشِف المصدر؛ تبقى استشهاداته محفوظة دون كسر." : "أُعيد المصدر من الأرشيف إلى المكتبة النشطة.");
      await queryClient.invalidateQueries({ queryKey: ["sources"] });
      await queryClient.invalidateQueries({ queryKey: ["sources-list"] });
      await queryClient.invalidateQueries({ queryKey: ["source-history", sourceId] });
    },
    onError: (err) => setNotice(err instanceof Error ? err.message : "تعذر تحديث حالة الأرشفة."),
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteSource(sourceId),
    onSuccess: async () => {
      setBlockingDelete(null);
      await queryClient.invalidateQueries({ queryKey: ["sources"] });
      await queryClient.invalidateQueries({ queryKey: ["sources-list"] });
      if (onDeleted) {
        onDeleted();
      } else {
        void navigate({ to: "/sources", search: {} });
      }
    },
    onError: (err) => {
      if (err instanceof SourceDeleteConflictError) {
        setBlockingDelete(err.blocking);
        setNotice("لا يمكن حذف هذا المصدر لوجود سجلات بحثية تستشهد به؛ يمكنك أرشفته بأمان.");
      } else {
        setNotice(err instanceof Error ? err.message : "تعذر حذف المصدر.");
      }
    },
  });

  if (sourceQuery.isPending) {
    return <div className="sources-state-card" role="status">جارٍ فتح سجل المصدر…</div>;
  }
  if (sourceQuery.error || !sourceQuery.data) {
    const err = sourceQuery.error;
    return (
      <div className="sources-state-card sources-state-error" role="alert">
        <ShieldAlert size={18} />
        <div>
          <strong>تعذر فتح المصدر</strong>
          <p>{err instanceof ApiError && err.status === 403 ? "لا تملك صلاحية عرض هذا المصدر الخاص." : err instanceof Error ? err.message : "المصدر غير متاح."}</p>
        </div>
        <Link className="secondary-button" to="/sources" search={{}}>العودة إلى المكتبة</Link>
      </div>
    );
  }

  const detail = sourceQuery.data;
  const src = detail.source;
  const citationText = formatArabicCitation(src);

  const copyCitation = async () => {
    try {
      await navigator.clipboard.writeText(citationText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setNotice(`الاستشهاد: ${citationText}`);
    }
  };

  return (
    <div className="source-detail-shell">
      <header className="source-detail-header">
        <div className="source-detail-header-top">
          <div className="toolbar-breadcrumb">
            <Link to="/sources" search={{}}>المصادر</Link>
            <span>/</span>
            <span>{src.titleAr}</span>
          </div>
          <div className="source-detail-header-actions">
            <button type="button" className="secondary-button" onClick={() => void copyCitation()}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? "نُسخ الاستشهاد" : "نسخ الاستشهاد"}
            </button>
            <button type="button" className="secondary-button" onClick={() => { onTabChange("overview"); setEditing((v) => !v); }}>
              <Edit3 size={14} /> {editing ? "إغلاق التعديل" : "تعديل البيانات"}
            </button>
            {src.sourceType === "family_document" && src.chartFileId ? (
              <Link className="primary-button" to="/tree/charts/$fileId" params={{ fileId: src.chartFileId }}>
                <GitBranch size={14} /> فتح مساحة المشجر
              </Link>
            ) : null}
            {src.atlasPlateKey ? (
              <Link className="secondary-button" to="/places" search={{}}>
                <MapPin size={14} /> عرض على الخريطة
              </Link>
            ) : null}
          </div>
        </div>

        <div className="source-detail-title-row">
          <div>
            <h1>{src.titleAr}</h1>
            <p className="source-detail-subtitle">
              {[src.authorAr, src.editionAr, src.publicationDateFrom ? (src.publicationDateTo ? `${src.publicationDateFrom} — ${src.publicationDateTo}` : src.publicationDateFrom) : "", src.locationAr]
                .filter(Boolean)
                .join(" · ") || "لا توجد بيانات ببليوغرافية إضافية بعد."}
            </p>
          </div>
          <div className="source-detail-badges">
            <StatusBadge tone="source">{sourceTypeLabel(src.sourceType)}</StatusBadge>
            <span className={`source-pill ${src.visibility === "private" ? "source-pill-muted" : "source-pill-ok"}`}>
              {src.visibility === "private" ? <Lock size={12} /> : <Unlock size={12} />}
              {src.visibility === "private" ? "خاص" : "عام"}
            </span>
            {src.license ? (
              <span className="source-pill source-pill-ok"><BadgeCheck size={12} /> {src.license}</span>
            ) : (
              <span className="source-pill source-pill-warn"><ShieldAlert size={12} /> بلا ترخيص</span>
            )}
            <span className={`source-pill ${src.dependencyStatus === "derived" || src.dependencyStatus === "likely_dependent" ? "source-pill-warn" : "source-pill-muted"}`}>
              {dependencyStatusLabel(src.dependencyStatus)}
            </span>
            {src.archivedAt ? <span className="source-pill source-pill-warn"><Archive size={12} /> مؤرشف</span> : null}
          </div>
        </div>

        <nav className="workbench-tabs source-detail-tabs" aria-label="أقسام سجل المصدر">
          <button type="button" className={activeTab === "overview" ? "is-current" : ""} onClick={() => onTabChange("overview")}>
            <BookOpen size={14} /> البيانات والأثر
          </button>
          <button type="button" className={activeTab === "files" ? "is-current" : ""} onClick={() => onTabChange("files")}>
            <FileText size={14} /> الملفات والصفحات <span>{src.fileCount ?? 0}</span>
          </button>
          <button type="button" className={activeTab === "passages" ? "is-current" : ""} onClick={() => onTabChange("passages")}>
            <Quote size={14} /> المقاطع والعبارات <span>{detail.passages.length + detail.statements.length}</span>
          </button>
          <button type="button" className={activeTab === "lineage" ? "is-current" : ""} onClick={() => onTabChange("lineage")}>
            <Network size={14} /> الاعتماد والتوصيف <span>{detail.dependencies.length}</span>
          </button>
          <button type="button" className={activeTab === "history" ? "is-current" : ""} onClick={() => onTabChange("history")}>
            <History size={14} /> السجل والحوكمة
          </button>
        </nav>
      </header>

      {notice ? <div className="evidence-workspace-message" role="status">{notice}</div> : null}

      {activeTab === "overview" ? (
        <div className="source-overview-grid">
          <section className="source-card-panel">
            <div className="source-card-panel-head">
              <h2>البطاقة الببليوغرافية والترخيص</h2>
              <button type="button" className="text-button" onClick={() => setEditing((v) => !v)}>
                {editing ? "إلغاء التعديل" : "تعديل"}
              </button>
            </div>
            {editing ? (
              <SourceEditForm
                source={src}
                pending={updateMutation.isPending}
                onCancel={() => setEditing(false)}
                onSubmit={(input) => updateMutation.mutate(input)}
              />
            ) : (
              <dl className="source-meta-dl">
                <div><dt>العنوان</dt><dd>{src.titleAr}</dd></div>
                <div><dt>المؤلف</dt><dd>{src.authorAr || "غير مسجّل"}</dd></div>
                <div><dt>النوع</dt><dd>{sourceTypeLabel(src.sourceType)}</dd></div>
                <div><dt>الطبعة</dt><dd>{src.editionAr || "غير مسجّلة"}</dd></div>
                <div><dt>الفترة / النشر</dt><dd>{src.publicationDateFrom || "غير محدد"}{src.publicationDateTo ? ` — ${src.publicationDateTo}` : ""}</dd></div>
                <div><dt>موضع الاقتباس</dt><dd>{src.citationAr || "غير مسجّل"}</dd></div>
                <div><dt>مكان الحفظ / الأرشيف</dt><dd>{src.locationAr || "غير مسجّل"}</dd></div>
                <div><dt>الترخيص</dt><dd>{src.license ? `${src.license}${src.licenseNote ? ` — ${src.licenseNote}` : ""}` : "بلا ترخيص مسجّل"}</dd></div>
                <div><dt>صيغة الاستشهاد</dt><dd className="source-citation-preview">{citationText}</dd></div>
              </dl>
            )}
          </section>

          <section className="source-card-panel">
            <div className="source-card-panel-head">
              <h2>أين استُشهد بهذا المصدر؟</h2>
              <Link className="inline-link" to="/research" search={{ view: "evidence", q: src.titleAr }}>
                <Sparkles size={14} /> فتح في مكتب البحث
              </Link>
            </div>
            {usageQuery.isPending ? <p className="evidence-empty">جارٍ فحص الاستشهادات والروابط…</p> : null}
            {usageQuery.error ? <p className="evidence-workspace-error">تعذر تحميل سجل الاستخدام.</p> : null}
            {usageQuery.data ? (
              <div className="source-usage-sections">
                <div className="source-usage-counters">
                  <div><strong>{usageQuery.data.claims.length}</strong><span>ادعاءات</span></div>
                  <div><strong>{usageQuery.data.questions.length}</strong><span>أسئلة مفتوحة</span></div>
                  <div><strong>{usageQuery.data.spatialEvidenceCount + usageQuery.data.atlasOccurrenceCount}</strong><span>شواهد خريطة</span></div>
                  <div><strong>{usageQuery.data.chartDrafts.length}</strong><span>مسودات أشجار</span></div>
                </div>
                {usageQuery.data.claims.length > 0 ? (
                  <div className="source-usage-list">
                    <h3>الادعاءات المستشهدة</h3>
                    {usageQuery.data.claims.map((claim) => (
                      <div className="source-usage-row" key={claim.id}>
                        <div>
                          <strong>{claim.notesAr || claim.predicate}</strong>
                          <small>{claim.predicate} · {claim.relation}</small>
                        </div>
                        <StatusBadge tone={claim.status === "disputed" ? "disputed" : "claim"}>{claim.status}</StatusBadge>
                      </div>
                    ))}
                  </div>
                ) : null}
                {usageQuery.data.questions.length > 0 ? (
                  <div className="source-usage-list">
                    <h3>الأسئلة المرتبطة</h3>
                    {usageQuery.data.questions.map((q) => (
                      <Link className="source-usage-row" key={q.id} to="/research/$questionId" params={{ questionId: q.id }}>
                        <strong>{q.titleAr}</strong>
                        <StatusBadge tone="question">{q.status}</StatusBadge>
                      </Link>
                    ))}
                  </div>
                ) : null}
                {usageQuery.data.chartDrafts.length > 0 ? (
                  <div className="source-usage-list">
                    <h3>مسودات الأشجار</h3>
                    {usageQuery.data.chartDrafts.map((draft) => (
                      <Link className="source-usage-row" key={draft.id} to="/tree/charts/$fileId" params={{ fileId: draft.fileId }}>
                        <strong>{draft.titleAr}</strong>
                        <span>{draft.state}</span>
                      </Link>
                    ))}
                  </div>
                ) : null}
                {usageQuery.data.claims.length === 0 && usageQuery.data.questions.length === 0 && usageQuery.data.chartDrafts.length === 0 && usageQuery.data.spatialEvidenceCount === 0 && usageQuery.data.atlasOccurrenceCount === 0 ? (
                  <p className="evidence-empty">لا توجد استشهادات مسجلة لهذا المصدر بعد.</p>
                ) : null}
              </div>
            ) : null}
          </section>
        </div>
      ) : null}

      {activeTab === "files" ? (
        <SourceProcessingPanel sourceId={src.id} sourceTitle={src.titleAr} sourceType={src.sourceType} />
      ) : null}

      {activeTab === "passages" ? (
        <SourcePassagesTab detail={detail} highlightPassageId={passageId} highlightStatementId={statementId} />
      ) : null}

      {activeTab === "lineage" ? (
        <div className="source-lineage-stack">
          <SourceDependencyPanel
            source={src}
            allSources={allSourcesQuery.data ?? []}
            initialGraph={{
              sourceId: src.id,
              items: detail.dependencies,
              summary: detail.dependencySummary,
              detectedCount: 0,
              scannedPassageCount: 0,
              truncated: false,
            }}
          />
          <SourceCharacterizationPanel source={src} />
        </div>
      ) : null}

      {activeTab === "history" ? (
        <div className="source-overview-grid">
          <section className="source-card-panel">
            <h2>سجل التغييرات والتدقيق</h2>
            {historyQuery.isPending ? <p className="evidence-empty">جارٍ تحميل السجل…</p> : null}
            {historyQuery.error ? <p className="evidence-empty">يتطلب عرض سجل التدقيق صلاحية إدارة المصدر.</p> : null}
            {historyQuery.data && historyQuery.data.length === 0 ? <p className="evidence-empty">لا توجد أحداث مسجلة بعد.</p> : null}
            {historyQuery.data && historyQuery.data.length > 0 ? (
              <ul className="source-history-list">
                {historyQuery.data.map((entry) => (
                  <li key={entry.id}>
                    <strong>{auditActionLabel(entry.action)}</strong>
                    <small>{new Date(entry.createdAt).toLocaleString("ar-SA")}</small>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>

          <section className="source-card-panel source-governance-panel">
            <h2>الأرشفة والحذف الآمن</h2>
            <p>الأرشفة تُخفي المصدر من القائمة الافتراضية دون المساس بأي استشهاد أو دليل قائم. الحذف النهائي مسموح فقط للمصادر التي لا يستند إليها أي سجل بحثي.</p>
            <div className="source-governance-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={archiveMutation.isPending}
                onClick={() => archiveMutation.mutate(!src.archivedAt)}
              >
                {src.archivedAt ? <ArchiveRestore size={15} /> : <Archive size={15} />}
                {src.archivedAt ? "استعادة من الأرشيف" : "أرشفة المصدر"}
              </button>
              {!confirmDelete ? (
                <button type="button" className="secondary-button source-danger-button" onClick={() => setConfirmDelete(true)}>
                  <Trash2 size={15} /> حذف نهائي
                </button>
              ) : (
                <div className="source-delete-confirm">
                  <span>تأكيد الحذف النهائي؟</span>
                  <button type="button" className="primary-button source-danger-solid" disabled={deleteMutation.isPending} onClick={() => deleteMutation.mutate()}>
                    {deleteMutation.isPending ? "جارٍ الحذف…" : "نعم، احذف"}
                  </button>
                  <button type="button" className="secondary-button" onClick={() => setConfirmDelete(false)}>إلغاء</button>
                </div>
              )}
            </div>
            {blockingDelete ? (
              <div className="source-blocking-box" role="alert">
                <strong>تعذر الحذف لوجود مراجع مرتبطة:</strong>
                <ul>
                  {blockingDelete.claims > 0 ? <li>{blockingDelete.claims} ادعاءات تستشهد بهذا المصدر</li> : null}
                  {blockingDelete.questions > 0 ? <li>{blockingDelete.questions} أسئلة مفتوحة مرتبطة</li> : null}
                  {blockingDelete.spatialEvidence > 0 ? <li>{blockingDelete.spatialEvidence} شواهد مكانية</li> : null}
                  {blockingDelete.atlasOccurrences > 0 ? <li>{blockingDelete.atlasOccurrences} إشارات في الأطلس</li> : null}
                  {blockingDelete.treeDrafts > 0 ? <li>{blockingDelete.treeDrafts} مسودات أشجار</li> : null}
                  {blockingDelete.dependencies > 0 ? <li>{blockingDelete.dependencies} روابط اعتماد مع مصادر أخرى</li> : null}
                </ul>
              </div>
            ) : null}
          </section>
        </div>
      ) : null}
    </div>
  );
}

function SourceEditForm({
  source,
  pending,
  onCancel,
  onSubmit,
}: {
  source: SourceDetail["source"];
  pending: boolean;
  onCancel: () => void;
  onSubmit: (input: UpdateSourceInput) => void;
}) {
  const [title, setTitle] = useState(source.titleAr);
  const [author, setAuthor] = useState(source.authorAr ?? "");
  const [sourceType, setSourceType] = useState(source.sourceType);
  const [edition, setEdition] = useState(source.editionAr ?? "");
  const [dateFrom, setDateFrom] = useState(source.publicationDateFrom ?? "");
  const [dateTo, setDateTo] = useState(source.publicationDateTo ?? "");
  const [citation, setCitation] = useState(source.citationAr ?? "");
  const [location, setLocation] = useState(source.locationAr ?? "");
  const [visibility, setVisibility] = useState<"private" | "public">(source.visibility);
  const [dependency, setDependency] = useState(source.dependencyStatus);
  const [license, setLicense] = useState(source.license ?? "");
  const [licenseNote, setLicenseNote] = useState(source.licenseNote ?? "");

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit({
      title_ar: title,
      author_ar: author,
      source_type: sourceType,
      edition_ar: edition,
      publication_date_from: dateFrom,
      publication_date_to: dateTo,
      citation_ar: citation,
      location_ar: location,
      visibility,
      dependency_status: dependency,
      license,
      license_note: licenseNote,
    });
  };

  return (
    <form className="source-edit-form" onSubmit={handleSubmit}>
      <div className="evidence-form-grid">
        <label className="composer-label">العنوان<input required value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="composer-label">المؤلف<input value={author} onChange={(e) => setAuthor(e.target.value)} /></label>
        <label className="composer-label">النوع
          <select value={sourceType} onChange={(e) => setSourceType(e.target.value)}>
            {SOURCE_TYPE_OPTIONS.map(([val, lbl]) => <option key={val} value={val}>{lbl}</option>)}
          </select>
        </label>
        <label className="composer-label">الطبعة<input value={edition} onChange={(e) => setEdition(e.target.value)} /></label>
        <label className="composer-label">تاريخ النشر (من)<input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} /></label>
        <label className="composer-label">تاريخ النشر (إلى)<input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} /></label>
        <label className="composer-label">موضع الاقتباس<input value={citation} onChange={(e) => setCitation(e.target.value)} /></label>
        <label className="composer-label">مكان الحفظ / الأرشيف<input value={location} onChange={(e) => setLocation(e.target.value)} /></label>
        <label className="composer-label">الظهور
          <select value={visibility} onChange={(e) => setVisibility(e.target.value as "private" | "public")}>
            <option value="private">خاص</option>
            <option value="public">عام (يتطلب صلاحية باحث/مشرف)</option>
          </select>
        </label>
        <label className="composer-label">حالة الاعتماد
          <select value={dependency} onChange={(e) => setDependency(e.target.value as typeof dependency)}>
            <option value="unknown">غير مصنّف</option>
            <option value="independent">مستقل</option>
            <option value="likely_dependent">اعتماد محتمل</option>
            <option value="derived">مشتق من مصدر آخر</option>
          </select>
        </label>
        <label className="composer-label">الترخيص
          <input list="dawha-license-presets" value={license} onChange={(e) => setLicense(e.target.value)} placeholder="مثال: CC-BY-4.0 أو أرشيف عائلي خاص" />
          <datalist id="dawha-license-presets">
            {LICENSE_PRESETS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </datalist>
        </label>
        <label className="composer-label">ملاحظة الترخيص<input value={licenseNote} onChange={(e) => setLicenseNote(e.target.value)} placeholder="اختياري: شروط الاستخدام أو رابط الإذن" /></label>
      </div>
      <div className="evidence-form-actions">
        <button type="button" className="secondary-button" onClick={onCancel}>إلغاء</button>
        <button type="submit" className="primary-button" disabled={pending}>{pending ? "جارٍ الحفظ…" : "حفظ التعديلات"}</button>
      </div>
    </form>
  );
}

function SourcePassagesTab({
  detail,
  highlightPassageId,
  highlightStatementId,
}: {
  detail: SourceDetail;
  highlightPassageId?: string;
  highlightStatementId?: string;
}) {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState("");
  const [passageText, setPassageText] = useState("");
  const [passageLocator, setPassageLocator] = useState("");
  const [passagePage, setPassagePage] = useState("");
  const [statementText, setStatementText] = useState("");
  const [statementLocator, setStatementLocator] = useState("");
  const [statementPassageId, setStatementPassageId] = useState("");
  const [feedback, setFeedback] = useState("");
  const highlightRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if ((highlightPassageId || highlightStatementId) && highlightRef.current) {
      highlightRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [highlightPassageId, highlightStatementId]);

  const addPassage = useMutation({
    mutationFn: () => createSourcePassage(detail.source.id, { text_ar: passageText, locator_ar: passageLocator || undefined, page_number: passagePage ? Number(passagePage) : undefined }),
    onSuccess: async (updated) => {
      setPassageText(""); setPassageLocator(""); setPassagePage("");
      setFeedback("سُجّل المقطع مع موضعه.");
      queryClient.setQueryData(["source", detail.source.id], updated);
      await queryClient.invalidateQueries({ queryKey: ["sources-list"] });
    },
    onError: (err) => setFeedback(err instanceof Error ? err.message : "تعذر حفظ المقطع."),
  });

  const addStatement = useMutation({
    mutationFn: () => createSourceStatement(detail.source.id, { statement_text_ar: statementText, source_passage_id: statementPassageId || undefined, locator_ar: statementLocator || undefined, review_status: "unreviewed" }),
    onSuccess: async (updated) => {
      setStatementText(""); setStatementLocator(""); setStatementPassageId("");
      setFeedback("سُجّلت عبارة المصدر دون تحويلها إلى حقيقة.");
      queryClient.setQueryData(["source", detail.source.id], updated);
      await queryClient.invalidateQueries({ queryKey: ["sources-list"] });
    },
    onError: (err) => setFeedback(err instanceof Error ? err.message : "تعذر حفظ العبارة."),
  });

  const q = filter.trim();
  const passages = detail.passages.filter((p) => !q || p.textAr.includes(q) || (p.locatorAr ?? "").includes(q));
  const statements = detail.statements.filter((s) => !q || s.statementTextAr.includes(q) || (s.locatorAr ?? "").includes(q));

  return (
    <div className="source-passages-tab">
      <div className="source-passages-toolbar">
        <label className="library-search">
          <Search size={15} />
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="ابحث داخل مقاطع وعبارات هذا المصدر…" />
        </label>
        <Link className="secondary-button" to="/research" search={{ view: "evidence", q: detail.source.titleAr }}>
          <Sparkles size={14} /> استشهد في مكتب البحث <ArrowLeft size={14} />
        </Link>
      </div>
      {feedback ? <div className="evidence-workspace-message" role="status">{feedback}</div> : null}

      <div className="source-overview-grid">
        <section className="source-card-panel">
          <h2>المقاطع النصية ({passages.length})</h2>
          <div className="evidence-passage-list">
            {passages.map((item) => {
              const isHighlighted = item.id === highlightPassageId;
              return (
                <div
                  key={item.id}
                  ref={isHighlighted ? highlightRef : undefined}
                  className={`evidence-passage-row${isHighlighted ? " source-row-highlighted" : ""}`}
                >
                  <span>{item.sequenceNumber}</span>
                  <div>
                    <small>{item.locatorAr || (item.pageNumber ? `صفحة ${item.pageNumber}` : "دون موضع")}</small>
                    <p>{item.textAr}</p>
                    <Link className="inline-link" to="/research" search={{ view: "evidence", q: item.textAr.slice(0, 80) }}>
                      استشهد بهذا المقطع في البحث
                    </Link>
                  </div>
                </div>
              );
            })}
            {passages.length === 0 ? <p className="evidence-empty">لا توجد مقاطع مطابقة.</p> : null}
          </div>
          <form className="evidence-inline-form" onSubmit={(e) => { e.preventDefault(); addPassage.mutate(); }}>
            <div className="evidence-form-title"><Plus size={15} /><strong>أضف مقطعاً</strong></div>
            <div className="evidence-inline-fields">
              <input required value={passageText} onChange={(e) => setPassageText(e.target.value)} placeholder="النص الأصلي للمقطع" />
              <input value={passageLocator} onChange={(e) => setPassageLocator(e.target.value)} placeholder="الموضع" />
              <input type="number" min="0" value={passagePage} onChange={(e) => setPassagePage(e.target.value)} placeholder="صفحة" />
            </div>
            <button className="secondary-button" type="submit" disabled={addPassage.isPending}>{addPassage.isPending ? "جارٍ الحفظ…" : "حفظ المقطع"}</button>
          </form>
        </section>

        <section className="source-card-panel">
          <h2>عبارات المصدر ({statements.length})</h2>
          <div className="evidence-statement-list">
            {statements.map((item) => {
              const isHighlighted = item.id === highlightStatementId;
              return (
                <div
                  key={item.id}
                  ref={isHighlighted ? highlightRef : undefined}
                  className={`evidence-statement-row${isHighlighted ? " source-row-highlighted" : ""}`}
                >
                  <Quote size={13} />
                  <div>
                    <p>{item.statementTextAr}</p>
                    <small>{item.locatorAr || "دون موضع"} · {statementStatusLabel(item.reviewStatus)}</small>
                  </div>
                </div>
              );
            })}
            {statements.length === 0 ? <p className="evidence-empty">لا توجد عبارات مسجلة بعد.</p> : null}
          </div>
          <form className="evidence-inline-form" onSubmit={(e) => { e.preventDefault(); addStatement.mutate(); }}>
            <div className="evidence-form-title"><Quote size={15} /><strong>سجّل عبارة المصدر</strong></div>
            <div className="evidence-inline-fields">
              <input required value={statementText} onChange={(e) => setStatementText(e.target.value)} placeholder="ما الذي يقوله المصدر؟" />
              <input value={statementLocator} onChange={(e) => setStatementLocator(e.target.value)} placeholder="الموضع" />
              <select value={statementPassageId} onChange={(e) => setStatementPassageId(e.target.value)}>
                <option value="">دون مقطع مرتبط</option>
                {detail.passages.map((p) => <option key={p.id} value={p.id}>مقطع {p.sequenceNumber}</option>)}
              </select>
            </div>
            <button className="secondary-button" type="submit" disabled={addStatement.isPending}>{addStatement.isPending ? "جارٍ الحفظ…" : "حفظ العبارة"}</button>
          </form>
        </section>
      </div>
    </div>
  );
}

function statementStatusLabel(value: string): string {
  if (value === "accepted") return "مقبولة";
  if (value === "needs_review") return "تحتاج مراجعة";
  if (value === "rejected") return "مرفوضة";
  return "غير مراجَعة";
}

function auditActionLabel(action: string): string {
  const map: Record<string, string> = {
    source_created: "إنشاء المصدر",
    source_updated: "تحديث بيانات المصدر أو ترخيصه",
    source_archived: "أرشفة المصدر",
    source_unarchived: "استعادة المصدر من الأرشيف",
    source_deleted: "حذف المصدر",
    source_passage_added: "إضافة مقطع نصي",
    source_statement_recorded: "تسجيل عبارة مصدر",
  };
  return map[action] ?? action;
}
