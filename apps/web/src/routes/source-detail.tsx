import { useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { SourceDetailWorkspace } from "../components/SourceDetailWorkspace";
import type { SourceDetailTab } from "../lib/sources-navigation";

export function SourceDetailPage() {
  const { sourceId } = useParams({ from: "/sources/$sourceId" });
  const search = useSearch({ from: "/sources/$sourceId" });
  const navigate = useNavigate();
  const activeTab: SourceDetailTab = search.tab ?? (search.passageId || search.statementId ? "passages" : "overview");

  return (
    <div className="page-stack">
      <SourceDetailWorkspace
        sourceId={sourceId}
        activeTab={activeTab}
        passageId={search.passageId}
        statementId={search.statementId}
        onTabChange={(tab) => {
          void navigate({
            to: "/sources/$sourceId",
            params: { sourceId },
            search: { tab, passageId: tab === "passages" ? search.passageId : undefined, statementId: tab === "passages" ? search.statementId : undefined },
            replace: true,
          });
        }}
      />
    </div>
  );
}
