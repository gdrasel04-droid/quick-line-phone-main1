import React from 'react';
import {
  ShieldCheck,
  Calendar,
  Clock,
  Infinity as InfinityIcon,
  AlertTriangle,
  XCircle,
  PauseCircle,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import { ShopBranch, ShopLicenseStatus } from '../../types';
import {
  formatLicenseDateDisplay,
  resolveShopLicenseInfo,
} from '../../utils/shopLicense';

export function getLicenseStatusBadgeStyle(status: ShopLicenseStatus): {
  bg: string;
  text: string;
  border: string;
  dot: string;
} {
  switch (status) {
    case 'active':
      return {
        bg: 'bg-emerald-50',
        text: 'text-emerald-800',
        border: 'border-emerald-200',
        dot: 'bg-emerald-500',
      };
    case 'expiring_soon':
      return {
        bg: 'bg-amber-50',
        text: 'text-amber-800',
        border: 'border-amber-200',
        dot: 'bg-amber-500',
      };
    case 'expired':
      return {
        bg: 'bg-rose-50',
        text: 'text-rose-800',
        border: 'border-rose-200',
        dot: 'bg-rose-500',
      };
    case 'unlimited':
      return {
        bg: 'bg-purple-50',
        text: 'text-purple-800',
        border: 'border-purple-200',
        dot: 'bg-purple-500',
      };
    case 'suspended':
    default:
      return {
        bg: 'bg-slate-100',
        text: 'text-slate-700',
        border: 'border-slate-300',
        dot: 'bg-slate-500',
      };
  }
}

export const LicenseStatusBadge: React.FC<{ status: ShopLicenseStatus; label?: string }> = ({
  status,
  label,
}) => {
  const st = getLicenseStatusBadgeStyle(status);
  const textLabel =
    label ||
    (status === 'active'
      ? 'Active'
      : status === 'expiring_soon'
      ? 'Expiring Soon'
      : status === 'expired'
      ? 'Expired'
      : status === 'unlimited'
      ? 'Unlimited'
      : 'Suspended');

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide border ${st.bg} ${st.text} ${st.border}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
      <span>{textLabel}</span>
    </span>
  );
};

interface ReadOnlyShopLicenseCardProps {
  shop?: ShopBranch | null;
  compact?: boolean;
}

export const ReadOnlyShopLicenseCard: React.FC<ReadOnlyShopLicenseCardProps> = ({
  shop,
  compact = false,
}) => {
  const info = resolveShopLicenseInfo(shop);

  const StatusIcon =
    info.status === 'unlimited'
      ? InfinityIcon
      : info.status === 'expiring_soon'
      ? AlertTriangle
      : info.status === 'expired'
      ? XCircle
      : info.status === 'suspended'
      ? PauseCircle
      : CheckCircle2;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
      <div className="px-4 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center border border-purple-200 shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="font-bold text-xs sm:text-sm text-slate-900">
                Shop License Information
              </h4>
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500 bg-white border border-slate-200 px-2 py-0.5 rounded-full">
                <Lock className="w-2.5 h-2.5" />
                Read-Only
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Subscription terms for <strong className="text-slate-700">{info.shopName}</strong> (Managed by Super Admin)
            </p>
          </div>
        </div>

        <LicenseStatusBadge status={info.status} label={info.statusLabel} />
      </div>

      <div className={`p-4 grid grid-cols-2 ${compact ? 'sm:grid-cols-5' : 'sm:grid-cols-5'} gap-3 text-xs`}>
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Current License
          </div>
          <div className="font-bold text-slate-900 mt-1 flex items-center gap-1.5">
            <StatusIcon className="w-3.5 h-3.5 text-purple-600 shrink-0" />
            <span>{info.licenseTypeLabel}</span>
          </div>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Start Date
          </div>
          <div className="font-semibold text-slate-800 mt-1 flex items-center gap-1.5 font-mono text-[11px]">
            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>{info.startDate ? formatLicenseDateDisplay(info.startDate) : 'N/A'}</span>
          </div>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Expiry Date
          </div>
          <div className="font-semibold text-slate-800 mt-1 flex items-center gap-1.5 font-mono text-[11px]">
            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>{info.isUnlimited ? 'Unlimited' : formatLicenseDateDisplay(info.expiryDate)}</span>
          </div>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Remaining Days
          </div>
          <div
            className={`font-bold mt-1 flex items-center gap-1.5 ${
              info.status === 'expired'
                ? 'text-rose-700'
                : info.status === 'expiring_soon'
                ? 'text-amber-700'
                : info.status === 'unlimited'
                ? 'text-purple-700'
                : 'text-emerald-700'
            }`}
          >
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>{info.remainingDaysLabel}</span>
          </div>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            License Status
          </div>
          <div className="mt-1">
            <LicenseStatusBadge status={info.status} label={info.statusLabel} />
          </div>
        </div>
      </div>

      {info.isExpiringSoon && (
        <div className="mx-4 mb-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            This shop license is expiring soon (<strong>{formatLicenseDateDisplay(info.expiryDate)}</strong>). Please contact Super Admin for timely renewal.
          </span>
        </div>
      )}
    </div>
  );
};
