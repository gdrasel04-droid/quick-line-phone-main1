import React, { useState } from 'react';
import {
  ShieldAlert,
  Store,
  CalendarX2,
  RefreshCw,
  LogOut,
  ArrowLeft,
  PhoneCall,
  Lock,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import {
  ResolvedShopLicenseInfo,
  formatLicenseDateDisplay,
} from '../../utils/shopLicense';

interface LicenseExpiredScreenProps {
  licenseInfo: ResolvedShopLicenseInfo;
  mode: 'login' | 'session';
  onCheckStatus?: () => Promise<boolean | void> | void;
  onBackToLogin?: () => void;
  onSignOut?: () => void;
}

export const LicenseExpiredScreen: React.FC<LicenseExpiredScreenProps> = ({
  licenseInfo,
  mode,
  onCheckStatus,
  onBackToLogin,
  onSignOut,
}) => {
  const [checking, setChecking] = useState(false);
  const [statusNote, setStatusNote] = useState<string>('');

  const isSuspended = licenseInfo.status === 'suspended';

  const handleCheckRenewal = async () => {
    if (!onCheckStatus || checking) return;
    setChecking(true);
    setStatusNote('');
    try {
      const restored = await onCheckStatus();
      if (restored === false || restored === undefined) {
        setStatusNote(
          isSuspended
            ? 'This shop license is still suspended. Please contact Super Admin for reactivation.'
            : 'No renewal detected yet. Once Super Admin renews your license, click Check License Status again.'
        );
      }
    } catch {
      setStatusNote('Unable to reach server right now. Check your internet connection or try again.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8 relative overflow-hidden selection:bg-blue-600 selection:text-white">
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-rose-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-10 right-10 w-80 h-80 bg-amber-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className="sm:mx-auto sm:w-full sm:max-w-lg relative z-10">
        {/* Official Brand Header */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-tr from-rose-600 to-amber-500 shadow-xl shadow-rose-500/20 mb-3 ring-4 ring-rose-500/15">
            <ShieldAlert className="w-7 h-7 text-white" />
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            QUICK BILL
          </h1>
          <p className="mt-1 text-xs text-slate-400 font-medium">
            Official Shop License &amp; Access Notice
          </p>
        </div>

        {/* Official Notice Card */}
        <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
          <div className="bg-gradient-to-r from-rose-600 to-rose-700 px-6 py-4 text-white flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Lock className="w-5 h-5 text-rose-100 shrink-0" />
              <div>
                <h2 className="text-sm sm:text-base font-bold tracking-tight">
                  {isSuspended ? 'Shop Access Suspended' : 'Shop License Expired'}
                </h2>
                <p className="text-[11px] text-rose-100/90">
                  {isSuspended
                    ? 'This branch license has been temporarily suspended by Super Admin.'
                    : 'Your shop subscription period has ended and requires renewal.'}
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-white/15 border border-white/25 text-[10px] font-bold uppercase tracking-wider shrink-0">
              {licenseInfo.statusLabel}
            </span>
          </div>

          <div className="p-6 space-y-5 text-xs">
            {/* Shop & Expiry Details Box */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-700 shrink-0 shadow-2xs">
                    <Store className="w-4 h-4 text-purple-600" />
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Shop Branch Name
                    </div>
                    <div className="text-sm font-bold text-slate-900">
                      {licenseInfo.shopName || 'Store Branch'}
                    </div>
                  </div>
                </div>
                <span className="text-[10px] font-mono text-slate-500 bg-white border border-slate-200 px-2 py-0.5 rounded-md">
                  {licenseInfo.shopId}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-white rounded-lg border border-slate-200 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                    <Clock className="w-3 h-3 text-slate-400" />
                    <span>License Plan</span>
                  </div>
                  <div className="font-bold text-slate-900 mt-1">
                    {licenseInfo.licenseTypeLabel}
                    {licenseInfo.totalDurationDays ? ` (${licenseInfo.totalDurationLabel})` : ''}
                  </div>
                </div>

                <div className="bg-white rounded-lg border border-rose-200 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-rose-500 flex items-center gap-1">
                    <CalendarX2 className="w-3 h-3 text-rose-500" />
                    <span>Expiry Date</span>
                  </div>
                  <div className="font-bold text-rose-700 mt-1 font-mono">
                    {licenseInfo.expiryDate
                      ? formatLicenseDateDisplay(licenseInfo.expiryDate)
                      : isSuspended
                      ? 'Suspended'
                      : 'N/A'}
                  </div>
                </div>
              </div>
            </div>

            {/* Renewal Instructions */}
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 flex items-start gap-3">
              <PhoneCall className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1 text-amber-950">
                <div className="font-bold">Renewal Required — Contact Super Admin</div>
                <p className="text-[11px] leading-relaxed text-amber-900">
                  Please contact the <strong>Super Admin</strong> to renew or reactivate the license for{' '}
                  <strong>{licenseInfo.shopName}</strong>. Access to POS, Inventory, Sales, Reports, and Staff modules will resume automatically upon renewal.
                </p>
              </div>
            </div>

            {/* Data Preservation Assurance */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 flex items-start gap-2.5 text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span className="text-[11px] leading-relaxed">
                <strong>Your Business Data is 100% Safe:</strong> All invoices, products, IMEI records, customers, suppliers, and financial accounts remain securely preserved and will be ready immediately after renewal.
              </span>
            </div>

            {statusNote && (
              <div className="rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2.5 text-[11px] font-medium text-slate-700">
                {statusNote}
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-1">
              {mode === 'session' && onCheckStatus && (
                <button
                  type="button"
                  onClick={handleCheckRenewal}
                  disabled={checking}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-bold shadow-sm transition-all cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
                  <span>{checking ? 'Checking License...' : 'Check License Status'}</span>
                </button>
              )}

              {mode === 'login' && onBackToLogin && (
                <button
                  type="button"
                  onClick={onBackToLogin}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold shadow-sm transition-all cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back to Sign In</span>
                </button>
              )}

              {mode === 'session' && onSignOut && (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold border border-slate-200 transition-all cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign Out / Switch Account</span>
                </button>
              )}
            </div>
          </div>

          <div className="px-6 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>QUICK BILL License Protection</span>
            <span className="font-mono text-[10px] text-slate-400">Data Integrity Protected</span>
          </div>
        </div>
      </div>
    </div>
  );
};
