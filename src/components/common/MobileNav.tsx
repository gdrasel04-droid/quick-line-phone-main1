import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard,
  ShoppingCart,
  Boxes,
  Wrench,
  Menu,
  X,
  Smartphone,
  Headphones,
  Truck,
  Users,
  UsersRound,
  Building2,
  Receipt,
  Wallet,
  FileText,
  BarChart3,
  Settings,
  ShieldCheck,
  Database,
  Briefcase,
  Landmark,
  Barcode,
  Handshake,
  History,
  Tag,
  Calculator,
  ClipboardCheck,
  HandCoins,
  BellRing,
  Zap,
  Layers,
  ChevronDown,
} from 'lucide-react';
import { ModuleId } from '../../types';
import { useStorage } from '../../hooks/useStorage';
import { isModuleAllowedForUser } from '../../services/storage';

interface MobileNavProps {
  currentModule: ModuleId;
  onNavigate: (module: ModuleId) => void;
  isOpen: boolean;
  onClose: () => void;
}

interface MobileNavItem {
  id: ModuleId;
  label: string;
  icon: React.ElementType;
  badge?: number | string;
}

interface MobileAccordionGroup {
  id: string;
  label: string;
  icon: React.ElementType;
  iconBoxClass: string;
  items: MobileNavItem[];
}

export const MobileNav: React.FC<MobileNavProps> = ({
  currentModule,
  onNavigate,
  isOpen,
  onClose,
}) => {
  const { metrics, state, storage, activeUser } = useStorage();
  const permissions = storage.getUserPermissions(activeUser);
  const outstandingDueCount = storage.getOutstandingCustomerDueRecords().length;
  const currentShopSettings = storage.getShopSettings(state.activeShopId || 'branch_1');
  const isVatEnabled = Boolean(currentShopSettings?.enableVat || currentShopSettings?.vatEnabled);

  const topShortcuts: MobileNavItem[] = useMemo(
    () =>
      [
        { id: 'dashboard' as ModuleId, label: 'Dashboard', icon: LayoutDashboard },
        { id: 'pos' as ModuleId, label: 'Sales / POS', icon: ShoppingCart },
        { id: 'invoices' as ModuleId, label: 'Invoices List', icon: FileText },
      ].filter((m) => isModuleAllowedForUser(activeUser, m.id)),
    [activeUser]
  );

  const accordionGroups: MobileAccordionGroup[] = useMemo(() => {
    const groups: MobileAccordionGroup[] = [
      {
        id: 'sales_stock',
        label: 'Sales & Stock',
        icon: Layers,
        iconBoxClass: 'bg-emerald-500/15 text-emerald-400',
        items: [
          {
            id: 'inventory',
            label: 'Inventory & Stock',
            icon: Boxes,
            badge: metrics.lowStockProducts.length > 0 ? metrics.lowStockProducts.length : undefined,
          },
          { id: 'imei', label: 'IMEI Management', icon: Smartphone },
          { id: 'accessories', label: 'Accessories', icon: Headphones },
          { id: 'consignment', label: 'Consignment Stock', icon: Handshake },
          { id: 'salesmen', label: 'Field Sales / Agents', icon: Briefcase },
        ],
      },
      {
        id: 'purchase_supply',
        label: 'Purchase & Supply',
        icon: Truck,
        iconBoxClass: 'bg-sky-500/15 text-sky-400',
        items: [
          { id: 'purchases', label: 'Purchase & History', icon: Truck },
          { id: 'quick_purchase', label: 'Quick Purchase', icon: Zap },
          { id: 'suppliers', label: 'Suppliers', icon: Building2 },
        ],
      },
      {
        id: 'utilities_tools',
        label: 'Utilities & Tools',
        icon: Wrench,
        iconBoxClass: 'bg-amber-500/15 text-amber-400',
        items: [
          { id: 'barcode_generator', label: 'Barcode Generator', icon: Barcode },
          { id: 'price_stock_checker', label: 'Price & IMEI Checker', icon: Tag },
          { id: 'item_history_adjustment', label: 'Item History & Adjustments', icon: History },
          { id: 'warranty_lookup', label: 'Warranty Lookup', icon: ShieldCheck },
        ],
      },
      {
        id: 'crm_service',
        label: 'CRM & Service',
        icon: Users,
        iconBoxClass: 'bg-cyan-500/15 text-cyan-400',
        items: [
          {
            id: 'repairs',
            label: 'Repair Management',
            icon: Wrench,
            badge: metrics.activeRepairsCount > 0 ? metrics.activeRepairsCount : undefined,
          },
          { id: 'customers', label: 'Customers', icon: Users },
          { id: 'customers_parties', label: 'Customers & Parties', icon: UsersRound },
          { id: 'reminder_hub', label: 'Reminder Message Hub', icon: BellRing },
        ],
      },
      {
        id: 'accounts_reports',
        label: 'Accounts & Reports',
        icon: BarChart3,
        iconBoxClass: 'bg-violet-500/15 text-violet-400',
        items: [
          { id: 'business_transactions', label: 'Business Transactions', icon: Layers },
          { id: 'cash_bank', label: 'Cash & Bank', icon: Landmark },
          { id: 'expenses', label: 'Expenses', icon: Receipt },
          {
            id: 'payments',
            label: 'Payments & Due',
            icon: Wallet,
            badge: outstandingDueCount > 0 ? outstandingDueCount : undefined,
          },
          { id: 'reports', label: 'Reports & P&L', icon: BarChart3 },
          { id: 'owner_handover', label: 'Owner Handover', icon: HandCoins },
          ...(isVatEnabled
            ? [{ id: 'vat_report' as ModuleId, label: 'VAT Report & Return', icon: Calculator }]
            : []),
          { id: 'audit_log', label: 'Audit Log & Compliance', icon: ClipboardCheck },
        ],
      },
    ];

    return groups
      .map((g) => ({
        ...g,
        items: g.items.filter((m) => isModuleAllowedForUser(activeUser, m.id)),
      }))
      .filter((g) => g.items.length > 0);
  }, [
    activeUser,
    metrics.lowStockProducts.length,
    metrics.activeRepairsCount,
    outstandingDueCount,
    isVatEnabled,
  ]);

  const bottomShortcuts: MobileNavItem[] = useMemo(
    () =>
      [
        { id: 'users' as ModuleId, label: 'Staff & Roles', icon: ShieldCheck },
        { id: 'settings' as ModuleId, label: 'Shop Settings', icon: Settings },
        { id: 'backup' as ModuleId, label: 'Backup & Restore', icon: Database },
      ].filter((m) => isModuleAllowedForUser(activeUser, m.id)),
    [activeUser]
  );

  const [openGroupId, setOpenGroupId] = useState<string | null>(() => {
    const found = accordionGroups.find((g) => g.items.some((i) => i.id === currentModule));
    return found ? found.id : null;
  });

  const accordionGroupsRef = useRef(accordionGroups);
  accordionGroupsRef.current = accordionGroups;
  const prevModuleRef = useRef<ModuleId>(currentModule);

  useEffect(() => {
    if (prevModuleRef.current === currentModule) return;
    prevModuleRef.current = currentModule;
    const found = accordionGroupsRef.current.find((g) => g.items.some((i) => i.id === currentModule));
    setOpenGroupId(found ? found.id : null);
  }, [currentModule]);

  const toggleGroup = (groupId: string) => {
    setOpenGroupId((prev) => (prev === groupId ? null : groupId));
  };

  const handleSelect = (modId: ModuleId) => {
    onNavigate(modId);
    onClose();
  };

  return (
    <>
      {/* Bottom Sticky Bar for Mobile (iPhone & Android touch friendly) */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 px-2 py-1.5 flex items-center justify-around shadow-lg">
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className={`flex flex-col items-center justify-center py-1 px-2 rounded-lg transition-colors min-h-[44px] min-w-[56px] ${
            currentModule === 'dashboard' ? 'text-blue-600 font-bold' : 'text-slate-500'
          }`}
        >
          <LayoutDashboard className="w-5 h-5" />
          <span className="text-[10px] mt-0.5">Overview</span>
        </button>

        {permissions.canProcessPOS && (
          <button
            type="button"
            onClick={() => onNavigate('pos')}
            className="flex flex-col items-center justify-center py-1 px-3 rounded-xl transition-colors min-h-[44px] min-w-[64px] bg-blue-600 text-white shadow-sm font-semibold"
          >
            <ShoppingCart className="w-5 h-5" />
            <span className="text-[11px] mt-0.5 font-bold">POS</span>
          </button>
        )}

        {permissions.canManageRepairs && (
          <button
            type="button"
            onClick={() => onNavigate('repairs')}
            className={`relative flex flex-col items-center justify-center py-1 px-2 rounded-lg transition-colors min-h-[44px] min-w-[56px] ${
              currentModule === 'repairs' ? 'text-amber-600 font-bold' : 'text-slate-500'
            }`}
          >
            <Wrench className="w-5 h-5" />
            <span className="text-[10px] mt-0.5">Repairs</span>
            {metrics.activeRepairsCount > 0 && (
              <span className="absolute top-1 right-2 w-2 h-2 rounded-full bg-amber-500" />
            )}
          </button>
        )}

        {permissions.canManageStockAndPurchases && (
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className={`flex flex-col items-center justify-center py-1 px-2 rounded-lg transition-colors min-h-[44px] min-w-[56px] ${
              currentModule === 'inventory' ? 'text-blue-600 font-bold' : 'text-slate-500'
            }`}
          >
            <Boxes className="w-5 h-5" />
            <span className="text-[10px] mt-0.5">Stock</span>
          </button>
        )}

        {permissions.roleLabel === 'Salesman' && (
          <button
            type="button"
            onClick={() => onNavigate('salesmen')}
            className={`flex flex-col items-center justify-center py-1 px-2 rounded-lg transition-colors min-h-[44px] min-w-[56px] ${
              currentModule === 'salesmen' ? 'text-indigo-600 font-bold' : 'text-slate-500'
            }`}
          >
            <Briefcase className="w-5 h-5" />
            <span className="text-[10px] mt-0.5">Agents</span>
          </button>
        )}

        {permissions.roleLabel === 'Cashier' && (
          <button
            type="button"
            onClick={() => onNavigate('invoices')}
            className={`flex flex-col items-center justify-center py-1 px-2 rounded-lg transition-colors min-h-[44px] min-w-[56px] ${
              currentModule === 'invoices' ? 'text-blue-600 font-bold' : 'text-slate-500'
            }`}
          >
            <FileText className="w-5 h-5" />
            <span className="text-[10px] mt-0.5">Invoices</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onNavigate(currentModule)}
          className={`flex flex-col items-center justify-center py-1 px-2 rounded-lg transition-colors min-h-[44px] min-w-[56px] ${
            isOpen ? 'text-blue-600 font-bold' : 'text-slate-500'
          }`}
        >
          <Menu className="w-5 h-5" />
          <span className="text-[10px] mt-0.5">Modules</span>
        </button>
      </div>

      {/* Full Drawer for Mobile Screens */}
      {isOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity"
            onClick={onClose}
          />

          {/* Drawer content */}
          <div className="relative w-4/5 max-w-sm bg-slate-900 text-white h-full flex flex-col z-10 shadow-2xl">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/quick-bill-logo.png"
                  alt="QUICK BILL"
                  className="w-9 h-9 rounded-xl object-contain shrink-0"
                />
                <div className="min-w-0">
                  <div className="font-extrabold text-base tracking-tight text-white truncate">
                    QUICK BILL
                  </div>
                  <div className="text-xs text-slate-400 truncate">
                    {state.settings.storeName} · {permissions.roleLabel}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto [overflow-anchor:none] p-3 space-y-2">
              <div className="px-2 py-0.5 text-[10px] font-bold text-blue-300/75 uppercase tracking-wider">
                Shop Menu · {permissions.roleLabel}
              </div>

              {/* Top Quick Shortcuts */}
              <div className="space-y-1">
                {topShortcuts.map((m) => {
                  const Icon = m.icon;
                  const isActive = currentModule === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleSelect(m.id)}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left text-xs font-bold transition-colors min-h-[44px] ${
                        isActive
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-800/45 text-slate-200 hover:bg-slate-800 hover:text-white border border-slate-800'
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                          isActive ? 'bg-white/20 text-white' : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      <span className="flex-1 truncate">{m.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Collapsible Accordion Groups (Auto-minimize single open with smooth grid transition) */}
              {accordionGroups.length > 0 && (
                <div className="pt-1.5 border-t border-slate-800 space-y-1.5">
                  {accordionGroups.map((group) => {
                    const GroupIcon = group.icon;
                    const isExpanded = openGroupId === group.id;
                    const hasActive = group.items.some((i) => i.id === currentModule);

                    return (
                      <div
                        key={group.id}
                        className={`rounded-xl border transition-colors duration-200 overflow-hidden ${
                          hasActive || isExpanded
                            ? 'bg-slate-800/75 border-blue-500/40'
                            : 'bg-slate-800/45 border-slate-800'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleGroup(group.id)}
                          aria-expanded={isExpanded}
                          className="w-full flex items-center justify-between px-3 py-2.5 text-left min-h-[44px] transition-colors duration-150"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${group.iconBoxClass}`}
                            >
                              <GroupIcon className="w-4 h-4" />
                            </span>
                            <span className="text-xs font-bold text-slate-100 truncate">
                              {group.label}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[11px] font-mono tabular-nums text-slate-400">
                              {group.items.length}
                            </span>
                            <ChevronDown
                              className={`w-4 h-4 text-slate-400 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                                isExpanded ? 'rotate-180 text-white' : ''
                              }`}
                            />
                          </div>
                        </button>

                        <div
                          aria-hidden={!isExpanded}
                          className={`grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                            isExpanded
                              ? 'grid-rows-[1fr] opacity-100'
                              : 'grid-rows-[0fr] opacity-0 pointer-events-none'
                          }`}
                        >
                          <div className="overflow-hidden min-h-0">
                            <div className="px-2 pb-2 pt-1 space-y-1 border-t border-slate-700/50 bg-slate-900/40">
                              {group.items.map((m) => {
                                const Icon = m.icon;
                                const isActive = currentModule === m.id;
                                return (
                                  <button
                                    key={m.id}
                                    type="button"
                                    tabIndex={isExpanded ? 0 : -1}
                                    onClick={() => handleSelect(m.id)}
                                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-xs font-semibold min-h-[40px] transition-colors duration-150 ${
                                      isActive
                                        ? 'bg-blue-600 text-white'
                                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                                    }`}
                                  >
                                    <Icon
                                      className={`w-4 h-4 shrink-0 ${
                                        isActive ? 'text-white' : 'text-slate-400'
                                      }`}
                                    />
                                    <span className="flex-1 truncate">{m.label}</span>
                                    {m.badge !== undefined && (
                                      <span className="text-[10px] font-mono tabular-nums font-bold px-1.5 py-0.5 rounded bg-slate-700 text-slate-100 shrink-0">
                                        {m.badge}
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Bottom Admin Shortcuts */}
              {bottomShortcuts.length > 0 && (
                <div className="pt-1.5 border-t border-slate-800 space-y-1">
                  {bottomShortcuts.map((m) => {
                    const Icon = m.icon;
                    const isActive = currentModule === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => handleSelect(m.id)}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left text-xs font-bold transition-colors min-h-[44px] ${
                          isActive
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                        }`}
                      >
                        <span
                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                            isActive ? 'bg-white/20 text-white' : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </span>
                        <span className="flex-1 truncate">{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="p-4 border-t border-slate-800 bg-slate-950 text-xs text-slate-400">
              <div className="font-semibold text-slate-300">{state.settings.storeName}</div>
              <div className="text-[11px] text-slate-500">
                Commercial Registration: {state.settings.crNumber}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
