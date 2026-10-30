import React, { useState, useEffect } from 'react';
import { ModuleId, Sale, RepairTicket, HeldCart } from './types';
import { useStorage } from './hooks/useStorage';
import { useFirebaseAuth } from './hooks/useFirebaseAuth';
import { isModuleAllowedForUser, getDefaultModuleForUser } from './services/storage';
import { LoginPage } from './components/auth/LoginPage';
import { Sidebar } from './components/common/Sidebar';
import { Header } from './components/common/Header';
import { MobileNav } from './components/common/MobileNav';
import { PrintInvoiceModal } from './components/common/PrintInvoiceModal';
import { NewSaleModal } from './modules/POS/components/NewSaleModal';
import { NewPurchaseModal } from './modules/Purchases/components/NewPurchaseModal';

// 16 Business Modules
import { DashboardView } from './modules/Dashboard/DashboardView';
import { POSView } from './modules/POS/POSView';
import { InventoryView } from './modules/Inventory/InventoryView';
import { IMEIView } from './modules/IMEI/IMEIView';
import { AccessoriesView } from './modules/Accessories/AccessoriesView';
import { PurchasesView } from './modules/Purchases/PurchasesView';
import { CustomersView } from './modules/Customers/CustomersView';
import { SuppliersView } from './modules/Suppliers/SuppliersView';
import { RepairsView } from './modules/Repairs/RepairsView';
import { ExpensesView } from './modules/Expenses/ExpensesView';
import { PaymentsDueView } from './modules/PaymentsDue/PaymentsDueView';
import { InvoicesView } from './modules/Invoices/InvoicesView';
import { ReportsView } from './modules/Reports/ReportsView';
import { SettingsView } from './modules/Settings/SettingsView';
import { UsersView } from './modules/Users/UsersView';
import { BackupView } from './modules/Backup/BackupView';
import { SalesmenView } from './modules/Salesmen/SalesmenView';
import { CashBankView } from './modules/CashBank/CashBankView';
import { BarcodeGeneratorView } from './modules/BarcodeGenerator/BarcodeGeneratorView';
import { ConsignmentView } from './modules/Consignment/ConsignmentView';
import { ItemHistoryAdjustmentView } from './modules/Inventory/components/ItemHistoryAdjustmentView';
import { WarrantyLookupView } from './modules/WarrantyLookup/WarrantyLookupView';
import { PriceStockCheckerView } from './modules/PriceStockChecker/PriceStockCheckerView';
import { VATReportView } from './modules/VATReport/VATReportView';

import { CheckCircle2, X } from 'lucide-react';

export default function App() {
  const [currentModule, setCurrentModule] = useState<ModuleId>('dashboard');
  const [previousModule, setPreviousModule] = useState<ModuleId>('dashboard');
  const [inventoryInitialTab, setInventoryInitialTab] = useState<any>(undefined);
  const [barcodeInitialProductId, setBarcodeInitialProductId] = useState<string | undefined>(undefined);
  const [barcodeSessionKey, setBarcodeSessionKey] = useState<number>(0);
  const [itemHistoryInitialProductId, setItemHistoryInitialProductId] = useState<string | undefined>(undefined);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [globalNewSaleOpen, setGlobalNewSaleOpen] = useState(false);
  const [globalNewSaleMinimized, setGlobalNewSaleMinimized] = useState(false);
  const [restoredHeldCart, setRestoredHeldCart] = useState<HeldCart | null>(null);
  const [saleSessionKey, setSaleSessionKey] = useState<number>(0);
  const [globalNewPurchaseOpen, setGlobalNewPurchaseOpen] = useState(false);
  const [globalNewPurchaseMinimized, setGlobalNewPurchaseMinimized] = useState(false);
  const [purchaseSessionKey, setPurchaseSessionKey] = useState<number>(0);

  const { state, storage, activeUser } = useStorage();
  const { user, isAuthenticated, loading, logout } = useFirebaseAuth();
  const permissions = storage.getUserPermissions(activeUser);

  // Automatically sign out if an account or its assigned shop is deactivated
  useEffect(() => {
    if (activeUser && isAuthenticated) {
      const isSuper =
        permissions.isSuperAdmin ||
        activeUser.role === 'super_admin' ||
        (activeUser.email || '').trim().toLowerCase() === 'gdrasel04@gmail.com';
      if (!isSuper && (activeUser.active === false || storage.isUserShopDeactivated(activeUser))) {
        logout();
      }
    }
  }, [activeUser, state.branches, isAuthenticated, permissions.isSuperAdmin, logout, storage]);

  // Sync current module with allowed roles
  useEffect(() => {
    if (activeUser && !isModuleAllowedForUser(activeUser, currentModule)) {
      const defaultMod = getDefaultModuleForUser(activeUser);
      setCurrentModule(defaultMod);
    }
  }, [state.activeUserId, activeUser?.id, activeUser?.role]);

  const navigateToModule = (mod: ModuleId, tabOrId?: string) => {
    if (activeUser && !isModuleAllowedForUser(activeUser, mod)) {
      showToast(`Access Restricted: ${permissions.roleLabel} cannot access this section.`);
      return;
    }
    if (mod !== 'barcode_generator') {
      setPreviousModule(mod);
      setBarcodeInitialProductId(undefined);
    } else {
      setBarcodeInitialProductId(tabOrId);
      setBarcodeSessionKey((prev) => prev + 1);
    }
    if (mod === 'inventory' && tabOrId) {
      setInventoryInitialTab(tabOrId);
    }
    if (mod === 'item_history_adjustment' && tabOrId) {
      setItemHistoryInitialProductId(tabOrId);
    }
    setCurrentModule(mod);
  };

  const handleOpenNewSale = () => {
    if (!permissions.canProcessPOS) {
      showToast('Access Restricted: Your role cannot process sales transactions.');
      return;
    }
    // If a sale was intentionally minimized, restore it with its preserved items; otherwise open a clean sale window
    setGlobalNewSaleMinimized(false);
    setGlobalNewSaleOpen(true);
  };

  const handleOpenNewPurchase = () => {
    if (!permissions.canManageStockAndPurchases) {
      showToast('Access Restricted: Your role cannot manage purchases.');
      return;
    }
    // If a purchase was intentionally minimized, restore it with its preserved items; otherwise open purchase window
    setGlobalNewPurchaseMinimized(false);
    setGlobalNewPurchaseOpen(true);
  };
  const [printModalData, setPrintModalData] = useState<{
    sale?: Sale | null;
    repairTicket?: RepairTicket | null;
    autoPrintThermal?: boolean;
    autoSendWhatsApp?: boolean;
  } | null>(null);
  const [lastCompletedSale, setLastCompletedSale] = useState<Sale | null>(null);

  // Global Keyboard Shortcuts (Requirements B.20, B.21, B.22, B.23, B.24, B.28, B.29):
  // - Ctrl + Z: Minimize/restore the current Sale window using the existing Sale Minimize system without clearing data
  // - Ctrl + M: Open the existing Full Due / Customer Due view (payments module)
  // - Ctrl + W: Send the current/completed Invoice through the existing WhatsApp Invoice workflow
  // - Ctrl + P: Direct 80mm Thermal Print using the saved Thermal Printer
  useEffect(() => {
    const handleGlobalShortcuts = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;

      const keyLower = (e.key || '').toLowerCase();
      const code = e.code || '';

      // 1. Ctrl + Z: Minimize / Restore current Sale window (Requirements 20 & 21)
      if (keyLower === 'z' || code === 'KeyZ') {
        if (globalNewSaleOpen) {
          e.preventDefault();
          e.stopPropagation();
          setGlobalNewSaleOpen(false);
          setGlobalNewSaleMinimized(true);
          return;
        }
        if (globalNewSaleMinimized) {
          e.preventDefault();
          e.stopPropagation();
          setGlobalNewSaleMinimized(false);
          setGlobalNewSaleOpen(true);
          return;
        }
      }

      // 2. Ctrl + M: Open existing Full Due / Customer Due view (Requirement 22)
      if (keyLower === 'm' || code === 'KeyM') {
        e.preventDefault();
        e.stopPropagation();
        if (globalNewSaleOpen) {
          setGlobalNewSaleOpen(false);
          setGlobalNewSaleMinimized(true);
        }
        if (globalNewPurchaseOpen) {
          setGlobalNewPurchaseOpen(false);
          setGlobalNewPurchaseMinimized(true);
        }
        navigateToModule('payments');
        return;
      }

      // 3. Ctrl + W: Send current/completed Invoice through existing WhatsApp Invoice workflow (Requirement 23)
      if (keyLower === 'w' || code === 'KeyW') {
        // If PrintInvoiceModal is open, its own listener handles Ctrl+W
        if (printModalData?.sale || printModalData?.repairTicket) {
          return;
        }
        // If NewSaleModal is open, its own listener handles Ctrl+W if cart has items
        if (globalNewSaleOpen) {
          return;
        }
        const targetSale = lastCompletedSale || state.sales?.[0] || null;
        if (targetSale) {
          e.preventDefault();
          e.stopPropagation();
          setPrintModalData({
            sale: targetSale,
            autoSendWhatsApp: true,
          });
        }
        return;
      }

      // 4. Ctrl + P: Direct 80mm Thermal Print using saved Thermal Printer (Requirement 24)
      if (keyLower === 'p' || code === 'KeyP') {
        // If PrintInvoiceModal is already open, its own capture listener handles Ctrl+P directly
        if (printModalData?.sale || printModalData?.repairTicket) {
          return;
        }
        // If NewSaleModal is open, its own listener handles Ctrl+P if cart has items
        if (globalNewSaleOpen) {
          return;
        }
        const targetSale = lastCompletedSale || state.sales?.[0] || null;
        if (targetSale) {
          e.preventDefault();
          e.stopPropagation();
          setPrintModalData({
            sale: targetSale,
            autoPrintThermal: true,
          });
        }
      }
    };
    window.addEventListener('keydown', handleGlobalShortcuts);
    return () => window.removeEventListener('keydown', handleGlobalShortcuts);
  }, [
    printModalData,
    lastCompletedSale,
    state.sales,
    globalNewSaleOpen,
    globalNewSaleMinimized,
    globalNewPurchaseOpen,
  ]);

  // Quick toast auto-dismiss
  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => {
      setToastMessage(null);
    }, 4000);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
  };

  const handleSaleCompleted = (
    sale: Sale,
    andPrint?: boolean,
    andWhatsApp?: boolean,
    openInvoiceModal: boolean = true
  ) => {
    setGlobalNewSaleMinimized(false);
    setLastCompletedSale(sale);
    if (openInvoiceModal || andPrint || andWhatsApp) {
      setPrintModalData({
        sale,
        autoPrintThermal: Boolean(andPrint),
        autoSendWhatsApp: Boolean(andWhatsApp),
      });
    }
    showToast(
      andWhatsApp
        ? `Sale ${sale.invoiceNumber} completed — sending invoice & PDF on WhatsApp!`
        : andPrint
        ? `Sale ${sale.invoiceNumber} completed — printing 80mm thermal receipt!`
        : `Sale ${sale.invoiceNumber} recorded successfully!`
    );
  };

  const renderCurrentModule = () => {
    if (activeUser && !isModuleAllowedForUser(activeUser, currentModule)) {
      const def = getDefaultModuleForUser(activeUser);
      return (
        <div className="bg-white rounded-2xl p-8 border border-slate-200 text-center max-w-md mx-auto my-12 shadow-sm">
          <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-3">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-slate-800">Section Restricted</h2>
          <p className="text-xs text-slate-500 mt-1">
            Your role as <strong>{permissions.roleLabel}</strong> is not permitted to access this module.
          </p>
          <button
            type="button"
            onClick={() => setCurrentModule(def)}
            className="mt-4 px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-xl hover:bg-blue-700 transition-colors"
          >
            Return to {def.toUpperCase()}
          </button>
        </div>
      );
    }

    switch (currentModule) {
      case 'dashboard':
        return (
          <DashboardView
            onNavigate={(mod) => navigateToModule(mod)}
            onViewSaleReceipt={(sale) => setPrintModalData({ sale })}
            onViewRepairTicket={(ticket) => setPrintModalData({ repairTicket: ticket })}
            onOpenNewSale={handleOpenNewSale}
            onOpenNewPurchase={handleOpenNewPurchase}
          />
        );
      case 'pos':
        return (
          <POSView
            onSaleCompleted={handleSaleCompleted}
            onOpenNewSale={handleOpenNewSale}
            onRestoreHeldCart={(cart) => {
              setRestoredHeldCart(cart);
              setGlobalNewSaleMinimized(false);
              setGlobalNewSaleOpen(true);
            }}
          />
        );
      case 'inventory':
        return (
          <InventoryView
            initialTab={inventoryInitialTab}
            onNavigate={(mod, tabOrId) => navigateToModule(mod as ModuleId, tabOrId)}
          />
        );
      case 'imei':
        return (
          <IMEIView
            onNavigate={(mod, tabOrId) => navigateToModule(mod as ModuleId, tabOrId)}
          />
        );
      case 'accessories':
        return (
          <AccessoriesView
            onNavigate={(mod, tabOrId) => navigateToModule(mod as ModuleId, tabOrId)}
          />
        );
      case 'purchases':
        return <PurchasesView onOpenNewPurchase={handleOpenNewPurchase} />;
      case 'consignment':
        return <ConsignmentView />;
      case 'customers':
        return <CustomersView />;
      case 'suppliers':
        return <SuppliersView />;
      case 'repairs':
        return (
          <RepairsView
            onNavigate={(mod, tab) => navigateToModule(mod as any, tab)}
          />
        );
      case 'warranty_lookup':
        return (
          <WarrantyLookupView
            onPrintInvoice={(sale) => setPrintModalData({ sale })}
            onNavigate={(mod, tabOrId) => navigateToModule(mod, tabOrId)}
          />
        );
      case 'price_stock_checker':
        return (
          <PriceStockCheckerView
            onOpenNewSale={handleOpenNewSale}
            onNavigate={(mod, tabOrId) => navigateToModule(mod, tabOrId)}
          />
        );
      case 'expenses':
        return <ExpensesView />;
      case 'payments':
        return <PaymentsDueView />;
      case 'invoices':
        return (
          <InvoicesView
            onPrintInvoice={(sale, options) =>
              setPrintModalData({
                sale,
                autoSendWhatsApp: Boolean(options?.autoSendWhatsApp),
              })
            }
          />
        );
      case 'reports':
        return <ReportsView />;
      case 'vat_report':
        return (
          <VATReportView
            initialTab="vat_report"
            onNavigateToSettings={() => navigateToModule('settings')}
            onPrintInvoice={(sale) => setPrintModalData({ sale })}
          />
        );
      case 'audit_log':
        return (
          <VATReportView
            initialTab="audit_log"
            onNavigateToSettings={() => navigateToModule('settings')}
            onPrintInvoice={(sale) => setPrintModalData({ sale })}
          />
        );
      case 'settings':
        return <SettingsView />;
      case 'users':
        return <UsersView />;
      case 'backup':
        return <BackupView />;
      case 'salesmen':
        return (
          <SalesmenView
            onPrintSale={(sale) => setPrintModalData({ sale })}
            onOpenNewSale={handleOpenNewSale}
          />
        );
      case 'cash_bank':
        return <CashBankView onNavigateModule={(mod) => navigateToModule(mod as ModuleId)} />;
      case 'barcode_generator':
        return (
          <BarcodeGeneratorView
            key={`barcode-session-${barcodeSessionKey}`}
            onNavigate={(mod, tab) => navigateToModule(mod, tab)}
            initialProductId={barcodeInitialProductId}
            onClearInitialProduct={() => setBarcodeInitialProductId(undefined)}
            onCloseGenerator={() => {
              setBarcodeInitialProductId(undefined);
              setCurrentModule(previousModule || 'dashboard');
            }}
          />
        );
      case 'item_history_adjustment':
        return (
          <ItemHistoryAdjustmentView
            products={state.products}
            movements={state.stock_movements || []}
            sales={state.sales || []}
            purchases={state.purchases || []}
            selectedProductId={itemHistoryInitialProductId}
            onSelectProduct={(id) => setItemHistoryInitialProductId(id)}
            onStartAdjustment={() => {}}
            onNavigate={(mod, tabOrId) => navigateToModule(mod as ModuleId, tabOrId)}
            onOpenNewSale={handleOpenNewSale}
            onOpenNewPurchase={handleOpenNewPurchase}
          />
        );
      default:
        return (
          <DashboardView
            onNavigate={(mod) => navigateToModule(mod)}
            onViewSaleReceipt={(sale) => setPrintModalData({ sale })}
            onViewRepairTicket={(ticket) => setPrintModalData({ repairTicket: ticket })}
            onOpenNewSale={handleOpenNewSale}
            onOpenNewPurchase={handleOpenNewPurchase}
          />
        );
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-4">
        <div className="w-10 h-10 border-4 border-blue-500/20 border-t-blue-500 rounded-full animate-spin mb-4" />
        <div className="text-white text-sm font-semibold tracking-wide">Quick Line Phone</div>
        <div className="text-slate-400 text-xs mt-1">Initializing secure session...</div>
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return <LoginPage />;
  }

  return (
    <div className="min-h-screen bg-slate-100 font-sans text-slate-900 flex flex-col antialiased selection:bg-blue-600 selection:text-white">
      {/* App Shell with Desktop Sidebar */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Sidebar (Desktop: lg+) */}
        <Sidebar
          currentModule={currentModule}
          onNavigate={(mod) => navigateToModule(mod)}
        />

        {/* Main Content Viewport */}
        <div className="flex-1 flex flex-col min-w-0 h-screen overflow-y-auto">
          {/* Top Bar Header */}
          <Header
            currentModule={currentModule}
            onNavigate={(mod) => navigateToModule(mod)}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            onOpenNewSale={handleOpenNewSale}
            onOpenNewPurchase={handleOpenNewPurchase}
          />

          {/* Module Content Container */}
          <main className="flex-1 p-4 lg:p-6 pb-24 lg:pb-10 max-w-7xl w-full mx-auto">
            {renderCurrentModule()}
          </main>
        </div>
      </div>

      {/* Global Desktop Transaction Modals (Accessible app-wide) */}
      <NewSaleModal
        key={`sale-session-${saleSessionKey}`}
        isOpen={globalNewSaleOpen}
        isMinimized={globalNewSaleMinimized}
        onMinimize={() => {
          // Requirement 8 & 9: Intentionally minimizing keeps temporary session data intact
          setGlobalNewSaleOpen(false);
          setGlobalNewSaleMinimized(true);
        }}
        onRestore={() => {
          setGlobalNewSaleMinimized(false);
          setGlobalNewSaleOpen(true);
        }}
        onClose={() => {
          // Requirement 1, 3, 9: Closing with X clears temporary session data completely
          setGlobalNewSaleOpen(false);
          setGlobalNewSaleMinimized(false);
          setRestoredHeldCart(null);
          setSaleSessionKey((prev) => prev + 1);
        }}
        onSaleCompleted={(sale, andPrint, andWhatsApp, openInvoiceModal) => {
          handleSaleCompleted(sale, andPrint, andWhatsApp, openInvoiceModal ?? false);
        }}
        initialHeldCart={restoredHeldCart}
        onHeldCartRestored={() => setRestoredHeldCart(null)}
        onNavigate={(mod, tabOrId) => navigateToModule(mod as ModuleId, tabOrId)}
      />

      <NewPurchaseModal
        key={`purchase-session-${purchaseSessionKey}`}
        isOpen={globalNewPurchaseOpen}
        isMinimized={globalNewPurchaseMinimized}
        offsetBottom={globalNewSaleMinimized}
        onMinimize={() => {
          // Requirement A.1 - A.10: Minimize hides the Purchase window without closing or clearing it
          setGlobalNewPurchaseOpen(false);
          setGlobalNewPurchaseMinimized(true);
        }}
        onRestore={() => {
          setGlobalNewPurchaseMinimized(false);
          setGlobalNewPurchaseOpen(true);
        }}
        onClose={() => {
          // Requirement A.9: X/Close and Minimize remain separate actions
          setGlobalNewPurchaseOpen(false);
          setGlobalNewPurchaseMinimized(false);
          setPurchaseSessionKey((prev) => prev + 1);
        }}
        onPurchaseCreated={(po) => {
          setGlobalNewPurchaseMinimized(false);
          showToast(`Purchase ${po?.purchaseNumber || ''} recorded successfully!`);
        }}
      />

      {/* Mobile Navigation Drawer & Bottom Bar (iPhone / Android) */}
      <MobileNav
        currentModule={currentModule}
        onNavigate={(mod) => navigateToModule(mod)}
        isOpen={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
      />

      {/* Universal Receipt / Invoice Print Modal */}
      {printModalData && (
        <PrintInvoiceModal
          sale={printModalData.sale}
          repairTicket={printModalData.repairTicket}
          autoPrintThermal={printModalData.autoPrintThermal}
          autoSendWhatsApp={printModalData.autoSendWhatsApp}
          onClose={() => {
            setPrintModalData(null);
            // Requirement 1 & 3: When a completed Sale is closed using X/Close, ensure temporary sale session is clean
            if (!globalNewSaleMinimized && !globalNewSaleOpen) {
              setSaleSessionKey((prev) => prev + 1);
            }
          }}
        />
      )}

      {/* Notification Toast */}
      {toastMessage && (
        <div className="fixed bottom-20 lg:bottom-6 right-6 z-50 flex items-center gap-3 px-4 py-3 bg-slate-900 text-white rounded-xl shadow-xl border border-slate-700 animate-in fade-in slide-in-from-bottom-4">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <span className="text-xs font-semibold">{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="p-1 text-slate-400 hover:text-white rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
