import React, { useState, useEffect } from 'react';
import {
  LogIn,
  Mail,
  Lock,
  Eye,
  EyeOff,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  Loader2,
  WifiOff,
  Download,
  Laptop,
} from 'lucide-react';
import {
  loginWithEmailAndPassword,
  sendFirebasePasswordReset,
  getLastAuthError,
  getLastBlockedLicenseInfo,
  clearLastBlockedLicenseInfo,
} from '../../services/authService';
import { ResolvedShopLicenseInfo } from '../../utils/shopLicense';
import { LicenseExpiredScreen } from './LicenseExpiredScreen';
import { isDesktopApp } from '../../services/desktopBridgeService';
import {
  DEFAULT_DESKTOP_VERSION,
  fetchLatestDesktopReleaseAsset,
  getConfiguredGithubRepo,
} from '../../config/desktopRelease';

interface LoginPageProps {
  onLoginSuccess?: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onLoginSuccess }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(() => getLastAuthError() || '');
  const [successMessage, setSuccessMessage] = useState('');
  const [blockedLicense, setBlockedLicense] = useState<ResolvedShopLicenseInfo | null>(
    () => getLastBlockedLicenseInfo()
  );

  // Desktop App (.exe) download state (only shown in web browsers, hidden inside Electron)
  const inDesktopApp = isDesktopApp();
  const [desktopRepo] = useState<string>(() => getConfiguredGithubRepo());
  const [releaseInfo, setReleaseInfo] = useState<{
    version: string;
    downloadUrl: string;
    releasePageUrl: string;
    fileName: string;
  } | null>(null);
  const [isFetchingRelease, setIsFetchingRelease] = useState(false);
  const [downloadNotice, setDownloadNotice] = useState('');

  // Password reset mode
  const [viewMode, setViewMode] = useState<'login' | 'forgot_password'>('login');
  const [resetEmail, setResetEmail] = useState('');
  const [isResetting, setIsResetting] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (inDesktopApp || !desktopRepo || !navigator.onLine) return;
    let active = true;
    setIsFetchingRelease(true);
    fetchLatestDesktopReleaseAsset(desktopRepo)
      .then((res) => {
        if (active && res) {
          setReleaseInfo(res);
        }
      })
      .finally(() => {
        if (active) setIsFetchingRelease(false);
      });
    return () => {
      active = false;
    };
  }, [inDesktopApp, desktopRepo]);

  const handleDownloadDesktopApp = async () => {
    setDownloadNotice('');
    const configuredRepo = getConfiguredGithubRepo() || desktopRepo;
    if (!configuredRepo) {
      setDownloadNotice(
        'GitHub Releases repository is not configured yet. Sign in, open Settings → Shop Details → Windows Desktop App, save your GitHub repo (owner/repo), or set VITE_GITHUB_REPO before building.'
      );
      return;
    }

    let target = releaseInfo;
    if (!target) {
      setIsFetchingRelease(true);
      target = await fetchLatestDesktopReleaseAsset(configuredRepo);
      setIsFetchingRelease(false);
      if (target) setReleaseInfo(target);
    }

    if (target?.downloadUrl) {
      const a = document.createElement('a');
      a.href = target.downloadUrl;
      a.download = target.fileName || `QUICK-BILL-Setup-${DEFAULT_DESKTOP_VERSION}.exe`;
      a.rel = 'noopener noreferrer';
      a.target = '_blank';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } else {
      setDownloadNotice(
        'Could not locate a published .exe release yet. Push a release via GitHub Releases first.'
      );
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');
    clearLastBlockedLicenseInfo();
    setBlockedLicense(null);

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setErrorMessage('Please enter your email address.');
      return;
    }
    if (!password) {
      setErrorMessage('Please enter your password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await loginWithEmailAndPassword(cleanEmail, password);
      if (res.blockedLicense) {
        setBlockedLicense(res.blockedLicense);
        return;
      }
      if (!res.success) {
        setErrorMessage(res.error || 'Authentication failed. Please verify your credentials.');
      } else {
        if (onLoginSuccess) {
          onLoginSuccess();
        }
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'An unexpected error occurred during sign-in.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');

    const cleanEmail = resetEmail.trim();
    if (!cleanEmail) {
      setErrorMessage('Please enter your registered email address.');
      return;
    }

    setIsResetting(true);
    try {
      const res = await sendFirebasePasswordReset(cleanEmail);
      if (!res.success) {
        setErrorMessage(res.error || 'Failed to send password reset email.');
      } else {
        setSuccessMessage('Password reset link has been sent to your email. Please check your inbox.');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'An unexpected error occurred. Please try again.');
    } finally {
      setIsResetting(false);
    }
  };

  if (blockedLicense) {
    return (
      <LicenseExpiredScreen
        licenseInfo={blockedLicense}
        mode="login"
        onBackToLogin={() => {
          clearLastBlockedLicenseInfo();
          setBlockedLicense(null);
          setErrorMessage('');
        }}
      />
    );
  }

  const displayVersion = releaseInfo?.version || DEFAULT_DESKTOP_VERSION;

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col justify-center py-8 sm:px-6 lg:px-8 selection:bg-blue-600 selection:text-white relative overflow-hidden">
      {/* Background ambient lighting */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-10 right-10 w-80 h-80 bg-indigo-600/10 rounded-full blur-3xl pointer-events-none" />

      {/* Top Desktop App Download Bar (Web Browser Only) */}
      {!inDesktopApp && (
        <div className="sm:mx-auto sm:w-full sm:max-w-md relative z-10 px-4 mb-5">
          <div className="bg-slate-800/90 border border-slate-700/80 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3 shadow-lg backdrop-blur-sm">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center shrink-0 text-blue-400">
                <Laptop className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">
                  QUICK BILL Desktop App (v{displayVersion})
                </p>
                <p className="text-[11px] text-slate-400 truncate">
                  Silent Thermal/Barcode Print, WhatsApp QR &amp; Email PDF
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDownloadDesktopApp}
              disabled={isFetchingRelease}
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-sm transition-all cursor-pointer disabled:opacity-60"
            >
              {isFetchingRelease ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>Download .exe</span>
            </button>
          </div>
          {downloadNotice && (
            <div className="mt-2 p-2.5 rounded-xl bg-amber-950/90 border border-amber-700/60 text-[11px] text-amber-200 leading-relaxed flex items-start gap-2">
              <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              <span>{downloadNotice}</span>
            </div>
          )}
        </div>
      )}

      {/* Main Container */}
      <div className="sm:mx-auto sm:w-full sm:max-w-md relative z-10 px-4">
        {/* Brand Header */}
        <div className="text-center mb-7">
          <img
            src="/quick-bill-logo.png"
            alt="QUICK BILL"
            className="w-20 h-20 rounded-2xl object-contain mx-auto mb-3.5 shadow-xl shadow-blue-500/20 ring-4 ring-blue-500/15"
          />
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
            QUICK BILL
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-slate-400 font-medium">
            Point of Sale &amp; Shop Management System
          </p>
        </div>

        {/* Card Box */}
        <div className="bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden">
          <div className="py-8 px-6 sm:px-10">
            {viewMode === 'login' ? (
              <>
                <div className="mb-6">
                  <h2 className="text-lg font-bold text-slate-900">
                    Sign In
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Enter your registered email and password to access your shop.
                  </p>
                </div>

                {!isOnline && (
                  <div className="mb-5 p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-start gap-2.5">
                    <WifiOff className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">
                      <strong>Offline Mode:</strong> Previously signed-in sessions launch automatically. Saved staff accounts on this device can sign in offline.
                    </span>
                  </div>
                )}

                {/* Error Banner */}
                {errorMessage && (
                  <div className="mb-5 p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start gap-2.5 animate-in fade-in">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span className="font-medium leading-relaxed">{errorMessage}</span>
                  </div>
                )}

                {/* Success Banner */}
                {successMessage && (
                  <div className="mb-5 p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-start gap-2.5 animate-in fade-in">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span className="font-medium leading-relaxed">{successMessage}</span>
                  </div>
                )}

                {/* Form */}
                <form onSubmit={handleLoginSubmit} className="space-y-4">
                  <div>
                    <label
                      htmlFor="login-email"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Email Address
                    </label>
                    <div className="relative rounded-xl shadow-xs">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <Mail className="h-4 w-4" />
                      </div>
                      <input
                        id="login-email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@company.com"
                        className="block w-full pl-10 pr-3.5 py-2.5 text-xs text-slate-900 bg-slate-50/50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-all font-medium placeholder:text-slate-400"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="login-password"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setResetEmail(email);
                          setErrorMessage('');
                          setSuccessMessage('');
                          setViewMode('forgot_password');
                        }}
                        className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 hover:underline transition-colors"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative rounded-xl shadow-xs">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <Lock className="h-4 w-4" />
                      </div>
                      <input
                        id="login-password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="block w-full pl-10 pr-10 py-2.5 text-xs text-slate-900 bg-slate-50/50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-all font-medium placeholder:text-slate-400"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 transition-colors"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="w-full flex items-center justify-center gap-2 py-2.5 px-4 border border-transparent rounded-xl shadow-md text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-600 transition-all active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Signing In...</span>
                        </>
                      ) : (
                        <>
                          <LogIn className="w-4 h-4" />
                          <span>Sign In</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <>
                {/* Forgot Password View */}
                <div className="mb-6">
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMessage('');
                      setSuccessMessage('');
                      setViewMode('login');
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 transition-colors mb-3"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to Sign In</span>
                  </button>
                  <h2 className="text-lg font-bold text-slate-900">
                    Reset Password
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Enter your registered email address and we'll send you a password reset link.
                  </p>
                </div>

                {/* Error Banner */}
                {errorMessage && (
                  <div className="mb-5 p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start gap-2.5 animate-in fade-in">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span className="font-medium leading-relaxed">{errorMessage}</span>
                  </div>
                )}

                {/* Success Banner */}
                {successMessage && (
                  <div className="mb-5 p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-start gap-2.5 animate-in fade-in">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span className="font-medium leading-relaxed">{successMessage}</span>
                  </div>
                )}

                <form onSubmit={handleResetSubmit} className="space-y-4">
                  <div>
                    <label
                      htmlFor="reset-email"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Email Address
                    </label>
                    <div className="relative rounded-xl shadow-xs">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <Mail className="h-4 w-4" />
                      </div>
                      <input
                        id="reset-email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        required
                        value={resetEmail}
                        onChange={(e) => setResetEmail(e.target.value)}
                        placeholder="name@company.com"
                        className="block w-full pl-10 pr-3.5 py-2.5 text-xs text-slate-900 bg-slate-50/50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-all font-medium placeholder:text-slate-400"
                      />
                    </div>
                  </div>

                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={isResetting}
                      className="w-full flex items-center justify-center gap-2 py-2.5 px-4 border border-transparent rounded-xl shadow-md text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-600 transition-all active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {isResetting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Sending Reset Link...</span>
                        </>
                      ) : (
                        <span>Send Password Reset Link</span>
                      )}
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>

          {/* Security Banner Footer */}
          <div className="px-6 py-3.5 bg-slate-50/90 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>Firebase Authentication</span>
            </div>
            <span className="font-mono text-[10px] text-slate-400">256-bit SSL</span>
          </div>
        </div>
      </div>
    </div>
  );
};
