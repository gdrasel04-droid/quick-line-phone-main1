import { ShopBranch, ShopLicenseStatus, ShopLicenseType } from '../types';
import { getBahrainNowDate, parseBahrainTimestampMs } from './dateUtils';

export const EXPIRING_SOON_THRESHOLD_DAYS = 7;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MONOTONIC_CLOCK_STORAGE_KEY = 'quickline_trusted_clock_floor_ms_v1';

let serverClockOffsetMs = 0;
let hasServerClockSync = false;

export interface ResolvedShopLicenseInfo {
  shopId: string;
  shopName: string;
  licenseType: ShopLicenseType;
  licenseTypeLabel: string;
  startDate: string | null;
  expiryDate: string | null;
  totalDurationDays: number | null;
  totalDurationLabel: string;
  remainingDays: number | null;
  remainingDaysLabel: string;
  expiresAtMs: number | null;
  status: ShopLicenseStatus;
  statusLabel: string;
  isUnlimited: boolean;
  isLegacyDefault: boolean;
  isSuspended: boolean;
  isExpired: boolean;
  isExpiringSoon: boolean;
  isBlocked: boolean;
  blockReason: 'none' | 'expired' | 'suspended' | 'deactivated';
  notes?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface CalculatedLicenseConfig {
  licenseType: ShopLicenseType;
  licenseStartDate: string | null;
  licenseExpiryDate: string | null;
  licenseDurationDays: number | null;
  licenseExpiresAtMs: number | null;
  licenseStatusOverride: 'active' | 'suspended';
  previewStatus: ShopLicenseStatus;
  remainingDays: number | null;
}

export const LICENSE_TYPE_LABELS: Record<ShopLicenseType, string> = {
  '1_month': '1 Month',
  '6_months': '6 Months',
  '1_year': '1 Year',
  unlimited: 'Unlimited',
  custom_days: 'Custom Duration',
  custom_dates: 'Custom Dates',
};

export const LICENSE_STATUS_LABELS: Record<ShopLicenseStatus, string> = {
  active: 'Active',
  expiring_soon: 'Expiring Soon',
  expired: 'Expired',
  unlimited: 'Unlimited',
  suspended: 'Suspended',
};

/**
 * Updates the verified server clock offset using an authoritative HTTP/server UTC timestamp.
 * Protects against local OS clock rollback while keeping offline continuity.
 */
export function updateTrustedServerClock(serverDateMs: number): void {
  if (!Number.isFinite(serverDateMs) || serverDateMs <= 0) return;
  const localNow = Date.now();
  serverClockOffsetMs = serverDateMs - localNow;
  hasServerClockSync = true;
  persistMonotonicFloor(serverDateMs);
}

function persistMonotonicFloor(candidateMs: number): number {
  try {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
      return candidateMs;
    }
    const raw = localStorage.getItem(MONOTONIC_CLOCK_STORAGE_KEY);
    const prevFloor = raw ? Number(raw) : 0;
    const nextFloor = Math.max(
      Number.isFinite(prevFloor) ? prevFloor : 0,
      Number.isFinite(candidateMs) ? candidateMs : 0
    );
    if (nextFloor > prevFloor) {
      localStorage.setItem(MONOTONIC_CLOCK_STORAGE_KEY, String(nextFloor));
    }
    return nextFloor;
  } catch {
    return candidateMs;
  }
}

export function getTrustedNowMs(): number {
  const candidate = hasServerClockSync ? Date.now() + serverClockOffsetMs : Date.now();
  // Enforce monotonic non-decreasing lower bound unless server explicitly verified earlier time
  if (hasServerClockSync) {
    return candidate;
  }
  return persistMonotonicFloor(candidate);
}

export function getTrustedBahrainDate(nowMs: number = getTrustedNowMs()): string {
  return getBahrainNowDate(new Date(nowMs));
}

export function parseYmdParts(ymd?: string | null): { year: number; month: number; day: number } | null {
  if (!ymd || typeof ymd !== 'string') return null;
  const match = ymd.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function formatYmdParts(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function normalizeYmd(ymd?: string | null): string | null {
  const parts = parseYmdParts(ymd);
  if (!parts) return null;
  return formatYmdParts(parts.year, parts.month, parts.day);
}

export function ymdToUtcMidnightMs(ymd: string): number {
  const parts = parseYmdParts(ymd);
  if (!parts) return 0;
  return Date.UTC(parts.year, parts.month - 1, parts.day);
}

export function addDaysToYmd(ymd: string, days: number): string {
  const baseMs = ymdToUtcMidnightMs(ymd);
  if (!baseMs) return ymd;
  const target = new Date(baseMs + Math.trunc(days) * MS_PER_DAY);
  return formatYmdParts(target.getUTCFullYear(), target.getUTCMonth() + 1, target.getUTCDate());
}

export function addMonthsToYmd(ymd: string, months: number): string {
  const parts = parseYmdParts(ymd);
  if (!parts) return ymd;
  const totalMonths = parts.month - 1 + Math.trunc(months);
  const targetYear = parts.year + Math.floor(totalMonths / 12);
  const normalizedMonthIdx = ((totalMonths % 12) + 12) % 12;
  const maxDayInTargetMonth = new Date(Date.UTC(targetYear, normalizedMonthIdx + 1, 0)).getUTCDate();
  const targetDay = Math.min(parts.day, maxDayInTargetMonth);
  return formatYmdParts(targetYear, normalizedMonthIdx + 1, targetDay);
}

export function addYearsToYmd(ymd: string, years: number): string {
  return addMonthsToYmd(ymd, Math.trunc(years) * 12);
}

export function diffDaysYmd(fromYmd: string, toYmd: string): number {
  const fromMs = ymdToUtcMidnightMs(fromYmd);
  const toMs = ymdToUtcMidnightMs(toYmd);
  if (!fromMs || !toMs) return 0;
  return Math.round((toMs - fromMs) / MS_PER_DAY);
}

/**
 * Computes exact end-of-day timestamp in Asia/Bahrain (23:59:59.999 UTC+3)
 * for an expiry YYYY-MM-DD date.
 */
export function getBahrainEndOfDayMs(expiryYmd?: string | null): number | null {
  const norm = normalizeYmd(expiryYmd);
  if (!norm) return null;
  const secMs = parseBahrainTimestampMs(`${norm} 23:59:59`);
  return secMs > 0 ? secMs + 999 : null;
}

export function formatLicenseDateDisplay(ymd?: string | null): string {
  if (!ymd) return 'Unlimited';
  const parts = parseYmdParts(ymd);
  if (!parts) return String(ymd);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${String(parts.day).padStart(2, '0')} ${months[parts.month - 1]} ${parts.year}`;
}

export function formatDurationLabel(days?: number | null, isUnlimited?: boolean): string {
  if (isUnlimited || days === null || days === undefined) {
    return 'Unlimited';
  }
  const safeDays = Math.max(0, Math.round(days));
  return `${safeDays} ${safeDays === 1 ? 'Day' : 'Days'}`;
}

/**
 * Calculates full Shop License fields given plan selection and dates.
 */
export function calculateLicenseConfig(params: {
  licenseType: ShopLicenseType;
  startDate?: string | null;
  expiryDate?: string | null;
  customDays?: number | null;
  statusOverride?: 'active' | 'suspended';
  referenceNowMs?: number;
}): CalculatedLicenseConfig {
  const nowMs = params.referenceNowMs ?? getTrustedNowMs();
  const todayBahrain = getTrustedBahrainDate(nowMs);
  const startYmd = normalizeYmd(params.startDate) || todayBahrain;
  const statusOverride: 'active' | 'suspended' =
    params.statusOverride === 'suspended' ? 'suspended' : 'active';

  let expiryYmd: string | null = null;
  let durationDays: number | null = null;

  if (params.licenseType === 'unlimited') {
    expiryYmd = null;
    durationDays = null;
  } else if (params.licenseType === '1_month') {
    expiryYmd = addMonthsToYmd(startYmd, 1);
    durationDays = Math.max(1, diffDaysYmd(startYmd, expiryYmd));
  } else if (params.licenseType === '6_months') {
    expiryYmd = addMonthsToYmd(startYmd, 6);
    durationDays = Math.max(1, diffDaysYmd(startYmd, expiryYmd));
  } else if (params.licenseType === '1_year') {
    expiryYmd = addYearsToYmd(startYmd, 1);
    durationDays = Math.max(1, diffDaysYmd(startYmd, expiryYmd));
  } else if (params.licenseType === 'custom_days') {
    const rawDays = Number(params.customDays);
    const validDays = Number.isFinite(rawDays) && rawDays >= 1 ? Math.round(rawDays) : 30;
    expiryYmd = addDaysToYmd(startYmd, validDays);
    durationDays = validDays;
  } else {
    // custom_dates
    const normalizedExpiry = normalizeYmd(params.expiryDate);
    expiryYmd = normalizedExpiry || addMonthsToYmd(startYmd, 1);
    durationDays = Math.max(0, diffDaysYmd(startYmd, expiryYmd));
  }

  const expiresAtMs = expiryYmd ? getBahrainEndOfDayMs(expiryYmd) : null;
  const remainingDays = expiryYmd ? diffDaysYmd(todayBahrain, expiryYmd) : null;

  let previewStatus: ShopLicenseStatus = 'active';
  if (statusOverride === 'suspended') {
    previewStatus = 'suspended';
  } else if (params.licenseType === 'unlimited' || !expiryYmd || !expiresAtMs) {
    previewStatus = 'unlimited';
  } else if (nowMs > expiresAtMs || (remainingDays !== null && remainingDays < 0)) {
    previewStatus = 'expired';
  } else if (remainingDays !== null && remainingDays <= EXPIRING_SOON_THRESHOLD_DAYS) {
    previewStatus = 'expiring_soon';
  }

  return {
    licenseType: params.licenseType,
    licenseStartDate: startYmd,
    licenseExpiryDate: expiryYmd,
    licenseDurationDays: durationDays,
    licenseExpiresAtMs: expiresAtMs,
    licenseStatusOverride: statusOverride,
    previewStatus,
    remainingDays,
  };
}

/**
 * Resolves the authoritative license status for any shop branch.
 * Pre-existing shops without license metadata safely default to Legacy Unlimited so they are never unexpectedly locked out.
 */
export function resolveShopLicenseInfo(
  shop?: Partial<ShopBranch> | null,
  referenceNowMs?: number
): ResolvedShopLicenseInfo {
  const nowMs = referenceNowMs ?? getTrustedNowMs();
  const todayBahrain = getTrustedBahrainDate(nowMs);

  const shopId = shop?.id || 'branch_1';
  const shopName = shop?.name || 'Store Branch';

  const isLegacyDefault =
    !shop ||
    (!shop.licenseType && !shop.licenseExpiryDate && !shop.licenseExpiresAtMs);

  const licenseType: ShopLicenseType = shop?.licenseType
    ? shop.licenseType
    : shop?.licenseExpiryDate
    ? 'custom_dates'
    : 'unlimited';

  const isSuspendedOverride = shop?.licenseStatusOverride === 'suspended';
  const isShopDeactivated = shop?.active === false;
  const isUnlimited =
    !isSuspendedOverride &&
    !isShopDeactivated &&
    (licenseType === 'unlimited' || isLegacyDefault);

  const startDate =
    normalizeYmd(shop?.licenseStartDate) ||
    normalizeYmd(shop?.createdAt) ||
    null;

  const expiryDate =
    licenseType === 'unlimited' || isLegacyDefault
      ? null
      : normalizeYmd(shop?.licenseExpiryDate);

  const computedExpiresAtMs =
    licenseType === 'unlimited' || isLegacyDefault
      ? null
      : typeof shop?.licenseExpiresAtMs === 'number' && Number.isFinite(shop.licenseExpiresAtMs)
      ? shop.licenseExpiresAtMs
      : getBahrainEndOfDayMs(expiryDate);

  const totalDurationDays =
    licenseType === 'unlimited' || isLegacyDefault
      ? null
      : typeof shop?.licenseDurationDays === 'number' && Number.isFinite(shop.licenseDurationDays)
      ? shop.licenseDurationDays
      : startDate && expiryDate
      ? Math.max(0, diffDaysYmd(startDate, expiryDate))
      : null;

  const rawRemainingDays = expiryDate ? diffDaysYmd(todayBahrain, expiryDate) : null;
  const hasExpiredTime =
    computedExpiresAtMs !== null &&
    (nowMs > computedExpiresAtMs || (rawRemainingDays !== null && rawRemainingDays < 0));

  let status: ShopLicenseStatus;
  let blockReason: 'none' | 'expired' | 'suspended' | 'deactivated' = 'none';

  if (isSuspendedOverride) {
    status = 'suspended';
    blockReason = 'suspended';
  } else if (isShopDeactivated) {
    status = 'suspended';
    blockReason = 'deactivated';
  } else if (isUnlimited || !expiryDate || !computedExpiresAtMs) {
    status = 'unlimited';
    blockReason = 'none';
  } else if (hasExpiredTime) {
    status = 'expired';
    blockReason = 'expired';
  } else if (rawRemainingDays !== null && rawRemainingDays <= EXPIRING_SOON_THRESHOLD_DAYS) {
    status = 'expiring_soon';
    blockReason = 'none';
  } else {
    status = 'active';
    blockReason = 'none';
  }

  const remainingDays =
    status === 'unlimited'
      ? null
      : rawRemainingDays !== null
      ? Math.max(0, rawRemainingDays)
      : null;

  let remainingDaysLabel = 'Unlimited';
  if (status === 'suspended') {
    remainingDaysLabel = 'Suspended';
  } else if (status === 'expired') {
    const overdueDays = rawRemainingDays !== null ? Math.abs(rawRemainingDays) : 0;
    remainingDaysLabel = overdueDays > 0 ? `Expired (${overdueDays}d ago)` : 'Expired';
  } else if (status !== 'unlimited' && rawRemainingDays !== null) {
    remainingDaysLabel =
      rawRemainingDays === 0
        ? 'Expires Today'
        : `${rawRemainingDays} ${rawRemainingDays === 1 ? 'Day' : 'Days'}`;
  }

  return {
    shopId,
    shopName,
    licenseType,
    licenseTypeLabel: LICENSE_TYPE_LABELS[licenseType] || 'Unlimited',
    startDate,
    expiryDate,
    totalDurationDays,
    totalDurationLabel: formatDurationLabel(totalDurationDays, licenseType === 'unlimited' || isLegacyDefault),
    remainingDays,
    remainingDaysLabel,
    expiresAtMs: computedExpiresAtMs,
    status,
    statusLabel: LICENSE_STATUS_LABELS[status],
    isUnlimited: status === 'unlimited',
    isLegacyDefault,
    isSuspended: isSuspendedOverride || isShopDeactivated,
    isExpired: status === 'expired',
    isExpiringSoon: status === 'expiring_soon',
    isBlocked: blockReason !== 'none',
    blockReason,
    notes: shop?.licenseNotes,
    updatedAt: shop?.licenseUpdatedAt || shop?.updatedAt,
    updatedBy: shop?.licenseUpdatedBy,
  };
}

/**
 * Calculates updated license fields when extending an existing shop's license.
 * - If license has a future expiry date, extends from that expiry date.
 * - If license is expired or has no expiry date, extends from today's Bahrain date.
 */
export function buildExtendedLicensePatch(params: {
  shop: Partial<ShopBranch>;
  addDays?: number;
  addMonths?: number;
  addYears?: number;
  reactivateIfSuspended?: boolean;
  updatedBy?: string;
  notes?: string;
  referenceNowMs?: number;
}): Partial<ShopBranch> {
  const nowMs = params.referenceNowMs ?? getTrustedNowMs();
  const todayBahrain = getTrustedBahrainDate(nowMs);
  const currentStart =
    normalizeYmd(params.shop.licenseStartDate) ||
    normalizeYmd(params.shop.createdAt) ||
    todayBahrain;
  const currentExpiry = normalizeYmd(params.shop.licenseExpiryDate);

  // If currently valid and not yet expired, extend from existing expiry date; otherwise from today
  const baseDate =
    currentExpiry && diffDaysYmd(todayBahrain, currentExpiry) >= 0
      ? currentExpiry
      : todayBahrain;

  let nextExpiry = baseDate;
  if (params.addYears && params.addYears > 0) {
    nextExpiry = addYearsToYmd(baseDate, params.addYears);
  } else if (params.addMonths && params.addMonths > 0) {
    nextExpiry = addMonthsToYmd(baseDate, params.addMonths);
  } else {
    const daysToAdd = Math.max(1, Math.round(params.addDays || 30));
    nextExpiry = addDaysToYmd(baseDate, daysToAdd);
  }

  const totalDurationDays = Math.max(1, diffDaysYmd(currentStart, nextExpiry));
  const nextExpiresAtMs = getBahrainEndOfDayMs(nextExpiry);
  const nowIso = new Date(nowMs).toISOString();

  const shouldReactivate =
    params.reactivateIfSuspended !== false &&
    (params.shop.licenseStatusOverride === 'suspended' || params.shop.active === false);

  return {
    licenseType: params.shop.licenseType && params.shop.licenseType !== 'unlimited'
      ? params.shop.licenseType
      : 'custom_dates',
    licenseStartDate: currentStart,
    licenseExpiryDate: nextExpiry,
    licenseDurationDays: totalDurationDays,
    licenseExpiresAtMs: nextExpiresAtMs,
    licenseStatusOverride: shouldReactivate
      ? 'active'
      : params.shop.licenseStatusOverride || 'active',
    active: shouldReactivate ? true : params.shop.active !== false,
    licenseUpdatedAt: nowIso,
    licenseUpdatedBy: params.updatedBy || params.shop.licenseUpdatedBy || 'Super Admin',
    ...(params.notes !== undefined ? { licenseNotes: params.notes } : {}),
  };
}

/**
 * Calculates updated license fields when renewing or replacing a shop's license from a clean plan.
 */
export function buildRenewedLicensePatch(params: {
  licenseType: ShopLicenseType;
  startDate?: string | null;
  expiryDate?: string | null;
  customDays?: number | null;
  updatedBy?: string;
  notes?: string;
  referenceNowMs?: number;
}): Partial<ShopBranch> {
  const nowMs = params.referenceNowMs ?? getTrustedNowMs();
  const calc = calculateLicenseConfig({
    licenseType: params.licenseType,
    startDate: params.startDate,
    expiryDate: params.expiryDate,
    customDays: params.customDays,
    statusOverride: 'active',
    referenceNowMs: nowMs,
  });

  return {
    licenseType: calc.licenseType,
    licenseStartDate: calc.licenseStartDate,
    licenseExpiryDate: calc.licenseExpiryDate,
    licenseDurationDays: calc.licenseDurationDays,
    licenseExpiresAtMs: calc.licenseExpiresAtMs,
    licenseStatusOverride: 'active',
    active: true,
    licenseUpdatedAt: new Date(nowMs).toISOString(),
    licenseUpdatedBy: params.updatedBy || 'Super Admin',
    ...(params.notes !== undefined ? { licenseNotes: params.notes } : {}),
  };
}
