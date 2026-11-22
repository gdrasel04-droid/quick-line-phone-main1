import React from 'react';
import { Calendar, Clock, Infinity as InfinityIcon, ShieldCheck } from 'lucide-react';
import { ShopLicenseType } from '../../../types';
import {
  calculateLicenseConfig,
  formatDurationLabel,
  formatLicenseDateDisplay,
  LICENSE_STATUS_LABELS,
} from '../../../utils/shopLicense';
import { LicenseStatusBadge } from '../../../components/common/ReadOnlyShopLicenseCard';

export interface LicenseDraftState {
  licenseType: ShopLicenseType;
  startDate: string;
  expiryDate: string;
  customDays: string;
  notes: string;
}

interface LicenseConfigFieldsProps {
  value: LicenseDraftState;
  onChange: (next: LicenseDraftState) => void;
  title?: string;
}

const LICENSE_PLAN_OPTIONS: Array<{ id: ShopLicenseType; label: string; hint: string }> = [
  { id: '1_month', label: '1 Month', hint: 'Monthly billing cycle' },
  { id: '6_months', label: '6 Months', hint: 'Half-year plan' },
  { id: '1_year', label: '1 Year', hint: 'Annual plan' },
  { id: 'unlimited', label: 'Unlimited', hint: 'Never expires' },
  { id: 'custom_days', label: 'Custom Duration', hint: 'Any number of days' },
  { id: 'custom_dates', label: 'Custom Dates', hint: 'Start & Expiry date' },
];

export const LicenseConfigFields: React.FC<LicenseConfigFieldsProps> = ({
  value,
  onChange,
  title = 'License Configuration',
}) => {
  const customDaysNum = parseInt(value.customDays, 10);
  const preview = calculateLicenseConfig({
    licenseType: value.licenseType,
    startDate: value.startDate,
    expiryDate: value.expiryDate,
    customDays: Number.isFinite(customDaysNum) && customDaysNum >= 1 ? customDaysNum : 30,
  });

  const handlePlanChange = (plan: ShopLicenseType) => {
    const nextCalc = calculateLicenseConfig({
      licenseType: plan,
      startDate: value.startDate,
      expiryDate: value.expiryDate,
      customDays: Number.isFinite(customDaysNum) && customDaysNum >= 1 ? customDaysNum : 30,
    });
    onChange({
      ...value,
      licenseType: plan,
      startDate: nextCalc.licenseStartDate || value.startDate,
      expiryDate: nextCalc.licenseExpiryDate || '',
      customDays:
        plan === 'custom_days'
          ? String(Number.isFinite(customDaysNum) && customDaysNum >= 1 ? customDaysNum : 30)
          : value.customDays,
    });
  };

  return (
    <div className="p-3.5 rounded-xl bg-indigo-50/60 border border-indigo-200 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-indigo-950 font-bold text-xs">
          <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
          <span>{title}</span>
        </div>
        <LicenseStatusBadge
          status={preview.previewStatus}
          label={LICENSE_STATUS_LABELS[preview.previewStatus]}
        />
      </div>

      {/* Plan Option Buttons */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {LICENSE_PLAN_OPTIONS.map((opt) => {
          const active = value.licenseType === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => handlePlanChange(opt.id)}
              className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                active
                  ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                  : 'bg-white border-slate-200 text-slate-800 hover:border-indigo-300'
              }`}
            >
              <div className="font-bold text-[11px] leading-tight flex items-center gap-1">
                {opt.id === 'unlimited' && <InfinityIcon className="w-3 h-3 shrink-0" />}
                <span>{opt.label}</span>
              </div>
              <div
                className={`text-[10px] mt-0.5 leading-tight ${
                  active ? 'text-indigo-100' : 'text-slate-400'
                }`}
              >
                {opt.hint}
              </div>
            </button>
          );
        })}
      </div>

      {/* Date & Duration Inputs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label className="block font-semibold text-slate-700 mb-1 text-[11px]">
            License Start Date (Bahrain)
          </label>
          <input
            type="date"
            value={value.startDate}
            onChange={(e) => {
              const nextStart = e.target.value;
              const nextCalc = calculateLicenseConfig({
                licenseType: value.licenseType,
                startDate: nextStart,
                expiryDate: value.expiryDate,
                customDays:
                  Number.isFinite(customDaysNum) && customDaysNum >= 1 ? customDaysNum : 30,
              });
              onChange({
                ...value,
                startDate: nextStart,
                expiryDate:
                  value.licenseType === 'custom_dates'
                    ? value.expiryDate
                    : nextCalc.licenseExpiryDate || '',
              });
            }}
            className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white text-xs font-mono focus:outline-hidden focus:border-indigo-600"
          />
        </div>

        {value.licenseType === 'custom_days' ? (
          <div>
            <label className="block font-semibold text-slate-700 mb-1 text-[11px]">
              Duration (Number of Days) *
            </label>
            <input
              type="number"
              min={1}
              max={36500}
              required
              value={value.customDays}
              onChange={(e) => {
                const raw = e.target.value;
                const parsed = parseInt(raw, 10);
                const nextCalc = calculateLicenseConfig({
                  licenseType: 'custom_days',
                  startDate: value.startDate,
                  customDays: Number.isFinite(parsed) && parsed >= 1 ? parsed : 1,
                });
                onChange({
                  ...value,
                  customDays: raw,
                  expiryDate: nextCalc.licenseExpiryDate || '',
                });
              }}
              placeholder="e.g. 45"
              className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white text-xs font-mono font-bold focus:outline-hidden focus:border-indigo-600"
            />
          </div>
        ) : value.licenseType === 'custom_dates' ? (
          <div>
            <label className="block font-semibold text-slate-700 mb-1 text-[11px]">
              License Expiry Date (Bahrain) *
            </label>
            <input
              type="date"
              required
              value={value.expiryDate}
              onChange={(e) =>
                onChange({
                  ...value,
                  expiryDate: e.target.value,
                })
              }
              className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white text-xs font-mono font-bold focus:outline-hidden focus:border-indigo-600"
            />
          </div>
        ) : (
          <div>
            <label className="block font-semibold text-slate-700 mb-1 text-[11px]">
              Calculated Expiry Date
            </label>
            <div className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-100 text-xs font-mono font-bold text-slate-800 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>
                {value.licenseType === 'unlimited'
                  ? 'Unlimited (No Expiry)'
                  : formatLicenseDateDisplay(preview.licenseExpiryDate)}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Auto-Calculated Live Summary */}
      <div className="grid grid-cols-3 gap-2 pt-1 text-[11px]">
        <div className="bg-white rounded-lg border border-indigo-100 p-2">
          <div className="text-[9px] font-bold uppercase text-slate-400">Expiry</div>
          <div className="font-bold text-slate-800 font-mono truncate">
            {value.licenseType === 'unlimited'
              ? 'Unlimited'
              : formatLicenseDateDisplay(preview.licenseExpiryDate)}
          </div>
        </div>
        <div className="bg-white rounded-lg border border-indigo-100 p-2">
          <div className="text-[9px] font-bold uppercase text-slate-400">Total Duration</div>
          <div className="font-bold text-slate-800">
            {formatDurationLabel(preview.licenseDurationDays, value.licenseType === 'unlimited')}
          </div>
        </div>
        <div className="bg-white rounded-lg border border-indigo-100 p-2">
          <div className="text-[9px] font-bold uppercase text-slate-400 flex items-center gap-1">
            <Clock className="w-2.5 h-2.5" />
            <span>Remaining</span>
          </div>
          <div className="font-bold text-indigo-700">
            {value.licenseType === 'unlimited'
              ? 'Unlimited'
              : preview.remainingDays !== null
              ? preview.remainingDays < 0
                ? 'Expired'
                : `${preview.remainingDays} ${preview.remainingDays === 1 ? 'Day' : 'Days'}`
              : 'N/A'}
          </div>
        </div>
      </div>

      <div>
        <label className="block font-semibold text-slate-700 mb-1 text-[11px]">
          License Notes (Optional)
        </label>
        <input
          type="text"
          value={value.notes}
          onChange={(e) => onChange({ ...value, notes: e.target.value })}
          placeholder="Optional agreement reference or renewal note"
          maxLength={400}
          className="w-full px-3 py-1.5 border border-slate-300 rounded-xl bg-white text-xs focus:outline-hidden focus:border-indigo-600"
        />
      </div>
    </div>
  );
};
