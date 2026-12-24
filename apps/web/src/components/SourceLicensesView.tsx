import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { BadgeCheck, Check, Edit3, ShieldAlert, X } from "lucide-react";
import { useState } from "react";
import { ApiError, fetchDataHygieneReport, updateSource, type DataHygieneSource } from "../lib/api";
import { LICENSE_PRESETS, sourceTypeLabel } from "../lib/sources-navigation";

export function SourceLicensesView() {
  const queryClient = useQueryClient();
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [license, setLicense] = useState("");
  const [licenseNote, setLicenseNote] = useState("");
  const [feedback, setFeedback] = useState("");

  const report = useQuery({ queryKey: ["data-hygiene"], queryFn: fetchDataHygieneReport });

  const saveMutation = useMutation({
    mutationFn: ({ id, lic, note }: { id: string; lic: string; note: string }) =>
      updateSource(id, { license: lic, license_note: note }),
    onSuccess: async () => {
      setEditingId(null);
      setFeedback("حُفظ الترخيص وسُجّل في سجل التدقيق.");
      await queryClient.invalidateQueries({ queryKey: ["data-hygiene"] });
      await queryClient.invalidateQueries({ queryKey: ["sources-list"] });
      await queryClient.invalidateQueries({ queryKey: ["sources"] });
    },
    onError: (err) => setFeedback(err instanceof Error ? err.message : "تعذر حفظ الترخيص."),
  });

  if (report.isPending) {
    return <p className="hygiene-note" role="status">يُقرأ تقرير تراخيص المصادر…</p>;
  }

  if (report.isError) {
    const status = report.error instanceof ApiError ? report.error.status : undefined;
    const copy = status === 401
      ? "تقرير التراخيص يتطلب تسجيل الدخول أولاً."
      : status === 403
        ? "هذه اللوحة مخصصة لدور المشرف أو المدير."
        : "تعذر قراءة تقرير التراخيص من المكتبة.";
    return (
      <section className="hygiene-refusal" role="alert">
        <ShieldAlert size={18} />
        <p>{copy}</p>
      </section>
    );
  }

  const data = report.data;
  const rows = onlyMissing ? data.sources.filter((s) => !s.has_license) : data.sources;

  const beginEdit = (row: DataHygieneSource) => {
    setEditingId(row.id);
    setLicense(row.license ?? "");
    setLicenseNote(row.license_note ?? "");
    setFeedback("");
  };

  return (
    <section className="source-licenses-view" aria-label="تراخيص المصادر">
      <div className="hygiene-totals">
        <div className="hygiene-total">
          <b>{data.total_sources.toLocaleString("ar-SA")}</b>
          <span>إجمالي المصادر المقيّدة</span>
        </div>
        <div className={`hygiene-total${data.missing_license_count > 0 ? " hygiene-total-warning" : ""}`}>
          <b>{data.missing_license_count.toLocaleString("ar-SA")}</b>
          <span>مصادر بلا ترخيص</span>
        </div>
        <label className="source-toggle-check">
          <input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} />
          <span>عرض المصادر التي تفتقد الترخيص فقط</span>
        </label>
      </div>

      {feedback ? <div className="evidence-workspace-message" role="status">{feedback}</div> : null}

      <datalist id="dawha-inline-license-presets">
        {LICENSE_PRESETS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
      </datalist>

      <table className="hygiene-table">
        <thead>
          <tr>
            <th>المصدر</th>
            <th>النوع</th>
            <th>الترخيص</th>
            <th>ملفات</th>
            <th>فقرات</th>
            <th>ارتباطات</th>
            <th>إجراء</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((source) => (
            <tr key={source.id} className={source.has_license ? "" : "hygiene-row-missing"}>
              <td>
                <Link to="/sources/$sourceId" params={{ sourceId: source.id }} className="inline-link">{source.title_ar}</Link>
                {source.license_note ? <small> · {source.license_note}</small> : null}
              </td>
              <td>{sourceTypeLabel(source.source_type)}</td>
              <td>
                {editingId === source.id ? (
                  <div className="source-inline-license-editor">
                    <input
                      list="dawha-inline-license-presets"
                      value={license}
                      onChange={(e) => setLicense(e.target.value)}
                      placeholder="الترخيص (مثال: CC-BY-4.0)"
                    />
                    <input
                      value={licenseNote}
                      onChange={(e) => setLicenseNote(e.target.value)}
                      placeholder="ملاحظة (اختياري)"
                    />
                  </div>
                ) : source.has_license ? (
                  <span className="hygiene-badge hygiene-badge-ok"><BadgeCheck size={13} /> {source.license}</span>
                ) : (
                  <span className="hygiene-badge hygiene-badge-missing"><ShieldAlert size={13} /> بلا ترخيص</span>
                )}
              </td>
              <td>{source.file_count}</td>
              <td>{source.passage_count}</td>
              <td>{source.association_count}</td>
              <td>
                {editingId === source.id ? (
                  <div className="source-inline-license-actions">
                    <button
                      type="button"
                      className="primary-button"
                      disabled={saveMutation.isPending}
                      onClick={() => saveMutation.mutate({ id: source.id, lic: license, note: licenseNote })}
                    >
                      <Check size={13} /> حفظ
                    </button>
                    <button type="button" className="secondary-button" onClick={() => setEditingId(null)}>
                      <X size={13} />
                    </button>
                  </div>
                ) : (
                  <button type="button" className="secondary-button" onClick={() => beginEdit(source)}>
                    <Edit3 size={13} /> تعديل الترخيص
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 ? <p className="hygiene-note">لا توجد مصادر مطابقة لهذا العرض.</p> : null}
    </section>
  );
}
