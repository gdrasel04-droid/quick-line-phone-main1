import React, { useState, useEffect } from 'react';
import './firebase';
import { syncService } from './services/syncService';
import { ModuleId, Sale, RepairTicket, HeldCart } from './types';
import { useStorage } from './hooks/useStorage';
import { useFirebaseAuth } from './hooks/useFirebaseAuth';
import { isModuleAllowedForUser, getDefaultModuleForUser } from './services/storage';
import {
  clearLastBlockedLicenseInfo,
  isSuperAdminEmail,
} from './services/authService';
import {
  getActivePasscodeConfig,
  isPasscodeSessionUnlocked,
  clearPasscodeSessionUnlock,
} from './services/passcodeService';
import { LoginPage } from './components/auth/LoginPage';
import { LicenseExpiredScreen } from './components/auth/LicenseExpiredScreen';
import { PasscodeLockScreen } from './components/common/PasscodeLockScreen';
import { Sidebar } from './components/common/Sidebar';
import { Header } from './components/common/Header';
import { MobileNav } from './components/common/MobileNav';
import { PrintInvoiceModal } from './components/common/PrintInvoiceModal';
import { NewSaleModal } from './modules/POS/components/NewSaleModal';
import { QuickSaleModal } from './modules/POS/components/QuickSaleModal';
import { NewPurchaseModal } from './modules/Purchases/components/NewPurchaseModal';

// 16 Business Modules
import { DashboardView } from './modules/Dashboard/DashboardView';
import { POSView } from './modules/POS/POSView';
import { InventoryView } from './modules/Inventory/InventoryView';
import { IMEIView } from './modules/IMEI/IMEIView';
import { AccessoriesView } from './modules/Accessories/AccessoriesView';
import { PurchasesView } from './modules/Purchases/PurchasesView';
import { QuickPurchaseView } from './modules/QuickPurchase/QuickPurchaseView';
import { CustomersView } from './modules/Customers/CustomersView';
import { CustomersPartiesView } from './modules/CustomersParties/CustomersPartiesView';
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
import { OwnerHandoverView } from './modules/OwnerHandover/OwnerHandoverView';
import { ReminderMessageHubView } from './modules/ReminderHub/ReminderMessageHubView';

import { CheckCircle2, AlertCircle, X } from 'lucide-react';
import { isDesktopApp } from './services/desktopBridgeService';
import { WHATSAPP_TOAST_EVENT, WhatsAppToastDetail } from './utils/whatsappToast';

export default function AuthenticatedApp() {
  const [currentModule, setCurrentModule] = useState<ModuleId>('dashboard');
  const [previousModule, setPreviousModule] = useState<ModuleId>('dashboard');
  const [inventoryInitialTab, setInventoryInitialTab] = useState<any>(undefined);
  const [reportsInitialTab, setReportsInitialTab] = useState<any>(undefined);
  const [reportsInitialLocationId, setReportsInitialLocationId] = useState<string | undefined>(undefined);
  const [barcodeInitialProductId, setBarcodeInitialProductId] = useState<string | undefined>(undefined);
  const [barcodeSessionKey, setBarcodeSessionKey] = useState<number>(0);
  const [itemHistoryInitialProductId, setItemHistoryInitialProductId] = useState<string | undefined>(undefined);
  const [pendingOpenInvoiceId, setPendingOpenInvoiceId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [waToast, setWaToast] = useState<WhatsAppToastDetail | null>(null);
  const [globalNewSaleOpen, setGlobalNewSaleOpen] = useState(false);
  const [globalNewSaleMinimized, setGlobalNewSaleMinimized] = useState(false);
  const [restoredHeldCart, setRestoredHeldCart] = useState<HeldCart | null>(null);
  const [saleSessionKey, setSaleSessionKey] = useState<number>(0);
  const [globalQuickSaleOpen, setGlobalQuickSaleOpen] = useState(false);
  const [globalQuickSaleMinimized, setGlobalQuickSaleMinimized] = useState(false);
  const [quickSaleSessionKey, setQuickSaleSessionKey] = useState<number>(0);
  const [globalNewPurchaseOpen, setGlobalNewPurchaseOpen] = useState(false);
  const [globalNewPurchaseMinimized, setGlobalNewPurchaseMinimized] = useState(false);
  const [purchaseSessionKey, setPurchaseSessionKey] = useState<number>(0);

  const { state, storage, activeUser } = useStorage();
  const { user, isAuthenticated, loading, logout } = useFirebaseAuth();
  const permissions = storage.getUserPermissions(activeUser);

  const isSuperUser =
    isSuperAdminEmail(user?.email) ||
    (permissions.isSuperAdmin && isSuperAdminEmail(activeUser?.email));

  const blockedLicenseInfo =
    isAuthenticated && !isSuperUser
      ? storage.getBlockedShopLicenseForUser(activeUser)
      : null;

  // Optional 4-Digit App Passcode Protection
  const activeShopId = storage.getActiveShopId();
  const passcodeConfig = getActivePasscodeConfig(activeUser, activeShopId);
  const [isPasscodeLocked, setIsPasscodeLocked] = useState<boolean>(() => {
    if (!passcodeConfig.isConfigured) return false;
    return !isPasscodeSessionUnlocked(passcodeConfig.targetId);
  });

  // Verify authoritative server shop license & clock on session boot/refresh for non-super-admins
  useEffect(() => {
    if (!isAuthenticated || isSuperUser || syncService.isCircuitBreakerOpen()) return;
    const targetShopId = activeUser?.shopId || activeShopId;
    if (targetShopId && targetShopId !== 'all' && (typeof navigator === 'undefined' || navigator.onLine)) {
      void syncService.fetchShopFromCloud(targetShopId, { fromServer: true });
    }
  }, [isAuthenticated, isSuperUser, activeUser?.shopId, activeShopId]);

  // Keep passcode lock synchronized with user / shop changes
  useEffect(() => {
    if (passcodeConfig.isConfigured) {
      const unlocked = isPasscodeSessionUnlocked(passcodeConfig.targetId);
      setIsPasscodeLocked(!unlocked);
    } else {
      setIsPasscodeLocked(false);
    }
  }, [passcodeConfig.isConfigured, passcodeConfig.targetId, state.activeUserId, state.activeShopId]);

  // Automatically sign out ONLY if user account itself or shop is explicitly deactivated (not license expiry/suspension, which shows LicenseExpiredScreen)
  useEffect(() => {
    if (activeUser && isAuthenticated && !isSuperUser) {
      if (activeUser.active === false) {
        logout();
        return;
      }
      const lic = storage.getBlockedShopLicenseForUser(activeUser);
      if (lic && lic.blockReason === 'deactivated') {
        logout();
      }
    }
  }, [activeUser, state.branches, isAuthenticated, isSuperUser, logout, storage]);

  // Sync current module with allowed roles and shop subscription plan/overrides
  useEffect(() => {
    if (activeUser && !isModuleAllowedForUser(activeUser, currentModule)) {
      const defaultMod = getDefaultModuleForUser(activeUser);
      setCurrentModule(defaultMod);
    }
  }, [state.activeUserId, activeUser?.id, activeUser?.role, activeUser?.customRoleId, state.custom_roles, state.branches, state.subscription_plans]);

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
    if (mod === 'reports') {
      if (tabOrId && tabOrId.includes(':')) {
        const [tabPart, locPart] = tabOrId.split(':');
        setReportsInitialTab(tabPart || undefined);
        setReportsInitialLocationId(locPart || undefined);
      } else {
        setReportsInitialTab(tabOrId || undefined);
        setReportsInitialLocationId(undefined);
      }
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
    setGlobalNewSaleMinimized(false);
    setGlobalNewSaleOpen(true);
  };

  const handleOpenQuickSale = () => {
    if (!permissions.canProcessPOS) {
      showToast('Access Restricted: Your role cannot process sales transactions.');
      return;
    }
    setGlobalQuickSaleMinimized(false);
    setGlobalQuickSaleOpen(true);
  };

  const handleOpenNewPurchase = () => {
    if (!permissions.canManageStockAndPurchases) {
      showToast('Access Restricted: Your role cannot manage purchases.');
      return;
    }
    setGlobalNewPurchaseMinimized(false);
    setGlobalNewPurchaseOpen(true);
  };
  const [printModalData, setPrintModalData] = useState<{
    sale?: Sale | null;
    repairTicket?: RepairTicket | null;
    autoPrintThermal?: boolean;
    autoSendWhatsApp?: boolean;
    silentExecution?: boolean;
  } | null>(null);
  const [lastCompletedSale, setLastCompletedSale] = useState<Sale | null>(null);

  useEffect(() => {
    const handleGlobalShortcuts = (e: KeyboardEvent) => {
      if (blockedLicenseInfo) return;
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;

      const keyLower = (e.key || '').toLowerCase();
      const code = e.code || '';

      if (keyLower === 'z' || code === 'KeyZ') {
        if (globalNewSaleOpen) {
          e.preventDefault();
          e.stopPropagation();
          setGlobalNewSaleOpen(false);
          setGlobalNewSaleMinimized(true);
          return;
        }
        if (globalQuickSaleOpen) {
          e.preventDefault();
          e.stopPropagation();
          setGlobalQuickSaleOpen(false);
          setGlobalQuickSaleMinimized(true);
          return;
        }
        if (globalNewSaleMinimized) {
          e.preventDefault();
          e.stopPropagation();
          setGlobalNewSaleMinimized(false);
          setGlobalNewSaleOpen(true);
          return;
        }
        if (globalQuickSaleMinimized) {
          e.preventDefault();
          e.stopPropagation();
          setGlobalQuickSaleMinimized(false);
          setGlobalQuickSaleOpen(true);
          return;
        }
      }

      if (keyLower === 'm' || code === 'KeyM') {
        if (globalQuickSaleOpen) {
          return;
        }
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

      if (keyLower === 'w' || code === 'KeyW') {
        if (printModalData?.sale || printModalData?.repairTicket) {
          return;
        }
        if (globalNewSaleOpen || globalQuickSaleOpen) {
          return;
        }
        const targetShopId = activeUser?.shopId || activeShopId;
        if (!storage.hasFeatureAccess('whatsapp.send_invoice', targetShopId)) {
          showToast('WhatsApp Invoice Sending is not enabled on this shop\'s current plan.');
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

      if (keyLower === 'p' || code === 'KeyP') {
        if (printModalData?.sale || printModalData?.repairTicket) {
          return;
        }
        if (globalNewSaleOpen || globalQuickSaleOpen) {
          return;
        }
        const targetSale = lastCompletedSale || state.sales?.[0] || null;
        if (targetSale) {
          e.preventDefault();
          e.stopPropagation();
          setPrintModalData({
            sale: targetSale,
            autoPrintThermal: true,
            silentExecution: isDesktopApp(),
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
    globalQuickSaleOpen,
    globalQuickSaleMinimized,
    globalNewPurchaseOpen,
  ]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => {
      setToastMessage(null);
    }, 4000);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<WhatsAppToastDetail>).detail;
      if (!detail) return;
      setWaToast(detail);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        setWaToast(null);
      }, detail.durationMs ?? 1800);
    };
    window.addEventListener(WHATSAPP_TOAST_EVENT, handler);
    return () => {
      window.removeEventListener(WHATSAPP_TOAST_EVENT, handler);
      if (timer) clearTimeout(timer);
    };
  }, []);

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
        silentExecution: isDesktopApp() && !openInvoiceModal,
      });
    }
    showToast(
      andWhatsApp
        ? `Sale ${sale.invoiceNumber} completed — sending invoice & PDF on WhatsApp!`
        : andPrint
        ? isDesktopApp() && !openInvoiceModal
          ? `Sale ${sale.invoiceNumber} saved — printing silently!`
          : `Sale ${sale.invoiceNumber} completed — printing 80mm thermal receipt!`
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
            onOpenQuickSale={handleOpenQuickSale}
            onOpenNewPurchase={handleOpenNewPurchase}
          />
        );
      case 'pos':
        return (
          <POSView
            onSaleCompleted={handleSaleCompleted}
            onOpenNewSale={handleOpenNewSale}
            onOpenQuickSale={handleOpenQuickSale}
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
      case 'quick_purchase':
        return <QuickPurchaseView />;
      case 'consignment':
        return <ConsignmentView />;
      case 'customers':
        return <CustomersView />;
      case 'customers_parties':
        return (
          <CustomersPartiesView
            onOpenNewSale={handleOpenNewSale}
            onNavigate={(mod, tabOrId) => navigateToModule(mod, tabOrId)}
            onShowToast={showToast}
          />
        );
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
            initialSelectedSaleId={pendingOpenInvoiceId}
            onClearInitialSelectedSale={() => setPendingOpenInvoiceId(null)}
            onPrintInvoice={(sale, options) =>
              setPrintModalData({
                sale,
                autoSendWhatsApp: Boolean(options?.autoSendWhatsApp),
              })
            }
          />
        );
      case 'reports':
        return (
          <ReportsView
            initialTab={reportsInitialTab}
            initialLocationId={reportsInitialLocationId}
          />
        );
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
            onViewInvoiceDetails={(sale) => {
              setPendingOpenInvoiceId(sale.id);
              navigateToModule('invoices');
            }}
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
      case 'owner_handover':
        return <OwnerHandoverView onNavigate={(mod) => navigateToModule(mod as ModuleId)} />;
      case 'reminder_hub':
        return <ReminderMessageHubView />;
      default:
        return (
          <DashboardView
            onNavigate={(mod) => navigateToModule(mod)}
            onViewSaleReceipt={(sale) => setPrintModalData({ sale })}
            onViewRepairTicket={(ticket) => setPrintModalData({ repairTicket: ticket })}
            onOpenNewSale={handleOpenNewSale}
            onOpenQuickSale={handleOpenQuickSale}
            onOpenNewPurchase={handleOpenNewPurchase}
          />
        );
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-4">
        <img
          src="/quick-bill-logo.png"
          alt="QUICK BILL"
          className="w-16 h-16 rounded-2xl object-contain mb-4 shadow-xl shadow-blue-500/20"
        />
        <div className="w-8 h-8 border-4 border-blue-500/20 border-t-blue-500 rounded-full animate-spin mb-3" />
        <div className="text-white text-sm font-semibold tracking-wide">QUICK BILL</div>
        <div className="text-slate-400 text-xs mt-1">Initializing secure session...</div>
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return <LoginPage />;
  }

  if (blockedLicenseInfo) {
    return (
      <LicenseExpiredScreen
        licenseInfo={blockedLicenseInfo}
        mode="session"
        onCheckStatus={async () => {
          await syncService.fetchShopFromCloud(blockedLicenseInfo.shopId, { fromServer: true });
          const next = storage.getShopLicenseInfo(blockedLicenseInfo.shopId);
          return !next.isBlocked;
        }}
        onSignOut={() => {
          clearPasscodeSessionUnlock();
          clearLastBlockedLicenseInfo();
          logout();
        }}
      />
    );
  }

  if (
    isPasscodeLocked &&
    passcodeConfig.isConfigured &&
    passcodeConfig.passcodeHash &&
    passcodeConfig.passcodeSalt
  ) {
    return (
      <PasscodeLockScreen
        activeUser={activeUser}
        activeShop={storage.getActiveShop()}
        passcodeSalt={passcodeConfig.passcodeSalt}
        passcodeHash={passcodeConfig.passcodeHash}
        scope={passcodeConfig.scope as 'user' | 'shop'}
        targetId={passcodeConfig.targetId}
        onUnlock={() => setIsPasscodeLocked(false)}
        onSignOut={() => {
          setIsPasscodeLocked(false);
          clearPasscodeSessionUnlock();
          logout();
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 font-sans text-slate-900 flex flex-col antialiased selection:bg-blue-600 selection:text-white">
      <div className="flex-1 flex overflow-hidden">
        <Sidebar
          currentModule={currentModule}
          onNavigate={(mod) => navigateToModule(mod)}
        />

        <div className="flex-1 flex flex-col min-w-0 h-screen overflow-y-auto">
          <Header
            currentModule={currentModule}
            onNavigate={(mod) => navigateToModule(mod)}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            onOpenNewSale={handleOpenNewSale}
            onOpenQuickSale={handleOpenQuickSale}
            onOpenNewPurchase={handleOpenNewPurchase}
            onRefreshData={(msg) => showToast(msg)}
          />

          <main
            className={`flex-1 pb-24 lg:pb-8 w-full mx-auto ${
              currentModule === 'quick_purchase'
                ? 'p-3 sm:p-4 lg:p-5 max-w-none'
                : 'p-4 lg:p-6 max-w-7xl'
            }`}
          >
            {renderCurrentModule()}
          </main>
        </div>
      </div>

      <NewSaleModal
        key={`sale-session-${saleSessionKey}`}
        isOpen={globalNewSaleOpen}
        isMinimized={globalNewSaleMinimized}
        onMinimize={() => {
          setGlobalNewSaleOpen(false);
          setGlobalNewSaleMinimized(true);
        }}
        onRestore={() => {
          setGlobalNewSaleMinimized(false);
          setGlobalNewSaleOpen(true);
        }}
        onClose={() => {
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

      <QuickSaleModal
        key={`quick-sale-session-${quickSaleSessionKey}`}
        isOpen={globalQuickSaleOpen}
        isMinimized={globalQuickSaleMinimized}
        offsetLevel={globalNewSaleMinimized ? 1 : 0}
        onMinimize={() => {
          setGlobalQuickSaleOpen(false);
          setGlobalQuickSaleMinimized(true);
        }}
        onRestore={() => {
          setGlobalQuickSaleMinimized(false);
          setGlobalQuickSaleOpen(true);
        }}
        onClose={() => {
          setGlobalQuickSaleOpen(false);
          setGlobalQuickSaleMinimized(false);
          setQuickSaleSessionKey((prev) => prev + 1);
        }}
        onSaleCompleted={(sale, andPrint, andWhatsApp, openInvoiceModal) => {
          setLastCompletedSale(sale);
          if (openInvoiceModal || andPrint || andWhatsApp) {
            setPrintModalData({
              sale,
              autoPrintThermal: Boolean(andPrint),
              autoSendWhatsApp: Boolean(andWhatsApp),
              silentExecution: isDesktopApp() && !openInvoiceModal,
            });
          }
          if (andWhatsApp) {
            showToast(`Quick Sale ${sale.invoiceNumber} saved — opening WhatsApp invoice!`);
          } else if (andPrint) {
            showToast(
              isDesktopApp() && !openInvoiceModal
                ? `Quick Sale ${sale.invoiceNumber} saved — printing silently!`
                : `Quick Sale ${sale.invoiceNumber} saved — opening Print Bill!`
            );
          } else {
            showToast(`Quick Sale ${sale.invoiceNumber} saved!`);
          }
        }}
        onShowToast={(msg) => showToast(msg)}
        onNavigate={(mod, tabOrId) => navigateToModule(mod as ModuleId, tabOrId)}
      />

      <NewPurchaseModal
        key={`purchase-session-${purchaseSessionKey}`}
        isOpen={globalNewPurchaseOpen}
        isMinimized={globalNewPurchaseMinimized}
        offsetBottom={globalNewSaleMinimized || globalQuickSaleMinimized}
        offsetLevel={
          (globalNewSaleMinimized ? 1 : 0) + (globalQuickSaleMinimized ? 1 : 0)
        }
        onMinimize={() => {
          setGlobalNewPurchaseOpen(false);
          setGlobalNewPurchaseMinimized(true);
        }}
        onRestore={() => {
          setGlobalNewPurchaseMinimized(false);
          setGlobalNewPurchaseOpen(true);
        }}
        onClose={() => {
          setGlobalNewPurchaseOpen(false);
          setGlobalNewPurchaseMinimized(false);
          setPurchaseSessionKey((prev) => prev + 1);
        }}
        onPurchaseCreated={(po) => {
          setGlobalNewPurchaseMinimized(false);
          showToast(`Purchase ${po?.purchaseNumber || ''} recorded successfully!`);
        }}
      />

      <MobileNav
        currentModule={currentModule}
        onNavigate={(mod) => navigateToModule(mod)}
        isOpen={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
      />

      {printModalData && (
        <PrintInvoiceModal
          sale={printModalData.sale}
          repairTicket={printModalData.repairTicket}
          autoPrintThermal={printModalData.autoPrintThermal}
          autoSendWhatsApp={printModalData.autoSendWhatsApp}
          silentExecution={Boolean(printModalData.silentExecution)}
          onClose={() => {
            setPrintModalData(null);
            if (!globalNewSaleMinimized && !globalNewSaleOpen) {
              setSaleSessionKey((prev) => prev + 1);
            }
          }}
        />
      )}

      {waToast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed top-4 left-1/2 -translate-x-1/2 z-[10000] px-5 py-2.5 rounded-xl shadow-2xl text-white font-bold text-sm flex items-center gap-2 pointer-events-none animate-in fade-in slide-in-from-top-3 ${
            waToast.type === 'success' ? 'bg-emerald-600' : 'bg-rose-600'
          }`}
        >
          {waToast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-white shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-white shrink-0" />
          )}
          <span>{waToast.message}</span>
        </div>
      )}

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
