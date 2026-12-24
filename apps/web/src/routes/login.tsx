import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserRound,
} from "lucide-react";
import { FormEvent, useMemo, useState } from "react";
import { BrandMark } from "../components/BrandMark";
import {
  ApiError,
  devQuickSignIn,
  fetchDevQuickSignInStatus,
  loginWithPassword,
  logoutSession,
  registerAccount,
  type DevQuickSignInPreset,
  type DevQuickSignInRole,
} from "../lib/api";
import { getSafeReturnPath } from "../lib/return-path";
import { AUTH_SESSION_QUERY_KEY, invalidateAuthSession, useAuthSession } from "../lib/use-auth-session";

const DEFAULT_DEV_PRESETS: DevQuickSignInPreset[] = [
  {
    role: "registered",
    email: "local-reviewer@dawha.local",
    display_name_ar: "مراجع محلي مؤقت",
    roles: ["registered"],
  },
  {
    role: "researcher",
    email: "local-researcher@dawha.local",
    display_name_ar: "باحث محلي مؤقت",
    roles: ["registered", "researcher"],
  },
  {
    role: "moderator",
    email: "local-moderator@dawha.local",
    display_name_ar: "مشرف محلي مؤقت",
    roles: ["registered", "researcher", "moderator"],
  },
];

const ROLE_LABELS: Record<string, { title: string; summary: string }> = {
  registered: { title: "مسجل", summary: "إنشاء الأشجار والمصادر والمسودات" },
  researcher: { title: "باحث", summary: "مراجعة الادعاءات والمصادر والهويات" },
  moderator: { title: "مشرف", summary: "ورشة القبائل وجودة البيانات والفصل في الطعون" },
  admin: { title: "إدارة", summary: "صلاحيات الإدارة الكاملة" },
};

function describeReturnPath(path: string): string | null {
  if (!path || path === "/") return null;
  if (path.startsWith("/sources")) return "مكتبة المصادر";
  if (path.startsWith("/tree")) return "مساحة الأشجار";
  if (path.startsWith("/places")) return "الخريطة الجغرافية";
  if (path.startsWith("/research")) return "مكتب البحث";
  if (path.startsWith("/region-workbench")) return "ورشة القبائل";
  if (path.startsWith("/invitation/")) return "صفحة قبول الدعوة";
  return path;
}

export function LoginPage() {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [quickSignInRole, setQuickSignInRole] = useState<DevQuickSignInRole | null>(null);

  const returnPath = useMemo(
    () => getSafeReturnPath(new URLSearchParams(window.location.search).get("returnTo"), window.location.origin),
    [],
  );
  const returnDestinationLabel = describeReturnPath(returnPath);

  const sessionQuery = useAuthSession({ refetchOnMount: "always" });

  const devStatusQuery = useQuery({
    queryKey: ["auth-dev-status"],
    queryFn: fetchDevQuickSignInStatus,
    enabled: import.meta.env.DEV,
    retry: false,
    staleTime: 10000,
  });

  const currentSession = sessionQuery.session;
  const passwordLength = [...password].length;
  const passwordReady = passwordLength >= 12;

  const switchMode = (nextMode: "login" | "register") => {
    setMode(nextMode);
    setMessage("");
  };

  const finishAuthNavigation = async () => {
    await invalidateAuthSession(queryClient);
    window.location.assign(returnPath);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage("");

    if (mode === "register") {
      if (!displayName.trim()) {
        setMessage("يرجى إدخال الاسم بالعربية.");
        return;
      }
      if (!passwordReady) {
        setMessage("يجب أن تتكون كلمة المرور من 12 حرفاً على الأقل.");
        return;
      }
    }

    setBusy(true);
    try {
      if (mode === "login") {
        await loginWithPassword({ email, password });
      } else {
        await registerAccount({ email, display_name_ar: displayName, password });
      }
      await finishAuthNavigation();
    } catch (error) {
      if (error instanceof ApiError) {
        setMessage(error.message);
      } else {
        setMessage("تعذر الاتصال بخدمة Core API. تأكد من تشغيل الخادم ثم أعد المحاولة.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleQuickSignIn = async (role: DevQuickSignInRole) => {
    setMessage("");
    setQuickSignInRole(role);
    try {
      await devQuickSignIn(role);
      await finishAuthNavigation();
    } catch (error) {
      if (error instanceof ApiError) {
        setMessage(error.message);
      } else {
        setMessage("تعذر الاتصال بخدمة Core API للدخول المحلي السريع.");
      }
    } finally {
      setQuickSignInRole(null);
    }
  };

  const handleLogout = async () => {
    setMessage("");
    setSigningOut(true);
    try {
      await logoutSession();
      queryClient.setQueryData(AUTH_SESSION_QUERY_KEY, null);
      await invalidateAuthSession(queryClient);
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : "تعذر تسجيل الخروج حالياً.");
    } finally {
      setSigningOut(false);
    }
  };

  const devStatus = devStatusQuery.data;
  const devPresets = devStatus?.presets?.length ? devStatus.presets : DEFAULT_DEV_PRESETS;
  const devStatusState = !import.meta.env.DEV
    ? "hidden"
    : devStatusQuery.isLoading
      ? "checking"
      : devStatusQuery.isError
        ? "unreachable"
        : devStatus === null || devStatus === undefined
          ? "needs_restart"
          : !devStatus.database_ready
            ? "db_down"
            : "ready";

  const isPresetDisabled = (role: DevQuickSignInRole) => {
    if (busy || signingOut || quickSignInRole !== null) return true;
    if (devStatusState === "ready") return false;
    // If core-api hasn't been restarted yet (404 on /dev/status), keep the
    // default registered shortcut clickable so local login never dead-ends.
    if (devStatusState === "needs_restart" && role === "registered") return false;
    return true;
  };

  return (
    <div className="auth-page">
      <div className="auth-orbit orbit-left" aria-hidden="true" />
      <div className="auth-orbit orbit-right" aria-hidden="true" />

      <header className="auth-topline">
        <Link to="/" className="auth-brand">
          <BrandMark />
          <span>
            <strong>دَوْحة</strong>
            <small>بيئة بحث النسب</small>
          </span>
        </Link>
        <Link to="/" className="auth-back">
          <ArrowRight size={15} />
          <span>العودة إلى المساحة</span>
        </Link>
      </header>

      <main className="auth-shell">
        <section className="auth-folio" aria-label="حساب الباحث">
          <div className="auth-card-intro">
            <div className="auth-kicker">
              <span className="auth-kicker-line" aria-hidden="true" />
              <span>{currentSession ? "جلسة نشطة" : "حساب الباحث"}</span>
            </div>
            <h1>
              {currentSession
                ? `مرحباً، ${currentSession.user.display_name_ar}`
                : mode === "login"
                  ? "مرحباً بعودتك"
                  : "ابدأ دفتر بحثك"}
            </h1>
            <p>
              {currentSession
                ? "حسابك متصل حالياً بمساحة العمل. يمكنك المتابعة مباشرة أو التبديل إلى حساب آخر."
                : mode === "login"
                  ? "ادخل إلى مساحة العمل حيث تبقى المصادر والادعاءات والخلافات قابلة للتتبع."
                  : "أنشئ حساباً لحفظ أبحاثك ومصادرك والعودة إلى الأسئلة التي لم تُحسم."}
            </p>
          </div>

          {returnDestinationLabel ? (
            <div className="auth-return-chip">
              <ArrowLeft size={13} />
              <span>
                ستعود بعد الدخول إلى: <strong>{returnDestinationLabel}</strong>
              </span>
            </div>
          ) : null}

          {currentSession ? (
            <div className="auth-session-card">
              <div className="auth-session-head">
                <div className="auth-session-avatar" aria-hidden="true">
                  {currentSession.user.display_name_ar.trim().slice(0, 1) || "د"}
                </div>
                <div className="auth-session-meta">
                  <strong>{currentSession.user.display_name_ar}</strong>
                  <span dir="ltr">{currentSession.user.email}</span>
                </div>
              </div>
              <div className="auth-session-roles" aria-label="الصلاحيات الحالية">
                {(currentSession.roles.length ? currentSession.roles : ["registered"]).map((role) => (
                  <span key={role} className="auth-role-pill">
                    <ShieldCheck size={12} />
                    <span>{ROLE_LABELS[role]?.title ?? role}</span>
                  </span>
                ))}
              </div>
              {message ? (
                <div className="auth-message" role="alert">
                  <AlertTriangle size={15} />
                  <span>{message}</span>
                </div>
              ) : null}
              <div className="auth-session-actions">
                <button
                  type="button"
                  className="primary-button primary-button-large auth-submit"
                  onClick={() => window.location.assign(returnPath)}
                  disabled={signingOut || quickSignInRole !== null}
                >
                  <span>{returnDestinationLabel ? `المتابعة إلى ${returnDestinationLabel}` : "المتابعة إلى المساحة"}</span>
                  <ArrowLeft size={16} />
                </button>
                <button
                  type="button"
                  className="secondary-button auth-logout-button"
                  onClick={handleLogout}
                  disabled={signingOut || quickSignInRole !== null}
                >
                  {signingOut ? <LoaderCircle size={15} className="spin" /> : <LogOut size={15} />}
                  <span>{signingOut ? "جارٍ تسجيل الخروج…" : "تسجيل الخروج"}</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="auth-mode-tabs" role="tablist" aria-label="نوع العملية">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "login"}
                  className={mode === "login" ? "auth-mode-active" : ""}
                  onClick={() => switchMode("login")}
                >
                  تسجيل الدخول
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "register"}
                  className={mode === "register" ? "auth-mode-active" : ""}
                  onClick={() => switchMode("register")}
                >
                  إنشاء حساب
                </button>
              </div>

              <form className="auth-form" onSubmit={submit} noValidate={mode === "register"}>
                {mode === "register" ? (
                  <label className="auth-field">
                    <span>الاسم بالعربية</span>
                    <div className="auth-input-wrap">
                      <UserRound size={16} />
                      <input
                        required
                        autoComplete="name"
                        value={displayName}
                        onChange={(event) => setDisplayName(event.target.value)}
                        placeholder="مثال: باحث نجم"
                      />
                    </div>
                  </label>
                ) : null}

                <label className="auth-field">
                  <span>البريد الإلكتروني</span>
                  <div className="auth-input-wrap">
                    <Mail size={16} />
                    <input
                      required
                      type="email"
                      inputMode="email"
                      dir="ltr"
                      autoComplete="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="you@example.com"
                    />
                  </div>
                </label>

                <label className="auth-field">
                  <span className="auth-field-label-row">
                    <span>كلمة المرور</span>
                    {mode === "register" ? (
                      <span className={`auth-password-meter${passwordReady ? " is-ready" : ""}`}>
                        {passwordReady ? <Check size={12} /> : null}
                        <span>{passwordLength} / 12 حرفاً</span>
                      </span>
                    ) : null}
                  </span>
                  <div className="auth-input-wrap">
                    <LockKeyhole size={16} />
                    <input
                      required
                      minLength={mode === "register" ? 12 : undefined}
                      type={showPassword ? "text" : "password"}
                      autoComplete={mode === "login" ? "current-password" : "new-password"}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder={mode === "register" ? "12 حرفاً على الأقل" : "أدخل كلمة المرور"}
                    />
                    <button
                      type="button"
                      className="auth-visibility-toggle"
                      onClick={() => setShowPassword((visible) => !visible)}
                      aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </label>

                {message ? (
                  <div className="auth-message" role="alert">
                    <AlertTriangle size={15} />
                    <span>{message}</span>
                  </div>
                ) : null}

                <button
                  className="primary-button primary-button-large auth-submit"
                  type="submit"
                  disabled={busy || quickSignInRole !== null}
                >
                  {busy ? <LoaderCircle size={16} className="spin" /> : null}
                  <span>{busy ? "جارٍ التحقق…" : mode === "login" ? "دخول إلى دَوْحة" : "إنشاء الحساب"}</span>
                  {!busy ? <ArrowLeft size={16} /> : null}
                </button>
              </form>
            </>
          )}

          {import.meta.env.DEV ? (
            <section className="auth-dev-panel" aria-label="الدخول المحلي السريع للتطوير">
              <div className="auth-dev-head">
                <div className="auth-dev-title">
                  <Sparkles size={14} />
                  <strong>الدخول السريع · بيئة التطوير</strong>
                </div>
                <span className={`auth-dev-status auth-dev-status-${devStatusState}`}>
                  <i aria-hidden="true" />
                  <span>
                    {devStatusState === "ready"
                      ? "جاهز محلياً"
                      : devStatusState === "checking"
                        ? "جارٍ الفحص…"
                        : devStatusState === "needs_restart"
                          ? "يحتاج إعادة تشغيل API"
                          : devStatusState === "db_down"
                            ? "قاعدة البيانات غير جاهزة"
                            : "Core API غير متصل"}
                  </span>
                </span>
              </div>

              {devStatusState === "unreachable" || devStatusState === "db_down" || devStatusState === "needs_restart" ? (
                <div className="auth-dev-notice">
                  <span>
                    {devStatusState === "unreachable"
                      ? "تعذر الوصول إلى Core API. شغّل الخادم المحلي ثم أعد الفحص."
                      : devStatusState === "db_down"
                        ? "خادم Core API يعمل لكن اتصال PostgreSQL غير جاهز."
                        : "أعد تشغيل Core API مع DEV_QUICK_SIGN_IN_ENABLED=true لتفعيل مسار الحالة وتبديل الأدوار (باحث / مشرف)."}
                  </span>
                  <button
                    type="button"
                    className="auth-dev-retry"
                    onClick={() => devStatusQuery.refetch()}
                    disabled={devStatusQuery.isFetching}
                  >
                    <RefreshCw size={12} className={devStatusQuery.isFetching ? "spin" : ""} />
                    <span>إعادة الفحص</span>
                  </button>
                </div>
              ) : null}

              <div className="auth-dev-presets">
                {devPresets.map((preset) => {
                  const isLoading = quickSignInRole === preset.role;
                  const isCurrent = currentSession?.user.email === preset.email;
                  const label = ROLE_LABELS[preset.role];
                  return (
                    <button
                      key={preset.role}
                      type="button"
                      className={`auth-dev-preset${preset.role === "registered" ? " auth-dev-preset-primary" : ""}${isCurrent ? " is-current" : ""}`}
                      onClick={() => handleQuickSignIn(preset.role)}
                      disabled={isPresetDisabled(preset.role)}
                    >
                      <span className="auth-dev-preset-top">
                        <strong>{label?.title ?? preset.role}</strong>
                        <span className="auth-dev-preset-badge">
                          {isLoading ? (
                            <LoaderCircle size={13} className="spin" />
                          ) : isCurrent ? (
                            <UserCheck size={13} />
                          ) : (
                            <ArrowLeft size={13} />
                          )}
                        </span>
                      </span>
                      <small>{label?.summary ?? preset.display_name_ar}</small>
                      <code dir="ltr">{preset.email}</code>
                    </button>
                  );
                })}
              </div>

              <p className="auth-dev-footnote">
                متاح على localhost في بيئة التطوير فقط، مع التحقق من حفظ ملف الجلسة قبل الانتقال.
              </p>
            </section>
          ) : null}
        </section>

        <aside className="auth-editorial" aria-label="منهجية دَوْحة">
          <div className="auth-editorial-top">
            <span>دفتر الباحث / ٠١</span>
            <span className="auth-editorial-live">
              <i aria-hidden="true" />
              <span>بيئة موثّقة</span>
            </span>
          </div>

          <div className="auth-editorial-body">
            <h2>
              المصدر أولاً،
              <br />
              <em>والخلاف محفوظ.</em>
            </h2>
            <p>
              دَوْحة ليست شجرةً جاهزة للحسم؛ بل أداة بحث تحفظ المسافة بين نص المصدر، وادعاء الباحث، وتفسير الشجرة.
            </p>

            <div className="auth-pillars">
              <div className="auth-pillar-row">
                <span className="auth-pillar-index">٠١</span>
                <div>
                  <strong>أرشيف مرتبط بالأدلة</strong>
                  <span>احفظ مصادر PDF واللوحات والصفحات المراجعة ضمن سياقك البحثي.</span>
                </div>
              </div>
              <div className="auth-pillar-row">
                <span className="auth-pillar-index">٠٢</span>
                <div>
                  <strong>أسئلة مفتوحة وطعون قابلة للتتبع</strong>
                  <span>سجّل التناقضات والاحتمالات دون إجبار القارئ على رواية واحدة.</span>
                </div>
              </div>
              <div className="auth-pillar-row">
                <span className="auth-pillar-index">٠٣</span>
                <div>
                  <strong>لا نستخدم DNA</strong>
                  <span>الحساب يساعدنا على حفظ أبحاثك ومراجعاتك، لا على إعلان حقيقتك.</span>
                </div>
              </div>
            </div>
          </div>

          <div className="auth-editorial-bottom">
            <span>الخصوصية البحثية</span>
            <strong>مسوداتك الخاصة لا تُنشر تلقائياً</strong>
          </div>
        </aside>
      </main>

      <footer className="auth-bottom">
        <span>بيئة بحث عربية</span>
        <span>المصدر أولاً · الخلاف محفوظ</span>
      </footer>
    </div>
  );
}
