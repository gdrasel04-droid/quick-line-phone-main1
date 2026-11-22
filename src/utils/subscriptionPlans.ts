import {
  FeatureDefinition,
  ShopBranch,
  ShopFeatureOverrideEntry,
  SubscriptionPlan,
} from '../types';
import {
  getFeatureByKey,
  getFeatureForModuleId,
  getRegisteredFeatures,
} from './featureRegistry';
import { getBahrainEndOfDayMs, getTrustedNowMs, normalizeYmd } from './shopLicense';
import { ModuleId } from '../types';

export const SYSTEM_PLAN_IDS = ['silver', 'gold', 'platinum'] as const;
export type SystemPlanId = (typeof SYSTEM_PLAN_IDS)[number];

export function isSystemPlanId(planId?: string | null): planId is SystemPlanId {
  return planId === 'silver' || planId === 'gold' || planId === 'platinum';
}

export function normalizePlanPercentage(value: number | string | undefined | null): number {
  const num = typeof value === 'string' ? Number(value) : Number(value ?? 100);
  if (!Number.isFinite(num)) return 100;
  return Math.max(1, Math.min(100, Math.round(num)));
}

function buildFeatureMapForSystemPlan(tier: SystemPlanId): Record<string, boolean> {
  const features: Record<string, boolean> = {};
  for (const feat of getRegisteredFeatures()) {
    if (tier === 'platinum') {
      features[feat.key] = feat.defaultPlans?.platinum !== undefined ? feat.defaultPlans.platinum : true;
    } else if (tier === 'gold') {
      features[feat.key] =
        feat.defaultPlans?.gold !== undefined ? feat.defaultPlans.gold : feat.defaultEnabledFallback;
    } else {
      features[feat.key] =
        feat.defaultPlans?.silver !== undefined ? feat.defaultPlans.silver : feat.defaultEnabledFallback;
    }
  }
  return features;
}

export function buildDefaultSubscriptionPlans(): SubscriptionPlan[] {
  const silverFeatures = buildFeatureMapForSystemPlan('silver');
  const goldFeatures = buildFeatureMapForSystemPlan('gold');
  const platinumFeatures = buildFeatureMapForSystemPlan('platinum');

  return [
    {
      id: 'silver',
      name: 'SILVER',
      description:
        'Basic Business Plan covering regular daily POS, invoices, customers, suppliers, purchases, basic inventory, repairs, consignment, cash & bank, expenses, and standard WhatsApp & printing.',
      tierType: 'system',
      featureAccessPercentage: 55,
      features: silverFeatures,
      autoEnableNewFeatures: false,
      sortOrder: 1,
    },
    {
      id: 'gold',
      name: 'GOLD',
      description:
        'Advanced Business Plan (~75% access) adding Item History & Adjustments, Barcode tools, Field Sales, Profit Analysis, VAT & Audit Reports, Owner Handover, Advanced Accounting, and Ctrl+V WhatsApp PNG attachment.',
      tierType: 'system',
      featureAccessPercentage: 75,
      features: goldFeatures,
      autoEnableNewFeatures: false,
      sortOrder: 2,
    },
    {
      id: 'platinum',
      name: 'PLATINUM',
      description:
        'Complete Business Plan with 100% access to all current and future advanced modules, reports, commissions, JSON export/restore, and WhatsApp sharing tools.',
      tierType: 'system',
      featureAccessPercentage: 100,
      features: platinumFeatures,
      autoEnableNewFeatures: true,
      sortOrder: 3,
    },
  ];
}

/**
 * Ensures Silver, Gold, and Platinum system plans always exist alongside any custom plans,
 * preserving Super Admin edits while automatically syncing newly registered features safely.
 */
export function sanitizeSubscriptionPlansList(rawPlans?: SubscriptionPlan[] | null): SubscriptionPlan[] {
  const defaults = buildDefaultSubscriptionPlans();
  const byId = new Map<string, SubscriptionPlan>();
  const allFeatures = getRegisteredFeatures();

  for (const def of defaults) {
    byId.set(def.id, def);
  }

  if (Array.isArray(rawPlans)) {
    for (const incoming of rawPlans) {
      if (!incoming || !incoming.id) continue;
      const cleanId = String(incoming.id).trim();
      if (!cleanId) continue;
      const defaultSystem = defaults.find((d) => d.id === cleanId);
      const mergedFeatures: Record<string, boolean> = defaultSystem
        ? { ...defaultSystem.features, ...(incoming.features || {}) }
        : { ...(incoming.features || {}) };

      // Ensure Platinum includes any future registered features unless Super Admin explicitly set false
      if (cleanId === 'platinum' || incoming.autoEnableNewFeatures) {
        for (const feat of allFeatures) {
          if (mergedFeatures[feat.key] === undefined) {
            mergedFeatures[feat.key] = true;
          }
        }
      }

      byId.set(cleanId, {
        id: cleanId,
        name: String(incoming.name || defaultSystem?.name || cleanId).trim() || cleanId,
        description: String(incoming.description ?? defaultSystem?.description ?? ''),
        tierType: isSystemPlanId(cleanId) ? 'system' : 'custom',
        featureAccessPercentage: normalizePlanPercentage(
          incoming.featureAccessPercentage ?? defaultSystem?.featureAccessPercentage ?? 50
        ),
        features: mergedFeatures,
        autoEnableNewFeatures:
          incoming.autoEnableNewFeatures !== undefined
            ? Boolean(incoming.autoEnableNewFeatures)
            : Boolean(defaultSystem?.autoEnableNewFeatures),
        sortOrder: incoming.sortOrder ?? defaultSystem?.sortOrder ?? 10,
        createdAt: incoming.createdAt,
        updatedAt: incoming.updatedAt,
        updatedBy: incoming.updatedBy,
      });
    }
  }

  return Array.from(byId.values()).sort((a, b) => (a.sortOrder ?? 50) - (b.sortOrder ?? 50));
}

export function isOverrideEntryExpired(
  entry?: ShopFeatureOverrideEntry | null,
  referenceNowMs: number = getTrustedNowMs()
): boolean {
  if (!entry) return false;
  if (typeof entry.expiresAtMs === 'number' && Number.isFinite(entry.expiresAtMs) && entry.expiresAtMs > 0) {
    return referenceNowMs > entry.expiresAtMs;
  }
  if (entry.expiresAt) {
    const endMs = getBahrainEndOfDayMs(entry.expiresAt);
    if (endMs && referenceNowMs > endMs) {
      return true;
    }
  }
  return false;
}

export function buildOverrideEntry(params: {
  mode: 'enabled' | 'disabled';
  expiresAt?: string | null;
  updatedBy?: string;
  notes?: string;
}): ShopFeatureOverrideEntry {
  const normExpiry = params.expiresAt ? normalizeYmd(params.expiresAt) : null;
  const expiresAtMs = normExpiry ? getBahrainEndOfDayMs(normExpiry) : null;
  return {
    mode: params.mode,
    expiresAt: normExpiry,
    expiresAtMs,
    updatedAt: new Date().toISOString(),
    updatedBy: params.updatedBy || 'Super Admin',
    ...(params.notes !== undefined ? { notes: params.notes } : {}),
  };
}

export type FeaturePermissionSource =
  | 'custom_override'
  | 'plan_default'
  | 'legacy_default'
  | 'safe_fallback';

export interface ResolvedFeatureAccess {
  featureKey: string;
  allowed: boolean;
  source: FeaturePermissionSource;
  sourceLabel: string;
  overrideState: 'enabled' | 'disabled' | 'expired_fallback' | 'none';
  overrideExpiresAt: string | null;
  planId: string;
  planName: string;
  isLegacyUnassignedPlan: boolean;
}

/**
 * Exact Feature Permission Priority Engine:
 * 1. If an individual shop override is explicitly enabled (and not expired), allow the feature.
 * 2. If an individual shop override is explicitly disabled (and not expired), deny the feature.
 * 3. If no active override exists (or override expired), use the selected plan's feature permission.
 * 4. If no plan permission exists, use the safe configured default (or Platinum auto-enable / legacy compatibility).
 */
export function resolveEffectiveFeatureAccess(params: {
  shop?: ShopBranch | null;
  featureKey: string;
  plans?: SubscriptionPlan[] | null;
  referenceNowMs?: number;
}): ResolvedFeatureAccess {
  const { shop, featureKey, plans: rawPlans, referenceNowMs = getTrustedNowMs() } = params;
  const plans = sanitizeSubscriptionPlansList(rawPlans);
  const featureDef: FeatureDefinition | undefined = getFeatureByKey(featureKey);

  // Backward compatibility: pre-existing shops without an assigned subscriptionPlanId
  // preserve full access so Part 2 never unexpectedly breaks existing operations.
  const isLegacyUnassigned = !shop?.subscriptionPlanId;
  const resolvedPlanId = shop?.subscriptionPlanId || 'platinum';
  const matchedPlan =
    plans.find((p) => p.id === resolvedPlanId) ||
    plans.find((p) => p.id === 'platinum') ||
    plans[0];

  const planName = isLegacyUnassigned
    ? `${matchedPlan?.name || 'PLATINUM'} (Legacy Default)`
    : matchedPlan?.name || resolvedPlanId;

  // Step 1 & 2: Individual shop custom feature override (respecting optional expiry)
  const rawOverride = shop?.featureOverrides?.[featureKey];
  let overrideExpired = false;
  if (rawOverride) {
    if (isOverrideEntryExpired(rawOverride, referenceNowMs)) {
      overrideExpired = true;
    } else {
      const allowed = rawOverride.mode === 'enabled';
      return {
        featureKey,
        allowed,
        source: 'custom_override',
        sourceLabel: 'Custom Override',
        overrideState: rawOverride.mode,
        overrideExpiresAt: rawOverride.expiresAt || null,
        planId: matchedPlan?.id || resolvedPlanId,
        planName,
        isLegacyUnassignedPlan: isLegacyUnassigned,
      };
    }
  }

  // Step 3: Plan feature permission
  if (matchedPlan && Object.prototype.hasOwnProperty.call(matchedPlan.features, featureKey)) {
    const allowed = Boolean(matchedPlan.features[featureKey]);
    return {
      featureKey,
      allowed,
      source: isLegacyUnassigned ? 'legacy_default' : 'plan_default',
      sourceLabel: 'Plan Default',
      overrideState: overrideExpired ? 'expired_fallback' : 'none',
      overrideExpiresAt: overrideExpired ? rawOverride?.expiresAt || null : null,
      planId: matchedPlan.id,
      planName,
      isLegacyUnassignedPlan: isLegacyUnassigned,
    };
  }

  if (matchedPlan?.autoEnableNewFeatures) {
    return {
      featureKey,
      allowed: true,
      source: isLegacyUnassigned ? 'legacy_default' : 'plan_default',
      sourceLabel: 'Plan Default',
      overrideState: overrideExpired ? 'expired_fallback' : 'none',
      overrideExpiresAt: overrideExpired ? rawOverride?.expiresAt || null : null,
      planId: matchedPlan.id,
      planName,
      isLegacyUnassignedPlan: isLegacyUnassigned,
    };
  }

  // Step 4: Safe configured default
  const fallbackAllowed = featureDef ? Boolean(featureDef.defaultEnabledFallback) : false;
  return {
    featureKey,
    allowed: fallbackAllowed,
    source: 'safe_fallback',
    sourceLabel: 'Plan Default',
    overrideState: overrideExpired ? 'expired_fallback' : 'none',
    overrideExpiresAt: overrideExpired ? rawOverride?.expiresAt || null : null,
    planId: matchedPlan?.id || resolvedPlanId,
    planName,
    isLegacyUnassignedPlan: isLegacyUnassigned,
  };
}

export function resolveEffectiveModuleAccess(params: {
  shop?: ShopBranch | null;
  moduleId: ModuleId;
  plans?: SubscriptionPlan[] | null;
  referenceNowMs?: number;
}): ResolvedFeatureAccess {
  const feat = getFeatureForModuleId(params.moduleId);
  if (!feat) {
    return {
      featureKey: `module.${params.moduleId}`,
      allowed: true,
      source: 'safe_fallback',
      sourceLabel: 'Plan Default',
      overrideState: 'none',
      overrideExpiresAt: null,
      planId: params.shop?.subscriptionPlanId || 'platinum',
      planName: params.shop?.subscriptionPlanId || 'PLATINUM',
      isLegacyUnassignedPlan: !params.shop?.subscriptionPlanId,
    };
  }
  return resolveEffectiveFeatureAccess({
    shop: params.shop,
    featureKey: feat.key,
    plans: params.plans,
    referenceNowMs: params.referenceNowMs,
  });
}

export interface ShopOverrideSummary {
  planId: string;
  planName: string;
  isLegacyUnassigned: boolean;
  totalOverridesCount: number;
  activeOverridesCount: number;
  enabledOverridesCount: number;
  disabledOverridesCount: number;
  expiredOverridesCount: number;
  effectiveEnabledCount: number;
  totalFeaturesCount: number;
}

export function getShopOverrideSummary(
  shop?: ShopBranch | null,
  plans?: SubscriptionPlan[] | null,
  referenceNowMs: number = getTrustedNowMs()
): ShopOverrideSummary {
  const sanitizedPlans = sanitizeSubscriptionPlansList(plans);
  const allFeatures = getRegisteredFeatures();
  const isLegacyUnassigned = !shop?.subscriptionPlanId;
  const planId = shop?.subscriptionPlanId || 'platinum';
  const matchedPlan =
    sanitizedPlans.find((p) => p.id === planId) ||
    sanitizedPlans.find((p) => p.id === 'platinum') ||
    sanitizedPlans[0];

  const overrides = shop?.featureOverrides || {};
  let totalOverridesCount = 0;
  let activeOverridesCount = 0;
  let enabledOverridesCount = 0;
  let disabledOverridesCount = 0;
  let expiredOverridesCount = 0;

  for (const [, entry] of Object.entries(overrides)) {
    if (!entry) continue;
    totalOverridesCount++;
    if (isOverrideEntryExpired(entry, referenceNowMs)) {
      expiredOverridesCount++;
    } else {
      activeOverridesCount++;
      if (entry.mode === 'enabled') enabledOverridesCount++;
      else if (entry.mode === 'disabled') disabledOverridesCount++;
    }
  }

  let effectiveEnabledCount = 0;
  for (const feat of allFeatures) {
    const res = resolveEffectiveFeatureAccess({
      shop,
      featureKey: feat.key,
      plans: sanitizedPlans,
      referenceNowMs,
    });
    if (res.allowed) effectiveEnabledCount++;
  }

  return {
    planId: matchedPlan?.id || planId,
    planName: isLegacyUnassigned
      ? `${matchedPlan?.name || 'PLATINUM'} (Legacy)`
      : matchedPlan?.name || planId,
    isLegacyUnassigned,
    totalOverridesCount,
    activeOverridesCount,
    enabledOverridesCount,
    disabledOverridesCount,
    expiredOverridesCount,
    effectiveEnabledCount,
    totalFeaturesCount: allFeatures.length,
  };
}

export function countEnabledFeaturesInPlan(plan: SubscriptionPlan): {
  enabledCount: number;
  totalCount: number;
  actualPercentage: number;
} {
  const all = getRegisteredFeatures();
  let enabledCount = 0;
  for (const feat of all) {
    if (Object.prototype.hasOwnProperty.call(plan.features, feat.key)) {
      if (plan.features[feat.key]) enabledCount++;
    } else if (plan.autoEnableNewFeatures) {
      enabledCount++;
    } else if (feat.defaultEnabledFallback) {
      enabledCount++;
    }
  }
  const totalCount = all.length;
  const actualPercentage = totalCount > 0 ? Math.round((enabledCount / totalCount) * 100) : 0;
  return { enabledCount, totalCount, actualPercentage };
}
