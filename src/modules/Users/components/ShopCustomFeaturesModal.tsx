import React, { useMemo, useState } from 'react';
import {
  X,
  Sliders,
  Search,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Clock,
  Calendar,
  Eye,
  Lock,
  Unlock,
  Sparkles,
} from 'lucide-react';
import { ShopBranch, ShopFeatureOverrideMode } from '../../../types';
import { useStorage } from '../../../hooks/useStorage';
import { syncService } from '../../../services/syncService';
import { getFeaturesGroupedByCategory } from '../../../utils/featureRegistry';
import { countEnabledFeaturesInPlan, isOverrideEntryExpired } from '../../../utils/subscriptionPlans';

interface ShopCustomFeaturesModalProps {
  shop: ShopBranch;
  onClose: () => void;
  onNotify: (message: string, type: 'success' | 'error' | 'info') => void;
}

export const ShopCustomFeaturesModal: React.FC<ShopCustomFeaturesModalProps> = ({
  shop: initialShop,
  onClose,
  onNotify,
}) => {
  const { storage } = useStorage();
  const plans = storage.getSubscriptionPlans();
  const groupedCategories = useMemo(() => getFeaturesGroupedByCategory(), []);

  // Always read latest live shop record from storage so UI updates immediately
  const liveShop = storage.getAllShopsRaw().find((b) => b.id === initialShop.id) || initialShop;
  const summary = storage.getShopOverrideSummary(liveShop);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<
    'all' | 'overrides_only' | 'effective_enabled' | 'effective_disabled'
  >('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [viewEffectiveOnly, setViewEffectiveOnly] = useState(false);

  const handlePlanChange = async (nextPlanId: string) => {
    const updated = storage.assignShopSubscriptionPlan(liveShop.id, nextPlanId);
    if (updated) {
      await syncService.pushShopToCloud(updated);
      const plan = plans.find((p) => p.id === nextPlanId);
      onNotify(
        `Updated plan for "${liveShop.name || liveShop.id}" to ${plan?.name || nextPlanId}. Existing custom overrides preserved.`,
        'success'
      );
    }
  };

  const handleSetOverride = async (
    featureKey: string,
    mode: ShopFeatureOverrideMode | 'default',
    expiresAt?: string | null
  ) => {
    const updated = storage.setShopFeatureOverride(liveShop.id, featureKey, mode, {
      expiresAt: expiresAt ?? null,
    });
    if (updated) {
      await syncService.pushShopToCloud(updated);
    }
  };

  const handleResetAllOverrides = async () => {
    const updated = storage.resetAllShopFeatureOverrides(liveShop.id);
    if (updated) {
      await syncService.pushShopToCloud(updated);
      onNotify(
        `All custom overrides cleared for "${liveShop.name || liveShop.id}". Shop now uses ${summary.planName} defaults.`,
        'success'
      );
    }
  };

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return groupedCategories
      .filter((g) => selectedCategory === 'all' || g.category.id === selectedCategory)
      .map((g) => ({
        ...g,
        features: g.features.filter((f) => {
          const resolved = storage.resolveShopFeatureAccess(f.key, liveShop);
          const rawOverride = liveShop.featureOverrides?.[f.key];
          if (q) {
            const match =
              f.name.toLowerCase().includes(q) ||
              f.description.toLowerCase().includes(q) ||
              f.key.toLowerCase().includes(q) ||
              g.category.label.toLowerCase().includes(q);
            if (!match) return false;
          }
          if (filterMode === 'overrides_only' && !rawOverride) return false;
          if (filterMode === 'effective_enabled' && !resolved.allowed) return false;
          if (filterMode === 'effective_disabled' && resolved.allowed) return false;
          return true;
        }),
      }))
      .filter((g) => g.features.length > 0);
  }, [groupedCategories, selectedCategory, searchQuery, filterMode, liveShop, storage]);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-5xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <Sliders className="w-5 h-5 text-indigo-400" />
              <h3 className="text-base font-extrabold">
                Custom Features &amp; Overrides — {liveShop.name || liveShop.id}
              </h3>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                {liveShop.id}
              </span>
            </div>
            <p className="text-xs text-slate-300 mt-1">
              Override individual features on top of any plan (Silver, Gold, Platinum, or Custom). Overrides apply strictly to this shop only and never alter other shops or business data.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary & Plan Assignment Bar */}
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500">
                Base Subscription Plan (Preserves Overrides)
              </label>
              <select
                value={liveShop.subscriptionPlanId || ''}
                onChange={(e) => {
                  if (e.target.value) void handlePlanChange(e.target.value);
                }}
                className="mt-0.5 px-3 py-1.5 text-xs font-bold border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500 outline-none"
              >
                {!liveShop.subscriptionPlanId && (
                  <option value="">Legacy Default (Platinum Access)</option>
                )}
                {plans.map((pl) => (
                  <option key={pl.id} value={pl.id}>
                    {pl.name} ({countEnabledFeaturesInPlan(pl).actualPercentage}%)
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-bold text-slate-800">
                Effective: {summary.effectiveEnabledCount} / {summary.totalFeaturesCount}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 font-bold text-indigo-700">
                Active Overrides: {summary.activeOverridesCount}
              </span>
              {summary.expiredOverridesCount > 0 && (
                <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 font-bold text-amber-700">
                  Expired: {summary.expiredOverridesCount} (Reverted to Plan Default)
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setViewEffectiveOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg border transition-colors ${
                viewEffectiveOnly
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              {viewEffectiveOnly ? 'Back to Override Editor' : 'View Effective Access'}
            </button>

            {summary.totalOverridesCount > 0 && (
              <button
                type="button"
                onClick={handleResetAllOverrides}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset All Overrides
              </button>
            )}
          </div>
        </div>

        {/* Filter Controls */}
        <div className="px-5 py-3 bg-white border-b border-slate-200 flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search feature name, key (e.g. ctrl_v_png), or category..."
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
            />
          </div>

          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">All {groupedCategories.length} Categories</option>
            {groupedCategories.map(({ category }) => (
              <option key={category.id} value={category.id}>
                {category.label}
              </option>
            ))}
          </select>

          <select
            value={filterMode}
            onChange={(e) => setFilterMode(e.target.value as any)}
            className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">All Features</option>
            <option value="overrides_only">Custom Overrides Only</option>
            <option value="effective_enabled">Effective Enabled</option>
            <option value="effective_disabled">Effective Disabled</option>
          </select>
        </div>

        {/* Scrollable Feature Override List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-slate-50/50">
          {filteredGroups.length === 0 ? (
            <div className="text-center py-12 text-slate-500 text-xs">
              No features match your current search or filter criteria.
            </div>
          ) : (
            filteredGroups.map(({ category, features }) => (
              <div
                key={category.id}
                className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs"
              >
                <div className="px-4 py-2.5 bg-slate-100/80 border-b border-slate-200 flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-extrabold text-slate-800">{category.label}</h4>
                    <p className="text-[11px] text-slate-500">{category.description}</p>
                  </div>
                  <span className="text-[11px] font-bold text-slate-600">
                    {features.filter((f) => storage.resolveShopFeatureAccess(f.key, liveShop).allowed).length}/
                    {features.length} active
                  </span>
                </div>

                <div className="divide-y divide-slate-100">
                  {features.map((feat) => {
                    const resolved = storage.resolveShopFeatureAccess(feat.key, liveShop);
                    const rawOverride = liveShop.featureOverrides?.[feat.key];
                    const expired = isOverrideEntryExpired(rawOverride);
                    const currentControlMode: ShopFeatureOverrideMode | 'default' =
                      rawOverride && !expired ? rawOverride.mode : 'default';

                    return (
                      <div
                        key={feat.key}
                        className="px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/70"
                      >
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center flex-wrap gap-1.5">
                            {resolved.allowed ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            ) : (
                              <XCircle className="w-4 h-4 text-slate-400 shrink-0" />
                            )}
                            <span className="text-xs font-bold text-slate-900">{feat.name}</span>
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">
                              {feat.key}
                            </span>

                            {/* Source Indicator Badge */}
                            {resolved.source === 'custom_override' ? (
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                                  resolved.allowed
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-rose-50 text-rose-700 border-rose-200'
                                }`}
                              >
                                Custom Override ({resolved.allowed ? 'Enabled' : 'Disabled'})
                              </span>
                            ) : resolved.overrideState === 'expired_fallback' ? (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                                Override Expired → Plan Default ({resolved.allowed ? 'Enabled' : 'Disabled'})
                              </span>
                            ) : (
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                                Plan Default ({resolved.allowed ? 'Enabled' : 'Disabled'})
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5 ml-5.5">
                            {feat.description}
                          </p>
                        </div>

                        {viewEffectiveOnly ? (
                          <div className="flex items-center gap-2 shrink-0">
                            {resolved.allowed ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold">
                                <Unlock className="w-3.5 h-3.5" />
                                Allowed ({resolved.sourceLabel})
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 border border-slate-200 text-xs font-bold">
                                <Lock className="w-3.5 h-3.5" />
                                Restricted ({resolved.sourceLabel})
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">
                            {/* 3-way control: Use Plan Default / Individually Enable / Individually Disable */}
                            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                              <button
                                type="button"
                                onClick={() => void handleSetOverride(feat.key, 'default')}
                                className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-all ${
                                  currentControlMode === 'default'
                                    ? 'bg-white text-slate-900 shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                Use Plan Default
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleSetOverride(
                                    feat.key,
                                    'enabled',
                                    rawOverride?.expiresAt || null
                                  )
                                }
                                className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-all ${
                                  currentControlMode === 'enabled'
                                    ? 'bg-emerald-600 text-white shadow-xs'
                                    : 'text-slate-600 hover:text-emerald-700'
                                }`}
                              >
                                Enable
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleSetOverride(
                                    feat.key,
                                    'disabled',
                                    rawOverride?.expiresAt || null
                                  )
                                }
                                className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-all ${
                                  currentControlMode === 'disabled'
                                    ? 'bg-rose-600 text-white shadow-xs'
                                    : 'text-slate-600 hover:text-rose-700'
                                }`}
                              >
                                Disable
                              </button>
                            </div>

                            {/* Optional Expiry Date when an override is active */}
                            {currentControlMode !== 'default' && (
                              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
                                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                                <input
                                  type="date"
                                  value={rawOverride?.expiresAt || ''}
                                  onChange={(e) =>
                                    void handleSetOverride(
                                      feat.key,
                                      currentControlMode,
                                      e.target.value || null
                                    )
                                  }
                                  title="Optional override expiry date (reverts to plan default after Bahrain EOD)"
                                  className="text-[11px] font-medium bg-transparent outline-none text-slate-700 w-[112px]"
                                />
                                {rawOverride?.expiresAt ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleSetOverride(feat.key, currentControlMode, null)
                                    }
                                    className="text-[10px] font-bold text-indigo-600 hover:underline"
                                    title="Make override permanent"
                                  >
                                    Permanent
                                  </button>
                                ) : (
                                  <span className="text-[10px] text-slate-400 flex items-center gap-0.5">
                                    <Clock className="w-3 h-3" />
                                    Perm
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-white border-t border-slate-200 flex items-center justify-between">
          <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
            Permission priority: Individual Shop Override (if active) → Selected Plan → Safe Default.
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
