import React from 'react';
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
  AlertCircle,
  Clock,
  Sparkles,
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

interface NavGroup {
  groupName: string;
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
  const isVatEnabled = currentShopSettings.vatEnabled !== false && currentShopSettings.enableVat !== false;

  const navGroups: NavGroup[] = [
    {
      groupName: 'Sales & POS',
      items: [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'pos', label: 'Sales / POS', icon: ShoppingCart },
        { id: 'salesmen', label: 'Field Sales / Agents', icon: Briefcase },
      ],
    },
    {
      groupName: 'Stock & Devices',
      items: [
        {
          id: 'inventory',
          label: 'Inventory & Stock',
          icon: Boxes,
          badge: lowStockCount > 0 ? `${lowStockCount} Low` : undefined,
          badgeColor: 'bg-amber-100 text-amber-800 border-amber-300',
        },
        { id: 'imei', label: 'IMEI Management', icon: Smartphone },
        { id: 'accessories', label: 'Accessories', icon: Headphones },
        { id: 'purchases', label: 'Purchase & PO', icon: Truck },
        { id: 'quick_purchase', label: 'Quick Purchase', icon: Zap },
        {
          id: 'consignment',
          label: 'Consignment Stock',
          icon: Handshake,
          badge:
            (state.consignment_stocks || []).length > 0
              ? `${(state.consignment_stocks || []).reduce((s, c) => s + c.remainingQuantity, 0)} pcs`
              : undefined,
          badgeColor: 'bg-amber-100 text-amber-800 border-amber-300',
        },
        { id: 'barcode_generator', label: 'Barcode Generator', icon: Barcode },
        { id: 'price_stock_checker', label: 'Price & IMEI Checker', icon: Tag },
        {
          id: 'item_history_adjustment',
          label: 'Item History & Adjustments',
          icon: History,
        },
      ],
    },
    {
      groupName: 'Services & CRM',
      items: [
        {
          id: 'repairs',
          label: 'Repair Management',
          icon: Wrench,
          badge: activeRepairsCount > 0 ? activeRepairsCount : undefined,
          badgeColor: 'bg-blue-100 text-blue-800 border-blue-300',
        },
        { id: 'warranty_lookup', label: 'Warranty Lookup', icon: ShieldCheck },
        { id: 'customers', label: 'Customers', icon: Users },
        { id: 'customers_parties', label: 'Customers & Parties', icon: UsersRound },
        { id: 'reminder_hub', label: 'Reminder Message Hub', icon: BellRing },
        { id: 'suppliers', label: 'Suppliers', icon: Building2 },
      ],
    },
    {
      groupName: 'Finance & Accounts',
      items: [
        { id: 'cash_bank', label: 'Cash & Bank', icon: Landmark },
        { id: 'expenses', label: 'Expenses', icon: Receipt },
        {
          id: 'payments',
          label: 'Payments & Due',
          icon: Wallet,
          badge: overdueCustomerCount > 0 ? `${overdueCustomerCount} Due` : undefined,
          badgeColor: 'bg-rose-100 text-rose-800 border-rose-300',
        },
        { id: 'invoices', label: 'Invoices', icon: FileText },
        { id: 'reports', label: 'Reports & P&L', icon: BarChart3 },
        { id: 'owner_handover', label: 'Owner Handover', icon: HandCoins },
        ...(isVatEnabled
          ? [
              {
                id: 'vat_report' as ModuleId,
                label: 'VAT Report & Return',
                icon: Calculator,
                badge: '10% VAT',
                badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-300',
              },
            ]
          : []),
      ],
    },
    {
      groupName: 'Administration',
      items: [
        { id: 'audit_log', label: 'Audit Log & Compliance', icon: ClipboardCheck },
        { id: 'settings', label: 'Settings', icon: Settings },
        { id: 'users', label: 'User Management', icon: ShieldCheck },
        { id: 'backup', label: 'Backup & Restore', icon: Database },
      ],
    },
  ];

  const filteredNavGroups = navGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => isModuleAllowedForUser(activeUser, item.id)),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <aside className="hidden lg:flex flex-col w-64 bg-slate-900 text-slate-300 border-r border-slate-800 h-screen sticky top-0 shrink-0 select-none">
      {/* Brand Header */}
      <div className="p-4 border-b border-slate-800/80 flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center text-white font-black shadow-md shadow-blue-500/20">
          <Smartphone className="w-5 h-5" />
        </div>
        <div>
          <h1 className="font-extrabold text-white text-base tracking-tight leading-none">
            QUICK BILL
          </h1>
          <p className="text-[11px] text-slate-400 mt-1 flex items-center gap-1 font-medium">
            <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
            {state.settings.address || state.settings.location || 'Point of Sale'}
          </p>
        </div>
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
        {filteredNavGroups.map((group) => (
          <div key={group.groupName} className="space-y-1">
            <div className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {group.groupName}
            </div>
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive = currentModule === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-all duration-150 group ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/30'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Icon
                      className={`w-4 h-4 transition-colors ${
                        isActive ? 'text-white' : 'text-slate-400 group-hover:text-slate-200'
                      }`}
                    />
                    <span>{item.label}</span>
                  </div>

                  {item.badge && (
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold border ${item.badgeColor}`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Quick Status / Hardware Bar */}
      <div className="p-3 border-t border-slate-800/80 bg-slate-950/40 text-[11px] text-slate-400">
        <div className="flex items-center justify-between mb-1.5">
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
