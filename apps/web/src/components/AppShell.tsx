import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  ClipboardCheck,
  Compass,
  GitBranch,
  LayoutDashboard,
  LoaderCircle,
  LogIn,
  LogOut,
  Map,
  Menu,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  WifiOff,
  X,
} from "lucide-react";
import { useState } from "react";
import { BrandMark } from "./BrandMark";
import { logoutSession } from "../lib/api";
import { AUTH_SESSION_QUERY_KEY, invalidateAuthSession, useAuthSession } from "../lib/use-auth-session";

const workspaceNavigation = [
  { to: "/", label: "الرئيسية", icon: LayoutDashboard },
  { to: "/tree", label: "أشجاري", icon: GitBranch },
  { to: "/places", label: "الخريطة الجغرافية", icon: Map },
  { to: "/sources", label: "المصادر", icon: BookOpen },
];

const discoveryNavigation = [
  { to: "/explore", label: "تصفح الأشجار", icon: Compass },
];

export function AppShell() {
  const queryClient = useQueryClient();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const searchStr = useRouterState({ select: (state) => state.location.searchStr });
  const fromExplore = useRouterState({ select: (state) => (state.location.search as { from?: string }).from === "explore" && state.location.pathname.startsWith("/tree/") });
  const isStandaloneAuthRoute = pathname === "/login" || pathname.startsWith("/invitation/");

  const auth = useAuthSession({ enabled: !isStandaloneAuthRoute });

  if (isStandaloneAuthRoute) {
    return <Outlet />;
  }

  const loginReturnTo = pathname && pathname !== "/" ? `${pathname}${searchStr ?? ""}` : undefined;

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      await logoutSession();
      queryClient.setQueryData(AUTH_SESSION_QUERY_KEY, null);
      await invalidateAuthSession(queryClient);
    } finally {
      setSigningOut(false);
    }
  };

  const navLink = ({ to, label, icon: Icon }: typeof workspaceNavigation[number]) => {
    const active = to === "/"
      ? pathname === "/"
      : to === "/tree"
        ? !fromExplore && (pathname.startsWith("/tree") || pathname.startsWith("/names") || pathname === "/import")
        : to === "/explore"
          ? pathname === to || fromExplore
          : to === "/sources"
            ? pathname === "/sources" || pathname.startsWith("/sources/") || pathname === "/jobs" || pathname === "/data-hygiene"
            : pathname === to || pathname.startsWith(`${to}/`);
    return <Link key={to} to={to} activeOptions={{ exact: true }} aria-current={active ? pathname === to ? "page" : "location" : undefined} className={`nav-link${active ? " nav-link-active" : ""}`} onClick={() => setMobileOpen(false)}><Icon size={18} strokeWidth={active ? 2.2 : 1.7} /><span>{label}</span></Link>;
  };

  return (
    <div className="app-shell">
      <button
        className="mobile-menu-button"
        type="button"
        aria-expanded={mobileOpen}
        aria-controls="workspace-navigation"
        aria-label={mobileOpen ? "إغلاق القائمة" : "فتح القائمة"}
        onClick={() => setMobileOpen((open) => !open)}
      >
        {mobileOpen ? <X size={19} /> : <Menu size={19} />}
      </button>
      {mobileOpen ? <button className="mobile-nav-backdrop" type="button" aria-label="إغلاق القائمة الجانبية" onClick={() => setMobileOpen(false)} /> : null}
      <aside id="workspace-navigation" className={`sidebar${mobileOpen ? " sidebar-open" : ""}`}>
        <div className="sidebar-top">
          <Link to="/" className="brand" onClick={() => setMobileOpen(false)}>
            <BrandMark />
            <span>
              <strong>دَوْحة</strong>
              <small>بيئة بحث النسب</small>
            </span>
          </Link>
          {auth.status === "authenticated" && auth.user ? (
            <Link to="/login" className="workspace-chip workspace-chip-active" onClick={() => setMobileOpen(false)}>
              <span>{auth.user.display_name_ar}</span>
              <small>{auth.roleLabel}</small>
            </Link>
          ) : auth.status === "loading" ? (
            <span className="workspace-chip workspace-chip-loading">جارٍ التحقق من الجلسة…</span>
          ) : auth.status === "error" ? (
            <button type="button" className="workspace-chip workspace-chip-offline" onClick={() => auth.refetch()}>
              <WifiOff size={11} />
              <span>الخادم غير متصل · أعد الفحص</span>
            </button>
          ) : (
            <Link to="/login" search={loginReturnTo ? { returnTo: loginReturnTo } : undefined} className="workspace-chip workspace-chip-guest" onClick={() => setMobileOpen(false)}>
              تصفح كزائر · سجّل الدخول
            </Link>
          )}
        </div>

        <section className="sidebar-group sidebar-workspace" aria-labelledby="workspace-nav-heading">
          <h2 id="workspace-nav-heading" className="sidebar-section-label">مساحتك</h2>
          <nav className="primary-nav" aria-label="التنقل الرئيسي">
            {workspaceNavigation.map(navLink)}
          </nav>
        </section>

        <section className="sidebar-group sidebar-discovery" aria-labelledby="discovery-nav-heading">
          <h2 id="discovery-nav-heading" className="sidebar-section-label">اكتشف</h2>
          <nav className="secondary-nav" aria-label="اكتشف">{discoveryNavigation.map(navLink)}</nav>
        </section>

        <section className="sidebar-group sidebar-research" aria-labelledby="research-nav-heading">
          <h2 id="research-nav-heading" className="sidebar-section-label">البحث</h2>
          <nav className="secondary-nav" aria-label="البحث">{navLink({ to: "/research", label: "مكتب البحث", icon: Sparkles })}{navLink({ to: "/search", label: "البحث والفهرس", icon: Search })}</nav>
        </section>

        {auth.canReview ? (
          <section className="sidebar-group sidebar-admin" aria-labelledby="admin-nav-heading">
            <h2 id="admin-nav-heading" className="sidebar-section-label">الإدارة</h2>
            <nav className="secondary-nav" aria-label="الإدارة">{navLink({ to: "/region-workbench", label: "ورشة القبائل", icon: ClipboardCheck })}</nav>
          </section>
        ) : null}

        <div className="sidebar-bottom">
          <div className="layer-note">
            <div className="layer-note-icon"><Sparkles size={15} /></div>
            <div><strong>ابدأ من سؤال</strong><span>اترك تفسير الشجرة مفتوحاً.</span></div>
          </div>
          <Link to="/research" search={{ create: true }} className="sidebar-research-link" onClick={() => setMobileOpen(false)}>
            <Plus size={16} /><span>بحث جديد</span>
          </Link>

          {auth.status === "authenticated" && auth.user ? (
            <div className="sidebar-account-card">
              <Link to="/login" className="sidebar-account-link" onClick={() => setMobileOpen(false)}>
                <span className="sidebar-account-avatar" aria-hidden="true">
                  {auth.initial}
                  <i className="account-status-dot" />
                </span>
                <span className="sidebar-account-meta">
                  <strong>{auth.user.display_name_ar}</strong>
                  <small>{auth.roleLabel} · متصل</small>
                </span>
              </Link>
              <button
                type="button"
                className="sidebar-account-logout"
                onClick={handleLogout}
                disabled={signingOut}
                title="تسجيل الخروج"
                aria-label="تسجيل الخروج"
              >
                {signingOut ? <LoaderCircle size={14} className="spin" /> : <LogOut size={14} />}
              </button>
            </div>
          ) : auth.status === "error" ? (
            <button type="button" className="sidebar-offline-retry" onClick={() => auth.refetch()} disabled={auth.isFetching}>
              <RefreshCw size={14} className={auth.isFetching ? "spin" : ""} />
              <span>تعذر التحقق من الجلسة · أعد المحاولة</span>
            </button>
          ) : (
            <Link
              className="sidebar-login-cta"
              to="/login"
              search={loginReturnTo ? { returnTo: loginReturnTo } : undefined}
              onClick={() => setMobileOpen(false)}
            >
              <LogIn size={15} />
              <span>{auth.status === "loading" ? "جارٍ التحقق…" : "تسجيل الدخول"}</span>
            </Link>
          )}
        </div>
      </aside>
      <main className="main-shell">
        <div className="mobile-topbar">
          <Link to="/" className="mobile-brand" onClick={() => setMobileOpen(false)}>
            <BrandMark />
            <strong>دَوْحة</strong>
          </Link>
          {auth.status === "authenticated" && auth.user ? (
            <Link to="/login" className="avatar avatar-small avatar-signed-in" aria-label={`الحساب · ${auth.user.display_name_ar}`}>
              {auth.initial}
              <i className="account-status-dot" aria-hidden="true" />
            </Link>
          ) : (
            <Link
              to="/login"
              search={loginReturnTo ? { returnTo: loginReturnTo } : undefined}
              className="topbar-login-button topbar-login-compact"
            >
              <LogIn size={14} />
              <span>دخول</span>
            </Link>
          )}
        </div>
        <Outlet />
      </main>
    </div>
  );
}
