import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Calendar,
  PlusCircle,
  RefreshCw,
  Edit2,
  Clock,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { ShopBranch } from '../../../types';
import {
  buildExtendedLicensePatch,
  formatLicenseDateDisplay,
  getTrustedBahrainDate,
  LICENSE_STATUS_LABELS,
  resolveShopLicenseInfo,
} from '../../../utils/shopLicense';
import { LicenseConfigFields, LicenseDraftState } from './LicenseConfigFields';
import { LicenseStatusBadge } from '../../../components/common/ReadOnlyShopLicenseCard';

export type LicenseModalActionMode = 'edit' | 'extend' | 'renew' | 'change_expiry';

interface ManageShopLicenseModalProps {
  shop: ShopBranch;
  initialMode: LicenseModalActionMode;
  onClose: () => void;
  onApplyUpdate: (params: {
    mode: LicenseModalActionMode;
    draft: LicenseDraftState;
    extendDays?: number;
    extendPreset?: '30d' | '90d' | '6m' | '1y' | 'custom';
    reactivateIfSuspended?: boolean;
  }) => Promise<void> | void;
}

export const ManageShopLicenseModal: React.FC<ManageShopLicenseModalProps> = ({
  shop,
  initialMode,
  onClose,
  onApplyUpdate,
}) => {
  const [mode, setMode] = useState<LicenseModalActionMode>(initialMode);
  const info = resolveShopLicenseInfo(shop);
  const todayBahrain = getTrustedBahrainDate();

  const [draft, setDraft] = useState<LicenseDraftState>(() => ({
    licenseType:
      initialMode === 'change_expiry'
        ? 'custom_dates'
        : initialMode === 'renew' && info.licenseType === 'unlimited'
        ? '1_month'
        : info.licenseType,
    startDate:
      initialMode === 'renew'
        ? todayBahrain
        : info.startDate || todayBahrain,
    expiryDate: info.expiryDate || todayBahrain,
    customDays: info.totalDurationDays ? String(info.totalDurationDays) : '30',
    notes: shop.licenseNotes || '',
  }));

  const [extendPreset, setExtendPreset] = useState<'30d' | '90d' | '6m' | '1y' | 'custom'>('30d');
  const [extendDaysInput, setExtendDaysInput] = useState<string>('30');
  const [reactivateIfSuspended, setReactivateIfSuspended] = useState<boolean>(true);
  const [directExpiryDate, setDirectExpiryDate] = useState<string>(
    info.expiryDate || todayBahrain
  );
  const [directStartDate, setDirectStartDate] = useState<string>(
    info.startDate || todayBahrain
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setMode(initialMode);
    setError('');
  }, [initialMode, shop.id]);

  const parsedExtendDays = Math.max(1, parseInt(extendDaysInput, 10) || 1);
  const extendPatchPreview = buildExtendedLicensePatch({
    shop,
    addDays:
      extendPreset === '30d'
        ? 30
        : extendPreset === '90d'
        ? 90
        : extendPreset === 'custom'
        ? parsedExtendDays
        : undefined,
    addMonths: extendPreset === '6m' ? 6 : undefined,
    addYears: extendPreset === '1y' ? 1 : undefined,
    reactivateIfSuspended,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (mode === 'change_expiry') {
      if (!directExpiryDate) {
        setError('Please select a new Expiry Date.');
        return;
      }
      if (directStartDate && directExpiryDate < directStartDate) {
        setError('Expiry Date cannot be earlier than Start Date.');
        return;
      }
    }

    if ((mode === 'edit' || mode === 'renew') && draft.licenseType === 'custom_days') {
      const d = parseInt(draft.customDays, 10);
      if (!Number.isFinite(d) || d < 1) {
        setError('Please enter a valid number of days (minimum 1 day).');
        return;
      }
    }

    if ((mode === 'edit' || mode === 'renew') && draft.licenseType === 'custom_dates') {
      if (!draft.expiryDate) {
        setError('Please select an Expiry Date.');
        return;
      }
      if (draft.startDate && draft.expiryDate < draft.startDate) {
        setError('Expiry Date cannot be earlier than Start Date.');
        return;
      }
    }

    if (mode === 'extend' && extendPreset === 'custom') {
      const d = parseInt(extendDaysInput, 10);
      if (!Number.isFinite(d) || d < 1) {
        setError('Please enter a valid number of days to extend (minimum 1).');
        return;
      }
    }

    setSubmitting(true);
    try {
      const finalDraft: LicenseDraftState =
        mode === 'change_expiry'
          ? {
              ...draft,
              licenseType: 'custom_dates',
              startDate: directStartDate,
              expiryDate: directExpiryDate,
            }
          : draft;

      await onApplyUpdate({
        mode,
        draft: finalDraft,
        extendPreset,
        extendDays:
          extendPreset === '30d'
            ? 30
            : extendPreset === '90d'
            ? 90
            : extendPreset === 'custom'
            ? parsedExtendDays
            : undefined,
        reactivateIfSuspended,
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to update shop license.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm sm:text-base text-slate-900">
                Manage Shop License — {shop.name}
              </h3>
              <p className="text-[11px] text-slate-500">
                Current Status:{' '}
                <strong className="text-slate-700">
                  {LICENSE_STATUS_LABELS[info.status]}
                </strong>{' '}
                {info.expiryDate ? `(Expires ${formatLicenseDateDisplay(info.expiryDate)})` : '(Unlimited)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600 flex items-center justify-center cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Action Mode Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200 mb-4 text-[11px] font-bold">
          {[
            { id: 'edit' as const, label: 'Edit License', icon: Edit2 },
            { id: 'extend' as const, label: 'Extend', icon: PlusCircle },
            { id: 'renew' as const, label: 'Renew', icon: RefreshCw },
            { id: 'change_expiry' as const, label: 'Expiry Date', icon: Calendar },
          ].map((t) => {
            const Icon = t.icon;
            const active = mode === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setMode(t.id);
                  setError('');
                  if (t.id === 'renew') {
                    setDraft((prev) => ({
                      ...prev,
                      startDate: todayBahrain,
                      licenseType: prev.licenseType === 'unlimited' ? '1_month' : prev.licenseType,
                    }));
                  }
                }}
                className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg transition-all cursor-pointer ${
                  active
                    ? 'bg-white text-indigo-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3 h-3 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {error && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {(mode === 'edit' || mode === 'renew') && (
            <LicenseConfigFields
              title={
                mode === 'renew'
                  ? 'Renew License Plan (Restores Access Automatically)'
                  : 'Edit License Plan & Dates'
              }
              value={draft}
              onChange={setDraft}
            />
          )}

          {mode === 'extend' && (
            <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-200 space-y-3">
              <div className="flex items-center justify-between">
                <div className="font-bold text-emerald-950 flex items-center gap-1.5">
                  <PlusCircle className="w-4 h-4 text-emerald-600" />
                  <span>Extend Current License Duration</span>
                </div>
                <LicenseStatusBadge status={info.status} label={info.statusLabel} />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                {[
                  { id: '30d' as const, label: '+30 Days' },
                  { id: '90d' as const, label: '+90 Days' },
                  { id: '6m' as const, label: '+6 Months' },
                  { id: '1y' as const, label: '+1 Year' },
                  { id: 'custom' as const, label: 'Custom Days' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setExtendPreset(opt.id)}
                    className={`py-2 px-2 rounded-xl border font-bold text-[11px] transition-all cursor-pointer ${
                      extendPreset === opt.id
                        ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                        : 'bg-white border-emerald-200 text-emerald-900 hover:border-emerald-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {extendPreset === 'custom' && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1 text-[11px]">
                    Additional Days to Add *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={36500}
                    required
                    value={extendDaysInput}
                    onChange={(e) => setExtendDaysInput(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white font-mono font-bold focus:outline-hidden focus:border-emerald-600"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5 text-[11px]">
                <div className="bg-white rounded-lg border border-emerald-100 p-2.5">
                  <div className="text-[9px] font-bold uppercase text-slate-400">
                    Current Expiry
                  </div>
                  <div className="font-mono font-bold text-slate-700 mt-0.5">
                    {info.expiryDate ? formatLicenseDateDisplay(info.expiryDate) : 'Unlimited / None'}
                  </div>
                </div>
                <div className="bg-white rounded-lg border border-emerald-200 p-2.5">
                  <div className="text-[9px] font-bold uppercase text-emerald-600">
                    New Expiry Date
                  </div>
                  <div className="font-mono font-bold text-emerald-800 mt-0.5">
                    {formatLicenseDateDisplay(extendPatchPreview.licenseExpiryDate)}
                  </div>
                </div>
              </div>

              {info.isSuspended && (
                <label className="flex items-center gap-2 pt-1 cursor-pointer text-[11px] font-semibold text-emerald-900">
                  <input
                    type="checkbox"
                    checked={reactivateIfSuspended}
                    onChange={(e) => setReactivateIfSuspended(e.target.checked)}
                    className="w-4 h-4 rounded text-emerald-600"
                  />
                  <span>Also reactivate suspended shop access immediately</span>
                </label>
              )}
            </div>
          )}

          {mode === 'change_expiry' && (
            <div className="p-4 rounded-xl bg-amber-50/60 border border-amber-200 space-y-3">
              <div className="font-bold text-amber-950 flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-amber-600" />
                <span>Set Exact Start &amp; Expiry Dates</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1 text-[11px]">
                    Start Date (Bahrain)
                  </label>
                  <input
                    type="date"
                    value={directStartDate}
                    onChange={(e) => setDirectStartDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white font-mono focus:outline-hidden focus:border-amber-600"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1 text-[11px]">
                    New Expiry Date (Bahrain) *
                  </label>
                  <input
                    type="date"
                    required
                    value={directExpiryDate}
                    onChange={(e) => setDirectExpiryDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white font-mono font-bold focus:outline-hidden focus:border-amber-600"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1 text-[11px]">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={draft.notes}
                  onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                  placeholder="Reason for expiry date adjustment"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white text-xs"
                />
              </div>
            </div>
          )}

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex items-start gap-2 text-[11px] text-slate-600">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              Updating, expiring, suspending, or renewing a shop license never deletes or alters any invoices, inventory, customers, or financial records.
            </span>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold shadow-xs cursor-pointer flex items-center gap-1.5"
            >
              {submitting && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
              <span>
                {mode === 'extend'
                  ? 'Apply Extension'
                  : mode === 'renew'
                  ? 'Renew & Activate'
                  : mode === 'change_expiry'
                  ? 'Update Expiry Date'
                  : 'Save License'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
