import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Product,
  ProductIMEI,
  Customer,
  Sale,
  SaleItem,
  PaymentMethod,
  HeldCart,
  ConsignmentStockItem,
  BankAccount,
} from '../../../types';
import { useStorage } from '../../../hooks/useStorage';
import { formatBHD } from '../../../services/storage';
import { formatTime12h } from '../../../utils/dateUtils';
import {
  calculateSaleItemAmounts,
  computeSaleInvoiceTotals,
  recalculateSaleItemWithDiscount,
} from '../../../utils/invoiceDiscountSummary';
import {
  computeConsignmentSellingVat,
  normalizeVatRatePercent,
  roundBHD,
} from '../../../utils/consignmentVat';
import { normalizeWhatsAppNumber } from '../../../utils/whatsappInvoiceService';
import { isDesktopApp } from '../../../services/desktopBridgeService';
import { POSImeiModal } from './POSImeiModal';
import { POSNewCustomerModal } from './POSNewCustomerModal';
import { POSQuickCustomerModal } from './POSQuickCustomerModal';
import { POSHoldModal } from './POSHoldModal';
import { POSReturnsModal } from './POSReturnsModal';
import { StockLocationPickerModal } from './StockLocationPickerModal';
import { ProductModal } from '../../Inventory/components/ProductModal';
import {
  MAIN_SHOWROOM_ID,
  MAIN_SHOWROOM_NAME,
  getAllLocationsAvailabilityForProduct,
  getLocationAvailableQty,
  resolveLocationName,
} from '../../../utils/godownStockHelpers';
import {
  Zap,
  Calendar,
  Clock,
  X,
  Minus,
  Maximize2,
  RotateCcw,
  Clock3,
  User,
  CheckCircle2,
  AlertCircle,
  Receipt,
  Plus,
  Trash2,
  Search,
  Barcode,
  Users,
  UserPlus,
  Printer,
  CreditCard,
  QrCode,
  Split,
  Banknote,
  Smartphone,
  Layers,
  ChevronDown,
  Briefcase,
  UserCheck,
  MessageCircle,
  Building2,
  Phone,
  Check,
  FilePlus2,
  ChevronRight,
  Keyboard,
  Square,
  SlidersHorizontal,
  MapPin,
} from 'lucide-react';

interface QuickSaleModalProps {
  isOpen: boolean;
  isMinimized?: boolean;
  offsetLevel?: 0 | 1 | 2;
  onMinimize?: () => void;
  onRestore?: () => void;
  onClose: () => void;
  onSaleCompleted: (
    sale: Sale,
    andPrint?: boolean,
    andWhatsApp?: boolean,
    openInvoiceModal?: boolean
  ) => void;
  onShowToast?: (message: string) => void;
  onNavigate?: (mod: any, tabOrId?: string) => void;
}

export const QuickSaleModal: React.FC<QuickSaleModalProps> = ({
  isOpen,
  isMinimized = false,
  offsetLevel = 0,
  onMinimize,
  onRestore,
  onClose,
  onSaleCompleted,
  onShowToast,
  onNavigate,
}) => {
  const { state, storage } = useStorage();

  interface QuickSaleTabDraft {
    id: string;
    tabNumber: number;
    cart: SaleItem[];
    selectedCustomer: Customer | null;
    customerPhoneInput: string;
    customerSearch: string;
    selectedSalesmanId: string;
    discountAmount: number;
    discountType: 'fixed' | 'percent';
    additionalChargesInput: string;
    additionalChargesLabel: string;
    paymentMethod: PaymentMethod;
    isPartialPayment: boolean;
    partialReceivedMethod: 'cash' | 'benefit_pay' | 'card';
    paidAmountInput: string;
    cashTendered: string;
    orderNotes: string;
    benefitRef: string;
    cardAuthRef: string;
    useAdvance: boolean;
    advanceAmountToUse: string;
    advanceRemainderMethod: 'cash' | 'benefit_pay' | 'card' | 'customer_credit';
    advanceConfirmed: boolean;
    splitMethod1: 'cash' | 'benefit_pay' | 'card';
    splitMethod2: 'benefit_pay' | 'card' | 'cash';
    splitAmount1: string;
    selectedBankAccountId: string;
    saleDate: string;
    saleTime: string;
    settlementDate: string;
    userModifiedDateTime: boolean;
    userModifiedSettlementDate: boolean;
    lastSavedSale: Sale | null;
    selectedCartIndex: number;
    itemSearchQuery: string;
    selectedCategoryTab: string;
    showCatalogDrawer: boolean;
    showFullBreakup: boolean;
    showOtherPaymentsPanel: boolean;
    showAdditionalChargesBox: boolean;
    showBillDiscountBox: boolean;
    showRemarksBox: boolean;
  }

  const getLocalFormattedDateTime = () => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    return {
      date: `${year}-${month}-${day}`,
      time: `${hours}:${minutes}`,
    };
  };

  const createEmptyQuickSaleTabDraft = (
    tabNumber: number,
    dt: { date: string; time: string } = getLocalFormattedDateTime(),
    existingId?: string
  ): QuickSaleTabDraft => ({
    id: existingId || `qs_tab_${tabNumber}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    tabNumber,
    cart: [],
    selectedCustomer: null,
    customerPhoneInput: '',
    customerSearch: '',
    selectedSalesmanId: '',
    discountAmount: 0,
    discountType: 'fixed',
    additionalChargesInput: '',
    additionalChargesLabel: '',
    paymentMethod: 'cash',
    isPartialPayment: false,
    partialReceivedMethod: 'cash',
    paidAmountInput: '',
    cashTendered: '',
    orderNotes: '',
    benefitRef: '',
    cardAuthRef: '',
    useAdvance: false,
    advanceAmountToUse: '',
    advanceRemainderMethod: 'cash',
    advanceConfirmed: false,
    splitMethod1: 'cash',
    splitMethod2: 'benefit_pay',
    splitAmount1: '',
    selectedBankAccountId: '',
    saleDate: dt.date,
    saleTime: dt.time,
    settlementDate: dt.date,
    userModifiedDateTime: false,
    userModifiedSettlementDate: false,
    lastSavedSale: null,
    selectedCartIndex: 0,
    itemSearchQuery: '',
    selectedCategoryTab: 'all',
    showCatalogDrawer: false,
    showFullBreakup: false,
    showOtherPaymentsPanel: false,
    showAdditionalChargesBox: false,
    showBillDiscountBox: false,
    showRemarksBox: false,
  });

  const nextTabNumberRef = useRef<number>(2);
  const wasMinimizedRef = useRef(false);
  const [tabs, setTabs] = useState<QuickSaleTabDraft[]>(() => [
    createEmptyQuickSaleTabDraft(1, getLocalFormattedDateTime(), 'qs_tab_1'),
  ]);
  const [activeTabId, setActiveTabId] = useState<string>('qs_tab_1');
  const activeTabIdRef = useRef<string>(activeTabId);
  activeTabIdRef.current = activeTabId;

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) || tabs[0],
    [tabs, activeTabId]
  );

  const updateTabField = <K extends keyof QuickSaleTabDraft>(
    key: K,
    valOrUpdater: React.SetStateAction<QuickSaleTabDraft[K]>,
    targetTabId?: string
  ) => {
    const resolvedId = targetTabId || activeTabIdRef.current;
    setTabs((prev) =>
      prev.map((tab) => {
        if (tab.id !== resolvedId) return tab;
        const nextVal =
          typeof valOrUpdater === 'function'
            ? (valOrUpdater as (prevVal: QuickSaleTabDraft[K]) => QuickSaleTabDraft[K])(tab[key])
            : valOrUpdater;
        if (tab[key] === nextVal) return tab;
        return { ...tab, [key]: nextVal };
      })
    );
  };

  useEffect(() => {
    if (isMinimized) {
      wasMinimizedRef.current = true;
      return;
    }
    if (isOpen) {
      if (!wasMinimizedRef.current) {
        const current = getLocalFormattedDateTime();
        setTabs((prev) =>
          prev.map((tab) =>
            tab.userModifiedDateTime
              ? tab
              : {
                  ...tab,
                  saleDate: current.date,
                  saleTime: current.time,
                  settlementDate: tab.userModifiedSettlementDate
                    ? tab.settlementDate
                    : current.date,
                }
          )
        );
      }
      wasMinimizedRef.current = false;
    } else {
      wasMinimizedRef.current = false;
    }
  }, [isOpen, isMinimized]);

  const handleDateChange = (val: string) => {
    const targetId = activeTabIdRef.current;
    setTabs((prev) =>
      prev.map((tab) =>
        tab.id !== targetId
          ? tab
          : {
              ...tab,
              userModifiedDateTime: true,
              saleDate: val,
              settlementDate: tab.userModifiedSettlementDate ? tab.settlementDate : val,
            }
      )
    );
  };

  const handleTimeChange = (val: string) => {
    const targetId = activeTabIdRef.current;
    setTabs((prev) =>
      prev.map((tab) =>
        tab.id !== targetId
          ? tab
          : {
              ...tab,
              userModifiedDateTime: true,
              saleTime: val,
            }
      )
    );
  };

  // Per-tab core billing bindings (preserved per tab across tab switches & Minimize / Restore)
  const saleDate = activeTab.saleDate;
  const saleTime = activeTab.saleTime;
  const settlementDate = activeTab.settlementDate;
  const setSettlementDate = (val: string, modified = true) => {
    const targetId = activeTabIdRef.current;
    setTabs((prev) =>
      prev.map((tab) =>
        tab.id !== targetId
          ? tab
          : {
              ...tab,
              settlementDate: val,
              userModifiedSettlementDate: modified,
            }
      )
    );
  };

  const cart = activeTab.cart;
  const setCart: React.Dispatch<React.SetStateAction<SaleItem[]>> = (v) =>
    updateTabField('cart', v);

  const selectedCustomer = activeTab.selectedCustomer;
  const setSelectedCustomer: React.Dispatch<React.SetStateAction<Customer | null>> = (v) =>
    updateTabField('selectedCustomer', v);

  const customerPhoneInput = activeTab.customerPhoneInput;
  const setCustomerPhoneInput: React.Dispatch<React.SetStateAction<string>> = (v) =>
    updateTabField('customerPhoneInput', v);

  const customerSearch = activeTab.customerSearch;
  const setCustomerSearch: React.Dispatch<React.SetStateAction<string>> = (v) =>
    updateTabField('customerSearch', v);

  const [customerDropdownOpen, setCustomerDropdownOpen] = useState(false);

  const selectedSalesmanId = activeTab.selectedSalesmanId;
  const setSelectedSalesmanId: React.Dispatch<React.SetStateAction<string>> = (v) =>
    updateTabField('selectedSalesmanId', v);

  const discountAmount = activeTab.discountAmount;
  const setDiscountAmount: React.Dispatch<React.SetStateAction<number>> = (v) =>
    updateTabField('discountAmount', v);

  const discountType = activeTab.discountType;
  const setDiscountType: React.Dispatch<React.SetStateAction<'fixed' | 'percent'>> = (v) =>
    updateTabField('discountType', v);

  const additionalChargesInput = activeTab.additionalChargesInput;
  const setAdditionalChargesInput: React.Dispatch<React.SetStateAction<string>> = (v) =>
    updateTabField('additionalChargesInput', v);

  const additionalChargesLabel = activeTab.additionalChargesLabel;
  const setAdditionalChargesLabel: React.Dispatch<React.SetStateAction<string>> = (v) =>
    updateTabField('additionalChargesLabel', v);

  const paymentMethod = activeTab.paymentMethod;
  const setPaymentMethod: React.Dispatch<React.SetStateAction<PaymentMethod>> = (v) =>
    updateTabField('paymentMethod', v);

  const isPartialPayment = activeTab.isPartialPayment;
  const setIsPartialPayment: React.Dispatch<React.SetStateAction<boolean>> = (v) =>
    updateTabField('isPartialPayment', v);

  const partialReceivedMethod = activeTab.partialReceivedMethod;
  const setPartialReceivedMethod: React.Dispatch<
    React.SetStateAction<'cash' | 'benefit_pay' | 'card'>
  > = (v) => updateTabField('partialReceivedMethod', v);

  const paidAmountInput = activeTab.paidAmountInput;
  const setPaidAmountInput: React.Dispatch<React.SetStateAction<string>> = (v) =>
    updateTabField('paidAmountInput', v);

  const cashTendered = activeTab.cashTendered;
  const setCashTendered: React.Dispatch<React.SetStateAction<string>> = (v) =>
    updateTabField('cashTendered', v);

  const orderNotes = activeTab.orderNotes;
  const setOrderNotes: React.Dispatch<React.SetStateAction<string>> = (v) =>
    updateTabField('orderNotes', v);

  const benefitRef = activeTab.benefitRef;
  const setBenefitRef: React.Dispatch<React.SetStateAction<string>> = (v) =>
    updateTabField('benefitRef', v);

  const cardAuthRef = activeTab.cardAuthRef;
  const setCardAuthRef: React.Dispatch<React.SetStateAction<string>> = (v) =>
    updateTabField('cardAuthRef', v);

  // Customer Advance Balance state
  const useAdvance = activeTab.useAdvance;
  const setUseAdvance: React.Dispatch<React.SetStateAction<boolean>> = (v) =>
    updateTabField('useAdvance', v);

  const advanceAmountToUse = activeTab.advanceAmountToUse;
  const setAdvanceAmountToUse: React.Dispatch<React.SetStateAction<string>> = (v) =>
    updateTabField('advanceAmountToUse', v);

  const advanceRemainderMethod = activeTab.advanceRemainderMethod;
  const setAdvanceRemainderMethod: React.Dispatch<
    React.SetStateAction<'cash' | 'benefit_pay' | 'card' | 'customer_credit'>
  > = (v) => updateTabField('advanceRemainderMethod', v);

  const advanceConfirmed = activeTab.advanceConfirmed;
  const setAdvanceConfirmed: React.Dispatch<React.SetStateAction<boolean>> = (v) =>
    updateTabField('advanceConfirmed', v);

  // Split payment state
  const splitMethod1 = activeTab.splitMethod1;
  const setSplitMethod1: React.Dispatch<React.SetStateAction<'cash' | 'benefit_pay' | 'card'>> = (
    v
  ) => updateTabField('splitMethod1', v);

  const splitMethod2 = activeTab.splitMethod2;
  const setSplitMethod2: React.Dispatch<React.SetStateAction<'benefit_pay' | 'card' | 'cash'>> = (
    v
  ) => updateTabField('splitMethod2', v);

  const splitAmount1 = activeTab.splitAmount1;
  const setSplitAmount1: React.Dispatch<React.SetStateAction<string>> = (v) =>
    updateTabField('splitAmount1', v);

  // Multi-Bank Account selection
  const selectedBankAccountId = activeTab.selectedBankAccountId;
  const setSelectedBankAccountId: React.Dispatch<React.SetStateAction<string>> = (v) =>
    updateTabField('selectedBankAccountId', v);

  const [bankPickerModalOpen, setBankPickerModalOpen] = useState<boolean>(false);
  const [pendingCheckoutAction, setPendingCheckoutAction] = useState<{
    mode: 'save_new' | 'print' | 'whatsapp';
  } | null>(null);

  // Item search & sub-modals
  const itemSearchQuery = activeTab.itemSearchQuery;
  const setItemSearchQuery: React.Dispatch<React.SetStateAction<string>> = (v) =>
    updateTabField('itemSearchQuery', v);

  const selectedCategoryTab = activeTab.selectedCategoryTab;
  const setSelectedCategoryTab: React.Dispatch<React.SetStateAction<string>> = (v) =>
    updateTabField('selectedCategoryTab', v);

  const showCatalogDrawer = activeTab.showCatalogDrawer;
  const setShowCatalogDrawer: React.Dispatch<React.SetStateAction<boolean>> = (v) =>
    updateTabField('showCatalogDrawer', v);

  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);

  const [isProcessing, setIsProcessing] = useState(false);
  const isProcessingRef = useRef(false);
  const [notification, setNotification] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const lastSavedSale = activeTab.lastSavedSale;
  const setLastSavedSale = (saleVal: Sale | null, targetTabId?: string) =>
    updateTabField('lastSavedSale', saleVal, targetTabId);

  const notificationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [imeiModalOpen, setImeiModalOpen] = useState(false);
  const [activeProductForImei, setActiveProductForImei] = useState<Product | null>(null);
  const [editingCartItemIndex, setEditingCartItemIndex] = useState<number | null>(null);

  const selectedCartIndex = activeTab.selectedCartIndex;
  const setSelectedCartIndex: React.Dispatch<React.SetStateAction<number>> = (v) =>
    updateTabField('selectedCartIndex', v);

  const qtyInputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const itemDiscountRefs = useRef<(HTMLInputElement | null)[]>([]);
  const customerSearchInputRef = useRef<HTMLInputElement>(null);
  const additionalChargesInputRef = useRef<HTMLInputElement>(null);
  const billDiscountInputRef = useRef<HTMLInputElement>(null);
  const remarksInputRef = useRef<HTMLInputElement>(null);
  const [fullCustomerModalOpen, setFullCustomerModalOpen] = useState(false);
  const [quickCustomerModalOpen, setQuickCustomerModalOpen] = useState(false);
  const [holdModalOpen, setHoldModalOpen] = useState(false);
  const [returnsModalOpen, setReturnsModalOpen] = useState(false);
  const [newItemModalOpen, setNewItemModalOpen] = useState(false);
  const [locationPickerState, setLocationPickerState] = useState<{
    isOpen: boolean;
    mode: 'insufficient_showroom' | 'switch_location';
    product: Product;
    requestedQty: number;
    editingCartIndex?: number;
    specificImei?: string;
  } | null>(null);

  // Vyapar-style Quick Sale UI panel toggles (per tab)
  const [isMaximizedWindow, setIsMaximizedWindow] = useState(true);
  const showFullBreakup = activeTab.showFullBreakup;
  const setShowFullBreakup: React.Dispatch<React.SetStateAction<boolean>> = (v) =>
    updateTabField('showFullBreakup', v);

  const showOtherPaymentsPanel = activeTab.showOtherPaymentsPanel;
  const setShowOtherPaymentsPanel: React.Dispatch<React.SetStateAction<boolean>> = (v) =>
    updateTabField('showOtherPaymentsPanel', v);

  const showAdditionalChargesBox = activeTab.showAdditionalChargesBox;
  const setShowAdditionalChargesBox: React.Dispatch<React.SetStateAction<boolean>> = (v) =>
    updateTabField('showAdditionalChargesBox', v);

  const showBillDiscountBox = activeTab.showBillDiscountBox;
  const setShowBillDiscountBox: React.Dispatch<React.SetStateAction<boolean>> = (v) =>
    updateTabField('showBillDiscountBox', v);

  const showRemarksBox = activeTab.showRemarksBox;
  const setShowRemarksBox: React.Dispatch<React.SetStateAction<boolean>> = (v) =>
    updateTabField('showRemarksBox', v);

  const [showShortcutsPopover, setShowShortcutsPopover] = useState(false);

  // Sync mobile input whenever customer selection changes
  const selectCustomerAndSyncPhone = (cust: Customer | null) => {
    setSelectedCustomer(cust);
    setCustomerPhoneInput(cust?.phone || '');
    setCustomerDropdownOpen(false);
    setUseAdvance(false);
    setAdvanceConfirmed(false);
    setAdvanceAmountToUse('');
  };

  useEffect(() => {
    if (cart.length === 0) {
      setSelectedCartIndex(0);
    } else if (selectedCartIndex >= cart.length) {
      setSelectedCartIndex(cart.length - 1);
    }
  }, [cart.length, selectedCartIndex]);

  // Focus search input when opening Quick Sale cleanly
  useEffect(() => {
    if (isOpen && !isMinimized) {
      const timer = setTimeout(() => {
        if (!customerDropdownOpen && !imeiModalOpen && !fullCustomerModalOpen && !quickCustomerModalOpen) {
          searchInputRef.current?.focus();
        }
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [isOpen, isMinimized]);

  const currentShopId = storage.isSuperAdmin()
    ? storage.resolveNewItemShopId()
    : storage.getActiveShopId();

  const nextPreviewInvoiceNumber = storage.peekNextInvoiceNumber(currentShopId);
  const getTabPreviewInvoiceNumber = (tabIdx: number): string => {
    const match = nextPreviewInvoiceNumber.match(/^(.*?)(\d+)$/);
    if (!match) return `${nextPreviewInvoiceNumber}${tabIdx > 0 ? `-${tabIdx + 1}` : ''}`;
    const [, prefix, numStr] = match;
    const nextNum = parseInt(numStr, 10) + tabIdx;
    return `${prefix}${String(nextNum).padStart(numStr.length, '0')}`;
  };

  const shopGodowns = useMemo(
    () => (state.godowns || []).filter((g) => !g.shopId || g.shopId === currentShopId),
    [state.godowns, currentShopId]
  );

  const currentShopRecord = useMemo(() => {
    return (
      (state.branches || []).find((b) => b.id === currentShopId) ||
      storage.getShops().find((b) => b.id === currentShopId)
    );
  }, [currentShopId, state.branches, storage]);

  const eligibleShopStaff = useMemo(() => {
    return storage.getEligibleShopStaff(currentShopId);
  }, [state.users, currentShopId, storage]);

  const shopFieldAgents = useMemo(() => {
    return storage.getActiveShopFieldAgents(currentShopId);
  }, [state.salesmen, state.users, currentShopId, storage]);

  const activeShopBankAccounts = useMemo(() => {
    return storage.getActiveShopBankAccounts(currentShopId);
  }, [state.bank_accounts, currentShopId, storage]);

  const selectedBankAccount = useMemo<BankAccount | undefined>(() => {
    if (activeShopBankAccounts.length === 0) return undefined;
    if (selectedBankAccountId) {
      const found = activeShopBankAccounts.find((a) => a.id === selectedBankAccountId);
      if (found) return found;
    }
    if (activeShopBankAccounts.length === 1) {
      return activeShopBankAccounts[0];
    }
    return undefined;
  }, [activeShopBankAccounts, selectedBankAccountId]);

  // Shop VAT settings
  const shopSettings = storage.getShopSettings(currentShopId);
  const vatEnabled = shopSettings.vatEnabled !== false && shopSettings.enableVat !== false;
  const taxRatePercent = vatEnabled
    ? normalizeVatRatePercent(shopSettings.taxRate ?? 10)
    : 0;
  const shopPricesIncludeTax =
    vatEnabled && taxRatePercent > 0 && shopSettings.pricesIncludeTax === true;
  const taxRate = taxRatePercent;

  const additionalChargesNumeric = useMemo(() => {
    const parsed = parseFloat(additionalChargesInput);
    if (isNaN(parsed) || parsed <= 0) return 0;
    return roundBHD(parsed);
  }, [additionalChargesInput]);

  const totalItemDiscounts = useMemo(() => {
    return roundBHD(
      cart.reduce((acc, it) => acc + Math.max(0, Number(it.discount) || 0), 0)
    );
  }, [cart]);

  const {
    computedCartItems,
    subtotal,
    discountValue,
    additionalCharges,
    taxAmount,
    grandTotal,
  } = useMemo(() => {
    const res = computeSaleInvoiceTotals({
      items: cart,
      discountInput: discountAmount,
      discountType,
      additionalChargesInput: additionalChargesNumeric,
      vatEnabled,
      defaultTaxRatePercent: taxRatePercent,
    });
    return {
      computedCartItems: res.items,
      subtotal: res.subtotal,
      discountValue: res.discount,
      additionalCharges: res.additionalCharges,
      taxAmount: res.taxAmount,
      grandTotal: res.grandTotal,
    };
  }, [cart, discountAmount, discountType, additionalChargesNumeric, vatEnabled, taxRatePercent]);

  const resolveCatalogSellingPricing = (rawSellingPrice: number) => {
    const cleanRaw = Math.max(0, Number(rawSellingPrice) || 0);
    if (!vatEnabled || taxRatePercent <= 0) {
      return {
        unitPrice: roundBHD(cleanRaw),
        vatApplicable: false,
        taxRate: 0,
        sellingVatMode: 'exempt' as const,
      };
    }
    if (shopPricesIncludeTax) {
      const breakdown = computeConsignmentSellingVat({
        enteredSellingPrice: cleanRaw,
        sellingVatApplicable: true,
        sellingVatMode: 'inclusive',
        vatRate: taxRatePercent,
        shopVatEnabled: true,
      });
      return {
        unitPrice: breakdown.sellingPriceExclVat,
        vatApplicable: true,
        taxRate: taxRatePercent,
        sellingVatMode: 'inclusive' as const,
      };
    }
    return {
      unitPrice: roundBHD(cleanRaw),
      vatApplicable: true,
      taxRate: taxRatePercent,
      sellingVatMode: 'exclusive' as const,
    };
  };

  // Customer Advance Balance
  const customerAdvanceBalance = selectedCustomer?.advanceBalance || 0;
  const effectiveAdvanceAmount = useMemo(() => {
    if (!useAdvance || customerAdvanceBalance <= 0) return 0;
    const maxAllowed = Math.min(customerAdvanceBalance, grandTotal);
    if (advanceAmountToUse === '') return maxAllowed;
    const parsed = parseFloat(advanceAmountToUse);
    if (isNaN(parsed) || parsed <= 0) return 0;
    return Math.min(maxAllowed, roundBHD(parsed));
  }, [useAdvance, customerAdvanceBalance, grandTotal, advanceAmountToUse]);

  const calculatedPaidAmount = useMemo(() => {
    if (useAdvance && effectiveAdvanceAmount > 0) {
      const remainder = Math.max(0, roundBHD(grandTotal - effectiveAdvanceAmount));
      if (remainder > 0 && advanceRemainderMethod === 'customer_credit') {
        return effectiveAdvanceAmount;
      }
      return grandTotal;
    }
    if (!isPartialPayment && paymentMethod === 'customer_credit') return 0;
    if (isPartialPayment) {
      return roundBHD(Math.min(grandTotal, Math.max(0, parseFloat(paidAmountInput) || 0)));
    }
    if (paidAmountInput !== '') {
      return roundBHD(Math.min(grandTotal, Math.max(0, parseFloat(paidAmountInput) || 0)));
    }
    return grandTotal;
  }, [
    grandTotal,
    paidAmountInput,
    paymentMethod,
    isPartialPayment,
    useAdvance,
    effectiveAdvanceAmount,
    advanceRemainderMethod,
  ]);

  const calculatedDueAmount = useMemo(() => {
    if (useAdvance && effectiveAdvanceAmount > 0) {
      const remainder = Math.max(0, roundBHD(grandTotal - effectiveAdvanceAmount));
      if (remainder > 0 && advanceRemainderMethod === 'customer_credit') {
        return remainder;
      }
      return 0;
    }
    if (!isPartialPayment && paymentMethod === 'customer_credit') return grandTotal;
    return Math.max(0, roundBHD(grandTotal - calculatedPaidAmount));
  }, [
    grandTotal,
    calculatedPaidAmount,
    paymentMethod,
    isPartialPayment,
    useAdvance,
    effectiveAdvanceAmount,
    advanceRemainderMethod,
  ]);

  // Amount received & change calculation
  const amountReceivedNumeric = useMemo(() => {
    if (paymentMethod === 'cash' && !isPartialPayment) {
      if (cashTendered.trim() === '') return calculatedPaidAmount;
      const parsed = parseFloat(cashTendered);
      return isNaN(parsed) ? 0 : roundBHD(Math.max(0, parsed));
    }
    return calculatedPaidAmount;
  }, [paymentMethod, isPartialPayment, cashTendered, calculatedPaidAmount]);

  const changeDue = Math.max(0, roundBHD(amountReceivedNumeric - calculatedPaidAmount));

  // Card POS Fee calculations
  const isCardFeeEnabled = Boolean(shopSettings.cardFeeEnabled);
  const cardFeePercentage = shopSettings.cardFeePercentage ?? 2.5;
  const isCardPayment = !isPartialPayment && paymentMethod === 'card';
  const cardFeeAmount =
    isCardPayment && isCardFeeEnabled
      ? roundBHD((grandTotal * cardFeePercentage) / 100)
      : 0;
  const netSalesAmount =
    isCardPayment && isCardFeeEnabled
      ? Math.max(0, roundBHD(grandTotal - cardFeeAmount))
      : grandTotal;

  // Split payment
  const splitPart1 = roundBHD(Math.min(grandTotal, Math.max(0, parseFloat(splitAmount1) || 0)));
  const splitPart2 = roundBHD(Math.max(0, grandTotal - splitPart1));

  // Filtered Customers
  const filteredCustomers = useMemo(() => {
    if (!customerSearch.trim()) return state.customers.slice(0, 10);
    const q = customerSearch.toLowerCase().trim();
    return state.customers.filter(
      (c) =>
        (c.name && c.name.toLowerCase().includes(q)) ||
        (c.phone && c.phone.includes(q)) ||
        (c.cprNumber && c.cprNumber.includes(q))
    );
  }, [state.customers, customerSearch]);

  // Filtered Products
  const filteredProducts = useMemo(() => {
    return state.products.filter((product) => {
      const matchCategory = selectedCategoryTab === 'all' || product.category === selectedCategoryTab;
      const q = itemSearchQuery.toLowerCase().trim();
      if (!q) return matchCategory;

      const pName = (product.name || '').toLowerCase();
      const matchDirect =
        pName.includes(q) ||
        (product.code && product.code.toLowerCase().includes(q)) ||
        (product.sku && product.sku.toLowerCase().includes(q)) ||
        (product.barcode && product.barcode.toLowerCase().includes(q)) ||
        (product.brand && product.brand.toLowerCase().includes(q)) ||
        (product.model && product.model.toLowerCase().includes(q)) ||
        (product.storage && product.storage.toLowerCase().includes(q));

      const matchLinkedImei = (state.product_imei || []).some(
        (ph) =>
          (ph.productId === product.id ||
            (ph.productName && ph.productName.toLowerCase() === pName) ||
            (ph.model && pName.includes(ph.model.toLowerCase()))) &&
          (ph.imei1.toLowerCase().includes(q) ||
            (ph.imei2 && ph.imei2.toLowerCase().includes(q)) ||
            (ph.serialNumber && ph.serialNumber.toLowerCase().includes(q)) ||
            (ph.model && ph.model.toLowerCase().includes(q)) ||
            (ph.brand && ph.brand.toLowerCase().includes(q)) ||
            (ph.barcode && ph.barcode.toLowerCase().includes(q)) ||
            (ph.color && ph.color.toLowerCase().includes(q)) ||
            (ph.storage && ph.storage.toLowerCase().includes(q)))
      );

      return matchCategory && (matchDirect || matchLinkedImei);
    });
  }, [state.products, state.product_imei, selectedCategoryTab, itemSearchQuery]);

  const notify = (type: 'success' | 'error', message: string) => {
    if (notificationTimerRef.current) {
      clearTimeout(notificationTimerRef.current);
    }
    setNotification({ type, message });
    notificationTimerRef.current = setTimeout(() => {
      setNotification(null);
    }, 5000);
  };

  const resetQuickSaleSession = (
    keepNotification: boolean = false,
    targetTabId?: string,
    preservedLastSavedSale?: Sale | null
  ) => {
    const resolvedId = targetTabId || activeTabIdRef.current;
    const now = getLocalFormattedDateTime();
    setTabs((prev) =>
      prev.map((tab) =>
        tab.id !== resolvedId
          ? tab
          : createEmptyQuickSaleTabDraft(tab.tabNumber, now, tab.id)
      )
    );
    if (preservedLastSavedSale !== undefined) {
      updateTabField('lastSavedSale', preservedLastSavedSale, resolvedId);
    }
    setCustomerDropdownOpen(false);
    setBankPickerModalOpen(false);
    setPendingCheckoutAction(null);
    setIsSearchFocused(false);
    setShowShortcutsPopover(false);
    setActiveProductForImei(null);
    setEditingCartItemIndex(null);
    setLocationPickerState(null);
    if (!keepNotification) {
      setNotification(null);
    }
  };

  const handleCreateNewBillTab = () => {
    if (isProcessingRef.current || isProcessing) return;
    const nextNum = nextTabNumberRef.current;
    nextTabNumberRef.current += 1;
    const newDraft = createEmptyQuickSaleTabDraft(nextNum, getLocalFormattedDateTime());
    setTabs((prev) => [...prev, newDraft]);
    activeTabIdRef.current = newDraft.id;
    setActiveTabId(newDraft.id);
    setCustomerDropdownOpen(false);
    setIsSearchFocused(false);
    setShowShortcutsPopover(false);
    setTimeout(() => {
      searchInputRef.current?.focus();
    }, 40);
  };

  const handleSwitchTab = (tabId: string) => {
    if (tabId === activeTabIdRef.current) return;
    activeTabIdRef.current = tabId;
    setActiveTabId(tabId);
    setCustomerDropdownOpen(false);
    setIsSearchFocused(false);
    setShowShortcutsPopover(false);
    setTimeout(() => {
      searchInputRef.current?.focus();
    }, 40);
  };

  const handleCloseTab = (tabId: string) => {
    if (tabs.length <= 1) {
      handleClose();
      return;
    }
    const idx = tabs.findIndex((t) => t.id === tabId);
    const remaining = tabs.filter((t) => t.id !== tabId);
    setTabs(remaining);
    if (tabId === activeTabIdRef.current) {
      const nextActive = remaining[Math.min(idx, remaining.length - 1)] || remaining[0];
      activeTabIdRef.current = nextActive.id;
      setActiveTabId(nextActive.id);
    }
    setCustomerDropdownOpen(false);
    setIsSearchFocused(false);
    setTimeout(() => {
      searchInputRef.current?.focus();
    }, 40);
  };

  const handleMinimize = () => {
    if (onMinimize) onMinimize();
  };

  const handleClose = () => {
    nextTabNumberRef.current = 2;
    const freshTab = createEmptyQuickSaleTabDraft(1, getLocalFormattedDateTime(), 'qs_tab_1');
    setTabs([freshTab]);
    activeTabIdRef.current = freshTab.id;
    setActiveTabId(freshTab.id);
    setNotification(null);
    onClose();
  };

  const getCartAllocatedByLocation = (
    productId: string,
    excludeCartIndex?: number
  ): Record<string, number> => {
    const map: Record<string, number> = {};
    cart.forEach((it, idx) => {
      if (excludeCartIndex !== undefined && idx === excludeCartIndex) return;
      if (it.productId !== productId) return;
      if (it.stockType === 'consignment' || it.consignmentStockId) return;
      const locId = it.sourceLocationId || MAIN_SHOWROOM_ID;
      map[locId] = Number(((map[locId] || 0) + (Number(it.quantity) || 0)).toFixed(3));
    });
    return map;
  };

  const commitProductLocationToCart = (
    product: Product,
    locId: string,
    locName: string,
    qtyToCommit: number,
    specificImei?: string,
    editingCartIndex?: number
  ) => {
    const displayName =
      product.brand && !product.name.toLowerCase().startsWith(product.brand.toLowerCase())
        ? `${product.brand} ${product.name}`
        : product.name;

    if (editingCartIndex !== undefined) {
      setCart((prev) => {
        const updated = [...prev];
        const target = updated[editingCartIndex];
        if (!target) return prev;
        const safeQty = Math.max(1, qtyToCommit);
        let nextUnitCost = target.unitCost;
        let nextTotalCost = target.totalCost;
        if (!target.imeiNumbers?.length) {
          const fifo = storage.previewFifoCost(product.id, safeQty);
          if (fifo.allocations.length > 0) {
            nextUnitCost = fifo.averageUnitCost;
            nextTotalCost = fifo.totalCost;
          }
        }
        const nextPricing = recalculateSaleItemWithDiscount(target, safeQty, target.unitPrice);
        updated[editingCartIndex] = {
          ...target,
          quantity: safeQty,
          sourceLocationId: locId,
          sourceLocationName: locName,
          unitCost: nextUnitCost,
          totalCost: nextTotalCost,
          ...nextPricing,
        };
        return updated;
      });
      notify('success', `Updated "${product.name}" stock source to ${locName} (${qtyToCommit})`);
      return;
    }

    setCart((prev) => {
      if (specificImei) {
        const phoneObj = (state.product_imei || []).find(
          (ph) =>
            ph.imei1.trim().toLowerCase() === specificImei.trim().toLowerCase() ||
            (ph.imei2 && ph.imei2.trim().toLowerCase() === specificImei.trim().toLowerCase())
        );
        const rawUnitPrice = phoneObj?.sellingPrice || product.sellingPrice;
        const pricing = resolveCatalogSellingPricing(rawUnitPrice);
        const unitCost =
          (phoneObj?.purchasePrice ?? phoneObj?.purchaseCost) || product.costPrice || 0;

        const newItem: SaleItem = {
          productId: product.id,
          productName: displayName,
          category: product.category,
          quantity: 1,
          unitPrice: pricing.unitPrice,
          unitCost,
          subtotal: pricing.unitPrice,
          discount: 0,
          total: pricing.unitPrice,
          vatApplicable: pricing.vatApplicable,
          taxRate: pricing.taxRate,
          sellingVatMode: pricing.sellingVatMode,
          imeiNumbers: [phoneObj?.imei1 || specificImei],
          warranty: phoneObj?.warranty || phoneObj?.warrantyPeriod || product.warranty,
          stockType: 'shop_owned',
          sourceLocationId: locId,
          sourceLocationName: locName,
        };
        return [...prev, newItem];
      }

      const existingIdx = prev.findIndex(
        (it) =>
          it.productId === product.id &&
          !it.imeiNumbers &&
          it.stockType !== 'consignment' &&
          (it.sourceLocationId || MAIN_SHOWROOM_ID) === locId
      );
      if (existingIdx >= 0) {
        const updated = [...prev];
        const current = updated[existingIdx];
        const newQty = current.quantity + qtyToCommit;
        const fifo = storage.previewFifoCost(product.id, newQty);
        const nextPricing = recalculateSaleItemWithDiscount(current, newQty, current.unitPrice);
        updated[existingIdx] = {
          ...current,
          quantity: newQty,
          sourceLocationId: locId,
          sourceLocationName: locName,
          unitCost: fifo.allocations.length > 0 ? fifo.averageUnitCost : current.unitCost,
          totalCost: fifo.allocations.length > 0 ? fifo.totalCost : undefined,
          ...nextPricing,
        };
        return updated;
      }

      const initialFifo = storage.previewFifoCost(product.id, qtyToCommit);
      const pricing = resolveCatalogSellingPricing(product.sellingPrice);
      const lineSub = roundBHD(pricing.unitPrice * qtyToCommit);
      const initialPricing = recalculateSaleItemWithDiscount(
        {
          productId: product.id,
          productName: product.name,
          category: product.category,
          quantity: qtyToCommit,
          unitPrice: pricing.unitPrice,
          unitCost: product.costPrice || 0,
          subtotal: lineSub,
          discount: 0,
          total: lineSub,
          vatApplicable: pricing.vatApplicable,
          taxRate: pricing.taxRate,
          sellingVatMode: pricing.sellingVatMode,
        },
        qtyToCommit,
        pricing.unitPrice
      );
      const newItem: SaleItem = {
        productId: product.id,
        productName: product.name,
        sku: product.sku || product.code,
        category: product.category,
        quantity: qtyToCommit,
        unitPrice: pricing.unitPrice,
        unitCost:
          initialFifo.allocations.length > 0 ? initialFifo.averageUnitCost : product.costPrice || 0,
        totalCost: initialFifo.allocations.length > 0 ? initialFifo.totalCost : undefined,
        subtotal: lineSub,
        discount: 0,
        total: lineSub,
        vatApplicable: pricing.vatApplicable,
        taxRate: pricing.taxRate,
        sellingVatMode: pricing.sellingVatMode,
        warranty: product.warranty?.trim() || undefined,
        stockType: 'shop_owned',
        sourceLocationId: locId,
        sourceLocationName: locName,
        ...initialPricing,
      };
      return [...prev, newItem];
    });

    setItemSearchQuery('');
    setIsSearchFocused(false);
    notify(
      'success',
      specificImei
        ? `Added ${displayName} (IMEI: ${specificImei}) from ${locName}`
        : `Added ${product.name} (${qtyToCommit} × ${locName}) to Quick Sale`
    );
  };

  // Add Product / IMEI / Consignment item
  const handleAddToCart = (
    product: Product,
    specificImei?: string,
    consignmentSource?: ConsignmentStockItem
  ) => {
    if (consignmentSource) {
      if (consignmentSource.remainingQuantity <= 0) {
        notify(
          'error',
          `No remaining consignment stock for ${product.name} (${consignmentSource.supplierName}).`
        );
        return;
      }

      setCart((prev) => {
        const existingIdx = prev.findIndex(
          (it) =>
            it.productId === product.id &&
            it.stockType === 'consignment' &&
            it.consignmentStockId === consignmentSource.id
        );
        if (existingIdx >= 0) {
          const updated = [...prev];
          const current = updated[existingIdx];
          if (current.quantity + 1 > consignmentSource.remainingQuantity) {
            notify(
              'error',
              `Only ${consignmentSource.remainingQuantity} consignment pcs available from ${consignmentSource.supplierName}!`
            );
            return prev;
          }
          const newQty = current.quantity + 1;
          const nextPricing = recalculateSaleItemWithDiscount(current, newQty, current.unitPrice);
          updated[existingIdx] = {
            ...current,
            quantity: newQty,
            ...nextPricing,
          };
          return updated;
        }

        const isSellingVat =
          vatEnabled &&
          consignmentSource.sellingVatApplicable !== false &&
          consignmentSource.sellingVatMode !== 'exempt' &&
          normalizeVatRatePercent(consignmentSource.sellingVatRate ?? taxRatePercent) > 0;
        const resolvedSellRate = isSellingVat
          ? normalizeVatRatePercent(consignmentSource.sellingVatRate ?? taxRatePercent)
          : 0;
        const sellVatMode = isSellingVat
          ? consignmentSource.sellingVatMode || 'exclusive'
          : 'exempt';

        const newItem: SaleItem = {
          productId: product.id,
          productName: product.name,
          sku: consignmentSource.sku || product.sku || product.code,
          category: product.category,
          quantity: 1,
          unitPrice: roundBHD(consignmentSource.sellingPrice),
          unitCost: consignmentSource.supplierCost,
          subtotal: roundBHD(consignmentSource.sellingPrice),
          discount: 0,
          total: roundBHD(consignmentSource.sellingPrice),
          vatApplicable: isSellingVat,
          taxRate: resolvedSellRate,
          sellingVatMode: sellVatMode,
          warranty: (consignmentSource.warranty ?? product.warranty)?.trim() || undefined,
          stockType: 'consignment',
          consignmentStockId: consignmentSource.id,
          consignmentSupplierId: consignmentSource.supplierId,
          consignmentSupplierName: consignmentSource.supplierName,
        };
        return [...prev, newItem];
      });

      setItemSearchQuery('');
      setIsSearchFocused(false);
      notify('success', `Added ${product.name} (Consignment — ${consignmentSource.supplierName})`);
      return;
    }

    const availableConsignments = (state.consignment_stocks || []).filter(
      (cs) => cs.productId === product.id && cs.remainingQuantity > 0
    );
    if ((product.stock || 0) <= 0 && !product.hasImei && availableConsignments.length >= 1) {
      handleAddToCart(product, undefined, availableConsignments[0]);
      return;
    }

    const activeCartImeis = cart.flatMap((it) => it.imeiNumbers || []);
    const pNameLower = (product.name || '').toLowerCase();
    const availableProductImeis = (state.product_imei || []).filter((ph) => {
      if (ph.status !== 'in_stock') return false;
      if (activeCartImeis.includes(ph.imei1)) return false;
      if (ph.productId === product.id) return true;
      if (ph.productName && ph.productName.toLowerCase() === pNameLower) return true;
      const phModel = (ph.model || '').toLowerCase();
      return Boolean(phModel && (pNameLower.includes(phModel) || phModel.includes(pNameLower)));
    });

    let resolvedImei = specificImei;
    if (product.hasImei && !resolvedImei) {
      const q = itemSearchQuery.trim().toLowerCase();
      if (q) {
        const exactSearchedPhones = availableProductImeis.filter(
          (ph) =>
            ph.imei1.toLowerCase().includes(q) ||
            (ph.imei2 && ph.imei2.toLowerCase().includes(q)) ||
            (ph.serialNumber && ph.serialNumber.toLowerCase().includes(q)) ||
            (ph.barcode && ph.barcode.toLowerCase() === q)
        );
        if (exactSearchedPhones.length === 1) {
          resolvedImei = exactSearchedPhones[0].imei1;
        }
      }
      if (!resolvedImei && availableProductImeis.length === 1) {
        resolvedImei = availableProductImeis[0].imei1;
      }
      if (!resolvedImei) {
        setActiveProductForImei(product);
        setEditingCartItemIndex(null);
        setImeiModalOpen(true);
        return;
      }
    }

    if (product.category === 'services') {
      commitProductLocationToCart(product, MAIN_SHOWROOM_ID, MAIN_SHOWROOM_NAME, 1, resolvedImei);
      return;
    }

    // Smart Stock Availability Check: Main Showroom first, then Godown fallback picker
    const allocatedMap = getCartAllocatedByLocation(product.id);
    const showroomAvail = getLocationAvailableQty(product, MAIN_SHOWROOM_ID);
    const showroomRemaining = Math.max(
      0,
      Number((showroomAvail - (allocatedMap[MAIN_SHOWROOM_ID] || 0)).toFixed(3))
    );

    if (showroomRemaining >= 1) {
      commitProductLocationToCart(product, MAIN_SHOWROOM_ID, MAIN_SHOWROOM_NAME, 1, resolvedImei);
      return;
    }

    const locationRows = getAllLocationsAvailabilityForProduct(product, shopGodowns);
    const totalRemainingAll = locationRows.reduce(
      (sum, row) => sum + Math.max(0, row.availableQty - (allocatedMap[row.locationId] || 0)),
      0
    );

    if (totalRemainingAll <= 0) {
      notify(
        'error',
        `Out of stock for "${product.name}". 0 units remaining in Main Showroom or any godown.`
      );
      return;
    }

    setItemSearchQuery('');
    setIsSearchFocused(false);
    setLocationPickerState({
      isOpen: true,
      mode: 'insufficient_showroom',
      product,
      requestedQty: 1,
      specificImei: resolvedImei,
    });
  };

  const handleSelectImei = (imei: string, phoneObj?: ProductIMEI) => {
    if (editingCartItemIndex !== null) {
      setCart((prev) => {
        const updated = [...prev];
        if (updated[editingCartItemIndex]) {
          updated[editingCartItemIndex] = {
            ...updated[editingCartItemIndex],
            imeiNumbers: [imei],
            warranty:
              phoneObj?.warranty ||
              phoneObj?.warrantyPeriod ||
              updated[editingCartItemIndex].warranty,
          };
        }
        return updated;
      });
      setEditingCartItemIndex(null);
      notify('success', `Assigned IMEI ${imei}`);
      return;
    }

    if (!activeProductForImei) return;
    const prod = activeProductForImei;
    setActiveProductForImei(null);
    setItemSearchQuery('');
    setIsSearchFocused(false);

    if (prod.category === 'services') {
      commitProductLocationToCart(prod, MAIN_SHOWROOM_ID, MAIN_SHOWROOM_NAME, 1, imei);
      return;
    }

    const allocatedMap = getCartAllocatedByLocation(prod.id);
    const showroomRemaining = Math.max(
      0,
      Number((getLocationAvailableQty(prod, MAIN_SHOWROOM_ID) - (allocatedMap[MAIN_SHOWROOM_ID] || 0)).toFixed(3))
    );
    if (showroomRemaining >= 1) {
      commitProductLocationToCart(prod, MAIN_SHOWROOM_ID, MAIN_SHOWROOM_NAME, 1, imei);
      return;
    }

    const locationRows = getAllLocationsAvailabilityForProduct(prod, shopGodowns);
    const totalRemainingAll = locationRows.reduce(
      (sum, row) => sum + Math.max(0, row.availableQty - (allocatedMap[row.locationId] || 0)),
      0
    );
    if (totalRemainingAll <= 0) {
      notify('error', `Out of stock for "${prod.name}" across all stock locations.`);
      return;
    }

    setLocationPickerState({
      isOpen: true,
      mode: 'insufficient_showroom',
      product: prod,
      requestedQty: 1,
      specificImei: imei,
    });
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const query = itemSearchQuery.trim();
    if (!query) return;
    const qLower = query.toLowerCase();

    const matchedImeiRecord = state.product_imei.find(
      (pi) =>
        pi.imei1.trim().toLowerCase() === qLower ||
        (pi.imei2 && pi.imei2.trim().toLowerCase() === qLower) ||
        (pi.serialNumber && pi.serialNumber.trim().toLowerCase() === qLower) ||
        (pi.barcode && pi.barcode.trim().toLowerCase() === qLower)
    );

    if (matchedImeiRecord) {
      if (matchedImeiRecord.status === 'sold') {
        notify(
          'error',
          `IMEI ${matchedImeiRecord.imei1} has already been SOLD on Invoice ${matchedImeiRecord.soldInvoiceNo || 'N/A'}`
        );
        setItemSearchQuery('');
        return;
      }
      const prod =
        state.products.find((p) => p.id === matchedImeiRecord.productId) ||
        storage.findMatchingInventoryProductForPhone(matchedImeiRecord);
      if (prod) {
        handleAddToCart(prod, matchedImeiRecord.imei1);
        setItemSearchQuery('');
        return;
      }
    }

    const matchedBarcode = storage.findProductByBarcode(query);
    if (matchedBarcode) {
      handleAddToCart(matchedBarcode);
      setItemSearchQuery('');
      return;
    }

    if (filteredProducts.length > 0) {
      handleAddToCart(filteredProducts[0]);
      setItemSearchQuery('');
      return;
    }

    notify('error', `No matching product or IMEI found for "${query}"`);
  };

  const handleRemoveItem = (index: number) => {
    setCart((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUpdateQuantity = (index: number, newQty: number) => {
    if (newQty <= 0) {
      handleRemoveItem(index);
      return;
    }

    const targetItem = cart[index];
    if (!targetItem) return;

    if (targetItem.stockType === 'consignment' && targetItem.consignmentStockId) {
      const consStock = (state.consignment_stocks || []).find(
        (cs) => cs.id === targetItem.consignmentStockId
      );
      if (consStock && consStock.remainingQuantity < newQty) {
        notify(
          'error',
          `Only ${consStock.remainingQuantity} consignment units available from ${consStock.supplierName}!`
        );
        return;
      }
    } else if (targetItem.category !== 'services') {
      const prod = state.products.find((p) => p.id === targetItem.productId);
      if (prod) {
        const locId = targetItem.sourceLocationId || MAIN_SHOWROOM_ID;
        const locName = resolveLocationName(locId, shopGodowns, targetItem.sourceLocationName);
        const allocatedOther = getCartAllocatedByLocation(prod.id, index);
        const availAtLoc = Math.max(
          0,
          Number((getLocationAvailableQty(prod, locId) - (allocatedOther[locId] || 0)).toFixed(3))
        );

        if (newQty > availAtLoc) {
          const allRows = getAllLocationsAvailabilityForProduct(prod, shopGodowns);
          const otherWithStock = allRows.some(
            (r) =>
              r.locationId !== locId &&
              r.availableQty - (allocatedOther[r.locationId] || 0) > 0
          );
          if (otherWithStock) {
            notify(
              'error',
              `Only ${availAtLoc} ${prod.unit || 'pcs'} available in ${locName}. Choose another godown or reduce quantity.`
            );
            setLocationPickerState({
              isOpen: true,
              mode: locId === MAIN_SHOWROOM_ID ? 'insufficient_showroom' : 'switch_location',
              product: prod,
              requestedQty: newQty,
              editingCartIndex: index,
            });
          } else {
            notify(
              'error',
              `Insufficient stock in ${locName}: only ${availAtLoc} ${prod.unit || 'pcs'} available!`
            );
          }
          return;
        }
      }
    }

    setCart((prev) => {
      const updated = [...prev];
      const item = updated[index];
      if (!item) return prev;

      let nextUnitCost = item.unitCost;
      let nextTotalCost = item.totalCost;
      if (item.stockType !== 'consignment' && !item.consignmentStockId && !item.imeiNumbers?.length) {
        const fifo = storage.previewFifoCost(item.productId, newQty);
        if (fifo.allocations.length > 0) {
          nextUnitCost = fifo.averageUnitCost;
          nextTotalCost = fifo.totalCost;
        }
      }

      const nextPricing = recalculateSaleItemWithDiscount(item, newQty, item.unitPrice);
      updated[index] = {
        ...item,
        quantity: newQty,
        unitCost: nextUnitCost,
        totalCost: nextTotalCost,
        ...nextPricing,
      };
      return updated;
    });
  };

  const handleSwitchCartItemStockSource = (index: number, targetSourceId: string) => {
    setCart((prev) => {
      const updated = [...prev];
      const item = updated[index];
      if (!item) return prev;
      const prod = state.products.find((p) => p.id === item.productId);

      if (targetSourceId === 'shop_owned') {
        if (!prod) return prev;
        const pricing = resolveCatalogSellingPricing(prod.sellingPrice);
        const fifo = storage.previewFifoCost(prod.id, item.quantity);
        const unitCost = fifo.allocations.length > 0 ? fifo.averageUnitCost : prod.costPrice || 0;
        const availRows = getAllLocationsAvailabilityForProduct(prod, shopGodowns);
        const showroomRow = availRows.find((r) => r.locationId === MAIN_SHOWROOM_ID);
        const bestLoc =
          showroomRow && showroomRow.availableQty > 0
            ? showroomRow
            : availRows.find((r) => r.availableQty > 0) || showroomRow;
        const chosenLocId = bestLoc?.locationId || MAIN_SHOWROOM_ID;
        const chosenLocName = bestLoc?.locationName || MAIN_SHOWROOM_NAME;
        const clampedQty =
          prod.category === 'services' || !bestLoc
            ? item.quantity
            : Math.max(1, Math.min(item.quantity, bestLoc.availableQty || 1));
        const nextPricing = recalculateSaleItemWithDiscount(item, clampedQty, pricing.unitPrice);
        updated[index] = {
          ...item,
          quantity: clampedQty,
          stockType: 'shop_owned',
          sourceLocationId: chosenLocId,
          sourceLocationName: chosenLocName,
          consignmentStockId: undefined,
          consignmentSupplierId: undefined,
          consignmentSupplierName: undefined,
          warranty: prod.warranty?.trim() || undefined,
          unitPrice: pricing.unitPrice,
          unitCost,
          vatApplicable: pricing.vatApplicable,
          taxRate: pricing.taxRate,
          sellingVatMode: pricing.sellingVatMode,
          totalCost: fifo.allocations.length > 0 ? fifo.totalCost : undefined,
          ...nextPricing,
        };
      } else {
        const cons = (state.consignment_stocks || []).find((cs) => cs.id === targetSourceId);
        if (!cons) return prev;
        const clampedQty = Math.min(item.quantity, Math.max(1, cons.remainingQuantity));
        const nextPricing = recalculateSaleItemWithDiscount(item, clampedQty, cons.sellingPrice);
        const isSellingVat =
          vatEnabled &&
          cons.sellingVatApplicable !== false &&
          cons.sellingVatMode !== 'exempt' &&
          normalizeVatRatePercent(cons.sellingVatRate ?? taxRatePercent) > 0;
        const resolvedSellRate = isSellingVat
          ? normalizeVatRatePercent(cons.sellingVatRate ?? taxRatePercent)
          : 0;
        updated[index] = {
          ...item,
          quantity: clampedQty,
          stockType: 'consignment',
          consignmentStockId: cons.id,
          consignmentSupplierId: cons.supplierId,
          consignmentSupplierName: cons.supplierName,
          warranty: (cons.warranty ?? prod?.warranty)?.trim() || undefined,
          unitPrice: roundBHD(cons.sellingPrice),
          unitCost: cons.supplierCost,
          vatApplicable: isSellingVat,
          taxRate: resolvedSellRate,
          sellingVatMode: isSellingVat ? cons.sellingVatMode || 'exclusive' : 'exempt',
          ...nextPricing,
        };
      }
      return updated;
    });
  };

  const handleUpdateUnitPrice = (
    index: number,
    newPrice: number,
    enteredAsInclusive: boolean = false
  ) => {
    setCart((prev) => {
      const updated = [...prev];
      const item = updated[index];
      if (!item) return prev;

      const isVatItem =
        vatEnabled &&
        item.vatApplicable !== false &&
        normalizeVatRatePercent(item.taxRate ?? taxRatePercent) > 0;
      const itemRate = isVatItem ? normalizeVatRatePercent(item.taxRate ?? taxRatePercent) : 0;
      const converted =
        enteredAsInclusive && isVatItem
          ? computeConsignmentSellingVat({
              enteredSellingPrice: Math.max(0, newPrice),
              sellingVatApplicable: true,
              sellingVatMode: 'inclusive',
              vatRate: itemRate,
              shopVatEnabled: vatEnabled,
            }).sellingPriceExclVat
          : Math.max(0, roundBHD(newPrice));

      const nextPricing = recalculateSaleItemWithDiscount(item, item.quantity, converted);
      updated[index] = {
        ...item,
        unitPrice: converted,
        ...nextPricing,
      };
      return updated;
    });
  };

  const handleToggleItemVat = (index: number) => {
    if (!vatEnabled) return;
    setCart((prev) => {
      const updated = [...prev];
      const item = updated[index];
      if (!item) return prev;
      const currentlyVat =
        item.vatApplicable !== false &&
        normalizeVatRatePercent(item.taxRate ?? taxRatePercent) > 0;
      const nextVatApplicable = !currentlyVat && taxRatePercent > 0;
      updated[index] = {
        ...item,
        vatApplicable: nextVatApplicable,
        taxRate: nextVatApplicable ? taxRatePercent : 0,
        sellingVatMode: nextVatApplicable
          ? shopPricesIncludeTax
            ? 'inclusive'
            : 'exclusive'
          : 'exempt',
      };
      return updated;
    });
  };

  const handleToggleItemPriceMode = (index: number) => {
    if (!vatEnabled) return;
    setCart((prev) => {
      const updated = [...prev];
      const item = updated[index];
      if (!item) return prev;
      const isVatItem = item.vatApplicable !== false && (item.taxRate ?? taxRatePercent) > 0;
      if (!isVatItem) return prev;
      const nextMode = item.sellingVatMode === 'inclusive' ? 'exclusive' : 'inclusive';
      updated[index] = {
        ...item,
        sellingVatMode: nextMode,
      };
      return updated;
    });
  };

  const handleUpdateItemDiscount = (
    index: number,
    newValue: number,
    nextType?: 'fixed' | 'percent'
  ) => {
    setCart((prev) => {
      const updated = [...prev];
      const item = updated[index];
      if (!item) return prev;

      const mode: 'fixed' | 'percent' =
        nextType || (item.discountType === 'percent' ? 'percent' : 'fixed');
      const gross = roundBHD(item.quantity * item.unitPrice);
      const cleanVal = Math.max(
        0,
        mode === 'percent' ? Math.min(100, Number(newValue) || 0) : Math.min(gross, Number(newValue) || 0)
      );
      const calc = calculateSaleItemAmounts(item.quantity, item.unitPrice, cleanVal, mode);

      updated[index] = {
        ...item,
        subtotal: calc.grossAmount,
        discount: calc.discount,
        discountType: mode,
        discountValue: cleanVal,
        discountPercent: calc.discountPercent,
        total: calc.total,
      };
      return updated;
    });
  };

  const handleHoldCart = () => {
    if (cart.length === 0) {
      notify('error', 'Cannot hold an empty Quick Sale.');
      return;
    }
    const note = prompt(
      'Enter reference note for this held Quick Sale:',
      selectedCustomer?.name || 'Walk-in Customer'
    );
    if (note === null) return;

    const isHeldStaff = selectedSalesmanId.startsWith('staff:');
    const heldStaffId = isHeldStaff ? selectedSalesmanId.slice('staff:'.length) : undefined;
    const heldStaffUser = heldStaffId
      ? eligibleShopStaff.find((u) => u.id === heldStaffId) ||
        (state.users || []).find((u) => u.id === heldStaffId)
      : undefined;
    const heldSalesman = !isHeldStaff
      ? state.salesmen?.find((s) => s.id === selectedSalesmanId)
      : undefined;

    storage.holdSale({
      customerName: selectedCustomer?.name || 'Walk-in Customer',
      customerId: selectedCustomer?.id,
      salesmanId: isHeldStaff ? undefined : selectedSalesmanId || undefined,
      salesmanName: heldStaffUser
        ? heldStaffUser.name
        : heldSalesman
        ? heldSalesman.name
        : selectedSalesmanId === '__owner_admin__'
        ? 'Owner / Admin'
        : undefined,
      assignedStaffId: heldStaffUser?.id,
      assignedStaffName: heldStaffUser?.name,
      assignmentMode: heldStaffUser
        ? 'staff'
        : selectedSalesmanId === '__owner_admin__'
        ? 'owner_admin'
        : heldSalesman
        ? 'field_agent'
        : 'unassigned',
      items: cart,
      discountAmount,
      discountType,
      notes: note || 'Held from Quick Sale',
    });
    resetQuickSaleSession(true);
    notify('success', 'Quick Sale held successfully!');
  };

  const handleRestoreCart = (held: HeldCart) => {
    storage.deleteHeldSale(held.id);

    let targetTabId = activeTabIdRef.current;
    if (cart.length > 0) {
      const nextNum = nextTabNumberRef.current;
      nextTabNumberRef.current += 1;
      const newTab = createEmptyQuickSaleTabDraft(nextNum, getLocalFormattedDateTime());
      targetTabId = newTab.id;
      setTabs((prev) => [...prev, newTab]);
      activeTabIdRef.current = targetTabId;
      setActiveTabId(targetTabId);
    }

    const foundCust = held.customerId
      ? state.customers.find((c) => c.id === held.customerId) || null
      : null;
    const restoredSalesmanId =
      held.assignmentMode === 'staff' && held.assignedStaffId
        ? `staff:${held.assignedStaffId}`
        : held.salesmanId || '';

    setTabs((prev) =>
      prev.map((tab) =>
        tab.id !== targetTabId
          ? tab
          : {
              ...tab,
              cart: held.items,
              selectedCustomer: foundCust,
              customerPhoneInput: foundCust?.phone || '',
              useAdvance: false,
              advanceConfirmed: false,
              advanceAmountToUse: '',
              selectedSalesmanId: restoredSalesmanId,
              discountAmount: held.discountAmount || 0,
              discountType: held.discountType || 'fixed',
            }
      )
    );
    setHoldModalOpen(false);
    notify('success', `Restored held bill (${held.items.length} items)`);
  };

  const doesCheckoutUseBankChannel = () => {
    if (useAdvance && effectiveAdvanceAmount > 0) {
      const remainingAfterAdvance = Math.max(0, roundBHD(grandTotal - effectiveAdvanceAmount));
      return (
        remainingAfterAdvance > 0 &&
        (advanceRemainderMethod === 'card' || advanceRemainderMethod === 'benefit_pay')
      );
    }
    if (!isPartialPayment && paymentMethod === 'customer_credit') return false;
    if (isPartialPayment) {
      return (
        calculatedPaidAmount > 0 &&
        (partialReceivedMethod === 'card' || partialReceivedMethod === 'benefit_pay')
      );
    }
    if (paymentMethod === 'split') {
      return (
        (splitMethod1 !== 'cash' && splitPart1 > 0) ||
        (splitMethod2 !== 'cash' && splitPart2 > 0)
      );
    }
    return (
      (paymentMethod === 'card' || paymentMethod === 'benefit_pay') &&
      calculatedPaidAmount > 0
    );
  };

  const validateBeforeSave = (): boolean => {
    if (cart.length === 0) {
      notify('error', 'Quick Sale is empty. Add at least one item before saving.');
      return false;
    }

    for (let i = 0; i < cart.length; i++) {
      const it = cart[i];
      if (it.category === 'phones') {
        if (!it.imeiNumbers || it.imeiNumbers.length === 0 || !it.imeiNumbers[0]) {
          notify(
            'error',
            `IMEI is required for "${it.productName}". Click "Assign IMEI" on the item row.`
          );
          return false;
        }
      }
    }

    if (!isPartialPayment && paymentMethod === 'customer_credit') {
      if (!selectedCustomer || selectedCustomer.id === 'cust_walkin') {
        notify(
          'error',
          'Customer Credit requires selecting a registered customer account.'
        );
        return false;
      }
    }

    if (isPartialPayment && calculatedDueAmount > 0) {
      if (!selectedCustomer || selectedCustomer.id === 'cust_walkin') {
        notify(
          'error',
          'Partial Payment with a remaining Due balance requires selecting a customer account.'
        );
        return false;
      }
    }

    if (useAdvance && effectiveAdvanceAmount > 0 && !advanceConfirmed) {
      notify(
        'error',
        'Please check the confirmation box to authorize deducting customer advance balance.'
      );
      return false;
    }

    return true;
  };

  const executeQuickSaleCompletion = async (
    mode: 'save_new' | 'print' | 'whatsapp',
    explicitBankAccount?: BankAccount,
    validatedPhoneOverride?: string
  ) => {
    if (isProcessingRef.current || isProcessing) return;
    isProcessingRef.current = true;
    setIsProcessing(true);

    const chosenBankAcct = explicitBankAccount || selectedBankAccount;
    const savingTabId = activeTab.id;

    try {
      const formattedDate = saleDate.trim();
      const formattedTime = saleTime.trim() ? saleTime.trim() : '00:00';
      const transactionDateTime = `${formattedDate} ${formattedTime}`;

      let paidAmount = calculatedPaidAmount;
      let dueAmount = calculatedDueAmount;
      let effectivePaymentMethod: PaymentMethod = isPartialPayment
        ? partialReceivedMethod
        : paymentMethod;
      let splitDetails: { cash?: number; benefitPay?: number; card?: number } | undefined = undefined;

      if (useAdvance && effectiveAdvanceAmount > 0) {
        const remainingAfterAdvance = Math.max(0, roundBHD(grandTotal - effectiveAdvanceAmount));
        if (remainingAfterAdvance === 0) {
          paidAmount = grandTotal;
          dueAmount = 0;
          effectivePaymentMethod = 'customer_advance';
        } else if (advanceRemainderMethod === 'customer_credit') {
          paidAmount = effectiveAdvanceAmount;
          dueAmount = remainingAfterAdvance;
          effectivePaymentMethod = 'customer_credit';
        } else {
          paidAmount = grandTotal;
          dueAmount = 0;
          effectivePaymentMethod = advanceRemainderMethod;
        }
      } else if (!isPartialPayment && paymentMethod === 'customer_credit') {
        paidAmount = 0;
        dueAmount = grandTotal;
        effectivePaymentMethod = 'customer_credit';
      } else if (isPartialPayment) {
        paidAmount = calculatedPaidAmount;
        dueAmount = calculatedDueAmount;
        effectivePaymentMethod = paidAmount > 0 ? partialReceivedMethod : 'customer_credit';
      } else if (paymentMethod === 'split') {
        paidAmount = grandTotal;
        dueAmount = 0;
        splitDetails = {
          [splitMethod1 === 'benefit_pay' ? 'benefitPay' : splitMethod1]: splitPart1,
          [splitMethod2 === 'benefit_pay' ? 'benefitPay' : splitMethod2]: splitPart2,
        };
      }

      let notes = orderNotes.trim();
      if (useAdvance && effectiveAdvanceAmount > 0) {
        notes += ` [Customer Advance Used: ${formatBHD(effectiveAdvanceAmount)}]`;
      }
      if (effectivePaymentMethod === 'benefit_pay' && benefitRef) {
        notes += ` [BenefitPay Ref: ${benefitRef}]`;
      } else if (effectivePaymentMethod === 'card' && cardAuthRef) {
        notes += ` [Card Auth: ${cardAuthRef}]`;
      }
      if (chosenBankAcct && doesCheckoutUseBankChannel()) {
        notes += ` [Bank: ${chosenBankAcct.bankName} — ${chosenBankAcct.accountName}]`;
      }

      const isStaffSelected = selectedSalesmanId.startsWith('staff:');
      const selectedStaffId = isStaffSelected
        ? selectedSalesmanId.slice('staff:'.length)
        : undefined;
      const selectedStaffUser = selectedStaffId
        ? eligibleShopStaff.find((u) => u.id === selectedStaffId) ||
          (state.users || []).find((u) => u.id === selectedStaffId)
        : undefined;
      const selectedSalesman = !isStaffSelected
        ? shopFieldAgents.find((s) => s.id === selectedSalesmanId) ||
          state.salesmen?.find((s) => s.id === selectedSalesmanId)
        : undefined;
      const isOwnerAdminSelected = selectedSalesmanId === '__owner_admin__';

      const assignmentMode: 'staff' | 'field_agent' | 'owner_admin' | 'unassigned' =
        selectedStaffUser
          ? 'staff'
          : selectedSalesman
          ? 'field_agent'
          : isOwnerAdminSelected
          ? 'owner_admin'
          : 'unassigned';

      const salesmanId = selectedSalesman ? selectedSalesman.id : undefined;
      const salesmanName = selectedStaffUser
        ? selectedStaffUser.name
        : selectedSalesman
        ? selectedSalesman.name
        : isOwnerAdminSelected
        ? 'Owner / Admin'
        : 'Not Assigned';
      const assignedStaffId = selectedStaffUser
        ? selectedStaffUser.id
        : selectedSalesman?.linkedUserId || undefined;
      const assignedStaffName = selectedStaffUser
        ? selectedStaffUser.name
        : selectedSalesman
        ? selectedSalesman.name
        : isOwnerAdminSelected
        ? 'Owner / Admin'
        : undefined;
      const isFieldSale = Boolean(selectedSalesman && !selectedStaffUser);
      const resolvedCashierId = selectedStaffUser
        ? selectedStaffUser.id
        : selectedSalesman
        ? selectedSalesman.id
        : isOwnerAdminSelected
        ? '__owner_admin__'
        : '__not_assigned__';
      const resolvedCashierName = salesmanName;

      const resolvedSaleShopId = currentShopId;
      const invoiceNumber = await storage.acquireNextInvoiceNumber(resolvedSaleShopId);
      const useBankAcct = doesCheckoutUseBankChannel() && chosenBankAcct;

      const resolvedCustomerPhone =
        (validatedPhoneOverride || customerPhoneInput.trim() || selectedCustomer?.phone || '').trim();

      const completed = storage.completeSale({
        shopId: resolvedSaleShopId,
        customerId: selectedCustomer?.id || undefined,
        customerName: selectedCustomer?.name || 'Walk-in Customer',
        customerPhone: resolvedCustomerPhone,
        advanceAmountUsed:
          useAdvance && effectiveAdvanceAmount > 0 ? effectiveAdvanceAmount : undefined,
        items: computedCartItems.map((it) => ({ ...it })),
        subtotal,
        discount: discountValue,
        discountType,
        additionalCharges: additionalCharges > 0 ? additionalCharges : undefined,
        additionalChargesLabel:
          additionalCharges > 0 ? additionalChargesLabel.trim() || 'Additional Charges' : undefined,
        taxRate,
        taxAmount,
        grandTotal,
        paidAmount,
        dueAmount,
        paymentMethod: effectivePaymentMethod,
        splitDetails,
        cardFeePercentage: isCardPayment && isCardFeeEnabled ? cardFeePercentage : undefined,
        cardFeeAmount: isCardPayment && isCardFeeEnabled ? cardFeeAmount : undefined,
        grossSaleAmount: grandTotal,
        netSalesAmount: isCardPayment && isCardFeeEnabled ? netSalesAmount : grandTotal,
        settlementDate: isCardPayment ? settlementDate : undefined,
        expectedSettlementAmount: isCardPayment
          ? isCardFeeEnabled
            ? netSalesAmount
            : grandTotal
          : undefined,
        bankAccountId: useBankAcct ? useBankAcct.id : undefined,
        bankAccountName: useBankAcct
          ? `${useBankAcct.bankName} — ${useBankAcct.accountName}`
          : undefined,
        bankName: useBankAcct ? useBankAcct.bankName : undefined,
        cashierId: resolvedCashierId,
        cashierName: resolvedCashierName,
        salesmanId,
        salesmanName,
        assignedStaffId,
        assignedStaffName,
        assignmentMode,
        isFieldSale,
        status: dueAmount > 0 ? 'partial_due' : 'completed',
        notes: notes.trim() || undefined,
        date: transactionDateTime,
        invoiceNumber,
      });

      // Reset ONLY the saved tab immediately for next customer while keeping other open tabs intact
      resetQuickSaleSession(true, savingTabId, completed);

      if (mode === 'save_new') {
        const msg = `Saved Invoice ${completed.invoiceNumber} (${formatBHD(completed.grandTotal)}) — Ready for New Quick Sale`;
        notify('success', msg);
        if (onShowToast) {
          onShowToast(msg);
        }
        onSaleCompleted(completed, false, false, false);
        setTimeout(() => {
          searchInputRef.current?.focus();
        }, 50);
      } else if (mode === 'print') {
        const desktopSilent = isDesktopApp();
        notify(
          'success',
          desktopSilent
            ? `Saved Invoice ${completed.invoiceNumber} — Printing silently...`
            : `Saved Invoice ${completed.invoiceNumber} — Opening Print Bill.`
        );
        onSaleCompleted(completed, true, false, !desktopSilent);
      } else if (mode === 'whatsapp') {
        notify('success', `Saved Invoice ${completed.invoiceNumber} — Preparing WhatsApp Invoice.`);
        onSaleCompleted(completed, false, true, true);
      }
    } catch (err: any) {
      console.error('Quick Sale save failed:', err);
      notify('error', err?.message || 'Failed to save Quick Sale invoice.');
    } finally {
      isProcessingRef.current = false;
      setIsProcessing(false);
    }
  };

  // Action: Ctrl+N or Save & New Bill (strictly saves, clears, resets; NO print, NO WhatsApp)
  const handleSaveAndNew = async () => {
    if (isProcessingRef.current || isProcessing) return;
    if (!validateBeforeSave()) return;

    if (doesCheckoutUseBankChannel() && activeShopBankAccounts.length > 1 && !selectedBankAccount) {
      setPendingCheckoutAction({ mode: 'save_new' });
      setBankPickerModalOpen(true);
      return;
    }

    await executeQuickSaleCompletion('save_new', selectedBankAccount);
  };

  // Action: Save & Print Bill [Ctrl+P] (strictly independent from WhatsApp)
  const handleSaveAndPrint = async () => {
    if (isProcessingRef.current || isProcessing) return;
    if (cart.length === 0 && lastSavedSale) {
      onSaleCompleted(lastSavedSale, true, false, !isDesktopApp());
      return;
    }
    if (!validateBeforeSave()) return;

    if (doesCheckoutUseBankChannel() && activeShopBankAccounts.length > 1 && !selectedBankAccount) {
      setPendingCheckoutAction({ mode: 'print' });
      setBankPickerModalOpen(true);
      return;
    }

    await executeQuickSaleCompletion('print', selectedBankAccount);
  };

  // Action: Dedicated WhatsApp button (validates customer mobile FIRST, uses existing PrintInvoiceModal / WhatsApp workflow)
  const handleQuickSaleWhatsApp = async () => {
    if (isProcessingRef.current || isProcessing) return;

    if (!storage.hasFeatureAccess('whatsapp.send_invoice', currentShopId)) {
      notify('error', 'WhatsApp Invoice Sending is not enabled on this shop\'s current plan.');
      return;
    }

    const candidateRawPhone =
      customerPhoneInput.trim() ||
      selectedCustomer?.phone ||
      (cart.length === 0 ? lastSavedSale?.customerPhone : '') ||
      '';
    const phoneValidation = normalizeWhatsAppNumber(candidateRawPhone);

    if (!phoneValidation.isValid) {
      notify(
        'error',
        phoneValidation.errorMessage ||
          'Please enter a valid customer mobile number before sending via WhatsApp.'
      );
      setTimeout(() => {
        phoneInputRef.current?.focus();
      }, 40);
      return;
    }

    if (cart.length === 0) {
      if (lastSavedSale) {
        const saleForWa: Sale = {
          ...lastSavedSale,
          customerPhone: phoneValidation.displayPhone || phoneValidation.rawPhone || lastSavedSale.customerPhone,
        };
        onSaleCompleted(saleForWa, false, true, true);
      } else {
        notify('error', 'Add at least one item to Quick Sale before sending via WhatsApp.');
      }
      return;
    }

    if (!validateBeforeSave()) return;

    if (doesCheckoutUseBankChannel() && activeShopBankAccounts.length > 1 && !selectedBankAccount) {
      setPendingCheckoutAction({ mode: 'whatsapp' });
      setBankPickerModalOpen(true);
      return;
    }

    await executeQuickSaleCompletion(
      'whatsapp',
      selectedBankAccount,
      phoneValidation.rawPhone || phoneValidation.displayPhone
    );
  };

  const handleToggleAllTaxMode = () => {
    if (!vatEnabled) {
      notify('error', 'VAT is disabled for this shop in Store Settings.');
      return;
    }
    if (cart.length === 0) {
      notify('error', 'Add at least one item to toggle Without Tax / With Tax price display.');
      return;
    }
    const targetIdx = Math.min(Math.max(0, selectedCartIndex), cart.length - 1);
    const targetItem = cart[targetIdx];
    const nextMode =
      targetItem?.sellingVatMode === 'inclusive' ? 'exclusive' : 'inclusive';
    setCart((prev) =>
      prev.map((it) => {
        const isVatItem =
          it.vatApplicable !== false && normalizeVatRatePercent(it.taxRate ?? taxRatePercent) > 0;
        if (!isVatItem) return it;
        return { ...it, sellingVatMode: nextMode };
      })
    );
    notify(
      'success',
      nextMode === 'inclusive'
        ? 'Unit price column switched to With Tax (Inclusive)'
        : 'Unit price column switched to Without Tax (Exclusive)'
    );
  };

  // Capture-phase keyboard shortcuts strictly scoped to Quick Sale when open & visible
  useEffect(() => {
    if (!isOpen || isMinimized) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (document.body.classList.contains('has-active-print-modal')) {
        return;
      }

      const subModalOpen =
        imeiModalOpen ||
        fullCustomerModalOpen ||
        quickCustomerModalOpen ||
        holdModalOpen ||
        returnsModalOpen ||
        newItemModalOpen ||
        bankPickerModalOpen ||
        Boolean(locationPickerState?.isOpen);

      if (e.key === 'Escape') {
        if (subModalOpen) {
          setFullCustomerModalOpen(false);
          setQuickCustomerModalOpen(false);
          setImeiModalOpen(false);
          setHoldModalOpen(false);
          setReturnsModalOpen(false);
          setNewItemModalOpen(false);
          setBankPickerModalOpen(false);
          setLocationPickerState(null);
          setPendingCheckoutAction(null);
          return;
        }
        if (showShortcutsPopover) {
          setShowShortcutsPopover(false);
          return;
        }
        if (customerDropdownOpen) {
          setCustomerDropdownOpen(false);
          return;
        }
        if (isSearchFocused) {
          setIsSearchFocused(false);
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        handleClose();
        return;
      }

      if (subModalOpen) return;

      if (e.key === 'F1') {
        e.preventDefault();
        e.stopPropagation();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (e.key === 'F2') {
        e.preventDefault();
        e.stopPropagation();
        if (cart.length > 0) {
          const targetIdx = Math.min(Math.max(0, selectedCartIndex), cart.length - 1);
          setSelectedCartIndex(targetIdx);
          const inputEl = qtyInputRefs.current[targetIdx];
          if (inputEl) {
            inputEl.focus();
            inputEl.select();
          }
        } else {
          notify('error', 'Add an item first to change quantity.');
        }
        return;
      }

      if (e.key === 'F3') {
        e.preventDefault();
        e.stopPropagation();
        if (cart.length > 0) {
          const targetIdx = Math.min(Math.max(0, selectedCartIndex), cart.length - 1);
          setSelectedCartIndex(targetIdx);
          const discEl = itemDiscountRefs.current[targetIdx];
          if (discEl) {
            discEl.focus();
            discEl.select();
          }
        } else {
          notify('error', 'Add an item first to apply an item discount.');
        }
        return;
      }

      if (e.key === 'F4') {
        e.preventDefault();
        e.stopPropagation();
        if (cart.length > 0) {
          const targetIdx = Math.min(Math.max(0, selectedCartIndex), cart.length - 1);
          const targetItem = cart[targetIdx];
          handleRemoveItem(targetIdx);
          if (targetItem) {
            notify('success', `Removed "${targetItem.productName}" from bill`);
          }
        }
        return;
      }

      if (e.key === 'F6') {
        e.preventDefault();
        e.stopPropagation();
        handleToggleAllTaxMode();
        return;
      }

      if (e.key === 'F8') {
        e.preventDefault();
        e.stopPropagation();
        setShowAdditionalChargesBox(true);
        setTimeout(() => {
          additionalChargesInputRef.current?.focus();
          additionalChargesInputRef.current?.select();
        }, 40);
        return;
      }

      if (e.key === 'F9') {
        e.preventDefault();
        e.stopPropagation();
        setShowBillDiscountBox(true);
        setTimeout(() => {
          billDiscountInputRef.current?.focus();
          billDiscountInputRef.current?.select();
        }, 40);
        return;
      }

      if (e.key === 'F10') {
        e.preventDefault();
        e.stopPropagation();
        if (selectedCustomer && (selectedCustomer.advanceBalance || 0) > 0) {
          setUseAdvance(true);
          setAdvanceConfirmed(true);
          setAdvanceAmountToUse(
            Math.min(selectedCustomer.advanceBalance || 0, grandTotal).toFixed(3)
          );
          setIsPartialPayment(false);
          notify('success', 'Customer advance deposit applied.');
        } else {
          setQuickCustomerModalOpen(true);
        }
        return;
      }

      if (e.key === 'F11') {
        e.preventDefault();
        e.stopPropagation();
        setCustomerDropdownOpen(true);
        setTimeout(() => {
          customerSearchInputRef.current?.focus();
        }, 40);
        return;
      }

      if (e.key === 'F12') {
        e.preventDefault();
        e.stopPropagation();
        setShowRemarksBox(true);
        setTimeout(() => {
          remarksInputRef.current?.focus();
        }, 40);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const keyLower = (e.key || '').toLowerCase();
        const code = e.code || '';

        if (keyLower === 'd' || code === 'KeyD') {
          e.preventDefault();
          e.stopPropagation();
          setFullCustomerModalOpen(false);
          setQuickCustomerModalOpen(true);
          return;
        }

        if (keyLower === 'f' || code === 'KeyF') {
          e.preventDefault();
          e.stopPropagation();
          setShowFullBreakup((prev) => !prev);
          return;
        }

        if (keyLower === 'm' || code === 'KeyM') {
          e.preventDefault();
          e.stopPropagation();
          setShowOtherPaymentsPanel((prev) => !prev);
          return;
        }

        if (keyLower === 't' || code === 'KeyT') {
          e.preventDefault();
          e.stopPropagation();
          handleCreateNewBillTab();
          return;
        }

        if (keyLower === 'w' || code === 'KeyW') {
          e.preventDefault();
          e.stopPropagation();
          handleCloseTab(activeTabIdRef.current);
          return;
        }

        if (keyLower === 'n' || code === 'KeyN') {
          e.preventDefault();
          e.stopPropagation();
          void handleSaveAndNew();
          return;
        }

        if (keyLower === 'p' || code === 'KeyP') {
          e.preventDefault();
          e.stopPropagation();
          void handleSaveAndPrint();
          return;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [
    isOpen,
    isMinimized,
    tabs,
    imeiModalOpen,
    fullCustomerModalOpen,
    quickCustomerModalOpen,
    holdModalOpen,
    returnsModalOpen,
    newItemModalOpen,
    bankPickerModalOpen,
    locationPickerState,
    customerDropdownOpen,
    isSearchFocused,
    showShortcutsPopover,
    cart,
    selectedCartIndex,
    selectedCustomer,
    grandTotal,
    vatEnabled,
    taxRatePercent,
    lastSavedSale,
    handleSaveAndNew,
    handleSaveAndPrint,
  ]);

  // Minimized Floating Bar
  if (!isOpen) {
    if (isMinimized) {
      const minTotalQty = cart.reduce((acc, it) => acc + it.quantity, 0);
      const bottomPositionClass =
        offsetLevel >= 2
          ? 'bottom-48 lg:bottom-36'
          : offsetLevel === 1
          ? 'bottom-32 lg:bottom-20'
          : 'bottom-16 lg:bottom-4';

      return (
        <div
          id="minimized-quick-sale-bar"
          role="button"
          tabIndex={0}
          onClick={() => onRestore && onRestore()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onRestore && onRestore();
            }
          }}
          className={`fixed ${bottomPositionClass} left-4 z-50 bg-white hover:bg-sky-50/70 text-slate-900 px-3.5 py-2.5 rounded-lg shadow-xl border border-blue-400 flex items-center gap-3.5 cursor-pointer transition-all animate-in fade-in slide-in-from-bottom-4 max-w-[calc(100vw-2rem)] sm:max-w-md group`}
          title="Click to restore minimized Quick Sale window"
        >
          <div className="w-8 h-8 rounded-md bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600 shrink-0 group-hover:bg-blue-600 group-hover:text-white transition-colors">
            <Zap className="w-4 h-4" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold flex items-center gap-2 flex-wrap">
              <span className="truncate text-slate-900">
                {(() => {
                  const activeTabIdx = Math.max(0, tabs.findIndex((t) => t.id === activeTab.id));
                  const activeInvNo = getTabPreviewInvoiceNumber(activeTabIdx);
                  return tabs.length > 1 ? `${activeInvNo} (${tabs.length} tabs)` : activeInvNo;
                })()}
              </span>
              <span className="text-slate-400">·</span>
              <span className="font-mono tabular-nums text-[11px] font-bold text-blue-700 shrink-0">
                {cart.length} {cart.length === 1 ? 'item' : 'items'} ({minTotalQty} pcs) ·{' '}
                {formatBHD(grandTotal)}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 truncate mt-0.5">
              {selectedCustomer ? selectedCustomer.name : 'Walk-in Customer'}
              {customerPhoneInput ? ` · ${customerPhoneInput}` : ''} · Click to restore
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="px-2.5 py-1 bg-blue-600 group-hover:bg-blue-700 text-white rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors">
              <Maximize2 className="w-3 h-3" />
              <span>Restore</span>
            </span>
            <button
              type="button"
              id="btn-close-minimized-quick-sale-x"
              onClick={(e) => {
                e.stopPropagation();
                handleClose();
              }}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-rose-600 rounded-md transition-colors cursor-pointer"
              title="Close Quick Sale and discard unsaved draft"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      );
    }
    return null;
  }

  const totalQuantity = cart.reduce((acc, it) => acc + it.quantity, 0);
  const heldCartsCount = (state.heldCarts || state.held_sales || []).length;
  const whatsappEnabledForShop = storage.hasFeatureAccess('whatsapp.send_invoice', currentShopId);
  const selectedItemIsInclusive =
    vatEnabled &&
    cart.length > 0 &&
    cart[Math.min(Math.max(0, selectedCartIndex), cart.length - 1)]?.sellingVatMode === 'inclusive';

  const getQuickSaleTabTitle = (tab: QuickSaleTabDraft, tabIndex: number) => {
    const invLabel = getTabPreviewInvoiceNumber(tabIndex);
    if (tab.selectedCustomer?.name) return `${invLabel} · ${tab.selectedCustomer.name}`;
    return invLabel;
  };

  return (
    <div
      id="quick-sale-modal-backdrop"
      className={`fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-2xs animate-in fade-in ${
        isMaximizedWindow ? 'p-0 sm:p-1.5' : 'p-2 sm:p-4'
      }`}
    >
      <div
        id="vyapar-quick-sale-window"
        className={`bg-white border border-slate-300 shadow-2xl flex flex-col overflow-hidden transition-all ${
          isMaximizedWindow
            ? 'w-[99.4vw] h-[98vh] rounded-md'
            : 'w-[96vw] max-w-[1500px] h-[93vh] max-h-[960px] rounded-lg'
        }`}
      >
        {/* ROW 1: TOP UTILITY MENU STRIP (Matches reference desktop POS chrome) */}
        <div className="px-3 py-1 bg-white border-b border-slate-200 flex items-center justify-between gap-4 shrink-0 text-xs text-slate-700 select-none relative">
          <div className="flex items-center gap-4 min-w-0">
            <div className="flex items-center gap-1.5 font-bold text-slate-900 whitespace-nowrap shrink-0">
              <img
                src="/quick-bill-logo.png"
                alt="Quick Bill"
                className="w-5 h-5 rounded object-contain shrink-0"
              />
              <span>Quick Bill</span>
            </div>

            <nav className="flex items-center gap-3.5 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setShowShortcutsPopover((prev) => !prev)}
                className={`whitespace-nowrap shrink-0 hover:text-blue-600 transition-colors cursor-pointer py-0.5 flex items-center gap-1 ${
                  showShortcutsPopover ? 'text-blue-600 font-semibold' : ''
                }`}
              >
                <Keyboard className="w-3.5 h-3.5" />
                <span>Shortcuts</span>
              </button>

              <button
                type="button"
                onClick={() => setHoldModalOpen(true)}
                className="whitespace-nowrap shrink-0 hover:text-blue-600 transition-colors cursor-pointer py-0.5 flex items-center gap-1"
              >
                <span>Held Bills{heldCartsCount > 0 ? ` (${heldCartsCount})` : ''}</span>
              </button>

              <button
                type="button"
                onClick={() => setReturnsModalOpen(true)}
                className="whitespace-nowrap shrink-0 hover:text-blue-600 transition-colors cursor-pointer py-0.5"
              >
                Returns
              </button>

              <button
                type="button"
                onClick={() => setShowCatalogDrawer((prev) => !prev)}
                className={`whitespace-nowrap shrink-0 hover:text-blue-600 transition-colors cursor-pointer py-0.5 ${
                  showCatalogDrawer ? 'text-blue-600 font-semibold' : ''
                }`}
              >
                Catalog
              </button>

              <button
                type="button"
                onClick={() => setNewItemModalOpen(true)}
                className="whitespace-nowrap shrink-0 hover:text-blue-600 transition-colors cursor-pointer py-0.5"
              >
                + New Item
              </button>

              <button
                type="button"
                onClick={() => {
                  resetQuickSaleSession(false);
                  searchInputRef.current?.focus();
                }}
                title="Reset current bill draft"
                className="p-1 rounded hover:bg-slate-100 text-slate-500 hover:text-slate-900 transition-colors cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </nav>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden md:flex items-center gap-2 text-[11px] text-slate-500 whitespace-nowrap">
              {currentShopRecord?.name && (
                <span className="font-semibold text-slate-700">{currentShopRecord.name}</span>
              )}
              <span aria-hidden="true">·</span>
              <span>{vatEnabled ? `VAT ${taxRatePercent}%` : 'VAT Off'}</span>
            </div>

            <div className="flex items-center gap-0.5 border-l border-slate-200 pl-2">
              {onMinimize && (
                <button
                  type="button"
                  id="btn-minimize-quick-sale"
                  onClick={handleMinimize}
                  className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors cursor-pointer"
                  title="Minimize Quick Sale without losing entered bill data"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsMaximizedWindow((prev) => !prev)}
                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors cursor-pointer hidden sm:inline-flex"
                title={isMaximizedWindow ? 'Restore window size' : 'Maximize Quick Sale window'}
              >
                <Square className="w-3 h-3" />
              </button>
              <button
                type="button"
                id="btn-close-quick-sale-x"
                onClick={handleClose}
                className="p-1.5 text-slate-500 hover:text-white hover:bg-rose-600 rounded transition-colors cursor-pointer"
                title="Close Quick Sale [Esc / Ctrl+W]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Shortcuts Reference Popover */}
          {showShortcutsPopover && (
            <div className="absolute left-3 top-full mt-1 z-40 bg-white border border-slate-300 rounded-lg shadow-xl p-3 w-[340px] text-xs">
              <div className="flex items-center justify-between border-b border-slate-200 pb-1.5 mb-2">
                <span className="font-bold text-slate-900">Quick Sale Keyboard Shortcuts</span>
                <button
                  type="button"
                  onClick={() => setShowShortcutsPopover(false)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-slate-600">Item Search</span>
                  <kbd className="font-mono font-bold text-slate-900">F1</kbd>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Change Qty</span>
                  <kbd className="font-mono font-bold text-slate-900">F2</kbd>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Item Discount</span>
                  <kbd className="font-mono font-bold text-slate-900">F3</kbd>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Remove Item</span>
                  <kbd className="font-mono font-bold text-slate-900">F4</kbd>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Tax Mode</span>
                  <kbd className="font-mono font-bold text-slate-900">F6</kbd>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Extra Charges</span>
                  <kbd className="font-mono font-bold text-slate-900">F8</kbd>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Bill Discount</span>
                  <kbd className="font-mono font-bold text-slate-900">F9</kbd>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Customer / Adv</span>
                  <kbd className="font-mono font-bold text-slate-900">F10</kbd>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Find Customer</span>
                  <kbd className="font-mono font-bold text-slate-900">F11</kbd>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Remarks</span>
                  <kbd className="font-mono font-bold text-slate-900">F12</kbd>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Save &amp; New</span>
                  <kbd className="font-mono font-bold text-blue-700">Ctrl+N</kbd>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">New Bill Tab</span>
                  <kbd className="font-mono font-bold text-blue-700">Ctrl+T</kbd>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Close Tab</span>
                  <kbd className="font-mono font-bold text-slate-900">Ctrl+W</kbd>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Save &amp; Print</span>
                  <kbd className="font-mono font-bold text-emerald-700">Ctrl+P</kbd>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Full Breakup</span>
                  <kbd className="font-mono font-bold text-slate-900">Ctrl+F</kbd>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Other Payments</span>
                  <kbd className="font-mono font-bold text-slate-900">Ctrl+M</kbd>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ROW 2: MULTI-BILL TAB STRIP */}
        <div className="px-2.5 pt-1.5 bg-[#F1F5F9] border-b border-slate-300 flex items-end justify-between gap-2 shrink-0 select-none">
          <div className="flex items-end gap-1.5 min-w-0 flex-1 overflow-x-auto no-scrollbar">
            {tabs.map((tab, tabIndex) => {
              const isTabActive = tab.id === activeTab.id;
              const tabTitle = getQuickSaleTabTitle(tab, tabIndex);
              const tabItemCount = tab.cart.length;
              return (
                <div
                  key={tab.id}
                  role="tab"
                  aria-selected={isTabActive}
                  data-quick-sale-tab-id={tab.id}
                  onClick={() => handleSwitchTab(tab.id)}
                  className={`rounded-t-md px-3 py-1.5 flex items-center gap-2 text-xs transition-colors cursor-pointer shrink-0 max-w-[220px] ${
                    isTabActive
                      ? 'bg-white border-t border-l border-r border-slate-300 -mb-px shadow-2xs text-slate-900'
                      : 'bg-slate-200/75 hover:bg-slate-100 border border-slate-300/80 mb-0.5 text-slate-600'
                  }`}
                >
                  <span
                    className={`truncate ${isTabActive ? 'font-bold text-slate-900' : 'font-semibold'}`}
                    title={tabTitle}
                  >
                    {tabTitle}
                  </span>
                  {tabItemCount > 0 && (
                    <span
                      className={`font-mono tabular-nums text-[10.5px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                        isTabActive
                          ? 'bg-blue-50 text-blue-700'
                          : 'bg-slate-300/70 text-slate-700'
                      }`}
                    >
                      {tabItemCount}
                    </span>
                  )}
                  {isTabActive && (
                    <span className="text-[10.5px] text-slate-400 font-medium hidden md:inline shrink-0">
                      Ctrl+W
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCloseTab(tab.id);
                    }}
                    className="text-slate-400 hover:text-rose-600 cursor-pointer shrink-0 p-0.5 -mr-1 rounded"
                    title={tabs.length > 1 ? `Close ${tabTitle} [Ctrl+W]` : 'Close Quick Sale [Ctrl+W]'}
                    aria-label={`Close ${tabTitle}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}

            {/* + New Bill [Ctrl+T] button: opens a brand-new independent bill tab */}
            <button
              type="button"
              id="btn-quick-sale-new-tab"
              onClick={handleCreateNewBillTab}
              disabled={isProcessing}
              className="mb-1 ml-0.5 px-3 py-1 bg-white hover:bg-sky-50 border border-slate-300 hover:border-blue-400 rounded-md text-xs font-semibold text-slate-700 hover:text-blue-700 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Open a new Quick Sale bill tab [Ctrl+T]"
            >
              <Plus className="w-3.5 h-3.5 text-slate-600" />
              <span>New Bill [Ctrl+T]</span>
            </button>

            {/* Saved Invoice Indicator (displays actual prefixed invoice number once saved on this tab) */}
            {lastSavedSale && (
              <div className="mb-1 hidden sm:flex items-center gap-2 text-xs text-slate-600 pl-2 border-l border-slate-300 whitespace-nowrap shrink-0">
                <span>Saved:</span>
                <span className="font-mono font-bold text-emerald-700 tabular-nums">
                  {lastSavedSale.invoiceNumber}
                </span>
                <button
                  type="button"
                  onClick={() => onSaleCompleted(lastSavedSale, false, false, true)}
                  className="text-blue-600 hover:underline font-semibold cursor-pointer"
                >
                  Open
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 mb-1 shrink-0">
            {storage.hasFeatureAccess('action.pos_hold_cart', currentShopId) && (
              <button
                type="button"
                onClick={handleHoldCart}
                disabled={cart.length === 0}
                className="px-2.5 py-1 bg-white hover:bg-amber-50 disabled:opacity-45 border border-slate-300 rounded-md text-[11px] font-semibold text-slate-700 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                title="Hold current Quick Sale"
              >
                <Clock3 className="w-3 h-3 text-amber-600" />
                <span className="hidden sm:inline">Hold</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleToggleAllTaxMode}
              className="p-1.5 bg-white hover:bg-slate-50 border border-slate-300 rounded-md text-slate-600 hover:text-slate-900 cursor-pointer"
              title="Toggle Price/Unit Tax Mode (Without Tax / With Tax) [F6]"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* STATUS / NOTIFICATION BANNER */}
        {notification && (
          <div
            className={`px-3.5 py-1.5 text-xs font-semibold flex items-center justify-between gap-2 animate-in fade-in shrink-0 ${
              notification.type === 'success'
                ? 'bg-emerald-600 text-white'
                : 'bg-rose-600 text-white'
            }`}
          >
            <div className="flex items-center gap-2 flex-wrap">
              {notification.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{notification.message}</span>
              {notification.type === 'success' && lastSavedSale && cart.length === 0 && (
                <button
                  type="button"
                  onClick={() => onSaleCompleted(lastSavedSale, false, false, true)}
                  className="ml-1 px-2 py-0.5 rounded bg-white/20 hover:bg-white/30 text-white font-bold text-[11px] inline-flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Receipt className="w-3 h-3" />
                  <span>View / Print ({lastSavedSale.invoiceNumber})</span>
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setNotification(null)}
              className="text-white/80 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* MAIN SPLIT BODY: LEFT SEARCH + GRID TABLE | RIGHT CUSTOMER, SUMMARY, PAYMENT & CHANGE */}
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden bg-white">
          {/* LEFT WORKSPACE */}
          <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden lg:border-r border-slate-300 bg-white">
            {/* Full-Width Item Search Input Bar (matches screenshot Search... [F1] + right magnifier) */}
            <div className="p-2.5 bg-white border-b border-slate-200 shrink-0">
              <form onSubmit={handleSearchSubmit} className="relative">
                <input
                  ref={searchInputRef}
                  id="quick-sale-item-search"
                  type="text"
                  value={itemSearchQuery}
                  onChange={(e) => {
                    setItemSearchQuery(e.target.value);
                    setIsSearchFocused(true);
                  }}
                  onFocus={() => setIsSearchFocused(true)}
                  placeholder="Search by item name, item code, barcode, IMEI, SKU, or sale price... [F1]"
                  className="w-full pl-3.5 pr-16 py-2 bg-white border border-slate-300 rounded-md text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                />

                <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                  {itemSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setItemSearchQuery('')}
                      className="text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                      title="Clear search"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="submit"
                    className="text-slate-500 hover:text-blue-600 p-0.5 cursor-pointer"
                    title="Search / Add item"
                  >
                    <Search className="w-4 h-4" />
                  </button>
                </div>

                {/* Live Search Results Popover */}
                {isSearchFocused && itemSearchQuery.trim().length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white rounded-md shadow-xl border border-slate-300 z-30 max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {filteredProducts.length === 0 ? (
                      <div className="p-4 text-center text-xs text-slate-500">
                        No products found matching "{itemSearchQuery}". Press Enter to search serialized IMEIs.
                      </div>
                    ) : (
                      filteredProducts.slice(0, 8).map((product) => {
                        const pNameLower = (product.name || '').toLowerCase();
                        const activeCartImeis = cart.flatMap((it) => it.imeiNumbers || []);
                        const linkedImeis = (state.product_imei || []).filter(
                          (ph) =>
                            ph.status === 'in_stock' &&
                            !activeCartImeis.includes(ph.imei1) &&
                            (ph.productId === product.id ||
                              (ph.productName && ph.productName.toLowerCase() === pNameLower) ||
                              (ph.model && pNameLower.includes(ph.model.toLowerCase())))
                        );
                        const qLower = itemSearchQuery.trim().toLowerCase();
                        const searchedImeiUnit = linkedImeis.find(
                          (ph) =>
                            ph.imei1.toLowerCase().includes(qLower) ||
                            (ph.imei2 && ph.imei2.toLowerCase().includes(qLower)) ||
                            (ph.serialNumber && ph.serialNumber.toLowerCase().includes(qLower))
                        );
                        const displayImei = searchedImeiUnit?.imei1 || linkedImeis[0]?.imei1;
                        const displayTitle =
                          product.brand && !pNameLower.startsWith(product.brand.toLowerCase())
                            ? `${product.brand} ${product.name}`
                            : product.name;
                        const productConsignments = (state.consignment_stocks || []).filter(
                          (cs) => cs.productId === product.id && cs.remainingQuantity > 0
                        );

                        return (
                          <div
                            key={product.id}
                            className="p-2.5 hover:bg-sky-50/60 transition-colors space-y-1.5"
                          >
                            <div
                              onClick={() =>
                                handleAddToCart(
                                  product,
                                  searchedImeiUnit ? searchedImeiUnit.imei1 : undefined
                                )
                              }
                              className="cursor-pointer flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-xs text-slate-900 truncate">
                                  {displayTitle}
                                </div>
                                <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2 mt-0.5">
                                  <span>Code: {product.code || product.sku || 'N/A'}</span>
                                  <span>·</span>
                                  <span
                                    className={
                                      product.stock > 0
                                        ? 'text-emerald-700 font-semibold'
                                        : 'text-rose-600 font-semibold'
                                    }
                                  >
                                    {shopGodowns.length > 0
                                      ? `Showroom: ${getLocationAvailableQty(product, MAIN_SHOWROOM_ID)} · Total: ${product.stock}`
                                      : `Stock: ${product.stock}`}
                                  </span>
                                  {product.hasImei && (
                                    <>
                                      <span>·</span>
                                      <span className="font-mono text-indigo-700 font-semibold">
                                        {displayImei ? `IMEI: ${displayImei}` : 'IMEI Required'}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <div className="font-mono tabular-nums font-bold text-xs text-slate-900">
                                  {formatBHD(searchedImeiUnit?.sellingPrice || product.sellingPrice)}
                                </div>
                                <span className="text-[10.5px] text-blue-600 font-semibold">
                                  + Add to Bill
                                </span>
                              </div>
                            </div>

                            {productConsignments.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-amber-100">
                                {productConsignments.map((cs) => (
                                  <button
                                    key={cs.id}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleAddToCart(product, undefined, cs);
                                    }}
                                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-[10.5px] font-semibold cursor-pointer"
                                  >
                                    <span>
                                      + Consignment ({cs.supplierName}: {cs.remainingQuantity} pcs)
                                    </span>
                                    <span className="font-mono tabular-nums">
                                      {formatBHD(cs.sellingPrice)}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </form>

              {/* Optional Collapsible Catalog Drawer (Opened from top menu "Catalog") */}
              {showCatalogDrawer && (
                <div className="mt-2 p-2.5 bg-slate-50 border border-slate-200 rounded-md space-y-2 max-h-48 overflow-y-auto">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                      {[
                        { id: 'all', label: 'All Items' },
                        { id: 'phones', label: 'Mobile Phones' },
                        { id: 'accessories', label: 'Accessories' },
                        { id: 'spare_parts', label: 'Spare Parts' },
                        { id: 'services', label: 'Services' },
                      ].map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setSelectedCategoryTab(cat.id)}
                          className={`px-2.5 py-1 rounded text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                            selectedCategoryTab === cat.id
                              ? 'bg-blue-600 text-white'
                              : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowCatalogDrawer(false)}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                    {filteredProducts.slice(0, 12).map((product) => (
                      <button
                        key={product.id}
                        type="button"
                        onClick={() => handleAddToCart(product)}
                        className="p-2 bg-white hover:bg-sky-50 border border-slate-200 rounded text-left transition-colors cursor-pointer"
                      >
                        <div className="font-semibold text-xs text-slate-900 truncate">
                          {product.name}
                        </div>
                        <div className="flex items-center justify-between text-[10.5px] text-slate-500 mt-0.5">
                          <span>Stock: {product.stock}</span>
                          <span className="font-mono tabular-nums font-bold text-slate-900">
                            {formatBHD(product.sellingPrice)}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* FULL-HEIGHT VERTICAL-GRID BILLING TABLE (Matches Vyapar screenshot columns & grid lines) */}
            <div className="flex-1 overflow-auto bg-white relative flex flex-col">
              <table className="w-full text-left border-collapse min-w-[820px]">
                <thead className="sticky top-0 z-10 bg-[#F1F5F9] border-b border-slate-300 text-[11px] font-bold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="py-2 px-2 w-10 text-center border-r border-slate-200">#</th>
                    <th className="py-2 px-2.5 w-28 border-r border-slate-200">ITEM CODE</th>
                    <th className="py-2 px-3 min-w-[190px] border-r border-slate-200">ITEM NAME</th>
                    <th className="py-2 px-2 w-24 text-center border-r border-slate-200">QTY</th>
                    <th className="py-2 px-2 w-16 text-center border-r border-slate-200">UNIT</th>
                    <th className="p-0 w-32 text-right border-r border-slate-200 align-top">
                      <div className="px-2.5 py-1 border-b border-slate-200 text-right truncate">
                        PRICE/UNIT (BHD)
                      </div>
                      <button
                        type="button"
                        onClick={handleToggleAllTaxMode}
                        className="w-full px-2.5 py-0.5 bg-slate-50 hover:bg-sky-50 text-[10px] font-semibold normal-case text-slate-600 hover:text-blue-700 text-center cursor-pointer transition-colors"
                        title="Click or press F6 to switch Without Tax / With Tax"
                      >
                        {selectedItemIsInclusive ? 'With Tax' : 'Without Tax'}
                      </button>
                    </th>
                    <th className="py-2 px-2 w-28 text-right border-r border-slate-200">
                      DISCOUNT (BHD)
                    </th>
                    <th className="py-2 px-2 w-24 text-center border-r border-slate-200">
                      TAX APPLIED (BHD)
                    </th>
                    <th className="py-2 px-2.5 min-w-[130px] border-r border-slate-200">
                      IMEI / BATCH
                    </th>
                    <th className="py-2 px-3 w-28 text-right">TOTAL (BHD)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {cart.map((item, index) => {
                    const prod = state.products.find((p) => p.id === item.productId);
                    const isPhone = item.category === 'phones';
                    const hasImeiAssigned = Boolean(item.imeiNumbers && item.imeiNumbers.length > 0);
                    const itemConsignments = (state.consignment_stocks || []).filter(
                      (cs) => cs.productId === item.productId && cs.remainingQuantity > 0
                    );
                    const isSelectedRow = selectedCartIndex === index;

                    const isVatItem =
                      vatEnabled &&
                      item.vatApplicable !== false &&
                      (item.taxRate ?? taxRatePercent) > 0;
                    const itemRate = isVatItem ? Number(item.taxRate ?? taxRatePercent) : 0;
                    const isInclMode = isVatItem && item.sellingVatMode === 'inclusive';
                    const displayPrice = isInclMode
                      ? roundBHD(item.unitPrice * (1 + itemRate / 100))
                      : item.unitPrice;
                    const computedItem = computedCartItems[index];

                    const discMode: 'fixed' | 'percent' =
                      item.discountType === 'percent' ? 'percent' : 'fixed';
                    const grossLine = roundBHD(item.quantity * item.unitPrice);
                    const discInputVal =
                      typeof item.discountValue === 'number' && !Number.isNaN(item.discountValue)
                        ? item.discountValue
                        : discMode === 'percent'
                        ? Number(item.discountPercent || 0)
                        : Number(item.discount || 0);
                    const actualDisc = Math.max(0, Number(item.discount) || 0);

                    return (
                      <tr
                        key={`${item.productId}-${index}`}
                        onClick={() => setSelectedCartIndex(index)}
                        className={`transition-colors ${
                          isSelectedRow ? 'bg-sky-50/75' : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <td className="py-2 px-2 text-center font-mono tabular-nums text-slate-500 border-r border-slate-200">
                          {index + 1}
                        </td>

                        <td className="py-2 px-2.5 font-mono text-[11px] text-slate-600 border-r border-slate-200 truncate">
                          {item.sku || prod?.code || prod?.barcode || '—'}
                        </td>

                        <td className="py-2 px-3 border-r border-slate-200">
                          <div className="font-semibold text-slate-900 leading-snug">
                            {item.productName}
                          </div>
                          {(item.warranty || itemConsignments.length > 0 || prod) && (
                            <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[10.5px] text-slate-500">
                              {item.stockType === 'consignment' && item.consignmentStockId ? (
                                <span>
                                  Stock:{' '}
                                  {(state.consignment_stocks || []).find(
                                    (c) => c.id === item.consignmentStockId
                                  )?.remainingQuantity ?? 0}{' '}
                                  (Cons)
                                </span>
                              ) : (
                                <>
                                  <span>
                                    Stock:{' '}
                                    {prod
                                      ? getLocationAvailableQty(
                                          prod,
                                          item.sourceLocationId || MAIN_SHOWROOM_ID
                                        )
                                      : '—'}
                                  </span>
                                  {prod && item.category !== 'services' && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setLocationPickerState({
                                          isOpen: true,
                                          mode: 'switch_location',
                                          product: prod,
                                          requestedQty: item.quantity,
                                          editingCartIndex: index,
                                        });
                                      }}
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100 text-[10px] font-semibold cursor-pointer"
                                      title="Click to switch fulfillment godown"
                                    >
                                      <MapPin className="w-2.5 h-2.5" />
                                      <span>
                                        {resolveLocationName(
                                          item.sourceLocationId,
                                          shopGodowns,
                                          item.sourceLocationName
                                        )}
                                      </span>
                                    </button>
                                  )}
                                </>
                              )}
                              {item.warranty && (
                                <>
                                  <span>·</span>
                                  <span className="text-blue-700 font-medium">{item.warranty}</span>
                                </>
                              )}
                              {itemConsignments.length > 0 && !isPhone && (
                                <select
                                  value={
                                    item.stockType === 'consignment' && item.consignmentStockId
                                      ? item.consignmentStockId
                                      : 'shop_owned'
                                  }
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) =>
                                    handleSwitchCartItemStockSource(index, e.target.value)
                                  }
                                  className="text-[10px] font-semibold px-1.5 py-0.5 rounded border border-amber-300 bg-amber-50 text-amber-900 cursor-pointer"
                                >
                                  <option value="shop_owned">
                                    Shop ({prod?.stock ?? 0})
                                  </option>
                                  {itemConsignments.map((cs) => (
                                    <option key={cs.id} value={cs.id}>
                                      Cons — {cs.supplierName} ({cs.remainingQuantity})
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="py-2 px-2 border-r border-slate-200">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleUpdateQuantity(index, item.quantity - 1);
                              }}
                              className="w-5 h-6 rounded border border-slate-200 bg-slate-50 hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold cursor-pointer"
                            >
                              -
                            </button>
                            <input
                              ref={(el) => {
                                qtyInputRefs.current[index] = el;
                              }}
                              type="number"
                              min="1"
                              value={item.quantity}
                              onFocus={() => setSelectedCartIndex(index)}
                              onChange={(e) =>
                                handleUpdateQuantity(index, parseInt(e.target.value, 10) || 1)
                              }
                              disabled={isPhone}
                              className="w-11 py-0.5 text-center font-mono tabular-nums font-bold text-xs bg-white border border-slate-300 rounded focus:outline-hidden focus:border-blue-500"
                            />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleUpdateQuantity(index, item.quantity + 1);
                              }}
                              disabled={isPhone}
                              className={`w-5 h-6 rounded border border-slate-200 flex items-center justify-center font-bold ${
                                isPhone
                                  ? 'bg-slate-50 text-slate-300 cursor-not-allowed'
                                  : 'bg-slate-50 hover:bg-slate-200 text-slate-700 cursor-pointer'
                              }`}
                            >
                              +
                            </button>
                          </div>
                        </td>

                        <td className="py-2 px-2 text-center text-[11px] font-semibold text-slate-600 border-r border-slate-200">
                          PCS
                        </td>

                        <td
                          className="py-2 px-2 text-right border-r border-slate-200"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex flex-col items-end gap-0.5">
                            <input
                              type="number"
                              step="0.050"
                              min="0"
                              value={displayPrice}
                              onFocus={() => setSelectedCartIndex(index)}
                              onChange={(e) =>
                                handleUpdateUnitPrice(
                                  index,
                                  parseFloat(e.target.value) || 0,
                                  isInclMode
                                )
                              }
                              className="w-24 px-1.5 py-0.5 text-right font-mono tabular-nums font-bold text-xs bg-white border border-slate-300 rounded focus:outline-hidden focus:border-blue-500"
                            />
                            {isVatItem && (
                              <button
                                type="button"
                                onClick={() => handleToggleItemPriceMode(index)}
                                className="text-[9.5px] font-mono text-blue-600 hover:underline cursor-pointer"
                              >
                                {isInclMode ? 'Incl. Tax' : 'Excl. Tax'}
                              </button>
                            )}
                          </div>
                        </td>

                        <td
                          className="py-2 px-2 text-right border-r border-slate-200"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex flex-col items-end gap-0.5">
                            <div className="inline-flex items-center gap-1 border border-slate-300 rounded bg-white px-1 py-0.5">
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateItemDiscount(
                                    index,
                                    0,
                                    discMode === 'fixed' ? 'percent' : 'fixed'
                                  )
                                }
                                className="text-[9.5px] font-bold px-1 rounded bg-slate-100 hover:bg-blue-100 text-slate-700 cursor-pointer"
                                title="Switch BD / %"
                              >
                                {discMode === 'percent' ? '%' : 'BD'}
                              </button>
                              <input
                                ref={(el) => {
                                  itemDiscountRefs.current[index] = el;
                                }}
                                type="number"
                                min="0"
                                max={discMode === 'percent' ? 100 : grossLine}
                                step={discMode === 'percent' ? '1' : '0.050'}
                                value={discInputVal || ''}
                                placeholder="0.000"
                                onFocus={() => setSelectedCartIndex(index)}
                                onChange={(e) =>
                                  handleUpdateItemDiscount(
                                    index,
                                    parseFloat(e.target.value) || 0,
                                    discMode
                                  )
                                }
                                className="w-14 text-right font-mono tabular-nums font-semibold text-xs bg-transparent focus:outline-hidden text-rose-700"
                              />
                            </div>
                            {actualDisc > 0 && (
                              <span className="text-[9.5px] font-mono tabular-nums text-rose-600 leading-none">
                                -{formatBHD(actualDisc)}
                              </span>
                            )}
                          </div>
                        </td>

                        <td
                          className="py-2 px-2 text-center border-r border-slate-200"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            disabled={!vatEnabled}
                            onClick={() => handleToggleItemVat(index)}
                            className={`text-[10.5px] font-semibold px-1.5 py-0.5 rounded border transition cursor-pointer disabled:cursor-default ${
                              isVatItem
                                ? 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                                : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            <div>{isVatItem ? `${itemRate}%` : 'Exempt'}</div>
                            {vatEnabled && computedItem && (
                              <div className="text-[9px] font-mono tabular-nums font-normal">
                                {formatBHD(computedItem.taxAmount || 0)}
                              </div>
                            )}
                          </button>
                        </td>

                        <td className="py-2 px-2.5 border-r border-slate-200">
                          {isPhone ? (
                            hasImeiAssigned ? (
                              <div className="flex items-center gap-1">
                                <span className="font-mono text-[11px] font-semibold text-emerald-700 truncate">
                                  {item.imeiNumbers![0]}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (prod) {
                                      setActiveProductForImei(prod);
                                      setEditingCartItemIndex(index);
                                      setImeiModalOpen(true);
                                    }
                                  }}
                                  className="text-[10px] text-blue-600 hover:underline cursor-pointer shrink-0"
                                >
                                  Edit
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (prod) {
                                    setActiveProductForImei(prod);
                                    setEditingCartItemIndex(index);
                                    setImeiModalOpen(true);
                                  }
                                }}
                                className="px-2 py-0.5 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 font-semibold rounded text-[10.5px] cursor-pointer"
                              >
                                Assign IMEI
                              </button>
                            )
                          ) : item.stockType === 'consignment' ? (
                            <span className="text-[11px] text-amber-800 font-medium truncate block">
                              {item.consignmentSupplierName || 'Consignment'}
                            </span>
                          ) : (
                            <span className="text-slate-300 font-mono text-xs">—</span>
                          )}
                        </td>

                        <td className="py-2 px-2.5 text-right font-mono tabular-nums font-bold text-slate-900">
                          <div className="flex items-center justify-end gap-1.5">
                            <span>{formatBHD(item.total)}</span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemoveItem(index);
                              }}
                              className="p-0.5 text-slate-300 hover:text-rose-600 transition-colors cursor-pointer"
                              title="Remove item [F4]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* Empty / Remaining Height Guide Surface (Preserves clean Vyapar blank sheet look) */}
              {cart.length === 0 && (
                <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-10 text-slate-400">
                  <div className="space-y-1.5 max-w-sm">
                    <p className="text-sm font-semibold text-slate-600">
                      {lastSavedSale
                        ? `Invoice ${lastSavedSale.invoiceNumber} saved — Ready for next bill`
                        : 'New Quick Sale Ready'}
                    </p>
                    <p className="text-xs text-slate-500">
                      Press <kbd className="font-mono font-semibold text-slate-700">F1</kbd> or scan
                      a barcode / IMEI above to add items.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT PANEL: DATE/TIME, CUSTOMER, BLUE TOTAL BREAKUP, SALESMAN, PAYMENT, CHANGE */}
          <div className="w-full lg:w-[410px] xl:w-[440px] bg-white flex flex-col shrink-0 min-h-0 overflow-hidden">
            {/* 1. Date & Time Inputs */}
            <div className="p-2.5 border-b border-slate-200 grid grid-cols-2 gap-2 shrink-0">
              <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs">
                <input
                  type="date"
                  value={saleDate}
                  onChange={(e) => handleDateChange(e.target.value)}
                  className="w-full bg-transparent font-mono tabular-nums text-slate-800 font-medium focus:outline-hidden cursor-pointer"
                  title="Invoice Date"
                />
              </div>
              <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs">
                <input
                  type="time"
                  value={saleTime}
                  onChange={(e) => handleTimeChange(e.target.value)}
                  className="bg-transparent font-mono tabular-nums text-slate-800 font-medium focus:outline-hidden cursor-pointer min-w-0 flex-1"
                  title="Invoice Time"
                />
                <span className="text-[10.5px] font-mono tabular-nums text-slate-500 shrink-0">
                  {formatTime12h(saleTime)}
                </span>
              </div>
            </div>

            {/* 2. Customer Search & Mobile Input */}
            <div className="p-2.5 border-b border-slate-200 space-y-2 shrink-0">
              <div className="relative">
                <div
                  onClick={() => setCustomerDropdownOpen((prev) => !prev)}
                  className="px-2.5 py-2 bg-white hover:border-blue-400 border border-slate-300 rounded-md flex items-center justify-between cursor-pointer transition-colors"
                >
                  <span
                    className={`text-xs truncate ${
                      selectedCustomer ? 'font-semibold text-slate-900' : 'text-slate-500'
                    }`}
                  >
                    {selectedCustomer
                      ? `${selectedCustomer.name}${
                          selectedCustomer.phone ? ` (${selectedCustomer.phone})` : ''
                        }`
                      : 'Search for a customer by name, phone number [F11]'}
                  </span>
                  <div className="flex items-center gap-1 ml-2 shrink-0">
                    {selectedCustomer && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          selectCustomerAndSyncPhone(null);
                        }}
                        className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                        title="Reset to Walk-in Customer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  </div>
                </div>

                {customerDropdownOpen && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white rounded-md shadow-xl border border-slate-300 z-30 overflow-hidden divide-y divide-slate-100">
                    <div className="p-2 bg-slate-50">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                        <input
                          ref={customerSearchInputRef}
                          type="text"
                          placeholder="Search name, phone, or CPR..."
                          value={customerSearch}
                          onChange={(e) => setCustomerSearch(e.target.value)}
                          className="w-full pl-8 pr-2.5 py-1.5 bg-white border border-slate-300 rounded text-xs focus:outline-hidden focus:border-blue-500"
                          autoFocus
                        />
                      </div>
                    </div>
                    <div className="max-h-52 overflow-y-auto">
                      <div
                        onClick={() => selectCustomerAndSyncPhone(null)}
                        className={`p-2 hover:bg-slate-50 cursor-pointer text-xs flex items-center justify-between ${
                          !selectedCustomer ? 'bg-sky-50 font-semibold' : ''
                        }`}
                      >
                        <span>Walk-in Customer (General)</span>
                        {!selectedCustomer && <Check className="w-3.5 h-3.5 text-blue-600" />}
                      </div>
                      {filteredCustomers.map((cust) => (
                        <div
                          key={cust.id}
                          onClick={() => selectCustomerAndSyncPhone(cust)}
                          className={`p-2 hover:bg-sky-50 cursor-pointer text-xs flex items-center justify-between gap-2 ${
                            selectedCustomer?.id === cust.id ? 'bg-sky-50 font-semibold' : ''
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">{cust.name}</div>
                            <div className="text-[11px] text-slate-500 font-mono truncate">
                              {cust.phone || 'No mobile'}
                              {cust.cprNumber ? ` · CPR: ${cust.cprNumber}` : ''}
                            </div>
                          </div>
                          {cust.balanceDue > 0 && (
                            <span className="text-[10.5px] font-mono font-bold text-rose-600 shrink-0">
                              Due: {formatBHD(cust.balanceDue)}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Inline Mobile Input + Quick / Full Customer Triggers */}
              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    ref={phoneInputRef}
                    id="quick-sale-customer-phone"
                    type="tel"
                    value={customerPhoneInput}
                    onChange={(e) => setCustomerPhoneInput(e.target.value)}
                    placeholder="Mobile / WhatsApp number..."
                    className={`w-full pl-8 pr-2 py-1.5 bg-white border rounded-md text-xs font-mono font-medium focus:outline-hidden focus:ring-2 ${
                      customerPhoneInput.trim() &&
                      !normalizeWhatsAppNumber(customerPhoneInput).isValid
                        ? 'border-rose-400 focus:ring-rose-500/20'
                        : 'border-slate-300 focus:ring-blue-500/20 focus:border-blue-500'
                    }`}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setQuickCustomerModalOpen(true)}
                  className="px-2 py-1.5 text-[11px] font-semibold text-blue-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-md whitespace-nowrap cursor-pointer"
                  title="Add Quick Customer [Ctrl+D]"
                >
                  + Quick [Ctrl+D]
                </button>
                <button
                  type="button"
                  onClick={() => setFullCustomerModalOpen(true)}
                  className="px-2 py-1.5 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md whitespace-nowrap cursor-pointer"
                  title="Add Full Customer Profile"
                >
                  + New
                </button>
              </div>
            </div>

            {/* 3. Blue Invoice Summary Header + Full Breakup [Ctrl+F] (Signature screenshot element) */}
            <div className="px-3 py-2.5 border-b border-slate-200 bg-white shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-md bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                    <Receipt className="w-4.5 h-4.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[15px] font-bold text-slate-900 font-mono tabular-nums truncate">
                      Total {formatBHD(grandTotal)}
                    </div>
                    <div className="text-xs text-slate-500 font-medium">
                      Items: {cart.length} , Quantity: {totalQuantity}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowFullBreakup((prev) => !prev)}
                  className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center gap-0.5 cursor-pointer text-right shrink-0"
                  title="Toggle complete tax, discount & charge breakup [Ctrl+F]"
                >
                  <span>Full Breakup [Ctrl+F]</span>
                  <ChevronRight
                    className={`w-4 h-4 transition-transform ${
                      showFullBreakup ? 'rotate-90' : ''
                    }`}
                  />
                </button>
              </div>

              {showFullBreakup && (
                <div className="mt-2.5 pt-2 border-t border-slate-200 space-y-1 text-xs text-slate-600">
                  <div className="flex justify-between">
                    <span>Subtotal (Excl. VAT)</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {formatBHD(subtotal)}
                    </span>
                  </div>
                  {totalItemDiscounts > 0 && (
                    <div className="flex justify-between text-rose-600">
                      <span>Item Discounts</span>
                      <span className="font-mono tabular-nums">-{formatBHD(totalItemDiscounts)}</span>
                    </div>
                  )}
                  {discountValue > 0 && (
                    <div className="flex justify-between text-rose-600">
                      <span>Bill Discount</span>
                      <span className="font-mono tabular-nums">-{formatBHD(discountValue)}</span>
                    </div>
                  )}
                  {additionalCharges > 0 && (
                    <div className="flex justify-between">
                      <span>{additionalChargesLabel.trim() || 'Additional Charges'}</span>
                      <span className="font-mono tabular-nums text-slate-900">
                        +{formatBHD(additionalCharges)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>{vatEnabled ? `VAT (${taxRatePercent}%)` : 'VAT (0%)'}</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {formatBHD(taxAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-slate-200 font-bold text-slate-900">
                    <span>Paid / Due</span>
                    <span className="font-mono tabular-nums">
                      {formatBHD(calculatedPaidAmount)} /{' '}
                      <span className={calculatedDueAmount > 0 ? 'text-rose-600' : 'text-emerald-700'}>
                        {formatBHD(calculatedDueAmount)}
                      </span>
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* 4. Scrollable Right Controls: Salesman Name, Payment Mode, Amount Received & Contextual Editors */}
            <div className="p-3 space-y-3 flex-1 overflow-y-auto">
              {/* Customer Advance Notice (only if balance > 0) */}
              {selectedCustomer && (selectedCustomer.advanceBalance || 0) > 0 && (
                <div className="p-2 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-950 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold">Customer Advance: </span>
                    <span className="font-mono tabular-nums font-bold">
                      {formatBHD(selectedCustomer.advanceBalance || 0)}
                    </span>
                  </div>
                  {!useAdvance ? (
                    <button
                      type="button"
                      onClick={() => {
                        setUseAdvance(true);
                        setAdvanceConfirmed(true);
                        setAdvanceAmountToUse(
                          Math.min(selectedCustomer.advanceBalance || 0, grandTotal).toFixed(3)
                        );
                        setIsPartialPayment(false);
                      }}
                      className="px-2 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-semibold cursor-pointer"
                    >
                      Apply [F10]
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setUseAdvance(false);
                        setAdvanceConfirmed(false);
                        setAdvanceAmountToUse('');
                      }}
                      className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              )}

              {/* Salesman Name */}
              <div className="space-y-1">
                <label
                  htmlFor="quick-sale-salesman-select"
                  className="block text-xs font-medium text-slate-600"
                >
                  Salesman Name
                </label>
                <div className="relative">
                  <select
                    id="quick-sale-salesman-select"
                    value={selectedSalesmanId}
                    onChange={(e) => setSelectedSalesmanId(e.target.value)}
                    className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-md text-xs font-medium text-slate-900 focus:outline-hidden focus:border-blue-500 appearance-none pr-8 cursor-pointer"
                  >
                    <option value="">Not Assigned</option>
                    <option value="__owner_admin__">Owner / Admin</option>
                    {eligibleShopStaff.length > 0 && (
                      <optgroup label="Shop Staff (Main Cash Drawer)">
                        {eligibleShopStaff.map((u) => (
                          <option key={`staff:${u.id}`} value={`staff:${u.id}`}>
                            {u.name} · {u.customRoleName || u.role}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {shopFieldAgents.length > 0 && (
                      <optgroup label="Field Sales Agents (Hand Cash)">
                        {shopFieldAgents.map((sm) => (
                          <option key={sm.id} value={sm.id}>
                            {sm.name} {sm.phone ? `· ${sm.phone}` : ''}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              {/* 2-Column Row: Payment Mode | Amount Received (Exact match to screenshot) */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600">
                    Payment Mode
                  </label>
                  <div className="relative">
                    <select
                      id="quick-sale-payment-mode"
                      value={isPartialPayment ? 'partial' : paymentMethod}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === 'partial') {
                          setIsPartialPayment(true);
                          setUseAdvance(false);
                          setAdvanceConfirmed(false);
                        } else {
                          setIsPartialPayment(false);
                          setPaymentMethod(val as PaymentMethod);
                        }
                      }}
                      className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-md text-xs font-semibold text-slate-900 focus:outline-hidden focus:border-blue-500 appearance-none pr-7 cursor-pointer"
                    >
                      <option value="cash">Cash</option>
                      <option value="benefit_pay">BenefitPay</option>
                      <option value="card">Card</option>
                      <option value="customer_credit">Customer Credit</option>
                      <option value="split">Split Payment</option>
                      <option value="partial">Partial Payment</option>
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="quick-sale-amount-received"
                    className="block text-xs font-medium text-slate-600"
                  >
                    Amount Received
                  </label>
                  <div className="flex items-center border border-slate-300 rounded-md bg-white focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20 px-2.5 py-1.5">
                    <span className="text-xs font-medium text-slate-500 mr-1.5 shrink-0">BHD</span>
                    <input
                      id="quick-sale-amount-received"
                      type="number"
                      step="0.001"
                      min="0"
                      disabled={
                        isPartialPayment ||
                        paymentMethod === 'customer_credit' ||
                        paymentMethod === 'split'
                      }
                      value={
                        paymentMethod === 'cash' && !isPartialPayment
                          ? cashTendered
                          : calculatedPaidAmount.toFixed(3)
                      }
                      onChange={(e) => setCashTendered(e.target.value)}
                      placeholder={grandTotal.toFixed(3)}
                      className="w-full text-right font-mono tabular-nums font-bold text-xs text-slate-900 bg-transparent focus:outline-hidden disabled:text-slate-500"
                    />
                  </div>
                </div>
              </div>

              {/* Cash Quick Preset Chips */}
              {paymentMethod === 'cash' && !isPartialPayment && !useAdvance && (
                <div className="flex items-center justify-end gap-1.5">
                  {[5, 10, 20, 50].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setCashTendered(amt.toFixed(3))}
                      className="px-2 py-0.5 bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded text-[11px] font-mono tabular-nums font-semibold text-slate-700 cursor-pointer"
                    >
                      {amt}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setCashTendered(grandTotal.toFixed(3))}
                    className="px-2 py-0.5 bg-sky-50 hover:bg-sky-100 text-blue-800 border border-sky-200 rounded text-[11px] font-semibold cursor-pointer"
                  >
                    Exact
                  </button>
                </div>
              )}

              {/* Other/Credit Payments [Ctrl+M] Quick Selector */}
              {showOtherPaymentsPanel && (
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-md space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-800">
                      Other / Credit Payment Options
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowOtherPaymentsPanel(false)}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { id: 'cash', label: 'Cash' },
                      { id: 'benefit_pay', label: 'BenefitPay' },
                      { id: 'card', label: 'Card' },
                      { id: 'customer_credit', label: 'Credit Due' },
                      { id: 'split', label: 'Split Pay' },
                      { id: 'partial', label: 'Partial Pay' },
                    ].map((opt) => {
                      const active =
                        opt.id === 'partial'
                          ? isPartialPayment
                          : !isPartialPayment && paymentMethod === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            if (opt.id === 'partial') {
                              setIsPartialPayment(true);
                              setUseAdvance(false);
                            } else {
                              setIsPartialPayment(false);
                              setPaymentMethod(opt.id as PaymentMethod);
                            }
                          }}
                          className={`px-2 py-1.5 rounded border text-[11px] font-semibold cursor-pointer ${
                            active
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Contextual Payment Details (Advance / Partial / Split / BenefitPay / Card / Bank) */}
              {useAdvance && (selectedCustomer?.advanceBalance || 0) > 0 && (
                <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-md space-y-2 text-xs">
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      max={Math.min(customerAdvanceBalance, grandTotal)}
                      value={advanceAmountToUse}
                      onChange={(e) => setAdvanceAmountToUse(e.target.value)}
                      className="w-28 px-2 py-1 bg-white border border-emerald-300 rounded font-mono tabular-nums font-bold text-xs"
                    />
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-950 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={advanceConfirmed}
                        onChange={(e) => setAdvanceConfirmed(e.target.checked)}
                      />
                      <span>Confirm advance deduction</span>
                    </label>
                  </div>
                  {grandTotal - effectiveAdvanceAmount > 0 && (
                    <div className="flex items-center justify-between pt-1 border-t border-emerald-200">
                      <span className="text-[11px]">
                        Remainder ({formatBHD(grandTotal - effectiveAdvanceAmount)}):
                      </span>
                      <select
                        value={advanceRemainderMethod}
                        onChange={(e) => setAdvanceRemainderMethod(e.target.value as any)}
                        className="px-2 py-0.5 bg-white border border-emerald-300 rounded text-[11px] font-semibold"
                      >
                        <option value="cash">Cash</option>
                        <option value="benefit_pay">BenefitPay</option>
                        <option value="card">Card</option>
                        <option value="customer_credit">Credit Due</option>
                      </select>
                    </div>
                  )}
                </div>
              )}

              {!useAdvance && isPartialPayment && (
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-md space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-amber-950">Received via:</span>
                    <div className="flex gap-1">
                      {(['cash', 'benefit_pay', 'card'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setPartialReceivedMethod(m)}
                          className={`px-2 py-0.5 rounded text-[10.5px] font-semibold border cursor-pointer ${
                            partialReceivedMethod === m
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-white text-slate-700 border-amber-300'
                          }`}
                        >
                          {m === 'cash' ? 'Cash' : m === 'benefit_pay' ? 'BenefitPay' : 'Card'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="number"
                    min="0"
                    max={grandTotal}
                    step="0.001"
                    value={paidAmountInput}
                    onChange={(e) => setPaidAmountInput(e.target.value)}
                    placeholder="Paid amount now (BHD)"
                    className="w-full px-2.5 py-1.5 bg-white border border-amber-300 rounded text-xs font-mono tabular-nums font-bold"
                  />
                </div>
              )}

              {paymentMethod === 'split' && !isPartialPayment && !useAdvance && (
                <div className="p-2.5 bg-sky-50 border border-sky-200 rounded-md space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <select
                      value={splitMethod1}
                      onChange={(e) => setSplitMethod1(e.target.value as any)}
                      className="bg-white border border-slate-300 rounded px-2 py-1 text-xs font-semibold"
                    >
                      <option value="cash">Part 1: Cash</option>
                      <option value="benefit_pay">Part 1: BenefitPay</option>
                      <option value="card">Part 1: Card</option>
                    </select>
                    <input
                      type="number"
                      step="0.1"
                      placeholder="0.000"
                      value={splitAmount1}
                      onChange={(e) => setSplitAmount1(e.target.value)}
                      className="w-24 px-2 py-1 bg-white border border-slate-300 rounded text-right font-mono tabular-nums font-bold text-xs"
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] pt-1 border-t border-sky-200">
                    <select
                      value={splitMethod2}
                      onChange={(e) => setSplitMethod2(e.target.value as any)}
                      className="bg-white border border-slate-300 rounded px-2 py-0.5 text-[11px] font-semibold"
                    >
                      <option value="benefit_pay">Part 2: BenefitPay</option>
                      <option value="card">Part 2: Card</option>
                      <option value="cash">Part 2: Cash</option>
                    </select>
                    <span className="font-mono tabular-nums font-bold text-blue-800">
                      {formatBHD(splitPart2)}
                    </span>
                  </div>
                </div>
              )}

              {paymentMethod === 'benefit_pay' && !isPartialPayment && !useAdvance && (
                <input
                  type="text"
                  value={benefitRef}
                  onChange={(e) => setBenefitRef(e.target.value)}
                  placeholder="BenefitPay Reference # (Optional)"
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs font-mono"
                />
              )}

              {paymentMethod === 'card' && !isPartialPayment && !useAdvance && (
                <div className="p-2 bg-slate-50 border border-slate-200 rounded-md space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={cardAuthRef}
                      onChange={(e) => setCardAuthRef(e.target.value)}
                      placeholder="Card Auth # (Optional)"
                      className="flex-1 px-2 py-1 bg-white border border-slate-300 rounded text-xs font-mono"
                    />
                    <input
                      type="date"
                      value={settlementDate}
                      onChange={(e) => {
                        setSettlementDate(e.target.value, true);
                      }}
                      className="px-2 py-1 bg-white border border-slate-300 rounded text-xs font-mono"
                      title="Bank Settlement Date"
                    />
                  </div>
                  {isCardFeeEnabled && (
                    <div className="flex items-center justify-between text-[11px] text-slate-700 font-medium">
                      <span>Card Fee ({cardFeePercentage}%): -{formatBHD(cardFeeAmount)}</span>
                      <span className="font-mono tabular-nums font-bold">
                        Net: {formatBHD(netSalesAmount)}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {doesCheckoutUseBankChannel() && activeShopBankAccounts.length > 0 && (
                <div className="p-2 bg-sky-50/70 border border-sky-200 rounded-md space-y-1 text-xs">
                  <div className="flex items-center justify-between font-semibold text-slate-800">
                    <span className="flex items-center gap-1">
                      <Building2 className="w-3.5 h-3.5 text-blue-600" />
                      <span>Destination Bank</span>
                    </span>
                    <span className="text-[11px] text-blue-700">
                      {activeShopBankAccounts.length === 1
                        ? 'Auto'
                        : `${activeShopBankAccounts.length} Accounts`}
                    </span>
                  </div>
                  {activeShopBankAccounts.length === 1 ? (
                    <div className="text-[11px] font-medium text-slate-800 bg-white px-2 py-1 rounded border border-sky-200 truncate">
                      {activeShopBankAccounts[0].bankName} — {activeShopBankAccounts[0].accountName}
                    </div>
                  ) : (
                    <select
                      value={selectedBankAccountId}
                      onChange={(e) => setSelectedBankAccountId(e.target.value)}
                      className="w-full px-2 py-1 bg-white border border-sky-300 rounded text-xs font-medium"
                    >
                      <option value="">Select bank on save...</option>
                      {activeShopBankAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.bankName} — {acc.accountName}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {/* Contextual Quick Editors Triggered by F8 / F9 / F12 or Non-Zero Values */}
              {(showAdditionalChargesBox || additionalCharges > 0) && (
                <div className="p-2 bg-slate-50 border border-slate-200 rounded-md space-y-1.5 text-xs">
                  <div className="flex items-center justify-between font-semibold text-slate-700">
                    <span>Additional Charges [F8]</span>
                    <button
                      type="button"
                      onClick={() => setShowAdditionalChargesBox(false)}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={additionalChargesLabel}
                      onChange={(e) => setAdditionalChargesLabel(e.target.value)}
                      placeholder="Label (e.g. Delivery)"
                      className="flex-1 min-w-0 px-2 py-1 bg-white border border-slate-300 rounded text-xs"
                    />
                    <input
                      ref={additionalChargesInputRef}
                      id="quick-sale-additional-charges"
                      type="number"
                      min="0"
                      step="0.100"
                      value={additionalChargesInput}
                      onChange={(e) => setAdditionalChargesInput(e.target.value)}
                      placeholder="0.000"
                      className="w-24 px-2 py-1 text-right font-mono tabular-nums font-bold bg-white border border-slate-300 rounded text-xs"
                    />
                  </div>
                </div>
              )}

              {(showBillDiscountBox || discountAmount > 0) && (
                <div className="p-2 bg-slate-50 border border-slate-200 rounded-md space-y-1.5 text-xs">
                  <div className="flex items-center justify-between font-semibold text-slate-700">
                    <span>Bill Discount [F9]</span>
                    <button
                      type="button"
                      onClick={() => setShowBillDiscountBox(false)}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex rounded border border-slate-300 bg-white text-[11px]">
                      <button
                        type="button"
                        onClick={() => setDiscountType('fixed')}
                        className={`px-2 py-0.5 cursor-pointer ${
                          discountType === 'fixed'
                            ? 'bg-blue-600 text-white font-semibold'
                            : 'text-slate-600'
                        }`}
                      >
                        BHD
                      </button>
                      <button
                        type="button"
                        onClick={() => setDiscountType('percent')}
                        className={`px-2 py-0.5 cursor-pointer ${
                          discountType === 'percent'
                            ? 'bg-blue-600 text-white font-semibold'
                            : 'text-slate-600'
                        }`}
                      >
                        %
                      </button>
                    </div>
                    <input
                      ref={billDiscountInputRef}
                      type="number"
                      min="0"
                      max={discountType === 'percent' ? 100 : subtotal}
                      step={discountType === 'percent' ? '1' : '0.100'}
                      value={discountAmount || ''}
                      onChange={(e) => {
                        const raw = Math.max(0, parseFloat(e.target.value) || 0);
                        setDiscountAmount(discountType === 'percent' ? Math.min(100, raw) : raw);
                      }}
                      placeholder="0.000"
                      className="w-28 px-2 py-1 text-right font-mono tabular-nums font-bold bg-white border border-slate-300 rounded text-xs"
                    />
                  </div>
                </div>
              )}

              {(showRemarksBox || orderNotes.trim().length > 0) && (
                <div className="p-2 bg-slate-50 border border-slate-200 rounded-md space-y-1 text-xs">
                  <div className="flex items-center justify-between font-semibold text-slate-700">
                    <span>Remarks [F12]</span>
                    <button
                      type="button"
                      onClick={() => setShowRemarksBox(false)}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    ref={remarksInputRef}
                    type="text"
                    value={orderNotes}
                    onChange={(e) => setOrderNotes(e.target.value)}
                    placeholder="Invoice remarks or warranty note..."
                    className="w-full px-2 py-1 bg-white border border-slate-300 rounded text-xs"
                  />
                </div>
              )}
            </div>

            {/* 5. Change to Return Bar (Exact match to screenshot) */}
            <div className="px-3 py-2.5 border-t border-slate-200 bg-white flex items-center justify-between shrink-0 mt-auto">
              <span className="text-sm font-bold text-slate-900">Change to Return:</span>
              <span
                className={`text-sm font-extrabold font-mono tabular-nums ${
                  changeDue > 0 ? 'text-emerald-700' : 'text-slate-900'
                }`}
              >
                {formatBHD(changeDue)}
              </span>
            </div>
          </div>
        </div>

        {/* BOTTOM DOCK: LEFT 2x4 SHORTCUT BUTTONS + RIGHT PRIMARY SAVE / WHATSAPP / PRINT / OTHER PAYMENTS */}
        <div className="bg-[#F8FAFC] border-t border-slate-300 px-3 py-2.5 flex flex-col lg:flex-row items-stretch gap-2.5 shrink-0">
          {/* Left 2x4 Grid Matching Reference Screenshot */}
          <div className="flex-1 grid grid-cols-2 sm:grid-cols-4 gap-2">
            {/* Row 1: Soft Sky-Blue Buttons */}
            <button
              type="button"
              onClick={() => {
                if (cart.length === 0) {
                  notify('error', 'Add an item first to change quantity.');
                  return;
                }
                const idx = Math.min(Math.max(0, selectedCartIndex), cart.length - 1);
                qtyInputRefs.current[idx]?.focus();
                qtyInputRefs.current[idx]?.select();
              }}
              className="py-2 px-2.5 bg-[#D8ECFF] hover:bg-[#C7E2FF] border border-[#B5D7FA] text-[#1E3A8A] rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap truncate"
            >
              Change Quantity [F2]
            </button>

            <button
              type="button"
              onClick={() => {
                if (cart.length === 0) {
                  notify('error', 'Add an item first to apply an item discount.');
                  return;
                }
                const idx = Math.min(Math.max(0, selectedCartIndex), cart.length - 1);
                itemDiscountRefs.current[idx]?.focus();
                itemDiscountRefs.current[idx]?.select();
              }}
              className="py-2 px-2.5 bg-[#D8ECFF] hover:bg-[#C7E2FF] border border-[#B5D7FA] text-[#1E3A8A] rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap truncate"
            >
              Item Discount [F3]
            </button>

            <button
              type="button"
              onClick={() => {
                if (cart.length === 0) return;
                const idx = Math.min(Math.max(0, selectedCartIndex), cart.length - 1);
                const removed = cart[idx];
                handleRemoveItem(idx);
                if (removed) {
                  notify('success', `Removed "${removed.productName}" from bill`);
                }
              }}
              className="py-2 px-2.5 bg-[#D8ECFF] hover:bg-[#C7E2FF] border border-[#B5D7FA] text-[#1E3A8A] rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap truncate"
            >
              Remove Item [F4]
            </button>

            <button
              type="button"
              onClick={handleToggleAllTaxMode}
              className="py-2 px-2.5 bg-[#D8ECFF] hover:bg-[#C7E2FF] border border-[#B5D7FA] text-[#1E3A8A] rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap truncate"
            >
              Change Tax Mode [F6]
            </button>

            {/* Row 2: White Buttons with Soft Blue Border */}
            <button
              type="button"
              onClick={() => {
                setShowAdditionalChargesBox(true);
                setTimeout(() => {
                  additionalChargesInputRef.current?.focus();
                  additionalChargesInputRef.current?.select();
                }, 40);
              }}
              className="py-2 px-2.5 bg-white hover:bg-sky-50 border border-[#C7DCF5] text-[#1E3A8A] rounded-md text-xs font-semibold transition-colors shadow-2xs cursor-pointer whitespace-nowrap truncate"
            >
              Additional Charges [F8]
            </button>

            <button
              type="button"
              onClick={() => {
                setShowBillDiscountBox(true);
                setTimeout(() => {
                  billDiscountInputRef.current?.focus();
                  billDiscountInputRef.current?.select();
                }, 40);
              }}
              className="py-2 px-2.5 bg-white hover:bg-sky-50 border border-[#C7DCF5] text-[#1E3A8A] rounded-md text-xs font-semibold transition-colors shadow-2xs cursor-pointer whitespace-nowrap truncate"
            >
              Bill Discount [F9]
            </button>

            <button
              type="button"
              onClick={() => {
                if (selectedCustomer && (selectedCustomer.advanceBalance || 0) > 0) {
                  setUseAdvance(true);
                  setAdvanceConfirmed(true);
                  setAdvanceAmountToUse(
                    Math.min(selectedCustomer.advanceBalance || 0, grandTotal).toFixed(3)
                  );
                  setIsPartialPayment(false);
                } else {
                  setQuickCustomerModalOpen(true);
                }
              }}
              className="py-2 px-2.5 bg-white hover:bg-sky-50 border border-[#C7DCF5] text-[#1E3A8A] rounded-md text-xs font-semibold transition-colors shadow-2xs cursor-pointer whitespace-nowrap truncate"
            >
              {selectedCustomer && (selectedCustomer.advanceBalance || 0) > 0
                ? 'Apply Advance [F10]'
                : 'Quick Customer [F10]'}
            </button>

            <button
              type="button"
              onClick={() => {
                setShowRemarksBox(true);
                setTimeout(() => remarksInputRef.current?.focus(), 40);
              }}
              className="py-2 px-2.5 bg-white hover:bg-sky-50 border border-[#C7DCF5] text-[#1E3A8A] rounded-md text-xs font-semibold transition-colors shadow-2xs cursor-pointer whitespace-nowrap truncate"
            >
              Remarks [F12]
            </button>
          </div>

          {/* Right Action Stack Matching Reference Screenshot + Required Quick Sale Actions */}
          <div className="w-full lg:w-[410px] xl:w-[440px] flex flex-col gap-2 shrink-0">
            <div className="grid grid-cols-12 gap-2">
              <button
                type="button"
                id="btn-quick-sale-print"
                onClick={() => void handleSaveAndPrint()}
                disabled={isProcessing || (cart.length === 0 && !lastSavedSale)}
                className="col-span-8 py-2 px-3 bg-[#A7E9CA] hover:bg-[#8EE0BA] disabled:opacity-50 border border-[#5CC899] text-[#064E3B] rounded-md text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                title="Save bill and open print receipt [Ctrl+P]"
              >
                <Printer className="w-3.5 h-3.5 shrink-0" />
                <span>Save &amp; Print Bill [Ctrl+P]</span>
              </button>

              {whatsappEnabledForShop ? (
                <button
                  type="button"
                  id="btn-quick-sale-whatsapp"
                  onClick={() => void handleQuickSaleWhatsApp()}
                  disabled={isProcessing || (cart.length === 0 && !lastSavedSale)}
                  className="col-span-4 py-2 px-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 border border-emerald-700 text-white rounded-md text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  title="Validate mobile number, save invoice, copy PNG to clipboard & open WhatsApp"
                >
                  <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>WhatsApp</span>
                </button>
              ) : (
                <button
                  type="button"
                  id="btn-quick-sale-save-new-top"
                  onClick={() => void handleSaveAndNew()}
                  disabled={isProcessing || cart.length === 0}
                  className="col-span-4 py-2 px-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-md text-xs font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FilePlus2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Save [Ctrl+N]</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                id="btn-quick-sale-save-new"
                onClick={() => void handleSaveAndNew()}
                disabled={isProcessing || cart.length === 0}
                className="py-2 px-3 bg-[#EFF6FF] hover:bg-[#DBEAFE] disabled:opacity-50 border border-[#93C5FD] text-[#1E3A8A] rounded-md text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap truncate"
                title="Save current bill and prepare a fresh bill without closing [Ctrl+N]"
              >
                <FilePlus2 className="w-3.5 h-3.5 shrink-0" />
                <span>{isProcessing ? 'Saving...' : 'Save & New [Ctrl+N]'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowOtherPaymentsPanel((prev) => !prev)}
                className={`py-2 px-3 border rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap truncate ${
                  showOtherPaymentsPanel
                    ? 'bg-sky-100 border-blue-400 text-[#1E3A8A]'
                    : 'bg-white hover:bg-sky-50 border-[#C7DCF5] text-[#1E3A8A]'
                }`}
                title="Toggle Other / Credit / Split / Partial Payment modes [Ctrl+M]"
              >
                <span>Other/Credit Payments [Ctrl+M]</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Sub-Modals */}
      {imeiModalOpen && (
        <POSImeiModal
          product={activeProductForImei}
          currentImei={
            editingCartItemIndex !== null && cart[editingCartItemIndex]?.imeiNumbers?.[0]
              ? cart[editingCartItemIndex].imeiNumbers![0]
              : undefined
          }
          activeCartImeis={cart.flatMap((item) => item.imeiNumbers || [])}
          onSelectImei={handleSelectImei}
          onClose={() => {
            setImeiModalOpen(false);
            setActiveProductForImei(null);
            setEditingCartItemIndex(null);
          }}
        />
      )}

      <POSNewCustomerModal
        isOpen={fullCustomerModalOpen}
        onClose={() => setFullCustomerModalOpen(false)}
        onCustomerCreated={(cust) => {
          selectCustomerAndSyncPhone(cust);
          setFullCustomerModalOpen(false);
          notify('success', `Selected customer: ${cust.name}`);
        }}
      />

      <POSQuickCustomerModal
        isOpen={quickCustomerModalOpen}
        onClose={() => setQuickCustomerModalOpen(false)}
        onCustomerCreated={(cust) => {
          selectCustomerAndSyncPhone(cust);
          setQuickCustomerModalOpen(false);
          notify('success', `Selected customer: ${cust.name}`);
        }}
      />

      {holdModalOpen && (
        <POSHoldModal
          isOpen={holdModalOpen}
          heldCarts={storage.getHeldCarts()}
          onClose={() => setHoldModalOpen(false)}
          onRestoreCart={handleRestoreCart}
          onDeleteHeldCart={(heldId) => {
            storage.deleteHeldSale(heldId);
            notify('success', 'Held sale removed');
          }}
        />
      )}

      {returnsModalOpen && (
        <POSReturnsModal
          isOpen={returnsModalOpen}
          onClose={() => setReturnsModalOpen(false)}
          onReturnCompleted={(ret) => {
            notify('success', `Return ${ret.returnNumber} processed successfully!`);
          }}
        />
      )}

      <ProductModal
        isOpen={newItemModalOpen}
        product={null}
        defaultCategory="accessories"
        onClose={() => setNewItemModalOpen(false)}
        onSave={(productData, andGenerateBarcode) => {
          const savedProduct = storage.addProduct(productData as Omit<Product, 'id'>);
          setNewItemModalOpen(false);
          handleAddToCart(savedProduct);
          if (andGenerateBarcode && onNavigate) {
            handleMinimize();
            onNavigate('barcode_generator', savedProduct.id);
          }
        }}
      />

      {bankPickerModalOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 relative">
            <button
              type="button"
              onClick={() => {
                setBankPickerModalOpen(false);
                setPendingCheckoutAction(null);
              }}
              className="absolute right-4 top-4 text-slate-400 hover:text-slate-700 p-1 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="p-2.5 bg-blue-50 text-blue-700 rounded-xl border border-blue-200">
                <Building2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Select Bank Account</h3>
                <p className="text-xs text-slate-500">
                  Choose which bank account receives {formatBHD(calculatedPaidAmount)}
                </p>
              </div>
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {activeShopBankAccounts.map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  onClick={async () => {
                    const actionMode = pendingCheckoutAction?.mode || 'save_new';
                    setSelectedBankAccountId(acc.id);
                    setBankPickerModalOpen(false);
                    setPendingCheckoutAction(null);
                    const phoneForWa =
                      actionMode === 'whatsapp'
                        ? normalizeWhatsAppNumber(
                            customerPhoneInput.trim() || selectedCustomer?.phone || ''
                          ).rawPhone
                        : undefined;
                    await executeQuickSaleCompletion(actionMode, acc, phoneForWa);
                  }}
                  className="w-full p-3.5 rounded-xl border border-slate-200 hover:border-blue-500 hover:bg-blue-50/70 text-left transition flex items-center justify-between gap-3 group cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-slate-900">{acc.bankName}</div>
                    <div className="text-xs text-slate-600">{acc.accountName}</div>
                    <div className="text-[11px] font-mono text-slate-500">
                      A/C: {acc.accountNumber}
                    </div>
                  </div>
                  <div className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold shrink-0">
                    Select &rarr;
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {locationPickerState?.isOpen && (
        <StockLocationPickerModal
          isOpen={locationPickerState.isOpen}
          mode={locationPickerState.mode}
          product={locationPickerState.product}
          godowns={shopGodowns}
          requestedQty={locationPickerState.requestedQty}
          currentLocationId={
            locationPickerState.editingCartIndex !== undefined
              ? cart[locationPickerState.editingCartIndex]?.sourceLocationId || MAIN_SHOWROOM_ID
              : MAIN_SHOWROOM_ID
          }
          alreadyAllocatedByLocation={getCartAllocatedByLocation(
            locationPickerState.product.id,
            locationPickerState.editingCartIndex
          )}
          onConfirm={(locId, locName, confirmedQty) => {
            const { product, editingCartIndex, specificImei } = locationPickerState;
            setLocationPickerState(null);
            commitProductLocationToCart(
              product,
              locId,
              locName,
              confirmedQty,
              specificImei,
              editingCartIndex
            );
          }}
          onClose={() => setLocationPickerState(null)}
        />
      )}
    </div>
  );
};
