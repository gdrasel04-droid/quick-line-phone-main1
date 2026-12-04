import React from 'react';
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

  const allModules: { id: ModuleId; label: string; icon: React.ElementType; group: string }[] = [
    { id: 'dashboard', label: '1. Dashboard', icon: LayoutDashboard, group: 'Core' },
    { id: 'pos', label: '2. Sales / POS', icon: ShoppingCart, group: 'Core' },
    { id: 'salesmen', label: 'Field Sales & Agents', icon: Briefcase, group: 'Core' },
    { id: 'inventory', label: '3. Inventory & Stock', icon: Boxes, group: 'Stock & Devices' },
    { id: 'imei', label: '4. Mobile IMEI Tracking', icon: Smartphone, group: 'Stock & Devices' },
    { id: 'accessories', label: '5. Accessories Stock', icon: Headphones, group: 'Stock & Devices' },
    { id: 'purchases', label: '6. Purchase Orders', icon: Truck, group: 'Stock & Devices' },
    { id: 'quick_purchase', label: 'Quick Purchase', icon: Zap, group: 'Stock & Devices' },
    { id: 'consignment', label: 'Consignment Stock', icon: Handshake, group: 'Stock & Devices' },
    { id: 'barcode_generator', label: 'Barcode Generator', icon: Barcode, group: 'Stock & Devices' },
    { id: 'price_stock_checker', label: 'Price & IMEI Checker', icon: Tag, group: 'Stock & Devices' },
    { id: 'item_history_adjustment', label: 'Item History & Adjustments', icon: History, group: 'Stock & Devices' },
    { id: 'customers', label: '7. Customers', icon: Users, group: 'CRM & Services' },
    { id: 'customers_parties', label: 'Customers & Parties', icon: UsersRound, group: 'CRM & Services' },
    { id: 'reminder_hub', label: 'Reminder Message Hub', icon: BellRing, group: 'CRM & Services' },
    { id: 'suppliers', label: '8. Suppliers', icon: Building2, group: 'CRM & Services' },
    { id: 'repairs', label: '9. Repair Management', icon: Wrench, group: 'CRM & Services' },
    { id: 'warranty_lookup', label: 'Warranty Lookup', icon: ShieldCheck, group: 'CRM & Services' },
    { id: 'cash_bank', label: 'Cash & Bank', icon: Landmark, group: 'Finance & Ledger' },
    { id: 'expenses', label: '10. Expenses', icon: Receipt, group: 'Finance & Ledger' },
    { id: 'payments', label: '11. Payments & Due', icon: Wallet, group: 'Finance & Ledger' },
    { id: 'invoices', label: '12. Invoices & Receipts', icon: FileText, group: 'Finance & Ledger' },
    { id: 'reports', label: '13. Reports & P&L', icon: BarChart3, group: 'Finance & Ledger' },
    { id: 'owner_handover', label: 'Owner Handover', icon: HandCoins, group: 'Finance & Ledger' },
    ...(isVatEnabled
      ? [{ id: 'vat_report' as ModuleId, label: 'VAT Report & Return', icon: Calculator, group: 'Finance & Ledger' }]
      : []),
    { id: 'audit_log', label: 'Audit Log & History', icon: ClipboardCheck, group: 'System' },
    { id: 'settings', label: '14. Settings', icon: Settings, group: 'System' },
    { id: 'users', label: '15. User Management', icon: ShieldCheck, group: 'System' },
    { id: 'backup', label: '16. Backup & Restore', icon: Database, group: 'System' },
  ];

  const allowedModules = allModules.filter((m) => isModuleAllowedForUser(activeUser, m.id));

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
            className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl transition-colors min-h-[44px] min-w-[64px] bg-blue-600 text-white shadow-sm font-semibold`}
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
              <span className="absolute top-1 right-2 w-2 h-2 rounded-full bg-amber-500"></span>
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
              <div className="flex items-center gap-2.5">
                <img
                  src="/quick-bill-logo.png"
                  alt="QUICK BILL"
                  className="w-9 h-9 rounded-xl object-contain shrink-0"
                />
                <div>
                  <div className="font-extrabold text-base tracking-tight text-white">
                    QUICK BILL
                  </div>
                  <div className="text-xs text-slate-400">
                    {state.settings.storeName} • {permissions.roleLabel}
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

            <div className="flex-1 overflow-y-auto p-3 space-y-1">
              <div className="px-3 py-1 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                {permissions.roleLabel} Allowed Modules
              </div>

              {allowedModules.map((m) => {
                const Icon = m.icon;
                const isActive = currentModule === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSelect(m.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left text-sm font-semibold transition-colors min-h-[44px] ${
                      isActive
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                    <span className="flex-1 truncate">{m.label}</span>
                    {m.id === 'payments' && outstandingDueCount > 0 && (
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-500 text-slate-900 shrink-0">
                        {outstandingDueCount}
                      </span>
                    )}
                    {m.id === 'repairs' && metrics.activeRepairsCount > 0 && (
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-blue-500 text-white shrink-0">
                        {metrics.activeRepairsCount}
                      </span>
                    )}
                    {m.id === 'inventory' && metrics.lowStockProducts.length > 0 && (
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-rose-500 text-white shrink-0">
                        {metrics.lowStockProducts.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="p-4 border-t border-slate-800 bg-slate-950 text-xs text-slate-400">
              <div className="font-semibold text-slate-300">{state.settings.storeName}</div>
              <div className="text-[11px] text-slate-500">Commercial Registration: {state.settings.crNumber}</div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
