import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard,
  ShoppingCart,
  Boxes,
  Smartphone,
  Headphones,
  Truck,
  Users,
  UsersRound,
  Building2,
  Wrench,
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

interface SidebarProps {
  currentModule: ModuleId;
  onNavigate: (module: ModuleId) => void;
}

interface NavItem {
  id: ModuleId;
  label: string;
  icon: React.ElementType;
  badge?: number | string;
  badgeColor?: string;
}

interface AccordionGroup {
  id: string;
  label: string;
  icon: React.ElementType;
  iconBoxClass: string;
  items: NavItem[];
}

export const Sidebar: React.FC<SidebarProps> = ({ currentModule, onNavigate }) => {
  const { metrics, state, storage, activeUser } = useStorage();

  const lowStockCount = metrics.lowStockProducts.length;
  const activeRepairsCount = metrics.activeRepairsCount;
  const pendingDueRecords = storage.getOutstandingCustomerDueRecords();
  const overdueCustomerCount = pendingDueRecords.length;

  const currentShopId = state.activeShopId || 'branch_1';
  const currentShopSettings = storage.getShopSettings(currentShopId);
  const isVatEnabled =
    currentShopSettings.vatEnabled !== false && currentShopSettings.enableVat !== false;

  const consignmentPcs = (state.consignment_stocks || []).reduce(
    (s, c) => s + (c.remainingQuantity || 0),
    0
  );

  // Top Pinned Quick Shortcuts (Always 1-click accessible)
  const topShortcuts: NavItem[] = useMemo(
    () =>
      [
        { id: 'dashboard' as ModuleId, label: 'Dashboard', icon: LayoutDashboard },
        { id: 'pos' as ModuleId, label: 'Sales / POS', icon: ShoppingCart },
        { id: 'invoices' as ModuleId, label: 'Invoices List', icon: FileText },
      ].filter((item) => isModuleAllowedForUser(activeUser, item.id)),
    [activeUser]
  );

  // Compact Collapsible Accordion Categories
  const accordionGroups: AccordionGroup[] = useMemo(() => {
    const groups: AccordionGroup[] = [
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
            badge: lowStockCount > 0 ? `${lowStockCount} Low` : undefined,
            badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
          },
          { id: 'imei', label: 'IMEI Management', icon: Smartphone },
          { id: 'accessories', label: 'Accessories', icon: Headphones },
          {
            id: 'consignment',
            label: 'Consignment Stock',
            icon: Handshake,
            badge: consignmentPcs > 0 ? `${consignmentPcs} pcs` : undefined,
            badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
          },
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
            badge: activeRepairsCount > 0 ? activeRepairsCount : undefined,
            badgeColor: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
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
            badge: overdueCustomerCount > 0 ? `${overdueCustomerCount} Due` : undefined,
            badgeColor: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
          },
          { id: 'reports', label: 'Reports & P&L', icon: BarChart3 },
          { id: 'owner_handover', label: 'Owner Handover', icon: HandCoins },
          ...(isVatEnabled
            ? [
                {
                  id: 'vat_report' as ModuleId,
                  label: 'VAT Report & Return',
                  icon: Calculator,
                  badge: '10% VAT',
                  badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
                },
              ]
            : []),
          { id: 'audit_log', label: 'Audit Log & Compliance', icon: ClipboardCheck },
        ],
      },
    ];

    return groups
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => isModuleAllowedForUser(activeUser, item.id)),
      }))
      .filter((group) => group.items.length > 0);
  }, [
    activeUser,
    lowStockCount,
    consignmentPcs,
    activeRepairsCount,
    overdueCustomerCount,
    isVatEnabled,
  ]);

  // Bottom Pinned Administration Shortcuts
  const bottomShortcuts: NavItem[] = useMemo(
    () =>
      [
        { id: 'users' as ModuleId, label: 'Staff & Roles', icon: ShieldCheck },
        { id: 'settings' as ModuleId, label: 'Shop Settings', icon: Settings },
        { id: 'backup' as ModuleId, label: 'Backup & Restore', icon: Database },
      ].filter((item) => isModuleAllowedForUser(activeUser, item.id)),
    [activeUser]
  );

  // Single-open accordion state: opening one group automatically minimizes any other open group.
  // Syncs strictly when currentModule actually changes (never hijacking user toggles on background re-renders).
  const [openGroupId, setOpenGroupId] = useState<string | null>(() => {
    const activeGroup = accordionGroups.find((g) =>
      g.items.some((item) => item.id === currentModule)
    );
    return activeGroup ? activeGroup.id : null;
  });

  const accordionGroupsRef = useRef(accordionGroups);
  accordionGroupsRef.current = accordionGroups;
  const prevModuleRef = useRef<ModuleId>(currentModule);
  const navRef = useRef<HTMLElement | null>(null);
  const groupRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (prevModuleRef.current === currentModule) return;
    prevModuleRef.current = currentModule;
    const activeGroup = accordionGroupsRef.current.find((g) =>
      g.items.some((item) => item.id === currentModule)
    );
    setOpenGroupId(activeGroup ? activeGroup.id : null);
  }, [currentModule]);

  useEffect(() => {
    if (!openGroupId) return;
    const timer = window.setTimeout(() => {
      const navEl = navRef.current;
      const groupEl = groupRefs.current[openGroupId];
      if (!navEl || !groupEl) return;
      const navRect = navEl.getBoundingClientRect();
      const groupRect = groupEl.getBoundingClientRect();
      if (groupRect.bottom > navRect.bottom) {
        const delta = Math.min(groupRect.bottom - navRect.bottom + 8, groupRect.top - navRect.top);
        if (delta > 0) {
          navEl.scrollBy({ top: delta, behavior: 'smooth' });
        }
      } else if (groupRect.top < navRect.top) {
        navEl.scrollBy({ top: groupRect.top - navRect.top - 8, behavior: 'smooth' });
      }
    }, 210);
    return () => window.clearTimeout(timer);
  }, [openGroupId]);

  const toggleGroup = (groupId: string) => {
    setOpenGroupId((prev) => (prev === groupId ? null : groupId));
  };

  return (
    <aside className="hidden lg:flex flex-col w-64 bg-slate-900 text-slate-300 border-r border-slate-800 h-screen sticky top-0 shrink-0 select-none">
      {/* Brand Header */}
      <div className="p-4 border-b border-slate-800/80 flex items-center gap-3">
        <img
          src="/quick-bill-logo.png"
          alt="QUICK BILL"
          className="w-10 h-10 rounded-xl object-contain shadow-md shadow-blue-500/20 shrink-0"
        />
        <div className="min-w-0">
          <h1 className="font-extrabold text-white text-base tracking-tight leading-none truncate">
            QUICK BILL
          </h1>
          <p className="text-[11px] text-slate-400 mt-1 font-medium truncate">
            {state.settings.address || state.settings.location || 'Point of Sale'}
          </p>
        </div>
      </div>

      {/* Compact Shortcut & Accordion Navigation */}
      <nav
        ref={navRef}
        className="flex-1 overflow-y-auto [overflow-anchor:none] px-3 py-3 space-y-2"
      >
        <div className="px-2 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-blue-300/75">
          Shop Menu
        </div>

        {/* Top Quick Shortcuts */}
        <div className="space-y-1">
          {topShortcuts.map((item) => {
            const Icon = item.icon;
            const isActive = currentModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-bold transition-colors duration-150 cursor-pointer ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/30'
                    : 'bg-slate-800/45 text-slate-200 hover:bg-slate-800 hover:text-white border border-slate-800/80'
                }`}
              >
                <span
                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                    isActive ? 'bg-white/20 text-white' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </span>
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Collapsible Category Accordions (Auto-minimize single open with smooth grid transition) */}
        {accordionGroups.length > 0 && (
          <div className="pt-1.5 border-t border-slate-800/80 space-y-1.5">
            {accordionGroups.map((group) => {
              const GroupIcon = group.icon;
              const isOpen = openGroupId === group.id;
              const hasActiveChild = group.items.some((item) => item.id === currentModule);

              return (
                <div
                  key={group.id}
                  ref={(el) => {
                    groupRefs.current[group.id] = el;
                  }}
                  className={`rounded-xl border transition-colors duration-200 overflow-hidden ${
                    hasActiveChild || isOpen
                      ? 'bg-slate-800/75 border-blue-500/35'
                      : 'bg-slate-800/45 border-slate-800/90 hover:border-slate-700/90'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.id)}
                    aria-expanded={isOpen}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left cursor-pointer hover:bg-slate-800/70 transition-colors duration-150"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${group.iconBoxClass}`}
                      >
                        <GroupIcon className="w-4 h-4" />
                      </span>
                      <span
                        className={`text-xs font-bold truncate transition-colors duration-150 ${
                          hasActiveChild || isOpen ? 'text-white' : 'text-slate-200'
                        }`}
                      >
                        {group.label}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[11px] font-mono tabular-nums font-semibold text-slate-400">
                        {group.items.length}
                      </span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                          isOpen ? 'rotate-180 text-slate-200' : ''
                        }`}
                      />
                    </div>
                  </button>

                  <div
                    aria-hidden={!isOpen}
                    className={`grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                      isOpen
                        ? 'grid-rows-[1fr] opacity-100'
                        : 'grid-rows-[0fr] opacity-0 pointer-events-none'
                    }`}
                  >
                    <div className="overflow-hidden min-h-0">
                      <div className="px-2 pb-2 pt-1 space-y-0.5 border-t border-slate-700/40 bg-slate-900/40">
                        {group.items.map((item) => {
                          const ItemIcon = item.icon;
                          const isActive = currentModule === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              tabIndex={isOpen ? 0 : -1}
                              onClick={() => onNavigate(item.id)}
                              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold transition-colors duration-150 cursor-pointer ${
                                isActive
                                  ? 'bg-blue-600 text-white shadow-xs shadow-blue-600/25'
                                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <ItemIcon
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    isActive ? 'text-white' : 'text-slate-400'
                                  }`}
                                />
                                <span className="truncate">{item.label}</span>
                              </div>

                              {item.badge && (
                                <span
                                  className={`text-[9.5px] px-1.5 py-0.5 rounded font-mono tabular-nums font-bold border shrink-0 ${
                                    isActive
                                      ? 'bg-white/20 text-white border-white/30'
                                      : item.badgeColor
                                  }`}
                                >
                                  {item.badge}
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

        {/* Bottom Pinned Admin Shortcuts */}
        {bottomShortcuts.length > 0 && (
          <div className="pt-1.5 border-t border-slate-800/80 space-y-1">
            {bottomShortcuts.map((item) => {
              const Icon = item.icon;
              const isActive = currentModule === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-bold transition-colors duration-150 cursor-pointer ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/30'
                      : 'text-slate-300 hover:bg-slate-800/75 hover:text-white'
                  }`}
                >
                  <span
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                      isActive ? 'bg-white/20 text-white' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </nav>

      {/* Quick Status / Hardware Bar */}
      <div className="p-3 border-t border-slate-800/80 bg-slate-950/40 text-[11px] text-slate-400">
        <div className="flex items-center justify-between mb-1">
          <span className="font-semibold text-slate-300">Terminal Ready</span>
          <span className="text-emerald-400 font-mono text-[10px]">ESC/POS 80mm</span>
        </div>
        <div className="flex items-center justify-between text-slate-500 text-[10px]">
          <span>VAT Rate</span>
          <span className="font-mono text-slate-400">10% Bahrain NBR</span>
        </div>
      </div>
    </aside>
  );
};
