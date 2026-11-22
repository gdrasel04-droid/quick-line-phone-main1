import React, { useState } from 'react';
import { Users, AlertTriangle, CheckCircle2, Infinity as InfinityIcon } from 'lucide-react';
import { ShopBranch, StaffLimitType, UserStaff } from '../../../types';
import {
  calculateStaffLimitConfig,
  inferStaffLimitDraft,
  resolveShopStaffLimitInfo,
} from '../../../utils/staffLimits';
import { StaffLimitConfigFields, StaffLimitDraftState } from './StaffLimitConfigFields';

interface EditStaffLimitModalProps {
  shop: ShopBranch;
  allUsers: UserStaff[];
  onClose: () => void;
  onSave: (config: { limitType: StaffLimitType; customMax?: number | string | null }) => void;
}

export const EditStaffLimitModal: React.FC<EditStaffLimitModalProps> = ({
  shop,
  allUsers,
  onClose,
  onSave,
}) => {
  const [draft, setDraft] = useState<StaffLimitDraftState>(() => inferStaffLimitDraft(shop));
  const [error, setError] = useState('');

  const currentInfo = resolveShopStaffLimitInfo(shop, allUsers);
  const parsedCustom = parseInt(draft.customMax, 10);
  const nextCalc = calculateStaffLimitConfig({
    limitType: draft.limitType,
    customMax: Number.isFinite(parsedCustom) && parsedCustom >= 1 ? parsedCustom : 1,
  });

  const willBeOverLimit =
    nextCalc.maxStaffLimit !== null && currentInfo.activeStaffCount > nextCalc.maxStaffLimit;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (draft.limitType === 'custom') {
      const n = parseInt(draft.customMax, 10);
      if (!Number.isFinite(n) || n < 1) {
        setError('Please enter a valid custom staff limit (minimum 1).');
        return;
      }
    }
    setError('');
    onSave({
      limitType: draft.limitType,
      customMax: draft.limitType === 'custom' ? parseInt(draft.customMax, 10) : undefined,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-base text-slate-900">Edit Staff Account Limit</h3>
              <p className="text-[11px] text-slate-500">
                {shop.name} <span className="font-mono text-slate-400">({shop.id})</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 cursor-pointer text-sm font-bold px-2 py-1"
          >
            ✕
          </button>
        </div>

        {/* Live Telemetry Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4 text-xs">
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-[10px] font-bold uppercase text-slate-400">Active Staff</div>
            <div className="text-base font-black text-slate-900 mt-0.5">
              {currentInfo.activeStaffCount}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-[10px] font-bold uppercase text-slate-400">Disabled Staff</div>
            <div className="text-base font-black text-slate-600 mt-0.5">
              {currentInfo.disabledStaffCount}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-purple-50/60 border border-purple-200">
            <div className="text-[10px] font-bold uppercase text-purple-600">Shop Admins</div>
            <div className="text-base font-black text-purple-900 mt-0.5">
              {currentInfo.adminCount}{' '}
              <span className="text-[10px] font-semibold text-purple-600">(Excl.)</span>
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-sky-50/70 border border-sky-200">
            <div className="text-[10px] font-bold uppercase text-sky-700">Available</div>
            <div className="text-base font-black text-sky-900 mt-0.5 flex items-center gap-1">
              {currentInfo.isUnlimited ? (
                <>
                  <InfinityIcon className="w-4 h-4" />
                  <span className="text-xs">Unlim.</span>
                </>
              ) : (
                currentInfo.availableSlots
              )}
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {error && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
              {error}
            </div>
          )}

          <StaffLimitConfigFields value={draft} onChange={setDraft} />

          {willBeOverLimit && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2 text-[11px] leading-snug">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <strong>Over-Limit Notice:</strong> This shop currently has{' '}
                <strong>{currentInfo.activeStaffCount}</strong> active staff accounts, which exceeds the
                new limit of <strong>{nextCalc.maxStaffLimit}</strong>. Existing staff accounts will
                remain accessible, while new additions or reactivations will be blocked until active
                staff count is below the limit.
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold shadow-xs cursor-pointer flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Save Staff Limit</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
