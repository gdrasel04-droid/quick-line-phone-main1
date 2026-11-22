import { ShopBranch, StaffLimitType, UserStaff } from '../types';

export const STAFF_LIMIT_EXCEEDED_MESSAGE =
  'Staff account limit reached. Please contact Super Admin to increase your staff limit.';

export const SUPER_ADMIN_LOCKED_EMAILS = ['gdrasel04@gmail.com', 'vrsstar8767@gmail.com'];

export type ShopStaffLimitStatus = 'available' | 'full' | 'over_limit' | 'unlimited';

export interface ResolvedShopStaffLimitInfo {
  shopId: string;
  shopName: string;
  limitType: StaffLimitType;
  maxStaff: number | null; // null = Unlimited
  isUnlimited: boolean;
  activeStaffCount: number; // Active non-admin staff consuming allowance
  disabledStaffCount: number; // Inactive non-admin staff (do NOT consume slots)
  adminCount: number; // Shop Admin / Owner accounts (do NOT consume slots)
  inFlightCount: number;
  effectiveUsedCount: number;
  availableSlots: number | null; // null if unlimited
  isLimitReached: boolean;
  status: ShopStaffLimitStatus;
  statusLabel: string;
  limitDisplayLabel: string;
}

export function isSuperAdminIdentityEmail(email?: string | null): boolean {
  const clean = (email || '').trim().toLowerCase();
  return SUPER_ADMIN_LOCKED_EMAILS.includes(clean);
}

/**
 * Determines whether a user consumes a Shop's Staff Account Allowance slot.
 * Rules:
 * - Disabled staff (`active === false`) free up their slot.
 * - Super Admin NEVER consumes any shop's staff slot.
 * - Shop Admin / Owner (`role === 'admin'`) NEVER consumes the staff allowance.
 */
export function isStaffAllowanceConsumer(user?: Partial<UserStaff> | null): boolean {
  if (!user) return false;
  if (user.active === false) return false;
  const email = (user.email || '').trim().toLowerCase();
  if (isSuperAdminIdentityEmail(email)) return false;
  const role = String(user.role || '').trim().toLowerCase();
  if (role === 'super_admin' || role === 'admin' || role === 'administrator' || role === 'owner') {
    return false;
  }
  if (user.shopId === 'all') return false;
  return true;
}

export function calculateStaffLimitConfig(input: {
  limitType: StaffLimitType;
  customMax?: number | string | null;
}): {
  staffLimitType: StaffLimitType;
  maxStaffLimit: number | null;
} {
  const { limitType, customMax } = input;
  switch (limitType) {
    case '1':
      return { staffLimitType: '1', maxStaffLimit: 1 };
    case '2':
      return { staffLimitType: '2', maxStaffLimit: 2 };
    case '5':
      return { staffLimitType: '5', maxStaffLimit: 5 };
    case '10':
      return { staffLimitType: '10', maxStaffLimit: 10 };
    case 'custom': {
      const parsed =
        typeof customMax === 'number'
          ? Math.floor(customMax)
          : parseInt(String(customMax || '').trim(), 10);
      const validNum = Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
      return { staffLimitType: 'custom', maxStaffLimit: validNum };
    }
    case 'unlimited':
    default:
      return { staffLimitType: 'unlimited', maxStaffLimit: null };
  }
}

export function inferStaffLimitDraft(shop?: Partial<ShopBranch> | null): {
  limitType: StaffLimitType;
  customMax: string;
} {
  if (!shop || shop.staffLimitType === 'unlimited' || shop.maxStaffLimit == null) {
    if (shop?.staffLimitType && shop.staffLimitType !== 'unlimited' && typeof shop.maxStaffLimit === 'number') {
      return {
        limitType: shop.staffLimitType,
        customMax: String(shop.maxStaffLimit),
      };
    }
    return { limitType: 'unlimited', customMax: '3' };
  }
  const n = Math.floor(Number(shop.maxStaffLimit));
  if (!Number.isFinite(n) || n < 1) {
    return { limitType: 'unlimited', customMax: '3' };
  }
  if (shop.staffLimitType === '1' || (n === 1 && !shop.staffLimitType)) return { limitType: '1', customMax: '1' };
  if (shop.staffLimitType === '2' || (n === 2 && !shop.staffLimitType)) return { limitType: '2', customMax: '2' };
  if (shop.staffLimitType === '5' || (n === 5 && !shop.staffLimitType)) return { limitType: '5', customMax: '5' };
  if (shop.staffLimitType === '10' || (n === 10 && !shop.staffLimitType)) return { limitType: '10', customMax: '10' };
  return { limitType: 'custom', customMax: String(n) };
}

/**
 * Resolves live Staff Account Limit telemetry for a shop branch.
 * Legacy shops without explicit `maxStaffLimit` / `staffLimitType` default to Unlimited
 * so pre-existing shops are never unintentionally blocked.
 */
export function resolveShopStaffLimitInfo(
  shop: Partial<ShopBranch> | null | undefined,
  allUsers: UserStaff[],
  inFlightReserved = 0
): ResolvedShopStaffLimitInfo {
  const shopId = shop?.id || 'branch_1';
  const shopName = shop?.name || (shopId === 'branch_1' ? 'Main Branch' : shopId);

  const shopUsers = (allUsers || []).filter((u) => {
    if (!u) return false;
    const email = (u.email || '').trim().toLowerCase();
    if (isSuperAdminIdentityEmail(email) || u.role === 'super_admin' || u.shopId === 'all') {
      return false;
    }
    const uShopId = u.shopId || 'branch_1';
    return uShopId === shopId;
  });

  let activeStaffCount = 0;
  let disabledStaffCount = 0;
  let adminCount = 0;

  for (const u of shopUsers) {
    const role = String(u.role || '').trim().toLowerCase();
    if (role === 'admin' || role === 'administrator' || role === 'owner') {
      if (u.active !== false) adminCount += 1;
      continue;
    }
    if (u.active === false) {
      disabledStaffCount += 1;
    } else {
      activeStaffCount += 1;
    }
  }

  // Resolve configured max staff limit
  let maxStaff: number | null = null;
  let limitType: StaffLimitType = 'unlimited';

  if (shop?.staffLimitType === 'unlimited') {
    maxStaff = null;
    limitType = 'unlimited';
  } else if (typeof shop?.maxStaffLimit === 'number' && Number.isFinite(shop.maxStaffLimit) && shop.maxStaffLimit >= 1) {
    maxStaff = Math.floor(shop.maxStaffLimit);
    limitType =
      shop.staffLimitType ||
      (maxStaff === 1
        ? '1'
        : maxStaff === 2
        ? '2'
        : maxStaff === 5
        ? '5'
        : maxStaff === 10
        ? '10'
        : 'custom');
  } else if (shop?.staffLimitType) {
    const cfg = calculateStaffLimitConfig({
      limitType: shop.staffLimitType,
      customMax: shop?.maxStaffLimit,
    });
    maxStaff = cfg.maxStaffLimit;
    limitType = cfg.staffLimitType;
  }

  const isUnlimited = maxStaff === null;
  const safeInFlight = Math.max(0, Math.floor(inFlightReserved));
  const effectiveUsedCount = activeStaffCount + safeInFlight;
  const availableSlots = isUnlimited ? null : Math.max(0, maxStaff - effectiveUsedCount);
  const isLimitReached = !isUnlimited && effectiveUsedCount >= maxStaff;

  let status: ShopStaffLimitStatus = 'unlimited';
  let statusLabel = 'Unlimited';

  if (!isUnlimited) {
    if (activeStaffCount > maxStaff) {
      status = 'over_limit';
      statusLabel = `Over Limit (${activeStaffCount}/${maxStaff})`;
    } else if (effectiveUsedCount >= maxStaff) {
      status = 'full';
      statusLabel = 'Limit Reached';
    } else {
      status = 'available';
      statusLabel = `${availableSlots} Available`;
    }
  }

  const limitDisplayLabel = isUnlimited ? 'Unlimited' : `${maxStaff} Staff`;

  return {
    shopId,
    shopName,
    limitType,
    maxStaff,
    isUnlimited,
    activeStaffCount,
    disabledStaffCount,
    adminCount,
    inFlightCount: safeInFlight,
    effectiveUsedCount,
    availableSlots,
    isLimitReached,
    status,
    statusLabel,
    limitDisplayLabel,
  };
}
