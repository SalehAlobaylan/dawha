import { useQuery, type QueryClient } from "@tanstack/react-query";
import { ApiError, fetchCurrentSession, type AuthSession } from "./api";

export const AUTH_SESSION_QUERY_KEY = ["auth-session"] as const;

export const ROLE_LABELS_AR: Record<string, string> = {
  admin: "إدارة",
  moderator: "مشرف",
  researcher: "باحث",
  collaborator: "متعاون",
  tree_owner: "صاحب شجرة",
  registered: "مسجل",
};

export function primaryRoleLabel(roles: string[]): string {
  for (const priority of ["admin", "moderator", "researcher", "collaborator", "tree_owner", "registered"]) {
    if (roles.includes(priority)) {
      return ROLE_LABELS_AR[priority];
    }
  }
  return ROLE_LABELS_AR.registered;
}

export function userInitial(displayName?: string | null): string {
  const trimmed = displayName?.trim() ?? "";
  return trimmed ? [...trimmed][0] : "د";
}

export async function invalidateAuthSession(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: AUTH_SESSION_QUERY_KEY }),
    queryClient.invalidateQueries({ queryKey: ["workspace-session"] }),
    queryClient.invalidateQueries({ queryKey: ["research-access"] }),
    queryClient.invalidateQueries({ queryKey: ["import-session"] }),
  ]);
}

export function useAuthSession(options: { enabled?: boolean; refetchOnMount?: boolean | "always" } = {}) {
  const query = useQuery<AuthSession | null>({
    queryKey: AUTH_SESSION_QUERY_KEY,
    queryFn: fetchCurrentSession,
    enabled: options.enabled ?? true,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchOnMount: options.refetchOnMount ?? true,
    retry: (failureCount, error) => {
      // Never retry client errors (e.g. 401/403/404), but retry transient
      // cold-start / 503 / network errors while Core API finishes booting.
      if (error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 429) {
        return false;
      }
      return failureCount < 3;
    },
    retryDelay: (attempt) => Math.min(1000 * (attempt + 1), 3000),
  });

  const session = query.data ?? null;
  const roles = session?.roles ?? [];
  const status: "loading" | "authenticated" | "unauthenticated" | "error" = query.isLoading
    ? "loading"
    : query.isError
      ? "error"
      : session
        ? "authenticated"
        : "unauthenticated";

  return {
    ...query,
    status,
    session,
    user: session?.user ?? null,
    roles,
    roleLabel: primaryRoleLabel(roles),
    initial: userInitial(session?.user.display_name_ar),
    canReview: roles.some((role) => ["researcher", "moderator", "admin"].includes(role)),
    canMerge: roles.some((role) => ["moderator", "admin"].includes(role)),
  };
}
