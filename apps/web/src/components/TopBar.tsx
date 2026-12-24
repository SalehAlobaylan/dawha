import { Link, useRouterState } from "@tanstack/react-router";
import { ArrowUpLeft, Bell, LogIn, RefreshCw, Search, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { useAuthSession } from "../lib/use-auth-session";

interface TopBarProps {
  eyebrow: string;
  title: string;
  description: string;
}

export function TopBar({ eyebrow, title, description }: TopBarProps) {
  const [query, setQuery] = useState("");
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const searchStr = useRouterState({ select: (state) => state.location.searchStr });
  const auth = useAuthSession();
  const loginReturnTo = pathname && pathname !== "/" ? `${pathname}${searchStr ?? ""}` : undefined;

  return (
    <header className="page-header">
      <div className="page-header-copy">
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="page-header-actions">
        <form className="global-search" action="/search" method="get" role="search">
          <Search size={16} />
          <input
            name="q"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="ابحث في دَوْحة"
            aria-label="ابحث في دَوْحة"
          />
          <kbd>⌘ K</kbd>
        </form>
        <Link className="icon-button" to="/search" aria-label="تصفية">
          <SlidersHorizontal size={17} />
        </Link>
        <Link className="icon-button notification-button" to="/" hash="workspace-activity" aria-label="نشاط المساحة">
          <Bell size={17} />
        </Link>
        <Link to="/research" className="topbar-action" aria-label="افتح مكتب البحث">
          <ArrowUpLeft size={16} />
        </Link>
        {auth.status === "authenticated" && auth.user ? (
          <Link
            to="/login"
            className="topbar-account"
            title={`${auth.user.display_name_ar} (${auth.roleLabel})`}
            aria-label={`الحساب · ${auth.user.display_name_ar} (${auth.roleLabel})`}
          >
            <span className="avatar avatar-small avatar-signed-in" aria-hidden="true">
              {auth.initial}
              <i className="account-status-dot" />
            </span>
            <span className="topbar-account-copy">
              <strong>{auth.user.display_name_ar}</strong>
              <small>{auth.roleLabel}</small>
            </span>
          </Link>
        ) : auth.status === "error" ? (
          <button
            type="button"
            className="topbar-login-button topbar-login-offline"
            onClick={() => auth.refetch()}
            disabled={auth.isFetching}
            title="تعذر التحقق من الجلسة"
          >
            <RefreshCw size={14} className={auth.isFetching ? "spin" : ""} />
            <span>إعادة الاتصال</span>
          </button>
        ) : (
          <Link
            to="/login"
            search={loginReturnTo ? { returnTo: loginReturnTo } : undefined}
            className="topbar-login-button"
          >
            <LogIn size={14} />
            <span>{auth.status === "loading" ? "جارٍ التحقق…" : "تسجيل الدخول"}</span>
          </Link>
        )}
      </div>
    </header>
  );
}
