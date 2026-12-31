import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Clock,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  Monitor,
  Radio,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Tablet,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  adminChangePassword,
  adminForgotPassword,
  adminGetSecurity,
  adminLogin,
  adminResetPassword,
  adminUpdatePasswordPublic,
  clearAdminToken,
  getAdminToken,
  loadAdminAnalytics,
  saveAdminToken,
  type AdminAnalyticsOverview,
  type DeviceType,
} from '@/lib/api';
import { AdminStreamsPage } from './AdminStreamsPage';

type AdminTab = 'overview' | 'accounts' | 'streams' | 'security';
type AccountFilter = 'all' | 'gmail' | 'email';
type GateMode = 'login' | 'update_password' | 'forgot_email' | 'forgot_otp';

function formatRelativeTimeAr(isoString: string): string {
  const ts = new Date(isoString).getTime();
  if (Number.isNaN(ts)) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'الآن';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return diffMin === 1 ? 'منذ دقيقة' : `منذ ${diffMin} دقيقة`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return diffHr === 1 ? 'منذ ساعة' : `منذ ${diffHr} ساعة`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return diffDays === 1 ? 'منذ يوم' : `منذ ${diffDays} أيام`;
  return new Date(isoString).toLocaleDateString('ar-MA', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatFullDateAr(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('ar-MA', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatShortDayAr(dateKey: string): string {
  const d = new Date(`${dateKey}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateKey;
  return d.toLocaleDateString('ar-MA', { weekday: 'short', day: 'numeric' });
}

function formatPageLabelAr(pagePath: string): string {
  if (pagePath === '/' || !pagePath) return 'الصفحة الرئيسية';
  if (pagePath === '/live') return 'مباشر الآن';
  if (pagePath === '/matches') return 'جدول المباريات';
  if (pagePath === '/competitions') return 'البطولات والدوريات';
  if (pagePath === '/news') return 'الأخبار الرياضية';
  if (pagePath.startsWith('/news/')) return 'قراءة خبر رياضي';
  if (pagePath.startsWith('/match/')) return `تفاصيل مباراة #${pagePath.split('/')[2] || ''}`;
  if (pagePath.startsWith('/watch/')) return `مشاهدة بث #${pagePath.split('/')[2] || ''}`;
  if (pagePath === '/favorites') return 'المفضلة';
  if (pagePath === '/login') return 'تسجيل الدخول';
  if (pagePath === '/register') return 'إنشاء حساب';
  if (pagePath === '/profile') return 'الملف الشخصي';
  return pagePath;
}

function DeviceBadge({ deviceType, deviceModel, os, browser }: { deviceType: DeviceType; deviceModel?: string; os?: string; browser?: string }) {
  const meta =
    deviceType === 'mobile'
      ? { label: deviceModel || 'هاتف', icon: Smartphone, cls: 'is-mobile' }
      : deviceType === 'tablet'
        ? { label: deviceModel || 'تابلت', icon: Tablet, cls: 'is-tablet' }
        : { label: deviceModel || 'حاسوب PC', icon: Monitor, cls: 'is-desktop' };
  const Icon = meta.icon;

  return (
    <div className="mz-admin-device-cell">
      <span className={`mz-admin-device-pill ${meta.cls}`}>
        <Icon size={13} />
        <span>{meta.label}</span>
      </span>
      {(os || browser) && (
        <span className="mz-admin-submeta">
          {[os, browser].filter((x) => x && x !== 'غير محدد' && x !== 'غير معروف').join(' · ') || '—'}
        </span>
      )}
    </div>
  );
}

function CountryFlag({ code, name }: { code: string; name: string }) {
  const cleanCode = (code || '').toLowerCase();
  const showFlag = cleanCode.length === 2 && cleanCode !== 'xx';
  return (
    <span className="mz-admin-country-chip">
      {showFlag ? (
        <img
          src={`https://flagcdn.com/w40/${cleanCode}.png`}
          alt={name}
          className="mz-admin-flag"
          loading="lazy"
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).style.display = 'none';
          }}
        />
      ) : (
        <Globe size={14} className="mz-admin-flag-fallback" />
      )}
      <span>{name || 'غير محدد'}</span>
    </span>
  );
}

export function AdminDashboardPage({ initialTab = 'overview' }: { initialTab?: AdminTab }) {
  const [adminToken, setAdminToken] = useState<string | null>(() => getAdminToken());
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginSuccess, setLoginSuccess] = useState<string | null>(null);

  // Admin Forgot Password states
  const [gateMode, setGateMode] = useState<GateMode>('login');
  const [gateOldPass, setGateOldPass] = useState('');
  const [gateNewPass, setGateNewPass] = useState('');
  const [gateConfirmPass, setGateConfirmPass] = useState('');
  const [showGateOldPass, setShowGateOldPass] = useState(false);
  const [showGateNewPass, setShowGateNewPass] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotCode, setForgotCode] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [forgotCooldown, setForgotCooldown] = useState(0);

  // Admin Update Password (authenticated security tab)
  const [currentAdminPass, setCurrentAdminPass] = useState('');
  const [newAdminPass, setNewAdminPass] = useState('');
  const [confirmAdminPass, setConfirmAdminPass] = useState('');
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [showCurrentPass, setShowCurrentPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [passSaving, setPassSaving] = useState(false);
  const [passError, setPassError] = useState<string | null>(null);
  const [passSuccess, setPassSuccess] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AdminTab>(initialTab);
  const [data, setData] = useState<AdminAnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);

  // Accounts tab filters
  const [accountFilter, setAccountFilter] = useState<AccountFilter>('all');
  const [accountQuery, setAccountQuery] = useState('');

  const fetchOverview = useCallback(
    async (tokenOverride?: string) => {
      const token = tokenOverride || adminToken;
      if (!token) return;
      setLoading(true);
      setError(null);
      try {
        const overview = await loadAdminAnalytics(token);
        setData(overview);
        setLastUpdated(new Date());
      } catch (err: any) {
        if (err?.status === 401 || err?.status === 403) {
          clearAdminToken();
          setAdminToken(null);
          setData(null);
          setLoginError('انتهت صلاحية الجلسة. يرجى إعادة تسجيل الدخول.');
        } else {
          setError(err?.message || 'تعذر تحميل إحصائيات الموقع');
        }
      } finally {
        setLoading(false);
      }
    },
    [adminToken]
  );

  useEffect(() => {
    if (adminToken) {
      void fetchOverview(adminToken);
    }
  }, [adminToken, fetchOverview]);

  useEffect(() => {
    if (!adminToken || !autoRefresh || activeTab === 'streams' || activeTab === 'security') return undefined;
    const timer = setInterval(() => {
      void fetchOverview(adminToken);
    }, 30_000);
    return () => clearInterval(timer);
  }, [adminToken, autoRefresh, activeTab, fetchOverview]);

  useEffect(() => {
    if (forgotCooldown <= 0) return undefined;
    const timer = setInterval(() => {
      setForgotCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [forgotCooldown]);

  useEffect(() => {
    if (!adminToken || activeTab !== 'security') return;
    adminGetSecurity(adminToken)
      .then((res) => {
        if (res.recoveryEmail) {
          setRecoveryEmail((prev) => prev || res.recoveryEmail);
        }
      })
      .catch(() => {});
  }, [adminToken, activeTab]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setLoginError('يرجى إدخال كلمة مرور الإدارة');
      return;
    }
    setLoginLoading(true);
    setLoginError(null);
    setLoginSuccess(null);
    try {
      const res = await adminLogin(password.trim());
      saveAdminToken(res.token);
      setAdminToken(res.token);
      setPassword('');
    } catch (err: any) {
      setLoginError(err?.message || 'كلمة المرور غير صحيحة');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleGateUpdatePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginSuccess(null);

    if (!gateOldPass.trim()) {
      setLoginError('يرجى إدخال كلمة المرور القديمة');
      return;
    }
    if (gateNewPass.trim().length < 6) {
      setLoginError('يجب أن تتكون كلمة المرور الجديدة من 6 أحرف على الأقل');
      return;
    }
    if (gateNewPass.trim() !== gateConfirmPass.trim()) {
      setLoginError('كلمتا المرور غير متطابقتين');
      return;
    }

    setLoginLoading(true);
    try {
      const res = await adminUpdatePasswordPublic({
        currentPassword: gateOldPass.trim(),
        newPassword: gateNewPass.trim(),
      });
      setGateOldPass('');
      setGateNewPass('');
      setGateConfirmPass('');
      setPassword('');
      setGateMode('login');
      setLoginSuccess(res.message || 'تم تحديث كلمة المرور بنجاح. يمكنك الدخول الآن بكلمة المرور الجديدة.');
    } catch (err: any) {
      setLoginError(err?.message || 'تعذر تحديث كلمة المرور');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleForgotEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = forgotEmail.trim().toLowerCase();
    if (!trimmed || !trimmed.includes('@')) {
      setLoginError('يرجى إدخال بريد إلكتروني صحيح');
      return;
    }
    setLoginLoading(true);
    setLoginError(null);
    setLoginSuccess(null);
    try {
      const res = await adminForgotPassword(trimmed);
      setForgotCooldown(60);
      setGateMode('forgot_otp');
      setLoginSuccess(res.message || 'تم إرسال رمز التحقق إلى بريد الإدارة بنجاح.');
    } catch (err: any) {
      setLoginError(err?.message || 'تعذر إرسال رمز التحقق');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleResendForgotCode = async () => {
    if (forgotCooldown > 0 || !forgotEmail.trim()) return;
    setLoginLoading(true);
    setLoginError(null);
    setLoginSuccess(null);
    try {
      const res = await adminForgotPassword(forgotEmail.trim().toLowerCase());
      setForgotCooldown(60);
      setLoginSuccess(res.message || 'تم إعادة إرسال رمز التحقق بنجاح.');
    } catch (err: any) {
      setLoginError(err?.message || 'تعذر إعادة إرسال الرمز');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleForgotResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (forgotCode.trim().length !== 6) {
      setLoginError('يرجى إدخال رمز التحقق المكون من 6 أرقام');
      return;
    }
    if (forgotNewPassword.trim().length < 6) {
      setLoginError('يجب أن تتكون كلمة المرور الجديدة من 6 أحرف على الأقل');
      return;
    }
    if (forgotNewPassword.trim() !== forgotConfirmPassword.trim()) {
      setLoginError('كلمتا المرور غير متطابقتين');
      return;
    }
    setLoginLoading(true);
    setLoginError(null);
    setLoginSuccess(null);
    try {
      const res = await adminResetPassword({
        email: forgotEmail.trim().toLowerCase(),
        code: forgotCode.trim(),
        newPassword: forgotNewPassword.trim(),
      });
      saveAdminToken(res.token);
      setAdminToken(res.token);
      setGateMode('login');
      setForgotEmail('');
      setForgotCode('');
      setForgotNewPassword('');
      setForgotConfirmPassword('');
      setLoginSuccess(null);
    } catch (err: any) {
      setLoginError(err?.message || 'تعذر إعادة تعيين كلمة المرور');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleUpdatePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setPassError(null);
    setPassSuccess(null);

    if (!currentAdminPass.trim()) {
      setPassError('يرجى إدخال كلمة المرور الحالية');
      return;
    }
    if (newAdminPass.trim().length < 6) {
      setPassError('يجب أن تتكون كلمة المرور الجديدة من 6 أحرف على الأقل');
      return;
    }
    if (newAdminPass.trim() !== confirmAdminPass.trim()) {
      setPassError('كلمتا المرور غير متطابقتين');
      return;
    }

    setPassSaving(true);
    try {
      const res = await adminChangePassword(adminToken, {
        currentPassword: currentAdminPass.trim(),
        newPassword: newAdminPass.trim(),
        recoveryEmail: recoveryEmail.trim() || undefined,
      });
      setPassSuccess(res.message || 'تم تحديث كلمة مرور الإدارة بنجاح.');
      setCurrentAdminPass('');
      setNewAdminPass('');
      setConfirmAdminPass('');
      if (res.recoveryEmail) {
        setRecoveryEmail(res.recoveryEmail);
      }
    } catch (err: any) {
      setPassError(err?.message || 'تعذر تحديث كلمة المرور');
    } finally {
      setPassSaving(false);
    }
  };

  const handleLogout = () => {
    clearAdminToken();
    setAdminToken(null);
    setData(null);
    setPassword('');
  };

  const filteredAccounts = useMemo(() => {
    const list = data?.accounts || [];
    const q = accountQuery.trim().toLowerCase();
    return list.filter((acc) => {
      const isGmailAcc = acc.isGmail || acc.authProvider === 'google';
      if (accountFilter === 'gmail' && !isGmailAcc) return false;
      if (accountFilter === 'email' && isGmailAcc) return false;
      if (!q) return true;
      return (
        acc.email.toLowerCase().includes(q) ||
        acc.displayName.toLowerCase().includes(q) ||
        acc.countryName.toLowerCase().includes(q)
      );
    });
  }, [data?.accounts, accountFilter, accountQuery]);

  // ============================================================
  // 1. ADMIN LOGIN GATE
  // ============================================================
  if (!adminToken) {
    return (
      <div className="page-frame mz-admin-gate-wrap">
        <div className="mz-admin-gate-card">
          <div className="mz-admin-gate-icon">
            <ShieldCheck size={30} />
          </div>
          <span className="eyebrow">MatchZone Admin</span>
          <h1 className="mz-admin-gate-title">
            {gateMode === 'update_password'
              ? 'تحديث كلمة مرور الإدارة'
              : gateMode === 'forgot_email'
              ? 'استعادة كلمة مرور الإدارة'
              : gateMode === 'forgot_otp'
              ? 'تعيين كلمة مرور جديدة'
              : 'لوحة تحكم الإدارة'}
          </h1>
          <p className="mz-admin-gate-subtitle">
            {gateMode === 'update_password'
              ? 'أدخل كلمة المرور القديمة أولاً ثم أدخل كلمة المرور الجديدة لحفظ التغيير.'
              : gateMode === 'forgot_email'
              ? 'أدخل البريد الإلكتروني الخاص بالإدارة لإرسال رمز التحقق المكون من 6 أرقام.'
              : gateMode === 'forgot_otp'
              ? `أدخل رمز التحقق المرسل إلى ${forgotEmail} وكلمة المرور الجديدة.`
              : 'أدخل كلمة مرور الإدارة لمتابعة إحصائيات الزوار، الدول، الأجهزة (الهاتف والحاسوب)، وحسابات Gmail المسجلة في الموقع.'}
          </p>

          {loginError && <div className="mz-admin-alert is-error">{loginError}</div>}
          {loginSuccess && <div className="mz-admin-alert is-success">{loginSuccess}</div>}

          {gateMode === 'login' && (
            <form onSubmit={handleLoginSubmit} className="mz-admin-gate-form">
              <label className="mz-admin-label" htmlFor="admin-pass-input">
                كلمة مرور الإدارة
              </label>
              <div className="mz-admin-pass-field">
                <KeyRound size={16} className="mz-admin-pass-icon" />
                <input
                  id="admin-pass-input"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="أدخل كلمة المرور..."
                  autoFocus
                  className="mz-admin-input"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="mz-admin-eye-btn"
                  aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>

              <button
                type="submit"
                className="btn btn-primary mz-admin-submit-btn"
                disabled={loginLoading}
              >
                {loginLoading ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
                <span>دخول إلى لوحة الإدارة</span>
              </button>

              <div className="mz-admin-gate-links-row">
                <button
                  type="button"
                  className="mz-admin-link-btn"
                  onClick={() => {
                    setGateMode('update_password');
                    setLoginError(null);
                    setLoginSuccess(null);
                  }}
                >
                  تحديث كلمة المرور
                </button>
                <button
                  type="button"
                  className="mz-admin-link-btn"
                  onClick={() => {
                    setGateMode('forgot_email');
                    setLoginError(null);
                    setLoginSuccess(null);
                  }}
                >
                  نسيت كلمة المرور؟
                </button>
              </div>
            </form>
          )}

          {gateMode === 'update_password' && (
            <form onSubmit={handleGateUpdatePasswordSubmit} className="mz-admin-gate-form">
              <label className="mz-admin-label" htmlFor="admin-gate-old-pass">
                كلمة المرور القديمة
              </label>
              <div className="mz-admin-pass-field">
                <KeyRound size={16} className="mz-admin-pass-icon" />
                <input
                  id="admin-gate-old-pass"
                  type={showGateOldPass ? 'text' : 'password'}
                  value={gateOldPass}
                  onChange={(e) => setGateOldPass(e.target.value)}
                  placeholder="أدخل كلمة المرور القديمة..."
                  autoFocus
                  className="mz-admin-input"
                />
                <button
                  type="button"
                  onClick={() => setShowGateOldPass((prev) => !prev)}
                  className="mz-admin-eye-btn"
                  aria-label={showGateOldPass ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                >
                  {showGateOldPass ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>

              <label className="mz-admin-label" htmlFor="admin-gate-new-pass">
                كلمة المرور الجديدة
              </label>
              <div className="mz-admin-pass-field">
                <KeyRound size={16} className="mz-admin-pass-icon" />
                <input
                  id="admin-gate-new-pass"
                  type={showGateNewPass ? 'text' : 'password'}
                  value={gateNewPass}
                  onChange={(e) => setGateNewPass(e.target.value)}
                  placeholder="6 أحرف على الأقل..."
                  className="mz-admin-input"
                />
                <button
                  type="button"
                  onClick={() => setShowGateNewPass((prev) => !prev)}
                  className="mz-admin-eye-btn"
                  aria-label={showGateNewPass ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                >
                  {showGateNewPass ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>

              <label className="mz-admin-label" htmlFor="admin-gate-confirm-pass">
                تأكيد كلمة المرور الجديدة
              </label>
              <div className="mz-admin-pass-field">
                <KeyRound size={16} className="mz-admin-pass-icon" />
                <input
                  id="admin-gate-confirm-pass"
                  type={showGateNewPass ? 'text' : 'password'}
                  value={gateConfirmPass}
                  onChange={(e) => setGateConfirmPass(e.target.value)}
                  placeholder="أعد كتابة كلمة المرور الجديدة..."
                  className="mz-admin-input"
                  style={{ paddingLeft: 14 }}
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary mz-admin-submit-btn"
                disabled={loginLoading}
              >
                {loginLoading ? <Loader2 size={16} className="animate-spin" /> : <KeyRound size={16} />}
                <span>تحديث كلمة المرور</span>
              </button>

              <button
                type="button"
                className="mz-admin-link-btn"
                onClick={() => {
                  setGateMode('login');
                  setLoginError(null);
                  setLoginSuccess(null);
                }}
              >
                العودة إلى تسجيل الدخول
              </button>
            </form>
          )}

          {gateMode === 'forgot_email' && (
            <form onSubmit={handleForgotEmailSubmit} className="mz-admin-gate-form">
              <label className="mz-admin-label" htmlFor="admin-forgot-email">
                البريد الإلكتروني للإدارة
              </label>
              <div className="mz-admin-pass-field">
                <Mail size={16} className="mz-admin-pass-icon" />
                <input
                  id="admin-forgot-email"
                  type="email"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="admin@gmail.com"
                  autoFocus
                  className="mz-admin-input"
                  style={{ paddingLeft: 14 }}
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary mz-admin-submit-btn"
                disabled={loginLoading}
              >
                {loginLoading ? <Loader2 size={16} className="animate-spin" /> : <Mail size={16} />}
                <span>إرسال رمز التحقق</span>
              </button>

              <button
                type="button"
                className="mz-admin-link-btn"
                onClick={() => {
                  setGateMode('login');
                  setLoginError(null);
                  setLoginSuccess(null);
                }}
              >
                العودة إلى تسجيل الدخول
              </button>
            </form>
          )}

          {gateMode === 'forgot_otp' && (
            <form onSubmit={handleForgotResetSubmit} className="mz-admin-gate-form">
              <label className="mz-admin-label" htmlFor="admin-forgot-otp">
                رمز التحقق (6 أرقام)
              </label>
              <div className="mz-admin-pass-field">
                <KeyRound size={16} className="mz-admin-pass-icon" />
                <input
                  id="admin-forgot-otp"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={forgotCode}
                  onChange={(e) => setForgotCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="000000"
                  autoFocus
                  className="mz-admin-input"
                  style={{ paddingLeft: 14, letterSpacing: '4px', fontWeight: 700 }}
                />
              </div>

              <label className="mz-admin-label" htmlFor="admin-forgot-new-pass">
                كلمة المرور الجديدة
              </label>
              <div className="mz-admin-pass-field">
                <KeyRound size={16} className="mz-admin-pass-icon" />
                <input
                  id="admin-forgot-new-pass"
                  type={showForgotPassword ? 'text' : 'password'}
                  value={forgotNewPassword}
                  onChange={(e) => setForgotNewPassword(e.target.value)}
                  placeholder="6 أحرف على الأقل..."
                  className="mz-admin-input"
                />
                <button
                  type="button"
                  onClick={() => setShowForgotPassword((prev) => !prev)}
                  className="mz-admin-eye-btn"
                  aria-label={showForgotPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                >
                  {showForgotPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>

              <label className="mz-admin-label" htmlFor="admin-forgot-confirm-pass">
                تأكيد كلمة المرور الجديدة
              </label>
              <div className="mz-admin-pass-field">
                <KeyRound size={16} className="mz-admin-pass-icon" />
                <input
                  id="admin-forgot-confirm-pass"
                  type={showForgotPassword ? 'text' : 'password'}
                  value={forgotConfirmPassword}
                  onChange={(e) => setForgotConfirmPassword(e.target.value)}
                  placeholder="أعد كتابة كلمة المرور..."
                  className="mz-admin-input"
                  style={{ paddingLeft: 14 }}
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary mz-admin-submit-btn"
                disabled={loginLoading}
              >
                {loginLoading ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
                <span>تعيين كلمة المرور والدخول</span>
              </button>

              <div className="mz-admin-gate-links-row">
                <button
                  type="button"
                  className="mz-admin-link-btn"
                  disabled={forgotCooldown > 0 || loginLoading}
                  onClick={handleResendForgotCode}
                >
                  {forgotCooldown > 0 ? `إعادة الإرسال بعد ${forgotCooldown}ث` : 'إعادة إرسال الرمز'}
                </button>
                <button
                  type="button"
                  className="mz-admin-link-btn"
                  onClick={() => {
                    setGateMode('login');
                    setLoginError(null);
                    setLoginSuccess(null);
                  }}
                >
                  العودة لتسجيل الدخول
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  // Device stats helpers
  const totalDeviceCount =
    (data?.devices.mobile || 0) + (data?.devices.desktop || 0) + (data?.devices.tablet || 0);
  const mobilePct = totalDeviceCount > 0 ? Math.round(((data?.devices.mobile || 0) / totalDeviceCount) * 100) : 0;
  const desktopPct = totalDeviceCount > 0 ? Math.round(((data?.devices.desktop || 0) / totalDeviceCount) * 100) : 0;
  const tabletPct = totalDeviceCount > 0 ? Math.round(((data?.devices.tablet || 0) / totalDeviceCount) * 100) : 0;

  const maxDailyViews = Math.max(
    1,
    ...(data?.dailyTrend || []).map((d) => Math.max(d.pageViews, d.visitors))
  );
  const maxCountryVisitors = Math.max(1, ...(data?.countries || []).map((c) => c.visitors));
  const maxPageViews = Math.max(1, ...(data?.topPages || []).map((p) => p.views));

  return (
    <div className="page-frame mz-admin-page">
      {/* Header */}
      <header className="mz-admin-header">
        <div>
          <span className="eyebrow">
            <ShieldCheck size={13} />
            <span>لوحة الإدارة · MatchZone</span>
          </span>
          <h1 className="page-title">إحصائيات الموقع والحسابات</h1>
          <p className="page-subtitle">
            متابعة مباشرة لعدد الزوار، الدول، نوع الأجهزة (هاتف / حاسوب)، وحسابات Gmail المسجلة.
          </p>
        </div>

        <div className="mz-admin-header-actions">
          <div className="mz-admin-live-badge">
            <span className="mz-pulse-dot is-live" />
            <span>متصل الآن: {data?.summary.onlineNow ?? 0}</span>
          </div>

          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            className={`btn btn-secondary mz-admin-action-btn ${autoRefresh ? 'is-active' : ''}`}
            title="تحديث تلقائي كل 30 ثانية"
          >
            <Activity size={14} />
            <span>{autoRefresh ? 'تحديث تلقائي' : 'تحديث يدوي'}</span>
          </button>

          <button
            type="button"
            onClick={() => void fetchOverview()}
            className="btn btn-secondary mz-admin-action-btn"
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>تحديث</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('security')}
            className={`btn btn-secondary mz-admin-action-btn ${activeTab === 'security' ? 'is-active' : ''}`}
            title="تحديث كلمة مرور الإدارة"
          >
            <KeyRound size={14} />
            <span>كلمة المرور</span>
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="btn btn-secondary mz-admin-logout-btn"
            title="تسجيل الخروج من الإدارة"
          >
            <LogOut size={14} />
            <span>خروج</span>
          </button>
        </div>
      </header>

      {/* Navigation Tabs */}
      <nav className="mz-admin-tabs" aria-label="أقسام لوحة الإدارة">
        <button
          type="button"
          className={`mz-admin-tab ${activeTab === 'overview' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('overview')}
        >
          <BarChart3 size={16} />
          <span>إحصائيات الموقع والزوار</span>
        </button>

        <button
          type="button"
          className={`mz-admin-tab ${activeTab === 'accounts' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('accounts')}
        >
          <Mail size={16} />
          <span>حسابات المستخدمين و Gmail</span>
          <span className="mz-admin-tab-badge">{data?.summary.totalAccounts ?? 0}</span>
        </button>

        <button
          type="button"
          className={`mz-admin-tab ${activeTab === 'streams' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('streams')}
        >
          <Radio size={16} />
          <span>إدارة البث المباشر</span>
        </button>

        <button
          type="button"
          className={`mz-admin-tab ${activeTab === 'security' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('security')}
        >
          <KeyRound size={16} />
          <span>تحديث كلمة المرور</span>
        </button>
      </nav>

      {error && <div className="mz-admin-alert is-error">{error}</div>}

      {/* ============================================================
          TAB 1: OVERVIEW & ANALYTICS
         ============================================================ */}
      {activeTab === 'overview' && (
        <div className="mz-admin-section">
          {loading && !data ? (
            <div className="mz-admin-loading">
              <Loader2 size={30} className="animate-spin" />
              <span>جاري تحميل إحصائيات الموقع...</span>
            </div>
          ) : (
            <>
              {/* 4 Main KPI Cards */}
              <div className="mz-admin-kpi-grid">
                <div className="mz-admin-kpi-card">
                  <div className="mz-admin-kpi-top">
                    <span className="mz-admin-kpi-label">إجمالي الزوار</span>
                    <div className="mz-admin-kpi-icon is-emerald">
                      <Users size={18} />
                    </div>
                  </div>
                  <div className="mz-admin-kpi-val">{data?.summary.totalVisitors ?? 0}</div>
                  <div className="mz-admin-kpi-foot">
                    <span className="mz-admin-delta">+{data?.summary.todayVisitors ?? 0} زائر اليوم</span>
                  </div>
                </div>

                <div className="mz-admin-kpi-card">
                  <div className="mz-admin-kpi-top">
                    <span className="mz-admin-kpi-label">إجمالي المشاهدات</span>
                    <div className="mz-admin-kpi-icon is-blue">
                      <TrendingUp size={18} />
                    </div>
                  </div>
                  <div className="mz-admin-kpi-val">{data?.summary.totalPageViews ?? 0}</div>
                  <div className="mz-admin-kpi-foot">
                    <span className="mz-admin-delta">+{data?.summary.todayPageViews ?? 0} زيارة اليوم</span>
                  </div>
                </div>

                <div className="mz-admin-kpi-card">
                  <div className="mz-admin-kpi-top">
                    <span className="mz-admin-kpi-label">المتصلون الآن</span>
                    <div className="mz-admin-kpi-icon is-live">
                      <Activity size={18} />
                    </div>
                  </div>
                  <div className="mz-admin-kpi-val">{data?.summary.onlineNow ?? 0}</div>
                  <div className="mz-admin-kpi-foot">
                    <span className="mz-admin-muted">نشط خلال آخر 5 دقائق</span>
                  </div>
                </div>

                <div
                  className="mz-admin-kpi-card is-clickable"
                  onClick={() => setActiveTab('accounts')}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') setActiveTab('accounts');
                  }}
                >
                  <div className="mz-admin-kpi-top">
                    <span className="mz-admin-kpi-label">حسابات Gmail والمسجلين</span>
                    <div className="mz-admin-kpi-icon is-amber">
                      <UserCheck size={18} />
                    </div>
                  </div>
                  <div className="mz-admin-kpi-val">{data?.summary.totalAccounts ?? 0}</div>
                  <div className="mz-admin-kpi-foot">
                    <span className="mz-admin-gmail-pill">
                      Gmail: {data?.summary.gmailAccounts ?? 0}
                    </span>
                    <span className="mz-admin-muted">· اضغط للعرض</span>
                  </div>
                </div>
              </div>

              {/* 7-Day Trend Bar Chart */}
              <div className="mz-admin-card">
                <div className="mz-admin-card-head">
                  <div>
                    <h2 className="mz-admin-card-title">نشاط الزيارات خلال آخر 7 أيام</h2>
                    <p className="mz-admin-card-sub">مقارنة يومية بين عدد الزوار الفريدين وإجمالي مشاهدات الصفحات</p>
                  </div>
                  <div className="mz-admin-legend">
                    <span>
                      <i className="mz-dot is-views" /> المشاهدات
                    </span>
                    <span>
                      <i className="mz-dot is-visitors" /> الزوار
                    </span>
                  </div>
                </div>

                <div className="mz-admin-chart">
                  {(data?.dailyTrend || []).map((day) => {
                    const viewsH = Math.max(4, Math.round((day.pageViews / maxDailyViews) * 100));
                    const visitorsH = Math.max(4, Math.round((day.visitors / maxDailyViews) * 100));
                    return (
                      <div key={day.date} className="mz-admin-chart-col" title={`${day.date}: ${day.visitors} زائر · ${day.pageViews} مشاهدة`}>
                        <div className="mz-admin-chart-counts">
                          <span>{day.pageViews}</span>
                        </div>
                        <div className="mz-admin-chart-bars">
                          <div
                            className="mz-admin-bar is-views"
                            style={{ height: `${day.pageViews > 0 ? viewsH : 3}%` }}
                          />
                          <div
                            className="mz-admin-bar is-visitors"
                            style={{ height: `${day.visitors > 0 ? visitorsH : 3}%` }}
                          />
                        </div>
                        <span className="mz-admin-chart-label">{formatShortDayAr(day.date)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Devices (Phone vs PC vs Tablet) + Countries */}
              <div className="mz-admin-two-col">
                {/* Devices Card */}
                <div className="mz-admin-card">
                  <div className="mz-admin-card-head">
                    <div>
                      <h2 className="mz-admin-card-title">الأجهزة المستخدمة (الهاتف أم الحاسوب)</h2>
                      <p className="mz-admin-card-sub">توزيع زوار الموقع حسب نوع الجهاز ونظام التشغيل</p>
                    </div>
                  </div>

                  <div className="mz-admin-device-grid">
                    <div className="mz-admin-device-box is-mobile">
                      <Smartphone size={22} />
                      <div className="mz-admin-device-num">{data?.devices.mobile ?? 0}</div>
                      <div className="mz-admin-device-name">الهاتف (Mobile)</div>
                      <div className="mz-admin-device-pct">{mobilePct}%</div>
                    </div>

                    <div className="mz-admin-device-box is-desktop">
                      <Monitor size={22} />
                      <div className="mz-admin-device-num">{data?.devices.desktop ?? 0}</div>
                      <div className="mz-admin-device-name">الحاسوب (PC)</div>
                      <div className="mz-admin-device-pct">{desktopPct}%</div>
                    </div>

                    <div className="mz-admin-device-box is-tablet">
                      <Tablet size={22} />
                      <div className="mz-admin-device-num">{data?.devices.tablet ?? 0}</div>
                      <div className="mz-admin-device-name">تابلت (Tablet)</div>
                      <div className="mz-admin-device-pct">{tabletPct}%</div>
                    </div>
                  </div>

                  {/* Stacked bar */}
                  <div className="mz-admin-stacked-bar" aria-label="توزيع الأجهزة">
                    {mobilePct > 0 && <div className="mz-stack-seg is-mobile" style={{ width: `${mobilePct}%` }} />}
                    {desktopPct > 0 && <div className="mz-stack-seg is-desktop" style={{ width: `${desktopPct}%` }} />}
                    {tabletPct > 0 && <div className="mz-stack-seg is-tablet" style={{ width: `${tabletPct}%` }} />}
                  </div>

                  {/* OS & Browsers */}
                  <div className="mz-admin-mini-lists">
                    <div>
                      <h3 className="mz-admin-mini-title">أنظمة التشغيل</h3>
                      {(data?.operatingSystems || []).length === 0 ? (
                        <p className="mz-admin-empty-sm">لا توجد بيانات بعد</p>
                      ) : (
                        <div className="mz-admin-chips">
                          {(data?.operatingSystems || []).slice(0, 6).map((item) => (
                            <span key={item.name} className="mz-admin-chip">
                              <span>{item.name}</span>
                              <b>{item.count}</b>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div>
                      <h3 className="mz-admin-mini-title">المتصفحات</h3>
                      {(data?.browsers || []).length === 0 ? (
                        <p className="mz-admin-empty-sm">لا توجد بيانات بعد</p>
                      ) : (
                        <div className="mz-admin-chips">
                          {(data?.browsers || []).slice(0, 6).map((item) => (
                            <span key={item.name} className="mz-admin-chip">
                              <span>{item.name}</span>
                              <b>{item.count}</b>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Countries Card */}
                <div className="mz-admin-card">
                  <div className="mz-admin-card-head">
                    <div>
                      <h2 className="mz-admin-card-title">الدول الأكثر زيارة</h2>
                      <p className="mz-admin-card-sub">من أي دولة يدخل زوار MatchZone</p>
                    </div>
                    <span className="mz-admin-pill-count">
                      {(data?.countries || []).length} دولة
                    </span>
                  </div>

                  {(data?.countries || []).length === 0 ? (
                    <div className="mz-admin-empty">
                      <Globe size={28} />
                      <p>لا توجد زيارات مسجلة بعد. ستظهر الدول هنا فور دخول الزوار.</p>
                    </div>
                  ) : (
                    <div className="mz-admin-rank-list">
                      {(data?.countries || []).slice(0, 10).map((c) => {
                        const pct = Math.max(4, Math.round((c.visitors / maxCountryVisitors) * 100));
                        const share =
                          (data?.summary.totalVisitors || 0) > 0
                            ? Math.round((c.visitors / (data?.summary.totalVisitors || 1)) * 100)
                            : 0;
                        return (
                          <div key={c.code} className="mz-admin-rank-row">
                            <div className="mz-admin-rank-top">
                              <CountryFlag code={c.code} name={c.name} />
                              <div className="mz-admin-rank-stats">
                                <b>{c.visitors} زائر</b>
                                <span>({share}% · {c.visits} زيارة)</span>
                              </div>
                            </div>
                            <div className="mz-admin-progress">
                              <div className="mz-admin-progress-fill" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Top Pages + Recent Live Visits */}
              <div className="mz-admin-two-col is-wide-right">
                {/* Top Pages */}
                <div className="mz-admin-card">
                  <div className="mz-admin-card-head">
                    <div>
                      <h2 className="mz-admin-card-title">أكثر الصفحات زيارة</h2>
                      <p className="mz-admin-card-sub">الصفحات التي يتصفحها الجمهور أكثر</p>
                    </div>
                  </div>

                  {(data?.topPages || []).length === 0 ? (
                    <p className="mz-admin-empty-sm">لا توجد زيارات صفحات بعد</p>
                  ) : (
                    <div className="mz-admin-rank-list">
                      {(data?.topPages || []).map((p) => {
                        const pct = Math.max(5, Math.round((p.views / maxPageViews) * 100));
                        return (
                          <div key={p.path} className="mz-admin-rank-row">
                            <div className="mz-admin-rank-top">
                              <div className="mz-admin-page-name">
                                <span>{formatPageLabelAr(p.path)}</span>
                                <small dir="ltr">{p.path}</small>
                              </div>
                              <b className="mz-admin-page-views">{p.views}</b>
                            </div>
                            <div className="mz-admin-progress">
                              <div className="mz-admin-progress-fill is-blue" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Recent Visits Table */}
                <div className="mz-admin-card">
                  <div className="mz-admin-card-head">
                    <div>
                      <h2 className="mz-admin-card-title">آخر الزيارات المباشرة</h2>
                      <p className="mz-admin-card-sub">سجل لحظي لآخر 30 زيارة للموقع</p>
                    </div>
                    {lastUpdated && (
                      <span className="mz-admin-updated">
                        <Clock size={12} />
                        <span>آخر تحديث {lastUpdated.toLocaleTimeString('ar-MA', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                      </span>
                    )}
                  </div>

                  {(data?.recentVisits || []).length === 0 ? (
                    <div className="mz-admin-empty">
                      <Activity size={26} />
                      <p>لا توجد زيارات مسجلة حالياً.</p>
                    </div>
                  ) : (
                    <div className="mz-admin-table-wrap">
                      <table className="mz-admin-table">
                        <thead>
                          <tr>
                            <th>الزائر / Gmail</th>
                            <th>الدولة</th>
                            <th>الهاتف / الجهاز</th>
                            <th>الصفحة</th>
                            <th>الوقت</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(data?.recentVisits || []).slice(0, 30).map((v) => (
                            <tr key={v.id}>
                              <td>
                                {v.userEmail ? (
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                                    <span className="mz-admin-gmail-pill" style={{ width: 'fit-content' }}>
                                      <Mail size={11} /> {v.userEmail}
                                    </span>
                                    <span className="mz-admin-submeta" dir="ltr" title={v.visitorId}>
                                      {v.userName ? `${v.userName} · ` : ''}ID: {v.visitorId}
                                    </span>
                                  </div>
                                ) : (
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                                    <span style={{ fontWeight: 700, fontSize: 12.5, color: '#e2e8f0' }}>
                                      {v.deviceModel || (v.deviceType === 'mobile' ? 'هاتف غير مسجل' : 'زائر غير مسجل')}
                                    </span>
                                    <span className="mz-admin-submeta" dir="ltr" title={v.visitorId}>
                                      ID: {v.visitorId}
                                    </span>
                                  </div>
                                )}
                              </td>
                              <td>
                                <CountryFlag code={v.countryCode} name={v.countryName} />
                              </td>
                              <td>
                                <DeviceBadge deviceType={v.deviceType} deviceModel={v.deviceModel} os={v.os} browser={v.browser} />
                              </td>
                              <td>
                                <span className="mz-admin-path-pill" title={v.path}>
                                  {formatPageLabelAr(v.path)}
                                </span>
                              </td>
                              <td className="mz-admin-time-cell" title={formatFullDateAr(v.timestamp)}>
                                {formatRelativeTimeAr(v.timestamp)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ============================================================
          TAB 2: USER ACCOUNTS & GMAIL LOGINS
         ============================================================ */}
      {activeTab === 'accounts' && (
        <div className="mz-admin-section">
          {/* Account KPIs */}
          <div className="mz-admin-kpi-grid">
            <div className="mz-admin-kpi-card">
              <div className="mz-admin-kpi-top">
                <span className="mz-admin-kpi-label">إجمالي الحسابات</span>
                <div className="mz-admin-kpi-icon is-emerald">
                  <Users size={18} />
                </div>
              </div>
              <div className="mz-admin-kpi-val">{data?.summary.totalAccounts ?? 0}</div>
              <div className="mz-admin-kpi-foot">
                <span className="mz-admin-muted">جميع المستخدمين المسجلين</span>
              </div>
            </div>

            <div className="mz-admin-kpi-card">
              <div className="mz-admin-kpi-top">
                <span className="mz-admin-kpi-label">حسابات Gmail / Google</span>
                <div className="mz-admin-kpi-icon is-red">
                  <Mail size={18} />
                </div>
              </div>
              <div className="mz-admin-kpi-val">{data?.summary.gmailAccounts ?? 0}</div>
              <div className="mz-admin-kpi-foot">
                <span className="mz-admin-gmail-pill">تسجيل عبر Google أو Gmail</span>
              </div>
            </div>

            <div className="mz-admin-kpi-card">
              <div className="mz-admin-kpi-top">
                <span className="mz-admin-kpi-label">بريد إلكتروني آخر</span>
                <div className="mz-admin-kpi-icon is-blue">
                  <UserCheck size={18} />
                </div>
              </div>
              <div className="mz-admin-kpi-val">{data?.summary.emailAccounts ?? 0}</div>
              <div className="mz-admin-kpi-foot">
                <span className="mz-admin-muted">تسجيل بالبريد وكلمة المرور</span>
              </div>
            </div>

            <div className="mz-admin-kpi-card">
              <div className="mz-admin-kpi-top">
                <span className="mz-admin-kpi-label">تسجيلات دخول اليوم</span>
                <div className="mz-admin-kpi-icon is-amber">
                  <Activity size={18} />
                </div>
              </div>
              <div className="mz-admin-kpi-val">{data?.summary.loginsToday ?? 0}</div>
              <div className="mz-admin-kpi-foot">
                <span className="mz-admin-muted">حسابات نشطة اليوم</span>
              </div>
            </div>
          </div>

          {/* Accounts Table Card */}
          <div className="mz-admin-card">
            <div className="mz-admin-accounts-toolbar">
              <div className="mz-admin-filter-pills">
                <button
                  type="button"
                  className={`mz-admin-filter-pill ${accountFilter === 'all' ? 'is-active' : ''}`}
                  onClick={() => setAccountFilter('all')}
                >
                  الكل ({data?.summary.totalAccounts ?? 0})
                </button>
                <button
                  type="button"
                  className={`mz-admin-filter-pill ${accountFilter === 'gmail' ? 'is-active' : ''}`}
                  onClick={() => setAccountFilter('gmail')}
                >
                  حسابات Gmail فقط ({data?.summary.gmailAccounts ?? 0})
                </button>
                <button
                  type="button"
                  className={`mz-admin-filter-pill ${accountFilter === 'email' ? 'is-active' : ''}`}
                  onClick={() => setAccountFilter('email')}
                >
                  بريد عادي ({data?.summary.emailAccounts ?? 0})
                </button>
              </div>

              <div className="mz-admin-search-box">
                <Search size={15} />
                <input
                  type="text"
                  value={accountQuery}
                  onChange={(e) => setAccountQuery(e.target.value)}
                  placeholder="ابحث بالاسم أو البريد الإلكتروني أو الدولة..."
                />
              </div>
            </div>

            {filteredAccounts.length === 0 ? (
              <div className="mz-admin-empty">
                <Mail size={32} />
                <h3>لا توجد حسابات مسجلة مطابقة</h3>
                <p>
                  بمجرد قيام أي مستخدم بتسجيل الدخول بحسابه في Gmail أو إنشاء حساب جديد سيظهر هنا فوراً مع دولته ونوع جهازه.
                </p>
              </div>
            ) : (
              <div className="mz-admin-table-wrap">
                <table className="mz-admin-table mz-admin-accounts-table">
                  <thead>
                    <tr>
                      <th>المستخدم</th>
                      <th>البريد الإلكتروني (Gmail)</th>
                      <th>طريقة الدخول</th>
                      <th>الدولة</th>
                      <th>الجهاز</th>
                      <th>مرات الدخول</th>
                      <th>آخر دخول</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAccounts.map((acc) => {
                      const isGmail = acc.isGmail || acc.authProvider === 'google';
                      const initials = (acc.displayName || acc.email || 'U').slice(0, 2).toUpperCase();
                      return (
                        <tr key={acc.email}>
                          <td>
                            <div className="mz-admin-user-cell">
                              {acc.avatarUrl ? (
                                <img
                                  src={acc.avatarUrl}
                                  alt={acc.displayName}
                                  className="mz-admin-avatar"
                                  referrerPolicy="no-referrer"
                                />
                              ) : (
                                <div className="mz-admin-avatar-fallback">{initials}</div>
                              )}
                              <div>
                                <div className="mz-admin-user-name">{acc.displayName}</div>
                                <div className="mz-admin-submeta">
                                  تسجيل: {new Date(acc.createdAt).toLocaleDateString('ar-MA')}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td>
                            <span className="mz-admin-email-text" dir="ltr">
                              {acc.email}
                            </span>
                          </td>
                          <td>
                            {isGmail ? (
                              <span className="mz-admin-provider-badge is-google">
                                <span className="mz-g-dot">G</span>
                                <span>{acc.authProvider === 'google' ? 'Google / Gmail' : 'Gmail'}</span>
                              </span>
                            ) : (
                              <span className="mz-admin-provider-badge is-email">
                                <Mail size={12} />
                                <span>بريد إلكتروني</span>
                              </span>
                            )}
                          </td>
                          <td>
                            <CountryFlag code={acc.countryCode} name={acc.countryName} />
                          </td>
                          <td>
                            <DeviceBadge deviceType={acc.deviceType} os={acc.os} browser={acc.browser} />
                          </td>
                          <td>
                            <span className="mz-admin-login-count">{acc.loginCount}×</span>
                          </td>
                          <td className="mz-admin-time-cell" title={formatFullDateAr(acc.lastLoginAt)}>
                            <div>{formatRelativeTimeAr(acc.lastLoginAt)}</div>
                            <span className="mz-admin-submeta">{formatFullDateAr(acc.lastLoginAt)}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================
          TAB 3: EXISTING STREAMS MANAGER
         ============================================================ */}
      {activeTab === 'streams' && (
        <div className="mz-admin-section">
          <AdminStreamsPage embedded />
        </div>
      )}

      {/* ============================================================
          TAB 4: UPDATE ADMIN PASSWORD & RECOVERY EMAIL
         ============================================================ */}
      {activeTab === 'security' && (
        <div className="mz-admin-section">
          <div className="mz-admin-security-card">
            <div className="mz-admin-security-head">
              <div className="mz-admin-kpi-icon is-emerald">
                <KeyRound size={20} />
              </div>
              <div>
                <h2 className="mz-admin-security-title">تحديث كلمة مرور الإدارة والأمان</h2>
                <p className="mz-admin-security-desc">
                  قم بتغيير كلمة مرور لوحة الإدارة وتحديد البريد الإلكتروني المستخدم في استعادة كلمة المرور عند نسيانها.
                </p>
              </div>
            </div>

            {passError && <div className="mz-admin-alert is-error">{passError}</div>}
            {passSuccess && <div className="mz-admin-alert is-success">{passSuccess}</div>}

            <form onSubmit={handleUpdatePasswordSubmit} className="mz-admin-gate-form">
              <label className="mz-admin-label" htmlFor="admin-current-pass">
                كلمة المرور الحالية
              </label>
              <div className="mz-admin-pass-field">
                <KeyRound size={16} className="mz-admin-pass-icon" />
                <input
                  id="admin-current-pass"
                  type={showCurrentPass ? 'text' : 'password'}
                  value={currentAdminPass}
                  onChange={(e) => setCurrentAdminPass(e.target.value)}
                  placeholder="أدخل كلمة المرور الحالية..."
                  className="mz-admin-input"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPass((prev) => !prev)}
                  className="mz-admin-eye-btn"
                  aria-label={showCurrentPass ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                >
                  {showCurrentPass ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>

              <label className="mz-admin-label" htmlFor="admin-new-pass">
                كلمة المرور الجديدة
              </label>
              <div className="mz-admin-pass-field">
                <KeyRound size={16} className="mz-admin-pass-icon" />
                <input
                  id="admin-new-pass"
                  type={showNewPass ? 'text' : 'password'}
                  value={newAdminPass}
                  onChange={(e) => setNewAdminPass(e.target.value)}
                  placeholder="6 أحرف على الأقل..."
                  className="mz-admin-input"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPass((prev) => !prev)}
                  className="mz-admin-eye-btn"
                  aria-label={showNewPass ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                >
                  {showNewPass ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>

              <label className="mz-admin-label" htmlFor="admin-confirm-pass">
                تأكيد كلمة المرور الجديدة
              </label>
              <div className="mz-admin-pass-field">
                <KeyRound size={16} className="mz-admin-pass-icon" />
                <input
                  id="admin-confirm-pass"
                  type={showNewPass ? 'text' : 'password'}
                  value={confirmAdminPass}
                  onChange={(e) => setConfirmAdminPass(e.target.value)}
                  placeholder="أعد إدخال كلمة المرور الجديدة..."
                  className="mz-admin-input"
                  style={{ paddingLeft: 14 }}
                />
              </div>

              <label className="mz-admin-label" htmlFor="admin-recovery-email">
                بريد استعادة كلمة المرور (اختياري)
              </label>
              <div className="mz-admin-pass-field">
                <Mail size={16} className="mz-admin-pass-icon" />
                <input
                  id="admin-recovery-email"
                  type="email"
                  value={recoveryEmail}
                  onChange={(e) => setRecoveryEmail(e.target.value)}
                  placeholder="example@gmail.com"
                  className="mz-admin-input"
                  style={{ paddingLeft: 14 }}
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary mz-admin-submit-btn"
                disabled={passSaving}
              >
                {passSaving ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
                <span>حفظ كلمة المرور الجديدة</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
