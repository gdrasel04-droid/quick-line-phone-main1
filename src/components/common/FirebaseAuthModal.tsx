import React, { useState, useEffect, useMemo } from 'react';
import {
  Cloud,
  CheckCircle2,
  Laptop,
  Smartphone,
  Database,
  Shield,
  Radio,
  RefreshCw,
  LogOut,
  X,
  Mail,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  KeyRound,
  WifiOff,
  Store,
} from 'lucide-react';
import { useFirebaseAuth } from '../../hooks/useFirebaseAuth';
import { useStorage } from '../../hooks/useStorage';
import { useSyncStatus } from '../../hooks/useSyncStatus';
import { syncService } from '../../services/syncService';
import { formatBHD } from '../../services/storage';
import firebaseConfig from '../../../firebase-applet-config.json';
import { FIRESTORE_UPGRADE_URL, FIRESTORE_PRICING_URL } from '../../firebase';
import { APP_MODE_CONFIG } from '../../config/appMode';

interface FirebaseAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const FirebaseAuthModal: React.FC<FirebaseAuthModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { user, isAuthenticated, login, register, logout, resetPassword } =
    useFirebaseAuth();
  const { state, storage } = useStorage();
  const isSuper = storage.isSuperAdmin();
  const sync = useSyncStatus();

  // Mode for unauthenticated users
  const [mode, setMode] = useState<'signin' | 'register' | 'forgot'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Connection testing and manual sync states
  const [testingConnection, setTestingConnection] = useState(false);
  const [isManualSyncing, setIsManualSyncing] = useState(false);
  const [connectionMessage, setConnectionMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [testResult, setTestResult] = useState<{
    success: boolean;
    latencyMs?: number;
    error?: string;
    timestamp: string;
  } | null>(() => syncService.getLastTestInfo());

  // Real database metrics directly from local-first state
  const realStats = useMemo(() => {
    const products = state.products || [];
    const sales = (state.sales || []).filter((s) => s.status !== 'refunded');

    const productsCount = products.length;
    const totalUnits = products.reduce(
      (sum, p) => sum + (Number(p.stock ?? p.quantity) || 0),
      0
    );
    const salesCount = sales.length;
    const salesTotal = Number(
      sales.reduce((sum, s) => sum + (s.total || s.grandTotal || 0), 0).toFixed(3)
    );

    return {
      productsCount,
      totalUnits,
      salesCount,
      salesTotal,
    };
  }, [state.products, state.sales]);

  // Last sync formatted time
  const lastSyncFormatted = useMemo(() => {
    const timeToFormat = sync.lastSyncTime || new Date();
    return timeToFormat.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });
  }, [sync.lastSyncTime]);

  const activeShop = storage.getActiveShop();

  // Reset modal messages when reopened
  useEffect(() => {
    if (isOpen) {
      setErrorMsg('');
      setSuccessMsg('');
      setConnectionMessage(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  // Real connection test with latency measurement & timeout protection
  const handleTestConnection = async () => {
    if (testingConnection) return;
    setTestingConnection(true);
    setConnectionMessage(null);

    try {
      const res = await syncService.testCloudConnection();
      setTestResult(res);
      if (res.success) {
        setConnectionMessage({
          type: 'success',
          text: `Cloud connection verified: ${res.latencyMs}ms round-trip latency.`,
        });
      } else {
        setConnectionMessage({
          type: 'error',
          text: res.error || 'Failed to reach Cloud Firestore.',
        });
      }
    } catch (err: any) {
      setConnectionMessage({
        type: 'error',
        text: err?.message || 'Connection test timed out.',
      });
    } finally {
      setTestingConnection(false);
    }
  };

  // Manual Trigger Sync with timeout protection to prevent infinite loading
  const handleManualSync = async () => {
    if (isManualSyncing) return;
    setIsManualSyncing(true);
    setConnectionMessage(null);

    try {
      const res = await syncService.syncWithFirebase({ forcePull: true, manualUserTrigger: true });
      if (res.success) {
        setConnectionMessage({
          type: 'success',
          text: `Live sync completed successfully at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true })}!`,
        });
      } else {
        setConnectionMessage({
          type: 'error',
          text: res.error || 'Sync request deferred. Data is saved locally.',
        });
      }
    } catch (err: any) {
      setConnectionMessage({
        type: 'error',
        text: err?.message || 'Sync request timed out.',
      });
    } finally {
      setIsManualSyncing(false);
    }
  };

  const handleResetCircuitBreaker = () => {
    const res = syncService.resetCircuitBreaker({ triggerSync: true });
    if (res.success) {
      setConnectionMessage({
        type: 'success',
        text: 'Sync Circuit Breaker cleared and cloud sync started.',
      });
    } else {
      setConnectionMessage({
        type: 'error',
        text: res.error || 'Unable to reset circuit breaker.',
      });
    }
  };

  // Sign out handler
  const handleLogout = async () => {
    setSubmitting(true);
    setErrorMsg('');
    try {
      await logout();
      setSuccessMsg('Signed out of Firebase account.');
      setTimeout(() => {
        setSuccessMsg('');
      }, 1500);
    } catch (err: any) {
      setErrorMsg('Failed to sign out: ' + (err?.message || 'Unknown error'));
    } finally {
      setSubmitting(false);
    }
  };

  // Form submit for login / register / forgot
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-3xl sm:rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden animate-in zoom-in-95 my-auto">
        {/* =========================================================================
            TOP HEADER: Cloud Firestore Real-Time Sync (Matching Reference Screenshot)
           ========================================================================= */}
        <div className="bg-gradient-to-r from-blue-700 via-blue-800 to-indigo-900 text-white p-4 sm:p-5 relative">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0 shadow-inner">
                <Cloud className="w-6 h-6 text-white" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-white text-base tracking-tight">
                    Cloud Firestore Real-Time Sync
                  </h3>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border flex items-center gap-1 ${
                      sync.isOnline
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                        : 'bg-rose-500/20 text-rose-300 border-rose-400/40'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        sync.isOnline ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'
                      }`}
                    ></span>
                    <span>{sync.isOnline ? 'Live' : 'Offline'}</span>
                  </span>
                </div>
                <p className="text-xs text-blue-100/80 mt-0.5 font-normal">
                  Instant 2-Way Sync between PC, Mobile &amp; Tablets
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-white/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* =========================================================================
            MODAL CONTENT BODY
           ========================================================================= */}
        <div className="p-4 sm:p-6 space-y-3.5 max-h-[82vh] overflow-y-auto">
          {/* CARD 1: Shared Cloud Database Active (Green Success Card) */}
          <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200/90 flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-slate-900 text-xs sm:text-sm">
                Shared Cloud Database Active
              </div>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Both your <strong className="text-slate-800">PC</strong> and{' '}
                <strong className="text-slate-800">Mobile phone</strong> connect to the exact
                same live Firestore database. Any sale, purchase, stock update, or invoice
                made on one device instantly updates on the other in real-time.
              </p>
            </div>
          </div>

          {/* CARD 2: CONNECTED PLATFORMS (PC/Desktop and Mobile Phone) */}
          <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                CONNECTED PLATFORMS
              </span>
              <div className="flex items-center gap-1.5 text-[10px] font-bold text-emerald-600 font-mono">
                <Radio className="w-3.5 h-3.5 text-emerald-600 animate-pulse" />
                <span>REAL-TIME WEBSOCKET</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* PC / Desktop POS */}
              <div className="p-3 bg-white border border-slate-200/90 rounded-xl flex items-center gap-3 shadow-2xs">
                <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 shrink-0">
                  <Laptop className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate">
                    PC / Desktop POS
                  </div>
                  <div className="text-[10px] text-emerald-600 font-medium flex items-center gap-1 mt-0.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                    <span>Instant 2-Way Sync</span>
                  </div>
                </div>
              </div>

              {/* Mobile Phone */}
              <div className="p-3 bg-white border border-slate-200/90 rounded-xl flex items-center gap-3 shadow-2xs">
                <div className="w-10 h-10 rounded-xl bg-purple-50 border border-purple-100 flex items-center justify-center text-purple-600 shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate">
                    Mobile Phone
                  </div>
                  <div className="text-[10px] text-emerald-600 font-medium flex items-center gap-1 mt-0.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                    <span>Instant 2-Way Sync</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* CARD 3: CLOUD DATABASE STATUS & REAL RECORD COUNTS */}
          <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200/60">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                <Database className="w-4 h-4 text-blue-600" />
                <span>Cloud Database:</span>
              </div>
              <div
                className={`flex items-center gap-1.5 text-xs font-bold ${
                  sync.circuitBreakerOpen
                    ? 'text-amber-700'
                    : sync.isSleeping
                    ? 'text-slate-600'
                    : sync.isOnline
                    ? 'text-emerald-600'
                    : 'text-rose-600'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    sync.circuitBreakerOpen
                      ? 'bg-amber-500'
                      : sync.isSleeping
                      ? 'bg-slate-400'
                      : sync.isOnline
                      ? 'bg-emerald-500 animate-pulse'
                      : 'bg-rose-500'
                  }`}
                ></span>
                <span>
                  {sync.circuitBreakerOpen
                    ? 'Paused (Quota Guard)'
                    : sync.isSleeping
                    ? 'Sleep Mode (Reads Paused)'
                    : sync.isOnline
                    ? 'Connected & Active'
                    : 'Offline'}
                </span>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              {/* Inventory in Cloud */}
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Inventory in Cloud:</span>
                <span className="font-mono font-bold text-slate-900">
                  {realStats.productsCount} products &bull; {realStats.totalUnits} units in stock
                </span>
              </div>

              {/* Sales & Invoices in Cloud */}
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Sales &amp; Invoices in Cloud:</span>
                <span className="font-mono font-bold text-slate-900">
                  {realStats.salesCount} invoices &bull; {formatBHD(realStats.salesTotal)}
                </span>
              </div>

              {/* Last Cloud Sync Event */}
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Last Cloud Sync Event:</span>
                <span className="font-mono font-bold text-slate-800">
                  {lastSyncFormatted}
                </span>
              </div>

              <div className="text-[10px] text-slate-500 pt-1 border-t border-slate-200/60">
                Tab auto-sleeps after 2 minutes in background/idle to save cloud reads &bull; Edits batch automatically for 300+ daily invoices.
              </div>
            </div>

            {sync.circuitBreakerOpen && (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-[11px] text-amber-950 space-y-1.5">
                <div className="font-bold flex items-center justify-between gap-2">
                  <span>
                    Sync Circuit Breaker OPEN ({sync.circuitBreakerReason})
                  </span>
                  <span className="font-mono text-[10px]">
                    Queue: {sync.pendingQueueCount}
                  </span>
                </div>
                <p className="text-[10px] leading-relaxed text-amber-900">
                  {sync.circuitBreakerMessage || 'Background writes and automatic retry loops are paused to protect Firestore quota and preserve queued records.'}
                </p>
                {sync.circuitBreakerReason === 'quota_exceeded' && (
                  <div className="text-[10px] text-slate-800 bg-white/80 rounded-lg p-2 border border-amber-200 space-y-1">
                    <p>
                      Daily free-tier limits reset at <strong>midnight Pacific Time</strong>. Local POS sales &amp; inventory continue saving in IndexedDB.
                    </p>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <a
                        href={FIRESTORE_UPGRADE_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-bold text-blue-700 hover:underline"
                      >
                        Upgrade in Firebase Console
                      </a>
                      <a
                        href={FIRESTORE_PRICING_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-slate-600 hover:underline"
                      >
                        Quota Limits Info
                      </a>
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleResetCircuitBreaker}
                  className="px-2.5 py-1 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[10px] font-bold cursor-pointer"
                >
                  Reset Circuit Breaker
                </button>
              </div>
            )}
          </div>

          {/* CARD 4: FIREBASE AUTHENTICATION ACCOUNT DETAILS & SIGN OUT (Super Admin Only) */}
          {isSuper &&
            (isAuthenticated && user ? (
              <div className="p-3.5 rounded-2xl bg-blue-50/40 border border-blue-200/70 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <Shield className="w-3.5 h-3.5 text-blue-600" />
                    <span>Firebase Authenticated Account</span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-500 font-semibold">
                    {firebaseConfig.projectId}
                  </span>
                </div>

                <div className="bg-white/80 p-2.5 rounded-xl border border-blue-100 text-[11px] space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-medium">Account:</span>
                    <span className="font-mono font-bold text-blue-900">{user.email}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-medium">UID:</span>
                    <span className="font-mono text-[10px] text-slate-600">{user.uid}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-medium">Active Shop:</span>
                    <span className="font-bold text-slate-800">
                      {activeShop.id === 'all' && !APP_MODE_CONFIG.singleShopUiConversionEnabled
                        ? 'All Shops Overview (all)'
                        : activeShop.id === 'all'
                        ? `${APP_MODE_CONFIG.primaryShopName} (${APP_MODE_CONFIG.primaryShopId})`
                        : `${activeShop.name || APP_MODE_CONFIG.primaryShopName} (${activeShop.id || APP_MODE_CONFIG.primaryShopId})`}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={submitting}
                  className="w-full py-2 px-3 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Signing out...' : 'Sign Out of Firebase'}</span>
                </button>
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                    <Shield className="w-4 h-4 text-amber-600" />
                    <span>Firebase Sign In</span>
                  </div>
                  <div className="flex gap-1 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setMode('signin')}
                      className={`px-2 py-0.5 rounded-md font-bold ${
                        mode === 'signin'
                          ? 'bg-amber-600 text-white'
                          : 'text-amber-800 hover:bg-amber-100'
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('register')}
                      className={`px-2 py-0.5 rounded-md font-bold ${
                        mode === 'register'
                          ? 'bg-amber-600 text-white'
                          : 'text-amber-800 hover:bg-amber-100'
                      }`}
                    >
                      Register
                    </button>
                  </div>
                </div>

                <form onSubmit={handleSubmit} className="space-y-2.5">
                  <div>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Email address"
                      className="w-full px-3 py-1.5 text-xs rounded-lg border border-amber-300 bg-white"
                    />
                  </div>
                  {mode !== 'forgot' && (
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Password"
                        className="w-full px-3 py-1.5 text-xs rounded-lg border border-amber-300 bg-white pr-8"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-2 top-2 text-slate-400"
                      >
                        {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {submitting ? 'Authenticating...' : mode === 'signin' ? 'Sign In' : 'Register Account'}
                  </button>
                </form>
              </div>
            ))}

          {/* Feedback message banner (Success or Error) */}
          {connectionMessage && (
            <div
              className={`p-3 rounded-xl border text-xs font-semibold flex items-start gap-2 animate-in fade-in ${
                connectionMessage.type === 'success'
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  : 'bg-rose-50 border-rose-300 text-rose-900'
              }`}
            >
              {connectionMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              )}
              <span className="leading-snug">{connectionMessage.text}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 bg-emerald-50 border border-emerald-300 rounded-xl text-xs font-semibold text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold text-rose-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* =========================================================================
              BOTTOM ACTION BAR (Test Connection, Sync Now & Got it)
             ========================================================================= */}
          <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 w-full sm:w-auto">
              {/* Test Cloud Connection Button */}
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={testingConnection || isManualSyncing}
                className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                title="Ping Cloud Firestore to test live network latency"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-slate-500 ${
                    testingConnection ? 'animate-spin' : ''
                  }`}
                />
                <span>{testingConnection ? 'Testing...' : 'Test Cloud Connection'}</span>
              </button>

              {/* Instant Sync Now Button */}
              {(() => {
                const isHardBreakerLock =
                  sync.circuitBreakerOpen &&
                  sync.circuitBreakerReason !== 'timeout' &&
                  sync.circuitBreakerReason !== 'repeated_failures';
                return (
                  <button
                    type="button"
                    onClick={handleManualSync}
                    disabled={isManualSyncing || testingConnection || isHardBreakerLock}
                    className="flex-1 sm:flex-none px-3 py-2 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                    title="Pull latest cloud snapshot safely (auto-recovers transient pauses)"
                  >
                    <Cloud
                      className={`w-3.5 h-3.5 text-blue-600 ${
                        isManualSyncing ? 'animate-spin' : ''
                      }`}
                    />
                    <span>
                      {isHardBreakerLock
                        ? 'Breaker Open'
                        : isManualSyncing
                        ? 'Syncing...'
                        : sync.circuitBreakerOpen
                        ? 'Retry Sync'
                        : 'Sync Now'}
                    </span>
                  </button>
                );
              })()}
            </div>

            {/* Got It Button */}
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto px-6 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-all shadow-sm cursor-pointer text-center"
            >
              Got it
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
