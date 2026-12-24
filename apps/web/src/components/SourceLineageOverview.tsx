import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, GitCompare, Network } from "lucide-react";
import { fetchSourceLineageOverview } from "../lib/api";
import { StatusBadge } from "./StatusBadge";

export function SourceLineageOverview() {
  const query = useQuery({
    queryKey: ["sources-lineage-overview"],
    queryFn: fetchSourceLineageOverview,
  });

  if (query.isPending) {
    return <p className="evidence-empty" role="status">جارٍ تحميل شبكة الاعتماد ومجموعات الاستنساخ النصي…</p>;
  }
  if (query.error || !query.data) {
    return <div className="evidence-workspace-error" role="alert">تعذر تحميل شبكة الاعتماد بين المصادر.</div>;
  }

  const { dependencies, reuseClusters } = query.data;

  return (
    <div className="source-overview-grid">
      <section className="source-card-panel">
        <div className="source-card-panel-head">
          <h2><Network size={16} /> روابط الاعتماد بين المصادر ({dependencies.length})</h2>
        </div>
        {dependencies.length === 0 ? (
          <p className="evidence-empty">لا توجد روابط اعتماد مسجلة بين المصادر المرئية بعد.</p>
        ) : (
          <div className="source-lineage-list">
            {dependencies.map((edge) => (
              <article className="source-lineage-row" key={edge.id}>
                <div className="source-lineage-pair">
                  <Link to="/sources/$sourceId" params={{ sourceId: edge.sourceId }} search={{ tab: "lineage" }}>
                    <strong>{edge.sourceTitleAr}</strong>
                  </Link>
                  <span className="source-lineage-arrow">← يعتمد على ←</span>
                  <Link to="/sources/$sourceId" params={{ sourceId: edge.dependsOnSourceId }} search={{ tab: "lineage" }}>
                    <strong>{edge.dependsOnSourceTitle}</strong>
                  </Link>
                </div>
                <div className="source-lineage-meta">
                  <StatusBadge tone={edge.status === "confirmed" ? "disputed" : "claim"}>
                    {edge.status === "confirmed" ? "مؤكد" : edge.status === "needs_review" ? "بانتظار المراجعة" : edge.status}
                  </StatusBadge>
                  <span>{edge.dependencyType}</span>
                  {edge.evidenceAr ? <small>{edge.evidenceAr}</small> : null}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="source-card-panel">
        <div className="source-card-panel-head">
          <h2><GitCompare size={16} /> مجموعات الاستنساخ النصي المستقل ({reuseClusters.length})</h2>
        </div>
        <p className="source-panel-note">المصادر التي تنقل عن أصل مشترك تُحسب كسلسلة نصية واحدة عند تقدير تعدد الشواهد (independence_v1).</p>
        {reuseClusters.length === 0 ? (
          <p className="evidence-empty">لا توجد مجموعات استنساخ نصي مشتركة في النطاق المرئي.</p>
        ) : (
          <div className="source-lineage-list">
            {reuseClusters.map((cluster) => (
              <article className="source-lineage-row" key={cluster.id}>
                <div className="source-reuse-sources">
                  {cluster.sourceIds.map((id, idx) => (
                    <Link key={id} className="source-pill source-pill-muted" to="/sources/$sourceId" params={{ sourceId: id }} search={{ tab: "passages" }}>
                      {cluster.sourceTitlesAr[idx] ?? id} <ArrowLeft size={11} />
                    </Link>
                  ))}
                </div>
                {cluster.samplePassageAr ? <blockquote className="source-reuse-quote">{cluster.samplePassageAr}…</blockquote> : null}
                <small>{cluster.sourceCount} مصادر · {cluster.memberCount} مقاطع متشابهة</small>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
