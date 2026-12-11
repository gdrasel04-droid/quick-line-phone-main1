import React, { useMemo, useState } from 'react';
import {
  Crown,
  Sparkles,
  Award,
  Layers,
  Plus,
  Save,
  Trash2,
  CheckSquare,
  Square,
  Search,
  Sliders,
  Building2,
  CheckCircle2,
  AlertCircle,
  Lock,
  Unlock,
} from 'lucide-react';
import { ShopBranch, SubscriptionPlan } from '../../../types';
import { useStorage } from '../../../hooks/useStorage';
import { syncService } from '../../../services/syncService';
import {
  getFeaturesGroupedByCategory,
  getRegisteredFeatures,
} from '../../../utils/featureRegistry';
import {
  SYSTEM_PLAN_IDS,
  buildDefaultSubscriptionPlans,
  countEnabledFeaturesInPlan,
  isSystemPlanId,
  normalizePlanPercentage,
} from '../../../utils/subscriptionPlans';

interface SubscriptionPlansManagerProps {
  onOpenShopOverrides: (shop: ShopBranch) => void;
  onNotify: (message: string, type: 'success' | 'error' | 'info') => void;
}

export const SubscriptionPlansManager: React.FC<SubscriptionPlansManagerProps> = ({
  onOpenShopOverrides,
  onNotify,
}) => {
  const { storage } = useStorage();
  const plans = storage.getSubscriptionPlans();
  const shops = storage.getAllShopsRaw();
  const groupedCategories = useMemo(() => getFeaturesGroupedByCategory(), []);
  const allFeatures = useMemo(() => getRegisteredFeatures(), []);

  const [selectedPlanId, setSelectedPlanId] = useState<string>(plans[0]?.id || 'silver');
  const [searchQuery, setSearchQuery] = useState('');
  const [creatingCustom, setCreatingCustom] = useState(false);

  // Draft state for editing or creating a plan
  const activePlan = useMemo(
    () => plans.find((p) => p.id === selectedPlanId) || plans[0],
    [plans, selectedPlanId]
  );

  const [draftName, setDraftName] = useState<string>(activePlan?.name || 'SILVER');
  const [draftDescription, setDraftDescription] = useState<string>(activePlan?.description || '');
  const [draftPercentage, setDraftPercentage] = useState<number>(
    activePlan?.featureAccessPercentage ?? 55
  );
  const [draftFeatures, setDraftFeatures] = useState<Record<string, boolean>>(
    () => ({ ...(activePlan?.features || {}) })
  );
  const [draftAutoEnableNew, setDraftAutoEnableNew] = useState<boolean>(
    Boolean(activePlan?.autoEnableNewFeatures)
  );
  const [savingPlan, setSavingPlan] = useState(false);
  const [confirmDeletePlan, setConfirmDeletePlan] = useState<SubscriptionPlan | null>(null);

  const loadPlanIntoDraft = (plan: SubscriptionPlan) => {
    setCreatingCustom(false);
    setSelectedPlanId(plan.id);
    setDraftName(plan.name);
    setDraftDescription(plan.description || '');
    setDraftPercentage(normalizePlanPercentage(plan.featureAccessPercentage));
    const map: Record<string, boolean> = {};
    for (const f of allFeatures) {
      map[f.key] = Object.prototype.hasOwnProperty.call(plan.features, f.key)
        ? Boolean(plan.features[f.key])
        : Boolean(plan.autoEnableNewFeatures || f.defaultEnabledFallback);
    }
    setDraftFeatures(map);
    setDraftAutoEnableNew(Boolean(plan.autoEnableNewFeatures));
  };

  const handleStartCreateCustomPlan = () => {
    const emptyMap: Record<string, boolean> = {};
    const silverPlan = plans.find((p) => p.id === 'silver');
    for (const f of allFeatures) {
      emptyMap[f.key] = silverPlan ? Boolean(silverPlan.features[f.key]) : Boolean(f.defaultEnabledFallback);
    }
    setCreatingCustom(true);
    setDraftName('');
    setDraftDescription('Custom tailored subscription package');
    setDraftPercentage(60);
    setDraftFeatures(emptyMap);
    setDraftAutoEnableNew(false);
  };

  const enabledDraftCount = useMemo(
    () => allFeatures.filter((f) => Boolean(draftFeatures[f.key])).length,
    [allFeatures, draftFeatures]
  );
  const actualDraftPct =
    allFeatures.length > 0 ? Math.round((enabledDraftCount / allFeatures.length) * 100) : 0;

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return groupedCategories;
    return groupedCategories
      .map((g) => ({
        ...g,
        features: g.features.filter(
          (f) =>
            f.name.toLowerCase().includes(q) ||
            f.description.toLowerCase().includes(q) ||
            f.key.toLowerCase().includes(q) ||
            g.category.label.toLowerCase().includes(q)
        ),
      }))
      .filter((g) => g.features.length > 0);
  }, [groupedCategories, searchQuery]);

  const handleToggleFeature = (key: string) => {
    setDraftFeatures((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleSelectAllFeatures = (value: boolean) => {
    const next: Record<string, boolean> = {};
    for (const f of allFeatures) {
      next[f.key] = value;
    }
    setDraftFeatures(next);
  };

  const handleToggleCategory = (categoryFeatures: Array<{ key: string }>, value: boolean) => {
    setDraftFeatures((prev) => {
      const next = { ...prev };
      for (const f of categoryFeatures) {
        next[f.key] = value;
      }
      return next;
    });
  };

  const handleResetSystemPlanDefaults = () => {
    if (!activePlan || !isSystemPlanId(activePlan.id)) return;
    const defaults = buildDefaultSubscriptionPlans();
    const def = defaults.find((d) => d.id === activePlan.id);
    if (!def) return;
    setDraftName(def.name);
    setDraftDescription(def.description);
    setDraftPercentage(def.featureAccessPercentage);
    setDraftFeatures({ ...def.features });
    setDraftAutoEnableNew(Boolean(def.autoEnableNewFeatures));
    onNotify(`Loaded default template for ${def.name}. Click Save Plan Changes to apply.`, 'info');
  };

  const handleSavePlan = async () => {
    const cleanName = draftName.trim();
    if (!cleanName) {
      onNotify('Please enter a plan name.', 'error');
      return;
    }
    setSavingPlan(true);
    try {
      let saved: SubscriptionPlan | null = null;
      if (creatingCustom) {
        saved = storage.createCustomSubscriptionPlan({
          name: cleanName,
          description: draftDescription,
          featureAccessPercentage: normalizePlanPercentage(draftPercentage),
          features: draftFeatures,
          autoEnableNewFeatures: draftAutoEnableNew,
        });
        if (saved) {
          setCreatingCustom(false);
          setSelectedPlanId(saved.id);
        }
      } else if (activePlan) {
        saved = storage.updateSubscriptionPlan(activePlan.id, {
          name: cleanName,
          description: draftDescription,
          featureAccessPercentage: normalizePlanPercentage(draftPercentage),
          features: draftFeatures,
          autoEnableNewFeatures: draftAutoEnableNew,
        });
      }

      if (saved) {
        await syncService.pushSubscriptionPlanToCloud(saved);
        onNotify(
          `Subscription plan "${saved.name}" saved and synced (${enabledDraftCount}/${allFeatures.length} features enabled).`,
          'success'
        );
      } else {
        onNotify('Unable to save plan. Super Admin permission required.', 'error');
      }
    } catch (err: any) {
      onNotify(err?.message || 'Failed to save subscription plan.', 'error');
    } finally {
      setSavingPlan(false);
    }
  };

  const handleDeleteCustomPlan = async () => {
    if (!confirmDeletePlan) return;
    const target = confirmDeletePlan;
    const res = storage.deleteCustomSubscriptionPlan(target.id);
    setConfirmDeletePlan(null);
    if (!res.success) {
      onNotify(res.error || 'Could not delete custom plan.', 'error');
      return;
    }
    await syncService.deleteSubscriptionPlanFromCloud(target.id);
    const remaining = storage.getSubscriptionPlans();
    if (remaining[0]) {
      loadPlanIntoDraft(remaining[0]);
    }
    onNotify(`Custom plan "${target.name}" deleted cleanly. Shops reassigned to Silver (overrides preserved).`, 'success');
  };

  const handleAssignShopPlan = async (shop: ShopBranch, nextPlanId: string) => {
    const updated = storage.assignShopSubscriptionPlan(shop.id, nextPlanId);
    if (updated) {
      await syncService.pushShopToCloud(updated);
      const planObj = plans.find((p) => p.id === nextPlanId);
      onNotify(
        `Assigned "${shop.name || shop.id}" to ${planObj?.name || nextPlanId}. Existing custom feature overrides were preserved.`,
        'success'
      );
    }
  };

  const getPlanBadgeIcon = (planId: string) => {
    if (planId === 'platinum') return <Crown className="w-4 h-4 text-purple-600" />;
    if (planId === 'gold') return <Award className="w-4 h-4 text-amber-600" />;
    if (planId === 'silver') return <Sparkles className="w-4 h-4 text-slate-600" />;
    return <Layers className="w-4 h-4 text-indigo-600" />;
  };

  return (
    <div className="space-y-6">
      {/* Plan Tabs Header */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Crown className="w-5 h-5 text-indigo-600" />
              Subscription Plans &amp; Custom Plan Builder (1%–100%)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Edit Silver, Gold, Platinum or build Custom Plans with explicit feature permissions across all {groupedCategories.length} Quick Bill categories.
            </p>
          </div>
          <button
            type="button"
            onClick={handleStartCreateCustomPlan}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-sm transition-colors"
          >
            <Plus className="w-4 h-4" />
            Create Custom Plan
          </button>
        </div>

        {/* Plan Switcher Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {plans.map((plan) => {
            const stats = countEnabledFeaturesInPlan(plan);
            const isSelected = !creatingCustom && activePlan?.id === plan.id;
            return (
              <button
                key={plan.id}
                type="button"
                onClick={() => loadPlanIntoDraft(plan)}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-bold transition-all ${
                  isSelected
                    ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {getPlanBadgeIcon(plan.id)}
                <span>{plan.name}</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                    isSelected ? 'bg-white/20 text-white' : 'bg-white text-slate-600 border border-slate-200'
                  }`}
                >
                  {stats.enabledCount}/{stats.totalCount} ({stats.actualPercentage}%)
                </span>
                {!isSystemPlanId(plan.id) && (
                  <span className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700">
                    Custom
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Plan Metadata + 1%-100% Slider + Save Bar */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t border-slate-100">
          <div className="lg:col-span-4 space-y-2">
            <label className="block text-[11px] font-bold text-slate-600 uppercase">
              {creatingCustom ? 'New Custom Plan Name *' : isSystemPlanId(activePlan?.id) ? 'Plan Name (Editable)' : 'Custom Plan Name *'}
            </label>
            <input
              type="text"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              placeholder="e.g., Retail Starter 40% or Enterprise Pro"
              className="w-full px-3 py-2 text-sm font-semibold border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none"
            />
          </div>

          <div className="lg:col-span-4 space-y-2">
            <label className="block text-[11px] font-bold text-slate-600 uppercase">
              Plan Description
            </label>
            <input
              type="text"
              value={draftDescription}
              onChange={(e) => setDraftDescription(e.target.value)}
              placeholder="Short summary of included business capabilities"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none"
            />
          </div>

          <div className="lg:col-span-4 space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold text-slate-600 uppercase flex items-center gap-1">
                <Sliders className="w-3.5 h-3.5 text-indigo-600" />
                Plan Percentage Setting (1%–100%)
              </label>
              <span className="text-xs font-extrabold text-indigo-700">
                Target: {draftPercentage}% • Active: {actualDraftPct}%
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <input
                type="range"
                min={1}
                max={100}
                value={draftPercentage}
                onChange={(e) => setDraftPercentage(normalizePlanPercentage(e.target.value))}
                className="flex-1 accent-indigo-600"
              />
              <input
                type="number"
                min={1}
                max={100}
                value={draftPercentage}
                onChange={(e) => setDraftPercentage(normalizePlanPercentage(e.target.value))}
                className="w-16 px-2 py-1.5 text-xs font-bold text-center border border-slate-300 rounded-lg"
              />
            </div>
            <p className="text-[11px] text-slate-500">
              Configured tier allowance metric — feature access always follows your explicit checkboxes below.
            </p>
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter features or categories..."
                className="pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none w-60"
              />
            </div>
            <button
              type="button"
              onClick={() => handleSelectAllFeatures(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg hover:bg-emerald-100"
            >
              <CheckSquare className="w-3.5 h-3.5" />
              Select All ({allFeatures.length})
            </button>
            <button
              type="button"
              onClick={() => handleSelectAllFeatures(false)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-200"
            >
              <Square className="w-3.5 h-3.5" />
              Clear All
            </button>
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={draftAutoEnableNew}
                onChange={(e) => setDraftAutoEnableNew(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              Auto-include future registered features
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!creatingCustom && activePlan && isSystemPlanId(activePlan.id) && (
              <button
                type="button"
                onClick={handleResetSystemPlanDefaults}
                className="px-3 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
              >
                Load Default {activePlan.name} Template
              </button>
            )}
            {!creatingCustom && activePlan && !isSystemPlanId(activePlan.id) && (
              <button
                type="button"
                onClick={() => setConfirmDeletePlan(activePlan)}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Plan
              </button>
            )}
            <button
              type="button"
              disabled={savingPlan}
              onClick={handleSavePlan}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-xl shadow-sm transition-colors"
            >
              <Save className="w-4 h-4" />
              {savingPlan
                ? 'Saving...'
                : creatingCustom
                ? 'Create & Save Custom Plan'
                : 'Save Plan Changes'}
            </button>
          </div>
        </div>

        {/* 14-Category Feature Matrix */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          {filteredGroups.map(({ category, features }) => {
            const catEnabledCount = features.filter((f) => Boolean(draftFeatures[f.key])).length;
            const allCatOn = catEnabledCount === features.length && features.length > 0;
            return (
              <div
                key={category.id}
                className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/40"
              >
                <div className="px-3.5 py-2.5 bg-slate-100/80 border-b border-slate-200 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-extrabold text-slate-800">{category.label}</div>
                    <div className="text-[11px] text-slate-500">
                      {catEnabledCount} of {features.length} enabled
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleCategory(features, !allCatOn)}
                    className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                  >
                    {allCatOn ? 'Disable All' : 'Enable All'}
                  </button>
                </div>
                <div className="divide-y divide-slate-100 bg-white">
                  {features.map((feat) => {
                    const checked = Boolean(draftFeatures[feat.key]);
                    return (
                      <label
                        key={feat.key}
                        className="flex items-start gap-2.5 px-3.5 py-2.5 cursor-pointer hover:bg-slate-50/80 transition-colors"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleFeature(feat.key)}
                          className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center flex-wrap gap-1.5">
                            <span
                              className={`text-xs font-bold ${
                                checked ? 'text-slate-900' : 'text-slate-500'
                              }`}
                            >
                              {feat.name}
                            </span>
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">
                              {feat.kind}
                            </span>
                            {feat.key === 'whatsapp.ctrl_v_png' && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                                Ctrl+V PNG
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                            {feat.description}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* All Shops Plan Assignment & Custom Override Quick Overview */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-blue-600" />
              Shop Plan Assignments &amp; Individual Feature Overrides ({shops.length} Shop{shops.length === 1 ? '' : 's'})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Assign Silver, Gold, Platinum, or Custom Plans per shop. Changing a shop&apos;s plan never deletes its individual Custom Feature Overrides.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 text-[11px] font-bold text-slate-600 uppercase border-b border-slate-200">
                <th className="px-4 py-3">Shop</th>
                <th className="px-4 py-3">Assigned Plan</th>
                <th className="px-4 py-3">Custom Overrides</th>
                <th className="px-4 py-3">Effective Features</th>
                <th className="px-4 py-3">Ctrl+V WhatsApp PNG</th>
                <th className="px-4 py-3 text-right">Individual Shop Overrides</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {shops.map((shop) => {
                const summary = storage.getShopOverrideSummary(shop);
                const ctrlVAccess = storage.resolveShopFeatureAccess('whatsapp.ctrl_v_png', shop);
                return (
                  <tr key={shop.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">
                        {shop.name || shop.id}
                        {shop.isMain && (
                          <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-bold">
                            Main
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">{shop.id}</div>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={shop.subscriptionPlanId || ''}
                        onChange={(e) => {
                          if (e.target.value) {
                            void handleAssignShopPlan(shop, e.target.value);
                          }
                        }}
                        className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500 outline-none"
                      >
                        {!shop.subscriptionPlanId && (
                          <option value="">Legacy Default (Platinum Access)</option>
                        )}
                        {plans.map((pl) => (
                          <option key={pl.id} value={pl.id}>
                            {pl.name} ({countEnabledFeaturesInPlan(pl).actualPercentage}%)
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      {summary.activeOverridesCount > 0 ? (
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold">
                          {summary.activeOverridesCount} Custom Override
                          {summary.activeOverridesCount === 1 ? '' : 's'}
                          <span className="text-[10px] font-normal">
                            (+{summary.enabledOverridesCount} / -{summary.disabledOverridesCount})
                          </span>
                        </span>
                      ) : (
                        <span className="text-slate-400 font-medium">
                          Plan Default ({summary.expiredOverridesCount > 0 ? `${summary.expiredOverridesCount} expired` : '0 overrides'})
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-bold text-slate-800">
                      {summary.effectiveEnabledCount} / {summary.totalFeaturesCount}
                    </td>
                    <td className="px-4 py-3">
                      {ctrlVAccess.allowed ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-[11px]">
                          <Unlock className="w-3 h-3" />
                          Enabled ({ctrlVAccess.sourceLabel})
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 font-semibold text-[11px]">
                          <Lock className="w-3 h-3" />
                          Disabled ({ctrlVAccess.sourceLabel})
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenShopOverrides(shop)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg transition-colors"
                      >
                        <Sliders className="w-3.5 h-3.5" />
                        Custom Features
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirm Delete Custom Plan Modal */}
      {confirmDeletePlan && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-extrabold text-slate-900">
                  Delete Custom Plan &quot;{confirmDeletePlan.name}&quot;?
                </h4>
                <p className="text-xs text-slate-600 mt-1">
                  Any shops assigned to this custom plan will safely revert to <strong>SILVER</strong> while keeping their individual custom feature overrides intact. Business data is never affected.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeletePlan(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteCustomPlan}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl"
              >
                Delete Custom Plan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
