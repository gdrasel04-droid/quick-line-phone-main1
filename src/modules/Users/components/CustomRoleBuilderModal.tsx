import React, { useState, useMemo } from 'react';
import {
  Shield,
  Plus,
  Edit2,
  Trash2,
  Check,
  CheckCircle2,
  Lock,
  Layers,
  AlertTriangle,
  Store,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  CustomRole,
  ModuleId,
  RoleCrudPermissions,
  RoleSpecialPermissions,
  ShopBranch,
  StaffRolePresetId,
  UserStaff,
} from '../../../types';
import {
  ALL_STAFF_SELECTABLE_MODULES,
  MODULE_CATALOG_FOR_ROLES,
  SPECIAL_PERMISSION_DEFINITIONS,
  STAFF_ROLE_PRESETS,
  buildEmptyCustomRoleDraft,
  getPresetDefinition,
} from '../../../utils/customRoles';
import { useStorage } from '../../../hooks/useStorage';
import { syncService } from '../../../services/syncService';

interface CustomRoleBuilderModalProps {
  isSuperAdmin: boolean;
  initialShopId?: string;
  onClose: () => void;
  onNotify: (message: string, type: 'success' | 'error' | 'info') => void;
  onRoleSaved?: (role: CustomRole) => void;
}

export const CustomRoleBuilderModal: React.FC<CustomRoleBuilderModalProps> = ({
  isSuperAdmin,
  initialShopId,
  onClose,
  onNotify,
  onRoleSaved,
}) => {
  const { storage, state } = useStorage();
  const branches = storage.getShops();
  const activeShopId = storage.getActiveShopId();

  const resolvedInitialShop = useMemo(() => {
    if (!isSuperAdmin) {
      return activeShopId !== 'all' ? activeShopId : branches[0]?.id || 'branch_1';
    }
    if (initialShopId && initialShopId !== 'all') return initialShopId;
    if (activeShopId && activeShopId !== 'all') return activeShopId;
    return branches.find((b) => b.isMain)?.id || branches[0]?.id || 'branch_1';
  }, [isSuperAdmin, initialShopId, activeShopId, branches]);

  const [selectedShopId, setSelectedShopId] = useState<string>(resolvedInitialShop);
  const selectedShop: ShopBranch | undefined = branches.find((b) => b.id === selectedShopId);

  // List vs Create/Edit view
  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [confirmDeleteRoleId, setConfirmDeleteRoleId] = useState<string | null>(null);

  // Form fields
  const [roleName, setRoleName] = useState('');
  const [roleDescription, setRoleDescription] = useState('');
  const [basePresetId, setBasePresetId] = useState<StaffRolePresetId>('custom');
  const [allowedModules, setAllowedModules] = useState<ModuleId[]>(['dashboard', 'pos']);
  const [allowedTabs, setAllowedTabs] = useState<Partial<Record<ModuleId, string[]>>>({});
  const [expandedTabModule, setExpandedTabModule] = useState<ModuleId | null>(null);
  const [actions, setActions] = useState<RoleCrudPermissions>({
    view: true,
    create: true,
    edit: false,
    delete: false,
  });
  const [special, setSpecial] = useState<RoleSpecialPermissions>({
    viewProfitAndCost: false,
    editProductPricesAndStock: false,
    deleteInvoicesOrRecords: false,
    modifyShopSettings: false,
    exportRestoreBackups: false,
  });
  const [formError, setFormError] = useState('');

  const shopCustomRoles = storage.getCustomRoles(selectedShopId);
  const allUsers: UserStaff[] = state.users || [];

  // Check Subscription Plan ceiling for selected shop so admin sees accurate runtime context
  const shopPlanEnabledSet = useMemo(() => {
    if (!selectedShop) return new Set<ModuleId>(ALL_STAFF_SELECTABLE_MODULES);
    const enabled = ALL_STAFF_SELECTABLE_MODULES.filter((mod) =>
      storage.hasModuleFeatureAccess(mod, selectedShop)
    );
    return new Set<ModuleId>(enabled);
  }, [selectedShop, storage, state.subscription_plans, state.branches]);

  const planSummary = selectedShop ? storage.getShopOverrideSummary(selectedShop) : null;

  const groupedModules = useMemo(() => {
    const map = new Map<string, typeof MODULE_CATALOG_FOR_ROLES>();
    for (const entry of MODULE_CATALOG_FOR_ROLES) {
      const list = map.get(entry.group) || [];
      list.push(entry);
      map.set(entry.group, list);
    }
    return Array.from(map.entries());
  }, []);

  const startNewRole = (presetId?: StaffRolePresetId) => {
    const draft = buildEmptyCustomRoleDraft(presetId);
    setEditingRoleId(null);
    setRoleName('');
    setRoleDescription(draft.description);
    setBasePresetId(presetId || 'custom');
    setAllowedModules(draft.allowedModules);
    setAllowedTabs(draft.allowedTabs);
    setActions(draft.actions);
    setSpecial(draft.special);
    setExpandedTabModule(null);
    setFormError('');
    setIsFormOpen(true);
  };

  const startEditRole = (role: CustomRole) => {
    setEditingRoleId(role.id);
    setRoleName(role.name);
    setRoleDescription(role.description || '');
    setBasePresetId(role.basePresetId || 'custom');
    setAllowedModules([...(role.allowedModules || [])]);
    setAllowedTabs({ ...(role.allowedTabs || {}) });
    setActions({ ...role.actions });
    setSpecial({ ...role.special });
    setExpandedTabModule(null);
    setFormError('');
    setIsFormOpen(true);
  };

  const applyStarterPreset = (presetId: StaffRolePresetId) => {
    setBasePresetId(presetId);
    if (presetId === 'custom') return;
    const preset = getPresetDefinition(presetId);
    if (!preset) return;
    setAllowedModules([...preset.allowedModules]);
    setAllowedTabs({ ...preset.allowedTabs });
    setActions({ ...preset.actions });
    setSpecial({ ...preset.special });
    if (!roleDescription.trim()) {
      setRoleDescription(preset.description);
    }
  };

  const toggleModule = (modId: ModuleId) => {
    setAllowedModules((prev) => {
      if (prev.includes(modId)) {
        // Also prune tab overrides if unchecked
        setAllowedTabs((tabPrev) => {
          const copy = { ...tabPrev };
          delete copy[modId];
          return copy;
        });
        if (expandedTabModule === modId) setExpandedTabModule(null);
        return prev.filter((m) => m !== modId);
      }
      return [...prev, modId];
    });
  };

  const toggleTabForModule = (modId: ModuleId, tabId: string, allTabIds: string[]) => {
    setAllowedTabs((prev) => {
      const current = prev[modId];
      // Currently "all tabs allowed" when undefined or empty
      const activeSet = new Set<string>(
        current && current.length > 0 ? current : allTabIds
      );
      if (activeSet.has(tabId)) {
        activeSet.delete(tabId);
      } else {
        activeSet.add(tabId);
      }
      const nextList = Array.from(activeSet);
      const copy = { ...prev };
      if (nextList.length === 0) {
        // Keep at least 1 tab or store explicit selection; if 0 selected, fall back to [tabId] guard? No, store empty array only if they clear? Better: require at least 1 or all
        copy[modId] = [];
      } else if (nextList.length === allTabIds.length) {
        delete copy[modId];
      } else {
        copy[modId] = nextList;
      }
      return copy;
    });
  };

  const handleSelectAll = () => {
    const selectable = isSuperAdmin
      ? [...ALL_STAFF_SELECTABLE_MODULES]
      : ALL_STAFF_SELECTABLE_MODULES.filter((mod) => shopPlanEnabledSet.has(mod));
    setAllowedModules(selectable);
    setAllowedTabs({});
    setActions({ view: true, create: true, edit: true, delete: true });
    setSpecial({
      viewProfitAndCost: true,
      editProductPricesAndStock: true,
      deleteInvoicesOrRecords: true,
      modifyShopSettings: true,
      exportRestoreBackups:
        isSuperAdmin ||
        (shopPlanEnabledSet.has('backup') &&
          storage.hasFeatureAccess('action.backup_json_export_import', selectedShop)),
    });
  };

  const handleClearAll = () => {
    setAllowedModules([]);
    setAllowedTabs({});
    setActions({ view: true, create: false, edit: false, delete: false });
    setSpecial({
      viewProfitAndCost: false,
      editProductPricesAndStock: false,
      deleteInvoicesOrRecords: false,
      modifyShopSettings: false,
      exportRestoreBackups: false,
    });
  };

  const handleSaveRole = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = roleName.trim();
    if (!cleanName) {
      setFormError('Please enter a Custom Role Name.');
      return;
    }
    if (allowedModules.length === 0) {
      setFormError('Please select at least one Allowed Module for this role.');
      return;
    }

    const res = editingRoleId
      ? storage.updateCustomRole(editingRoleId, {
          name: cleanName,
          description: roleDescription.trim(),
          basePresetId,
          allowedModules,
          allowedTabs,
          actions,
          special,
        })
      : storage.createCustomRole({
          shopId: selectedShopId,
          name: cleanName,
          description: roleDescription.trim(),
          basePresetId,
          allowedModules,
          allowedTabs,
          actions,
          special,
        });

    if (!res.success || !res.role) {
      setFormError(res.error || 'Failed to save custom role.');
      return;
    }

    try {
      syncService.triggerSync(100);
    } catch {}

    onNotify(
      `Custom role "${res.role.name}" ${editingRoleId ? 'updated' : 'created'} for ${
        selectedShop?.name || selectedShopId
      }.`,
      'success'
    );
    onRoleSaved?.(res.role);
    setIsFormOpen(false);
    setEditingRoleId(null);
    setFormError('');
  };

  const handleConfirmDeleteRole = (role: CustomRole) => {
    const res = storage.deleteCustomRole(role.id);
    setConfirmDeleteRoleId(null);
    if (!res.success) {
      onNotify(res.error || 'Failed to delete custom role.', 'error');
      return;
    }
    try {
      syncService.triggerSync(100);
    } catch {}
    onNotify(
      `Custom role "${role.name}" deleted.${
        res.affectedStaffCount
          ? ` ${res.affectedStaffCount} staff account(s) reverted to standard role defaults.`
          : ''
      }`,
      'info'
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl p-6 max-w-4xl w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-slate-900">
                Custom Staff Roles &amp; Permissions Builder
              </h3>
              <p className="text-xs text-slate-500">
                Create shop-specific staff roles with module, tab, CRUD, and special action permissions
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isSuperAdmin ? (
              <select
                value={selectedShopId}
                onChange={(e) => {
                  setSelectedShopId(e.target.value);
                  setIsFormOpen(false);
                  setConfirmDeleteRoleId(null);
                }}
                className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800 cursor-pointer"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} {b.isMain ? '(Main)' : ''}
                  </option>
                ))}
              </select>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700">
                <Store className="w-3.5 h-3.5 text-blue-600" />
                <span>{selectedShop?.name || 'Current Shop'}</span>
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer text-sm font-bold"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto py-4 space-y-4 pr-1 text-xs">
          {/* Layer-2 Subscription Plan Ceiling Notice */}
          <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 flex items-start gap-2.5 text-[11px] text-indigo-950">
            <Layers className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
            <div>
              <strong>Permission Enforcement Priority:</strong>{' '}
              {planSummary ? (
                <>
                  <strong>{selectedShop?.name}</strong> is on the{' '}
                  <strong>{planSummary.planName}</strong> plan
                  {planSummary.activeOverridesCount > 0
                    ? ` (${planSummary.activeOverridesCount} custom feature override(s))`
                    : ''}
                  .{' '}
                </>
              ) : null}
              Custom roles can never unlock modules disabled by a shop&apos;s Subscription Plan, Super
              Admin Feature Overrides, or License status, and can never grant Super Admin access.
            </div>
          </div>

          {!isFormOpen ? (
            <>
              {/* Roles List Header */}
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="font-bold text-sm text-slate-900">
                    Custom Roles in {selectedShop?.name || selectedShopId} ({shopCustomRoles.length})
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Reusable across multiple staff members inside this shop only
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => startNewRole()}
                  className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Custom Role</span>
                </button>
              </div>

              {shopCustomRoles.length === 0 ? (
                <div className="p-8 rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 text-center space-y-2">
                  <Shield className="w-8 h-8 text-slate-300 mx-auto" />
                  <div className="font-bold text-slate-700 text-sm">
                    No Custom Staff Roles Created Yet
                  </div>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Build tailored roles such as &ldquo;Senior Sales Supervisor&rdquo; or &ldquo;POS
                    Without Cost Access&rdquo; with granular module, tab, and special action controls.
                  </p>
                  <button
                    type="button"
                    onClick={() => startNewRole('cashier_pos')}
                    className="mt-2 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create First Custom Role</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {shopCustomRoles.map((role) => {
                    const assignedCount = allUsers.filter(
                      (u) => u.customRoleId === role.id && u.shopId === role.shopId
                    ).length;
                    const isDeletingThis = confirmDeleteRoleId === role.id;

                    return (
                      <div
                        key={role.id}
                        className="p-4 rounded-xl border border-slate-200 bg-white hover:border-purple-300 transition-colors space-y-2.5 flex flex-col justify-between"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h5 className="font-bold text-sm text-slate-900">{role.name}</h5>
                              {role.description && (
                                <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">
                                  {role.description}
                                </p>
                              )}
                            </div>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200 shrink-0">
                              {assignedCount} {assignedCount === 1 ? 'Staff' : 'Staff'}
                            </span>
                          </div>

                          <div className="flex flex-wrap gap-1 pt-1">
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-semibold">
                              {role.allowedModules.length} Modules
                            </span>
                            {role.actions.create && (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[10px] font-semibold">
                                Create
                              </span>
                            )}
                            {role.actions.edit && (
                              <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 text-[10px] font-semibold">
                                Edit
                              </span>
                            )}
                            {role.actions.delete && (
                              <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 text-[10px] font-semibold">
                                Delete
                              </span>
                            )}
                            {role.special.viewProfitAndCost ? (
                              <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 text-[10px] font-semibold">
                                Profit &amp; Cost
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[10px] font-semibold">
                                Cost Hidden
                              </span>
                            )}
                          </div>
                        </div>

                        {isDeletingThis ? (
                          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 space-y-2">
                            <div className="text-[11px] text-rose-800 font-semibold flex items-center gap-1.5">
                              <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                              <span>
                                Delete &ldquo;{role.name}&rdquo;?{' '}
                                {assignedCount > 0
                                  ? `${assignedCount} staff account(s) will revert to preset defaults.`
                                  : ''}
                              </span>
                            </div>
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteRoleId(null)}
                                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-600 font-semibold text-[11px] cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => handleConfirmDeleteRole(role)}
                                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer"
                              >
                                Confirm Delete
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-slate-100">
                            <button
                              type="button"
                              onClick={() => startEditRole(role)}
                              className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Edit2 className="w-3 h-3" />
                              <span>Edit Role</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteRoleId(role.id)}
                              className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Delete</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <form onSubmit={handleSaveRole} className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-bold text-sm text-slate-900">
                  {editingRoleId ? 'Edit Custom Role' : 'Create New Custom Role'}
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setIsFormOpen(false);
                    setFormError('');
                  }}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  ← Back to Custom Roles List
                </button>
              </div>

              {formError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                  {formError}
                </div>
              )}

              {/* Basic Info + Starter Preset */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Custom Role Name *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={roleName}
                    onChange={(e) => setRoleName(e.target.value)}
                    placeholder="e.g. Senior POS Cashier"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold focus:outline-hidden focus:border-purple-600"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Starter Role Preset (Optional)
                  </label>
                  <select
                    value={basePresetId}
                    onChange={(e) => applyStarterPreset(e.target.value as StaffRolePresetId)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold bg-white focus:outline-hidden focus:border-purple-600 cursor-pointer"
                  >
                    <option value="custom">Custom Role (Start from selection)</option>
                    {STAFF_ROLE_PRESETS.map((p) => (
                      <option key={p.presetId} value={p.presetId}>
                        Load Preset: {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Role Description
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={roleDescription}
                  onChange={(e) => setRoleDescription(e.target.value)}
                  placeholder="Describe staff responsibilities and restrictions"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-hidden focus:border-purple-600"
                />
              </div>

              {/* Select All / Clear All Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="font-bold text-slate-800">
                  Selected: {allowedModules.length} / {ALL_STAFF_SELECTABLE_MODULES.length} Modules
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSelectAll}
                    className="px-3 py-1 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-bold text-[11px] cursor-pointer flex items-center gap-1"
                  >
                    <Check className="w-3 h-3" />
                    <span>Select All</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClearAll}
                    className="px-3 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-bold text-[11px] cursor-pointer"
                  >
                    Clear All
                  </button>
                </div>
              </div>

              {/* Allowed Modules & Tabs */}
              <div className="space-y-3">
                <div className="font-bold text-slate-800">Allowed Modules &amp; Tab Controls</div>
                <div className="space-y-3">
                  {groupedModules.map(([groupName, entries]) => (
                    <div
                      key={groupName}
                      className="p-3 rounded-xl border border-slate-200 bg-white space-y-2"
                    >
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        {groupName}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {entries.map((entry) => {
                          const checked = allowedModules.includes(entry.id);
                          const planAllows = shopPlanEnabledSet.has(entry.id);
                          const hasTabs = Boolean(entry.tabs && entry.tabs.length > 0);
                          const isTabExpanded = checked && hasTabs && expandedTabModule === entry.id;
                          const customTabList = allowedTabs[entry.id];
                          const restrictedTabCount =
                            hasTabs && customTabList
                              ? `${customTabList.length}/${entry.tabs!.length} tabs`
                              : 'All tabs';

                          return (
                            <div
                              key={entry.id}
                              className={`p-2 rounded-xl border transition-colors ${
                                checked
                                  ? 'border-purple-300 bg-purple-50/40'
                                  : 'border-slate-200 bg-slate-50/50'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1.5">
                                <label
                                  className={`flex items-center gap-2 flex-1 min-w-0 ${
                                    !isSuperAdmin && !planAllows
                                      ? 'opacity-60 cursor-not-allowed'
                                      : 'cursor-pointer'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={!isSuperAdmin && !planAllows}
                                    onChange={() => {
                                      if (!isSuperAdmin && !planAllows) return;
                                      toggleModule(entry.id);
                                    }}
                                    className="rounded text-purple-600 focus:ring-purple-500 cursor-pointer shrink-0 disabled:cursor-not-allowed"
                                  />
                                  <span className="font-semibold text-slate-800 truncate text-[11px]">
                                    {entry.label}
                                  </span>
                                </label>

                                <div className="flex items-center gap-1 shrink-0">
                                  {!planAllows && (
                                    <span
                                      title="Currently disabled by this shop's Subscription Plan or Feature Override"
                                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-bold"
                                    >
                                      <Lock className="w-2.5 h-2.5" />
                                      <span>Plan</span>
                                    </span>
                                  )}
                                  {checked && hasTabs && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedTabModule(isTabExpanded ? null : entry.id)
                                      }
                                      className="px-1.5 py-0.5 rounded bg-white border border-purple-200 text-purple-700 text-[9px] font-bold flex items-center gap-0.5 cursor-pointer"
                                    >
                                      <span>{restrictedTabCount}</span>
                                      {isTabExpanded ? (
                                        <ChevronUp className="w-2.5 h-2.5" />
                                      ) : (
                                        <ChevronDown className="w-2.5 h-2.5" />
                                      )}
                                    </button>
                                  )}
                                </div>
                              </div>

                              {/* Optional Tab Granularity */}
                              {isTabExpanded && entry.tabs && (
                                <div className="mt-2 pt-2 border-t border-purple-200/70 flex flex-wrap gap-1">
                                  {entry.tabs.map((tab) => {
                                    const allTabIds = entry.tabs!.map((t) => t.id);
                                    const tabChecked =
                                      !customTabList || customTabList.includes(tab.id);
                                    return (
                                      <button
                                        key={tab.id}
                                        type="button"
                                        onClick={() =>
                                          toggleTabForModule(entry.id, tab.id, allTabIds)
                                        }
                                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border cursor-pointer ${
                                          tabChecked
                                            ? 'bg-purple-600 text-white border-purple-600'
                                            : 'bg-white text-slate-500 border-slate-200'
                                        }`}
                                      >
                                        {tab.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Action Permissions (CRUD) */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
                <div className="font-bold text-slate-800">Action Permissions (CRUD)</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { key: 'view', label: 'View', hint: 'Open & read records' },
                      { key: 'create', label: 'Create', hint: 'Add new entries & sales' },
                      { key: 'edit', label: 'Edit', hint: 'Modify existing entries' },
                      { key: 'delete', label: 'Delete', hint: 'Remove or void items' },
                    ] as const
                  ).map((item) => (
                    <label
                      key={item.key}
                      className={`p-2.5 rounded-xl border cursor-pointer flex items-start gap-2 ${
                        actions[item.key]
                          ? 'bg-white border-purple-300 shadow-2xs'
                          : 'bg-white/60 border-slate-200'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={actions[item.key]}
                        onChange={(e) =>
                          setActions((prev) => ({
                            ...prev,
                            [item.key]: e.target.checked,
                          }))
                        }
                        className="mt-0.5 rounded text-purple-600 focus:ring-purple-500 cursor-pointer"
                      />
                      <div>
                        <div className="font-bold text-slate-900">{item.label}</div>
                        <div className="text-[10px] text-slate-500">{item.hint}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* 5 Special Permissions */}
              <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/50 space-y-2.5">
                <div className="font-bold text-amber-950">Special Sensitive Permissions</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {SPECIAL_PERMISSION_DEFINITIONS.map((def) => (
                    <label
                      key={def.key}
                      className={`p-2.5 rounded-xl border cursor-pointer flex items-start gap-2.5 ${
                        special[def.key]
                          ? 'bg-white border-amber-400 shadow-2xs'
                          : 'bg-white/70 border-amber-200/80'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={special[def.key]}
                        onChange={(e) =>
                          setSpecial((prev) => ({
                            ...prev,
                            [def.key]: e.target.checked,
                          }))
                        }
                        className="mt-0.5 rounded text-amber-600 focus:ring-amber-500 cursor-pointer"
                      />
                      <div>
                        <div className="font-bold text-slate-900 text-[11px]">{def.label}</div>
                        <div className="text-[10px] text-slate-600 leading-snug">
                          {def.description}
                        </div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setIsFormOpen(false);
                    setFormError('');
                  }}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{editingRoleId ? 'Save Custom Role' : 'Create Custom Role'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
