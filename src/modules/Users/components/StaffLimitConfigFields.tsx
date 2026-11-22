import React from 'react';
import { Infinity as InfinityIcon, Users, ShieldCheck } from 'lucide-react';
import { StaffLimitType } from '../../../types';
import { calculateStaffLimitConfig } from '../../../utils/staffLimits';

export interface StaffLimitDraftState {
  limitType: StaffLimitType;
  customMax: string;
}

interface StaffLimitConfigFieldsProps {
  value: StaffLimitDraftState;
  onChange: (next: StaffLimitDraftState) => void;
  title?: string;
}

const STAFF_LIMIT_OPTIONS: Array<{ id: StaffLimitType; label: string; hint: string }> = [
  { id: '1', label: '1 Staff', hint: 'Single counter staff' },
  { id: '2', label: '2 Staff', hint: 'Small team limit' },
  { id: '5', label: '5 Staff', hint: 'Standard shop team' },
  { id: '10', label: '10 Staff', hint: 'Multi-counter store' },
  { id: 'unlimited', label: 'Unlimited', hint: 'No staff limit' },
  { id: 'custom', label: 'Custom Number', hint: 'Enter exact number' },
];

export const StaffLimitConfigFields: React.FC<StaffLimitConfigFieldsProps> = ({
  value,
  onChange,
  title = 'Staff Account Allowance (Super Admin Control)',
}) => {
  const parsedCustom = parseInt(value.customMax, 10);
  const preview = calculateStaffLimitConfig({
    limitType: value.limitType,
    customMax: Number.isFinite(parsedCustom) && parsedCustom >= 1 ? parsedCustom : 1,
  });

  const handleSelectOption = (limitType: StaffLimitType) => {
    const nextCustom =
      limitType === 'custom'
        ? String(Number.isFinite(parsedCustom) && parsedCustom >= 1 ? parsedCustom : 3)
        : limitType !== 'unlimited'
        ? limitType
        : value.customMax || '3';
    onChange({
      limitType,
      customMax: nextCustom,
    });
  };

  return (
    <div className="p-3.5 rounded-xl bg-sky-50/70 border border-sky-200 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-sky-950 font-bold text-xs">
          <Users className="w-4 h-4 text-sky-600 shrink-0" />
          <span>{title}</span>
        </div>
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-800 border border-sky-200">
          {preview.maxStaffLimit === null ? (
            <>
              <InfinityIcon className="w-3 h-3" />
              <span>Unlimited</span>
            </>
          ) : (
            <span>Max {preview.maxStaffLimit} Active Staff</span>
          )}
        </span>
      </div>

      {/* Preset Options Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {STAFF_LIMIT_OPTIONS.map((opt) => {
          const active = value.limitType === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleSelectOption(opt.id)}
              className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                active
                  ? 'bg-sky-600 border-sky-600 text-white shadow-xs'
                  : 'bg-white border-slate-200 text-slate-800 hover:border-sky-300'
              }`}
            >
              <div className="font-bold text-[11px] leading-tight flex items-center gap-1">
                {opt.id === 'unlimited' && <InfinityIcon className="w-3 h-3 shrink-0" />}
                <span>{opt.label}</span>
              </div>
              <div
                className={`text-[10px] mt-0.5 leading-tight ${
                  active ? 'text-sky-100' : 'text-slate-400'
                }`}
              >
                {opt.hint}
              </div>
            </button>
          );
        })}
      </div>

      {/* Custom Number Input */}
      {value.limitType === 'custom' && (
        <div>
          <label className="block font-semibold text-slate-700 mb-1 text-[11px]">
            Maximum Allowed Active Staff Accounts *
          </label>
          <input
            type="number"
            min={1}
            max={10000}
            required
            value={value.customMax}
            onChange={(e) =>
              onChange({
                limitType: 'custom',
                customMax: e.target.value,
              })
            }
            placeholder="Enter max active staff (min. 1)"
            className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white text-xs font-mono font-bold focus:outline-hidden focus:border-sky-600"
          />
        </div>
      )}

      {/* Allowance Policy Helper Note */}
      <div className="flex items-start gap-2 text-[11px] text-sky-900 bg-white/80 p-2.5 rounded-lg border border-sky-100 leading-snug">
        <ShieldCheck className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" />
        <span>
          Applies to <strong>active Staff accounts</strong> only. The Shop Admin / Owner account does{' '}
          <strong>not</strong> consume a staff slot, and disabled staff accounts automatically free their slot.
        </span>
      </div>
    </div>
  );
};
