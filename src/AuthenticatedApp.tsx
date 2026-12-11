import React, { Suspense, lazy, useState, useEffect } from 'react';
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
import { Sidebar } from './components/common/Sidebar';
import { Header } from './components/common/Header';
import { MobileNav } from './components/common/MobileNav';
import { CheckCircle2, AlertCircle, X, RefreshCw } from 'lucide-react';
import {
  isDesktopApp,
  getDesktopInfo,
  subscribeDesktopUpdates,
  installDesktopUpdate,
  DesktopUpdateStatus,
} from './services/desktopBridgeService';
import { pwaService } from './services/pwaService';
import { WHATSAPP_TOAST_EVENT, WhatsAppToastDetail } from './utils/whatsappToast';
import { syncLocalPrintersWithSystem } from './utils/thermalPrintService';

const LoginPage = lazy(() =>
  import('./components/auth/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const LicenseExpiredScreen = lazy(() =>
  import('./components/auth/LicenseExpiredScreen').then((m) => ({
    default: m.LicenseExpiredScreen,
  }))
);
const PasscodeLockScreen = lazy(() =>
  import('./components/common/PasscodeLockScreen').then((m) => ({
    default: m.PasscodeLockScreen,
  }))
);
const PrintInvoiceModal = lazy(() =>
  import('./components/common/PrintInvoiceModal').then((m) => ({
    default: m.PrintInvoiceModal,
  }))
);
const NewSaleModal = lazy(() =>
  import('./modules/POS/components/NewSaleModal').then((m) => ({
    default: m.NewSaleModal,
  }))
);
const QuickSaleModal = lazy(() =>
  import('./modules/POS/components/QuickSaleModal').then((m) => ({
    default: m.QuickSaleModal,
  }))
);
const NewPurchaseModal = lazy(() =>
  import('./modules/Purchases/components/NewPurchaseModal').then((m) => ({
    default: m.NewPurchaseModal,
  }))
);
const AskQuickBillDrawer = lazy(() =>
  import('./components/common/AskQuickBillDrawer').then((m) => ({
    default: m.AskQuickBillDrawer,
  }))
);

// Business Modules (loaded on demand per active route)
const DashboardView = lazy(() =>
  import('./modules/Dashboard/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const POSView = lazy(() =>
  import('./modules/POS/POSView').then((m) => ({ default: m.POSView }))
);
const InventoryView = lazy(() =>
  import('./modules/Inventory/InventoryView').then((m) => ({ default: m.InventoryView }))
);
const IMEIView = lazy(() =>
  import('./modules/IMEI/IMEIView').then((m) => ({ default: m.IMEIView }))
);
const AccessoriesView = lazy(() =>
  import('./modules/Accessories/AccessoriesView').then((m) => ({
    default: m.AccessoriesView,
  }))
);
const PurchasesView = lazy(() =>
  import('./modules/Purchases/PurchasesView').then((m) => ({ default: m.PurchasesView }))
);
const QuickPurchaseView = lazy(() =>
  import('./modules/QuickPurchase/QuickPurchaseView').then((m) => ({
    default: m.QuickPurchaseView,
  }))
);
const CustomersView = lazy(() =>
  import('./modules/Customers/CustomersView').then((m) => ({ default: m.CustomersView }))
);
const CustomersPartiesView = lazy(() =>
  import('./modules/CustomersParties/CustomersPartiesView').then((m) => ({
    default: m.CustomersPartiesView,
  }))
);
const SuppliersView = lazy(() =>
  import('./modules/Suppliers/SuppliersView').then((m) => ({ default: m.SuppliersView }))
);
const RepairsView = lazy(() =>
  import('./modules/Repairs/RepairsView').then((m) => ({ default: m.RepairsView }))
);
const ExpensesView = lazy(() =>
  import('./modules/Expenses/ExpensesView').then((m) => ({ default: m.ExpensesView }))
);
const PaymentsDueView = lazy(() =>
  import('./modules/PaymentsDue/PaymentsDueView').then((m) => ({
    default: m.PaymentsDueView,
  }))
);
const InvoicesView = lazy(() =>
  import('./modules/Invoices/InvoicesView').then((m) => ({ default: m.InvoicesView }))
);
const ReportsView = lazy(() =>
  import('./modules/Reports/ReportsView').then((m) => ({ default: m.ReportsView }))
);
const SettingsView = lazy(() =>
  import('./modules/Settings/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const UsersView = lazy(() =>
  import('./modules/Users/UsersView').then((m) => ({ default: m.UsersView }))
);
const BackupView = lazy(() =>
  import('./modules/Backup/BackupView').then((m) => ({ default: m.BackupView }))
);
const SalesmenView = lazy(() =>
  import('./modules/Salesmen/SalesmenView').then((m) => ({ default: m.SalesmenView }))
);
const CashBankView = lazy(() =>
  import('./modules/CashBank/CashBankView').then((m) => ({ default: m.CashBankView }))
);
const BusinessTransactionsView = lazy(() =>
  import('./modules/Dashboard/components/BusinessTransactionsModal').then((m) => ({
    default: m.BusinessTransactionsView,
  }))
);
const BarcodeGeneratorView = lazy(() =>
  import('./modules/BarcodeGenerator/BarcodeGeneratorView').then((m) => ({
    default: m.BarcodeGeneratorView,
  }))
);
const ConsignmentView = lazy(() =>
  import('./modules/Consignment/ConsignmentView').then((m) => ({
    default: m.ConsignmentView,
  }))
);
const ItemHistoryAdjustmentView = lazy(() =>
  import('./modules/Inventory/components/ItemHistoryAdjustmentView').then((m) => ({
    default: m.ItemHistoryAdjustmentView,
  }))
);
const WarrantyLookupView = lazy(() =>
  import('./modules/WarrantyLookup/WarrantyLookupView').then((m) => ({
    default: m.WarrantyLookupView,
  }))
);
const PriceStockCheckerView = lazy(() =>
  import('./modules/PriceStockChecker/PriceStockCheckerView').then((m) => ({
    default: m.PriceStockCheckerView,
  }))
);
const VATReportView = lazy(() =>
  import('./modules/VATReport/VATReportView').then((m) => ({ default: m.VATReportView }))
);
const OwnerHandoverView = lazy(() =>
  import('./modules/OwnerHandover/OwnerHandoverView').then((m) => ({
    default: m.OwnerHandoverView,
  }))
);
const ReminderMessageHubView = lazy(() =>
  import('./modules/ReminderHub/ReminderMessageHubView').then((m) => ({
    default: m.ReminderMessageHubView,
  }))
);

const ScreenLoadingFallback = () => (
  <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-4">
    <img
      src="/quick-bill-logo.png"
      alt="QUICK BILL"
      className="w-16 h-16 rounded-2xl object-contain mb-4 shadow-xl shadow-blue-500/20"
    />
    <div className="w-8 h-8 border-4 border-blue-500/20 border-t-blue-500 rounded-full animate-spin mb-3" />
    <div className="text-white text-sm font-semibold tracking-wide">QUICK BILL</div>
    <div className="text-slate-400 text-xs mt-1">Loading screen...</div>
  </div>
);

const ModuleLoadingFallback = () => (
  <div className="flex flex-col items-center justify-center py-24 text-slate-500">
    <div className="w-8 h-8 border-4 border-blue-500/20 border-t-blue-600 rounded-full animate-spin mb-3" />
    <div className="text-xs font-medium">Loading section...</div>
  </div>
);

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
  const [askQuickBillOpen, setAskQuickBillOpen] = useState<boolean>(false);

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

  // Verify authoritative server shop license & clock once per session/shop switch for non-super-admins
  const lastVerifiedShopKeyRef = React.useRef<string | null>(null);
  useEffect(() => {
    if (!isAuthenticated || isSuperUser || syncService.isCircuitBreakerOpen()) {
      if (!isAuthenticated) lastVerifiedShopKeyRef.current = null;
      return;
    }
    const targetShopId = activeUser?.shopId || activeShopId;
    if (targetShopId && targetShopId !== 'all' && (typeof navigator === 'undefined' || navigator.onLine)) {
      const verifyKey = `${user?.uid || ''}:${targetShopId}`;
      if (lastVerifiedShopKeyRef.current === verifyKey) return;
      lastVerifiedShopKeyRef.current = verifyKey;
      void syncService.fetchShopFromCloud(targetShopId, {
        fromServer: true,
        purgeIfMissing: true,
      });
    }
  }, [isAuthenticated, isSuperUser, user?.uid, activeUser?.shopId, activeShopId]);

  // Auto-detect & bind connected OS printers locally for this PC once on Desktop startup
  const didBootPrinterSyncRef = React.useRef(false);
  useEffect(() => {
    if (!isAuthenticated || didBootPrinterSyncRef.current) return;
    didBootPrinterSyncRef.current = true;
    void syncLocalPrintersWithSystem({
      settings: storage.getShopSettings(activeShopId),
      forceAutoBind: false,
    });
  }, [isAuthenticated, activeShopId, storage]);

  // Global App Update Detection (Desktop Auto-Updater + Web PWA)
  const [globalUpdateStatus, setGlobalUpdateStatus] = useState<DesktopUpdateStatus | null>(null);
  const [pwaUpdateAvailable, setPwaUpdateAvailable] = useState<boolean>(false);
  const [autoInstallOnReady, setAutoInstallOnReady] = useState<boolean>(false);
  const [isApplyingUpdate, setIsApplyingUpdate] = useState<boolean>(false);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState<boolean>(false);

  useEffect(() => {
    let unsubDesktop = () => {};
    if (isDesktopApp()) {
      void getDesktopInfo().then((info) => {
        if (info?.updateStatus) {
          setGlobalUpdateStatus(info.updateStatus);
        }
      });
      unsubDesktop = subscribeDesktopUpdates((st) => {
        setGlobalUpdateStatus(st);
        if (st?.available || st?.downloaded) {
          setUpdateBannerDismissed(false);
        }
      });
    }
    const unsubPwa = pwaService.subscribe((st) => {
      setPwaUpdateAvailable(Boolean(st.updateAvailable));
      if (st.updateAvailable) {
        setUpdateBannerDismissed(false);
      }
    });
    return () => {
      unsubDesktop();
      unsubPwa();
    };
  }, []);

  useEffect(() => {
    if (autoInstallOnReady && globalUpdateStatus?.downloaded && !isApplyingUpdate) {
      setIsApplyingUpdate(true);
      void installDesktopUpdate();
    }
  }, [autoInstallOnReady, globalUpdateStatus?.downloaded, isApplyingUpdate]);

  const handleGlobalUpdateNow = async () => {
    if (isDesktopApp()) {
      if (globalUpdateStatus?.downloaded) {
        setIsApplyingUpdate(true);
        await installDesktopUpdate();
      } else {
        setAutoInstallOnReady(true);
      }
      return;
    }
    setIsApplyingUpdate(true);
    try {
      await pwaService.refreshOfflineCache();
    } finally {
      setIsApplyingUpdate(false);
    }
  };

  // Keep passcode lock synchronized with user / shop changes
  useEffect(() => {
    if (passcodeConfig.isConfigured) {
      const unlocked = isPasscodeSessionUnlocked(passcodeConfig.targetId);
      setIsPasscodeLocked(!unlocked);
    } else {
      setIsPasscodeLocked(false);
    }
  }, [passcodeConfig.isConfigured, passcodeConfig.targetId, state.activeUserId, state.activeShopId]);

  // Automatically sign out ONLY if user account itself, its shop assignment, or shop is missing/deactivated (not license expiry/suspension, which shows LicenseExpiredScreen)
  useEffect(() => {
    if (activeUser && isAuthenticated && !isSuperUser) {
      if (activeUser.active === false) {
        logout();
        return;
      }
      const assignedShopId = activeUser.shopId || '';
      const allShops = storage.getAllShopsRaw();
      if (!assignedShopId || assignedShopId === 'all' || !allShops.some((b) => b.id === assignedShopId)) {
        logout();
        return;
      }
      if (storage.getActiveShopId() === 'all' || storage.getActiveShopId() !== assignedShopId) {
        storage.setActiveShop(assignedShopId, true);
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
    const activePaperMode =
      storage.getShopSettings(sale.shopId || activeShopId)?.thermalWidth === 'a4'
        ? 'A4 invoice'
        : '80mm thermal receipt';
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
          ? `Sale ${sale.invoiceNumber} saved — printing ${activePaperMode} silently!`
          : `Sale ${sale.invoiceNumber} completed — printing ${activePaperMode}!`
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
      case 'business_transactions':
        return <BusinessTransactionsView />;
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
    return (
      <Suspense fallback={<ScreenLoadingFallback />}>
        <LoginPage />
      </Suspense>
    );
  }

  if (blockedLicenseInfo) {
    return (
      <Suspense fallback={<ScreenLoadingFallback />}>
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
      </Suspense>
    );
  }

  if (
    isPasscodeLocked &&
    passcodeConfig.isConfigured &&
    passcodeConfig.passcodeHash &&
    passcodeConfig.passcodeSalt
  ) {
    return (
      <Suspense fallback={<ScreenLoadingFallback />}>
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
      </Suspense>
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
          {!updateBannerDismissed &&
            ((isDesktopApp() &&
              Boolean(globalUpdateStatus?.available || globalUpdateStatus?.downloaded)) ||
              (!isDesktopApp() && pwaUpdateAvailable)) && (
              <div className="bg-gradient-to-r from-indigo-600 via-blue-600 to-indigo-700 text-white px-4 py-2 shadow-sm border-b border-indigo-500/40 shrink-0 z-30">
                <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-white/15 border border-white/25 font-bold text-[11px] uppercase tracking-wide shrink-0">
                      <RefreshCw
                        className={`w-3 h-3 ${
                          (globalUpdateStatus?.available && !globalUpdateStatus?.downloaded) ||
                          isApplyingUpdate ||
                          autoInstallOnReady
                            ? 'animate-spin'
                            : ''
                        }`}
                      />
                      <span>New Update Available</span>
                    </span>
                    {globalUpdateStatus?.latestVersion && (
                      <span className="font-mono font-bold text-indigo-100 shrink-0">
                        v{globalUpdateStatus.latestVersion}
                      </span>
                    )}
                    <span className="text-blue-100 truncate">
                      {globalUpdateStatus?.downloaded
                        ? 'Update is ready to install.'
                        : autoInstallOnReady
                        ? `Downloading update (${globalUpdateStatus?.progressPercent ?? 0}%) — restarting automatically once ready...`
                        : globalUpdateStatus?.available
                        ? `Downloading in background (${globalUpdateStatus?.progressPercent ?? 0}%)...`
                        : 'A newer version of the app is ready.'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isApplyingUpdate || (autoInstallOnReady && !globalUpdateStatus?.downloaded)}
                      onClick={() => void handleGlobalUpdateNow()}
                      className="px-3.5 py-1 rounded-lg bg-white text-indigo-700 hover:bg-indigo-50 font-bold text-xs shadow-xs transition-colors cursor-pointer disabled:opacity-80 flex items-center gap-1.5"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${
                          isApplyingUpdate || (autoInstallOnReady && !globalUpdateStatus?.downloaded)
                            ? 'animate-spin'
                            : ''
                        }`}
                      />
                      <span>
                        {isApplyingUpdate
                          ? 'Updating...'
                          : autoInstallOnReady && !globalUpdateStatus?.downloaded
                          ? `Updating (${globalUpdateStatus?.progressPercent ?? 0}%)`
                          : 'Update Now'}
                      </span>
                    </button>
                    {!isApplyingUpdate && !autoInstallOnReady && (
                      <button
                        type="button"
                        onClick={() => setUpdateBannerDismissed(true)}
                        aria-label="Dismiss update notification"
                        className="p-1 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

          <Header
            currentModule={currentModule}
            onNavigate={(mod) => navigateToModule(mod)}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            onOpenNewSale={handleOpenNewSale}
            onOpenQuickSale={handleOpenQuickSale}
            onOpenNewPurchase={handleOpenNewPurchase}
            onRefreshData={(msg) => showToast(msg)}
            onOpenAskQuickBill={() => setAskQuickBillOpen(true)}
            isAskQuickBillOpen={askQuickBillOpen}
          />

          <main
            className={`flex-1 pb-24 lg:pb-8 w-full mx-auto ${
              currentModule === 'quick_purchase'
                ? 'p-3 sm:p-4 lg:p-5 max-w-none'
                : 'p-4 lg:p-6 max-w-7xl'
            }`}
          >
            <Suspense fallback={<ModuleLoadingFallback />}>
              {renderCurrentModule()}
            </Suspense>
          </main>
        </div>
      </div>

      {(globalNewSaleOpen || globalNewSaleMinimized || Boolean(restoredHeldCart)) && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}

      {(globalQuickSaleOpen || globalQuickSaleMinimized) && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}

      {(globalNewPurchaseOpen || globalNewPurchaseMinimized) && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}

      <MobileNav
        currentModule={currentModule}
        onNavigate={(mod) => navigateToModule(mod)}
        isOpen={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
      />

      {printModalData && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}

      {askQuickBillOpen && (
        <Suspense fallback={null}>
          <AskQuickBillDrawer
            isOpen={askQuickBillOpen}
            onClose={() => setAskQuickBillOpen(false)}
            onNavigate={(mod, tabOrId) => navigateToModule(mod, tabOrId)}
            onOpenNewSale={handleOpenNewSale}
            onOpenQuickSale={handleOpenQuickSale}
            onOpenNewPurchase={handleOpenNewPurchase}
            onOpenInvoiceModal={(sale) => setPrintModalData({ sale })}
          />
        </Suspense>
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
