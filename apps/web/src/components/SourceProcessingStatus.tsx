import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { AlertTriangle, FileText, GitBranch, Play, RefreshCw, RotateCcw, Square } from "lucide-react";
import { useState } from "react";
import {
  ApiError,
  controlNameReadingRun,
  fetchProcessingQueue,
  fetchSources,
  reprocessSourceFile,
} from "../lib/api";
import { sourceTypeLabel } from "../lib/sources-navigation";
import { StatusBadge } from "./StatusBadge";

const FILE_STATUS_LABELS: Record<string, string> = {
  queued: "في الطابور",
  running: "جارٍ التجهيز",
  succeeded: "جاهز للمراجعة",
  failed: "تحتاج متابعة",
};

const NAME_STAGE_LABELS: Record<string, string> = {
  queued: "في الطابور",
  preparing: "تجهيز",
  preflight: "فحص مبدئي",
  detecting: "تحديد المواضع",
  localise: "تحديد المواضع",
  reading: "قراءة الأسماء",
  read_tier1: "قراءة المرحلة الأولى",
  read_tier2: "تدقيق المرحلة الثانية",
  structure: "استخلاص الوصلات",
  triage: "تصنيف الثقة",
  complete: "اكتمل",
};

export function SourceProcessingStatus() {
  const search = useSearch({ from: "/sources" });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState(search.processing ?? "");
  const [feedback, setFeedback] = useState("");

  const sourcesQuery = useQuery({ queryKey: ["sources"], queryFn: fetchSources });
  const queueQuery = useQuery({
    queryKey: ["source-processing-queue", status, search.sourceId ?? ""],
    queryFn: () => fetchProcessingQueue({ status: status || undefined, sourceId: search.sourceId }),
    staleTime: 0,
    refetchInterval: (query) => {
      const items = query.state.data ?? [];
      return items.some(
        (item) =>
          item.fileStatus === "queued" ||
          item.fileStatus === "running" ||
          item.nameReadingStatus === "queued" ||
          item.nameReadingStatus === "running",
      )
        ? 3000
        : false;
    },
  });

  const reprocessMutation = useMutation({
    mutationFn: (fileId: string) => reprocessSourceFile(fileId, 400),
    onSuccess: async () => {
      setFeedback("أُعيدت جدولة معالجة الملف بدقة 400 نقطة/بوصة.");
      await queryClient.invalidateQueries({ queryKey: ["source-processing-queue"] });
      await queryClient.invalidateQueries({ queryKey: ["sources-list"] });
    },
    onError: (err) => setFeedback(err instanceof Error ? err.message : "تعذر إعادة المحاولة."),
  });

  const nameRunMutation = useMutation({
    mutationFn: ({ runId, action }: { runId: string; action: "resume" | "cancel" }) =>
      controlNameReadingRun(runId, action),
    onSuccess: async (_res, vars) => {
      setFeedback(vars.action === "cancel" ? "أُوقف تشغيل قراءة الأسماء مع حفظ العمل المكتمل." : "اسْتُؤنف تشغيل قراءة الأسماء.");
      await queryClient.invalidateQueries({ queryKey: ["source-processing-queue"] });
    },
    onError: (err) => setFeedback(err instanceof Error ? err.message : "تعذر تحديث تشغيل القراءة."),
  });

  const items = queueQuery.data ?? [];
  const failedCount = items.filter((item) => item.fileStatus === "failed" || item.nameReadingStatus === "failed").length;
  const activeCount = items.filter((item) => item.fileStatus === "queued" || item.fileStatus === "running" || item.nameReadingStatus === "queued" || item.nameReadingStatus === "running").length;
  const error = queueQuery.error;

  return (
    <section className="source-processing-overview" aria-label="طابور معالجة المصادر">
      <div className="processing-status-toolbar">
        <label className="composer-label">
          تصفية حسب المصدر
          <select
            aria-label="مصدر المعالجة"
            value={search.sourceId ?? ""}
            onChange={(event) => {
              void navigate({
                to: "/sources",
                search: { view: "processing", sourceId: event.target.value || undefined, processing: status ? (status as "queued" | "running" | "failed" | "succeeded") : undefined },
                replace: true,
              });
            }}
          >
            <option value="">كل المصادر</option>
            {sourcesQuery.data?.map((source) => (
              <option key={source.id} value={source.id}>{source.titleAr}</option>
            ))}
          </select>
        </label>
        <label className="composer-label">
          حالة الملف
          <select aria-label="حالة الملف" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">كل الحالات</option>
            <option value="failed">تحتاج متابعة (فشلت)</option>
            <option value="running">جارٍ التجهيز</option>
            <option value="queued">في الطابور</option>
            <option value="succeeded">جاهز للمراجعة</option>
          </select>
        </label>
        <button type="button" className="secondary-button" onClick={() => void queueQuery.refetch()}>
          <RefreshCw size={15} /> تحديث الطابور
        </button>
      </div>

      {feedback ? <div className="evidence-workspace-message" role="status">{feedback}</div> : null}

      {error ? (
        <div className="entity-resolution-error" role="alert">
          {error instanceof ApiError && (error.status === 401 || error.status === 403)
            ? "سجّل الدخول بحساب له صلاحية متابعة ملفات المصادر."
            : "تعذر تحميل طابور المعالجة. أعد المحاولة."}
        </div>
      ) : queueQuery.isPending ? (
        <p role="status">جارٍ تحميل طابور الملفات عبر المصادر…</p>
      ) : (
        <>
          <p className="tree-library-result-count">
            {items.length.toLocaleString("ar-SA")} ملفات · {activeCount.toLocaleString("ar-SA")} نشط الآن · {failedCount.toLocaleString("ar-SA")} تحتاج متابعة
          </p>
          {items.length === 0 ? (
            <div className="research-access-note">
              <FileText size={22} />
              <h3>لا توجد ملفات في الطابور بهذه التصفية</h3>
              <p>ارفع ملف PDF أو صورة أو نصاً من داخل أي مصدر ليظهر تتبّعه هنا تلقائياً.</p>
            </div>
          ) : (
            <div className="processing-file-list">
              {items.map((item) => {
                const isFailed = item.fileStatus === "failed";
                const isNameActive = item.nameReadingStatus === "queued" || item.nameReadingStatus === "running";
                const canResumeName = item.nameReadingRunId && item.nameReadingStatus && item.nameReadingStatus !== "succeeded" && !isNameActive;
                return (
                  <article className={`processing-queue-card${isFailed ? " processing-queue-card-failed" : ""}`} key={item.fileId}>
                    <div className="processing-queue-main">
                      <div className="processing-queue-head">
                        {isFailed ? <AlertTriangle size={18} /> : <FileText size={18} />}
                        <div>
                          <h3>{item.originalFilenameAr}</h3>
                          <p>
                            <Link className="inline-link" to="/sources/$sourceId" params={{ sourceId: item.sourceId }} search={{ tab: "files" }}>
                              {item.sourceTitleAr}
                            </Link>
                            {" · "}
                            {sourceTypeLabel(item.sourceType)}
                            {item.pageCount > 0 ? ` · ${item.pageCount} صفحة` : ""}
                            {item.candidateCount > 0 ? ` · ${item.candidateCount} مرشح` : ""}
                          </p>
                        </div>
                      </div>
                      <div className="processing-queue-badges">
                        <StatusBadge tone={isFailed ? "disputed" : "source"}>
                          {FILE_STATUS_LABELS[item.fileStatus] ?? item.fileStatus}
                        </StatusBadge>
                        {item.nameReadingStatus ? (
                          <span className="source-pill source-pill-muted">
                            قراءة الأسماء: {NAME_STAGE_LABELS[item.nameReadingStage ?? ""] ?? item.nameReadingStage ?? item.nameReadingStatus}
                            {item.detectedNames > 0 ? ` (${item.namedCount}/${item.detectedNames})` : ""}
                          </span>
                        ) : null}
                      </div>
                      {item.processingError ? (
                        <details className="processing-queue-error">
                          <summary>تفاصيل تعذّر المعالجة</summary>
                          <p>{item.processingError}</p>
                        </details>
                      ) : null}
                    </div>

                    <div className="processing-queue-actions">
                      {item.fileStatus === "failed" || item.fileStatus === "succeeded" ? (
                        <button
                          type="button"
                          className="secondary-button"
                          disabled={reprocessMutation.isPending}
                          onClick={() => reprocessMutation.mutate(item.fileId)}
                        >
                          <RotateCcw size={14} /> إعادة OCR
                        </button>
                      ) : null}
                      {item.nameReadingRunId && isNameActive ? (
                        <button
                          type="button"
                          className="secondary-button"
                          disabled={nameRunMutation.isPending}
                          onClick={() => nameRunMutation.mutate({ runId: item.nameReadingRunId!, action: "cancel" })}
                        >
                          <Square size={14} /> إيقاف
                        </button>
                      ) : null}
                      {canResumeName ? (
                        <button
                          type="button"
                          className="secondary-button"
                          disabled={nameRunMutation.isPending}
                          onClick={() => nameRunMutation.mutate({ runId: item.nameReadingRunId!, action: "resume" })}
                        >
                          <Play size={14} /> استئناف
                        </button>
                      ) : null}
                      {item.sourceType === "family_document" ? (
                        <Link className="secondary-button" to="/tree/charts/$fileId" params={{ fileId: item.fileId }}>
                          <GitBranch size={14} /> مساحة المشجر
                        </Link>
                      ) : null}
                      <Link className="primary-button" to="/sources/$sourceId" params={{ sourceId: item.sourceId }} search={{ tab: "files" }}>
                        فتح المصدر
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}
