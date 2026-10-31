import React, { useState, useEffect } from 'react';
import {
  Shield,
  Lock,
  Mail,
  Eye,
  EyeOff,
  LogOut,
  CheckCircle2,
  AlertCircle,
  X,
  KeyRound,
  UserCheck,
  Sparkles,
  RefreshCw,
  Package,
  TrendingUp,
  Store,
} from 'lucide-react';
import { useFirebaseAuth } from '../../hooks/useFirebaseAuth';
import { useStorage } from '../../hooks/useStorage';
import { syncService } from '../../services/syncService';

interface FirebaseAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const FirebaseAuthModal: React.FC<FirebaseAuthModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { user, isAuthenticated, loading, login, register, logout, resetPassword } =
    useFirebaseAuth();
  const { storage, activeUser } = useStorage();

  const [mode, setMode] = useState<'signin' | 'register' | 'forgot'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    latencyMs?: number;
    error?: string;
    timestamp: string;
  } | null>(() => syncService.getLastTestInfo());

  // Initialize modal state on open
  useEffect(() => {
    if (isOpen) {
      setErrorMsg('');
      setSuccessMsg('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setSubmitting(true);

    try {
      if (mode === 'signin') {
        const res = await login(email, password);
        if (!res.success) {
          setErrorMsg(res.error || 'Login failed. Please check your credentials.');
        } else {
          setSuccessMsg('Successfully signed in to Firebase Authentication!');
          setTimeout(() => {
            onClose();
          }, 800);
        }
      } else if (mode === 'register') {
        const res = await register(email, password);
        if (!res.success) {
          setErrorMsg(res.error || 'Registration failed.');
        } else {
          setSuccessMsg('Account registered and signed in to Firebase successfully!');
          setTimeout(() => {
            onClose();
          }, 800);
        }
      } else if (mode === 'forgot') {
        const res = await resetPassword(email);
        if (!res.success) {
          setErrorMsg(res.error || 'Failed to send reset email.');
        } else {
          setSuccessMsg('Password reset email sent! Check your inbox.');
          setTimeout(() => {
            setMode('signin');
          }, 1500);
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'An unexpected error occurred.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    setSubmitting(true);
    setErrorMsg('');
    try {
      await logout();
      setSuccessMsg('Signed out of Firebase.');
      setTimeout(() => {
        setSuccessMsg('');
      }, 1500);
    } catch (err: any) {
      setErrorMsg('Failed to sign out: ' + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden animate-in zoom-in-95">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/80">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-orange-500/10 text-orange-600 flex items-center justify-center border border-orange-200">
              <Shield className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-sm">
                Firebase Authentication
              </h3>
              <p className="text-[11px] text-slate-500 font-mono">
                Project: quick-line-phone-main
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-4">
          {/* Status Banner when already logged in */}
          {isAuthenticated && user ? (() => {
            const activeShop = storage.getActiveShop();
            const shopStats = storage.getShopStats(storage.getActiveShopId());

            const runConnectionTest = async () => {
              setTestingConnection(true);
              try {
                const res = await syncService.testCloudConnection();
                setTestResult(res);
              } catch (e: any) {
                console.warn('Test connection error:', e);
              } finally {
                setTestingConnection(false);
              }
            };

            return (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 font-bold text-emerald-900">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>Firebase Authenticated Session</span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                      Live
                    </span>
                  </div>

                  <div className="text-[11px] space-y-1 bg-white/70 p-3 rounded-xl border border-emerald-100">
                    <div>
                      <span className="font-semibold text-slate-600">Account: </span>
                      <span className="font-mono font-bold text-emerald-800">
                        {user.email}
                      </span>
                    </div>
                    <div>
                      <span className="font-semibold text-slate-600">UID: </span>
                      <span className="font-mono text-[10px] text-slate-500">
                        {user.uid}
                      </span>
                    </div>
                    <div>
                      <span className="font-semibold text-slate-600">Active Shop: </span>
                      <span className="font-bold text-slate-800">
                        {activeShop.id === 'all' ? 'All Shops Overview' : activeShop.name} ({activeShop.id})
                      </span>
                    </div>
                  </div>
                </div>

                {/* Shop Data Summary */}
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <Store className="w-3.5 h-3.5 text-slate-500" />
                    <span>Shop Inventory Data Summary</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-center">
                    <div className="p-2.5 bg-purple-50/70 border border-purple-200 rounded-xl">
                      <div className="text-[10px] uppercase font-bold text-purple-700">Inventory Items</div>
                      <div className="text-lg font-black text-purple-950 mt-0.5">{shopStats.productsCount}</div>
                    </div>
                    <div className="p-2.5 bg-blue-50/70 border border-blue-200 rounded-xl">
                      <div className="text-[10px] uppercase font-bold text-blue-700">Total Units in Stock</div>
                      <div className="text-lg font-black text-blue-950 mt-0.5">{shopStats.totalQuantity}</div>
                    </div>
                  </div>
                </div>

                {/* Cloud Connection Test */}
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Connection Health
                    </span>
                    <button
                      type="button"
                      onClick={runConnectionTest}
                      disabled={testingConnection}
                      className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs"
                    >
                      <RefreshCw className={`w-3 h-3 ${testingConnection ? 'animate-spin' : ''}`} />
                      <span>{testingConnection ? 'Testing...' : 'Test Connection'}</span>
                    </button>
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {testResult ? (
                      <div className="flex items-center justify-between font-mono text-[10px]">
                        <span className="text-emerald-700 font-bold">
                          ✓ {testResult.latencyMs}ms latency
                        </span>
                        <span className="text-slate-400">{testResult.timestamp}</span>
                      </div>
                    ) : (
                      <span className="text-slate-400 text-[10px]">No test recorded yet</span>
                    )}
                  </div>
                </div>

                {successMsg && (
                  <div className="p-3 bg-emerald-100 border border-emerald-300 rounded-xl text-xs font-semibold text-emerald-900 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{successMsg}</span>
                  </div>
                )}

                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleLogout}
                    disabled={submitting}
                    className="flex-1 py-2.5 px-4 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{submitting ? 'Signing out...' : 'Sign Out'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            );
          })() : (
            <>
              {/* Tabs: Sign In / Register / Forgot */}
              <div className="flex border-b border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setErrorMsg('');
                    setSuccessMsg('');
                  }}
                  className={`flex-1 pb-2.5 text-xs font-bold border-b-2 transition-all ${
                    mode === 'signin'
                      ? 'border-orange-500 text-orange-600'
                      : 'border-transparent text-slate-400 hover:text-slate-600'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setErrorMsg('');
                    setSuccessMsg('');
                  }}
                  className={`flex-1 pb-2.5 text-xs font-bold border-b-2 transition-all ${
                    mode === 'register'
                      ? 'border-orange-500 text-orange-600'
                      : 'border-transparent text-slate-400 hover:text-slate-600'
                  }`}
                >
                  Register
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('forgot');
                    setErrorMsg('');
                    setSuccessMsg('');
                  }}
                  className={`flex-1 pb-2.5 text-xs font-bold border-b-2 transition-all ${
                    mode === 'forgot'
                      ? 'border-orange-500 text-orange-600'
                      : 'border-transparent text-slate-400 hover:text-slate-600'
                  }`}
                >
                  Reset Password
                </button>
              </div>

              {/* Feedback banners */}
              {errorMsg && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold text-rose-800 flex items-start gap-2 animate-in fade-in">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {successMsg && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-semibold text-emerald-800 flex items-center gap-2 animate-in fade-in">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{successMsg}</span>
                </div>
              )}

              {/* Form */}
              <form onSubmit={handleSubmit} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@company.com"
                      className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500 transition-all font-mono"
                    />
                  </div>
                </div>

                {mode !== 'forgot' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full pl-9 pr-10 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500 transition-all font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="p-1 text-slate-400 hover:text-slate-600 absolute right-2.5 top-1/2 -translate-y-1/2"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-all active:scale-98 disabled:opacity-50"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>
                      {submitting
                        ? 'Processing...'
                        : mode === 'signin'
                        ? 'Sign In with Firebase'
                        : mode === 'register'
                        ? 'Create Firebase Account'
                        : 'Send Password Reset Email'}
                    </span>
                  </button>
                </div>
              </form>

              {/* Informative footer */}
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                <span>Secure Email/Password Auth</span>
                <span className="font-mono text-[10px] text-slate-500">
                  Firebase Web SDK v12
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
