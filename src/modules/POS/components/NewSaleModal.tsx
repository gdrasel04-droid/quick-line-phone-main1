import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Product, ProductIMEI, Customer, Sale, SaleItem, PaymentMethod, HeldCart, ConsignmentStockItem, BankAccount } from '../../../types';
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
import { POSImeiModal } from './POSImeiModal';
import { isDesktopApp } from '../../../services/desktopBridgeService';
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
  ShoppingCart,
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
  Tag,
  Plus,
  Trash2,
  Search,
  Barcode,
  Users,
  UserPlus,
  Zap,
  Printer,
  CreditCard,
  QrCode,
  Split,
  Banknote,
  Check,
  Smartphone,
  Headphones,
  Wrench,
  Layers,
  ChevronDown,
  ShieldCheck,
  FileText,
  Briefcase,
  UserCheck,
  MessageCircle,
  DollarSign,
  Building2,
  MapPin,
} from 'lucide-react';

interface NewSaleModalProps {
  isOpen: boolean;
  isMinimized?: boolean;
  onMinimize?: () => void;
  onRestore?: () => void;
  onClose: () => void;
  onSaleCompleted: (sale: Sale, andPrint?: boolean, andWhatsApp?: boolean, openInvoiceModal?: boolean) => void;
  initialHeldCart?: HeldCart | null;
  onHeldCartRestored?: () => void;
  onNavigate?: (mod: any, tabOrId?: string) => void;
}

export const NewSaleModal: React.FC<NewSaleModalProps> = ({
  isOpen,
  isMinimized = false,
  onMinimize,
  onRestore,
  onClose,
  onSaleCompleted,
  initialHeldCart,
  onHeldCartRestored,
  onNavigate,
}) => {
  const { state, storage } = useStorage();

  // Transaction Date & Time (manual adjustment support)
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

  const initialDateTime = getLocalFormattedDateTime();
  const [saleDate, setSaleDate] = useState<string>(initialDateTime.date);
  const [saleTime, setSaleTime] = useState<string>(initialDateTime.time);
  const userModifiedDateTimeRef = useRef(false);
  const wasMinimizedRef = useRef(false);

  useEffect(() => {
    if (isMinimized) {
      wasMinimizedRef.current = true;
      return;
    }
    if (isOpen) {
      if (!userModifiedDateTimeRef.current && !wasMinimizedRef.current) {
        const current = getLocalFormattedDateTime();
        setSaleDate(current.date);
        setSaleTime(current.time);
      }
      wasMinimizedRef.current = false;
    } else {
      userModifiedDateTimeRef.current = false;
      wasMinimizedRef.current = false;
    }
  }, [isOpen, isMinimized]);

  const handleDateChange = (val: string) => {
    userModifiedDateTimeRef.current = true;
    setSaleDate(val);
    if (!userModifiedSettlementDateRef.current) {
      setSettlementDate(val);
    }
  };

  const handleTimeChange = (val: string) => {
    userModifiedDateTimeRef.current = true;
    setSaleTime(val);
  };

  // Card POS Settlement / Accounting Date state (applied ONLY when paymentMethod === 'card')
  const [settlementDate, setSettlementDate] = useState<string>(initialDateTime.date);
  const userModifiedSettlementDateRef = useRef(false);

  const addDaysToDate = (baseDateStr: string, days: number): string => {
    try {
      const parts = baseDateStr.split('-');
      if (parts.length === 3) {
        const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
        d.setDate(d.getDate() + days);
        const yr = d.getFullYear();
        const mo = String(d.getMonth() + 1).padStart(2, '0');
        const da = String(d.getDate()).padStart(2, '0');
        return `${yr}-${mo}-${da}`;
      }
    } catch {
      // fallback
    }
    return baseDateStr;
  };

  // Cart state (starts clean; only preserved while intentionally minimized)
  const [cart, setCart] = useState<SaleItem[]>([]);

  // Clear any legacy cached cart from localStorage on initial mount so completed/closed sales never persist
  useEffect(() => {
    try {
      localStorage.removeItem('pos_active_cart');
    } catch {
      // ignore
    }
  }, []);

  // Customer state
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerDropdownOpen, setCustomerDropdownOpen] = useState(false);

  // Field Sales / Salesman state
  const [selectedSalesmanId, setSelectedSalesmanId] = useState<string>('');

  // Discount state
  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [discountType, setDiscountType] = useState<'fixed' | 'percent'>('fixed');

  // Payment state
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [isPartialPayment, setIsPartialPayment] = useState<boolean>(false);
  const [partialReceivedMethod, setPartialReceivedMethod] = useState<'cash' | 'benefit_pay' | 'card'>('cash');
  const [paidAmountInput, setPaidAmountInput] = useState<string>('');
  const [cashTendered, setCashTendered] = useState<string>('');
  const [orderNotes, setOrderNotes] = useState('');
  const [benefitRef, setBenefitRef] = useState('');
  const [cardAuthRef, setCardAuthRef] = useState('');

  // Customer Advance Balance payment state
  const [useAdvance, setUseAdvance] = useState<boolean>(false);
  const [advanceAmountToUse, setAdvanceAmountToUse] = useState<string>('');
  const [advanceRemainderMethod, setAdvanceRemainderMethod] = useState<'cash' | 'benefit_pay' | 'card' | 'customer_credit'>('cash');
  const [advanceConfirmed, setAdvanceConfirmed] = useState<boolean>(false);

  // Split payment state
  const [splitMethod1, setSplitMethod1] = useState<'cash' | 'benefit_pay' | 'card'>('cash');
  const [splitMethod2, setSplitMethod2] = useState<'benefit_pay' | 'card' | 'cash'>('benefit_pay');
  const [splitAmount1, setSplitAmount1] = useState<string>('');

  // Multi-Bank Account Selection State
  const [selectedBankAccountId, setSelectedBankAccountId] = useState<string>('');
  const [bankPickerModalOpen, setBankPickerModalOpen] = useState<boolean>(false);
  const [pendingCheckoutAction, setPendingCheckoutAction] = useState<{
    andPrint: boolean;
    andWhatsApp: boolean;
  } | null>(null);

  // Item Search & Quick Add state
  const [itemSearchQuery, setItemSearchQuery] = useState('');
  const [selectedCategoryTab, setSelectedCategoryTab] = useState<string>('all');
  const [showCatalogDrawer, setShowCatalogDrawer] = useState(false);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Checkout state
  const [isProcessing, setIsProcessing] = useState(false);
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [lastSavedSale, setLastSavedSale] = useState<Sale | null>(null);
  const notificationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sub-modal visibility states
  const [imeiModalOpen, setImeiModalOpen] = useState(false);
  const [activeProductForImei, setActiveProductForImei] = useState<Product | null>(null);
  const [editingCartItemIndex, setEditingCartItemIndex] = useState<number | null>(null);
  const [selectedCartIndex, setSelectedCartIndex] = useState<number>(0);
  const qtyInputRefs = useRef<(HTMLInputElement | null)[]>([]);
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

  // Keep selectedCartIndex within bounds when cart changes
  useEffect(() => {
    if (cart.length === 0) {
      setSelectedCartIndex(0);
    } else if (selectedCartIndex >= cart.length) {
      setSelectedCartIndex(cart.length - 1);
    }
  }, [cart.length, selectedCartIndex]);

  // Reset all temporary session fields (used when Sale is completed or closed with X/Close)
  const resetSaleSession = () => {
    setCart([]);
    setSelectedCustomer(null);
    setCustomerSearch('');
    setCustomerDropdownOpen(false);
    setSelectedSalesmanId('');
    setDiscountAmount(0);
    setDiscountType('fixed');
    setPaymentMethod('cash');
    setIsPartialPayment(false);
    setPartialReceivedMethod('cash');
    setPaidAmountInput('');
    setCashTendered('');
    setOrderNotes('');
    setBenefitRef('');
    setCardAuthRef('');
    setSplitMethod1('cash');
    setSplitMethod2('benefit_pay');
    setSplitAmount1('');
    setUseAdvance(false);
    setAdvanceAmountToUse('');
    setAdvanceConfirmed(false);
    setAdvanceRemainderMethod('cash');
    setSelectedBankAccountId('');
    setBankPickerModalOpen(false);
    setPendingCheckoutAction(null);
    setItemSearchQuery('');
    setIsSearchFocused(false);
    setShowCatalogDrawer(false);
    setSelectedCartIndex(0);
    const now = getLocalFormattedDateTime();
    setSettlementDate(now.date);
    userModifiedSettlementDateRef.current = false;
    setActiveProductForImei(null);
    setEditingCartItemIndex(null);
    setLocationPickerState(null);
    setNotification(null);
    userModifiedDateTimeRef.current = false;
    const current = getLocalFormattedDateTime();
    setSaleDate(current.date);
    setSaleTime(current.time);
    try {
      localStorage.removeItem('pos_active_cart');
    } catch {
      // ignore
    }
  };

  // Restore external held cart when triggered from POSView
  useEffect(() => {
    if (initialHeldCart) {
      setCart(initialHeldCart.items || []);
      if (initialHeldCart.customerId) {
        const foundCust = state.customers.find((c) => c.id === initialHeldCart.customerId);
        if (foundCust) setSelectedCustomer(foundCust);
      } else {
        setSelectedCustomer(null);
      }
      setDiscountAmount(initialHeldCart.discountAmount || 0);
      setDiscountType(initialHeldCart.discountType || 'fixed');
      if (initialHeldCart.assignmentMode === 'staff' && initialHeldCart.assignedStaffId) {
        setSelectedSalesmanId(`staff:${initialHeldCart.assignedStaffId}`);
      } else {
        setSelectedSalesmanId(initialHeldCart.salesmanId || '');
      }
      onHeldCartRestored?.();
    }
  }, [initialHeldCart, state.customers]);

  // Global hotkeys: F1 search, F2 edit qty, F3 new customer, F4 remove item, Ctrl+D quick customer, Ctrl+P thermal print, Ctrl+W WhatsApp invoice, Esc close
  useEffect(() => {
    if (!isOpen) return;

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
        Boolean(locationPickerState?.isOpen);

      if (e.key === 'Escape') {
        // If sub-modals open, let them close first
        if (subModalOpen) {
          setFullCustomerModalOpen(false);
          setQuickCustomerModalOpen(false);
          setImeiModalOpen(false);
          setHoldModalOpen(false);
          setReturnsModalOpen(false);
          setNewItemModalOpen(false);
          setLocationPickerState(null);
          return;
        }
        e.preventDefault();
        handleClose();
      } else if (e.key === 'F1') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.key === 'F2') {
        if (!subModalOpen && cart.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          const targetIdx = Math.min(Math.max(0, selectedCartIndex), cart.length - 1);
          setSelectedCartIndex(targetIdx);
          const inputEl = qtyInputRefs.current[targetIdx];
          if (inputEl) {
            inputEl.focus();
            inputEl.select();
          }
        }
      } else if (e.key === 'F3') {
        e.preventDefault();
        setFullCustomerModalOpen(true);
      } else if (e.key === 'F4') {
        if (!subModalOpen && cart.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          const targetIdx = Math.min(Math.max(0, selectedCartIndex), cart.length - 1);
          const targetItem = cart[targetIdx];
          handleRemoveItem(targetIdx);
          if (targetItem) {
            setNotification({
              type: 'success',
              message: `Removed "${targetItem.productName}" (Qty: ${targetItem.quantity}) from invoice`,
            });
          }
        }
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'd' || e.key === 'D' || e.code === 'KeyD')) {
        // Requirement B.12-18: Inside an active New Sale, Ctrl+D opens Quick Customer window for the CURRENT SALE
        e.preventDefault();
        e.stopPropagation();
        setFullCustomerModalOpen(false);
        setQuickCustomerModalOpen(true);
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'w' || e.key === 'W' || e.code === 'KeyW')) {
        // Requirement B.23: Ctrl+W sends the current/completed Invoice through the existing WhatsApp Invoice workflow
        if (!subModalOpen) {
          if (cart.length > 0) {
            e.preventDefault();
            e.stopPropagation();
            handleCompleteSale(false, true);
          } else if (lastSavedSale) {
            e.preventDefault();
            e.stopPropagation();
            onSaleCompleted(lastSavedSale, false, true, true);
          }
        }
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'p' || e.key === 'P' || e.code === 'KeyP')) {
        // Requirement B.24: Ctrl + P = Direct 80mm Thermal Print using saved Thermal Printer
        if (!subModalOpen) {
          if (cart.length > 0) {
            e.preventDefault();
            e.stopPropagation();
            handleCompleteSale(true, false);
          } else if (lastSavedSale) {
            e.preventDefault();
            e.stopPropagation();
            onSaleCompleted(lastSavedSale, true, false, true);
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isOpen,
    imeiModalOpen,
    fullCustomerModalOpen,
    quickCustomerModalOpen,
    holdModalOpen,
    returnsModalOpen,
    newItemModalOpen,
    locationPickerState,
    cart,
    selectedCartIndex,
    lastSavedSale,
  ]);

  // Current active shop for POS transaction
  const currentShopId = storage.isSuperAdmin()
    ? storage.resolveNewItemShopId()
    : storage.getActiveShopId();

  const shopGodowns = useMemo(
    () => (state.godowns || []).filter((g) => !g.shopId || g.shopId === currentShopId),
    [state.godowns, currentShopId]
  );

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

  // Next Invoice sequence preview (strictly read-only, non-consuming)
  const nextInvoiceNumber = useMemo(() => {
    return storage.peekNextInvoiceNumber(currentShopId);
  }, [state.sales, state.invoices, currentShopId]);

  // Held carts count
  const heldCartsCount = (state.heldCarts || state.held_sales || []).length;

  // Financial Calculations (Strictly shop-scoped & reconciled in 3-decimal BHD)
  const shopSettings = storage.getShopSettings(currentShopId);
  const vatEnabled = shopSettings.vatEnabled !== false && shopSettings.enableVat !== false;
  const taxRatePercent = vatEnabled
    ? normalizeVatRatePercent(shopSettings.taxRate ?? 10)
    : 0;
  const shopPricesIncludeTax =
    vatEnabled && taxRatePercent > 0 && shopSettings.pricesIncludeTax === true;
  const taxRate = taxRatePercent;

  const totalItemDiscounts = useMemo(() => {
    return roundBHD(
      cart.reduce((acc, it) => acc + Math.max(0, Number(it.discount) || 0), 0)
    );
  }, [cart]);

  const {
    computedCartItems,
    subtotal,
    discountValue,
    taxableAmount,
    taxAmount,
    grandTotal,
  } = useMemo(() => {
    const res = computeSaleInvoiceTotals({
      items: cart,
      discountInput: discountAmount,
      discountType,
      vatEnabled,
      defaultTaxRatePercent: taxRatePercent,
    });
    return {
      computedCartItems: res.items,
      subtotal: res.subtotal,
      discountValue: res.discount,
      taxableAmount: res.taxableAmount,
      taxAmount: res.taxAmount,
      grandTotal: res.grandTotal,
    };
  }, [cart, discountAmount, discountType, vatEnabled, taxRatePercent]);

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

  // Customer Advance Balance memo & calculations
  const customerAdvanceBalance = selectedCustomer?.advanceBalance || 0;
  const effectiveAdvanceAmount = useMemo(() => {
    if (!useAdvance || customerAdvanceBalance <= 0) return 0;
    const maxAllowed = Math.min(customerAdvanceBalance, grandTotal);
    if (advanceAmountToUse === '') return maxAllowed;
    const parsed = parseFloat(advanceAmountToUse);
    if (isNaN(parsed) || parsed <= 0) return 0;
    return Math.min(maxAllowed, Number(parsed.toFixed(3)));
  }, [useAdvance, customerAdvanceBalance, grandTotal, advanceAmountToUse]);

  // Default paid amount to grand total if not manually edited or if credit
  const calculatedPaidAmount = useMemo(() => {
    if (useAdvance && effectiveAdvanceAmount > 0) {
      const remainder = Math.max(0, Number((grandTotal - effectiveAdvanceAmount).toFixed(3)));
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
  }, [grandTotal, paidAmountInput, paymentMethod, isPartialPayment, useAdvance, effectiveAdvanceAmount, advanceRemainderMethod]);

  const calculatedDueAmount = useMemo(() => {
    if (useAdvance && effectiveAdvanceAmount > 0) {
      const remainder = Math.max(0, Number((grandTotal - effectiveAdvanceAmount).toFixed(3)));
      if (remainder > 0 && advanceRemainderMethod === 'customer_credit') {
        return remainder;
      }
      return 0;
    }
    if (!isPartialPayment && paymentMethod === 'customer_credit') return grandTotal;
    return Math.max(0, Number((grandTotal - calculatedPaidAmount).toFixed(3)));
  }, [grandTotal, calculatedPaidAmount, paymentMethod, isPartialPayment, useAdvance, effectiveAdvanceAmount, advanceRemainderMethod]);

  // Cash change calculation
  const tenderedNum = parseFloat(cashTendered) || calculatedPaidAmount;
  const changeDue = Math.max(0, Number((tenderedNum - calculatedPaidAmount).toFixed(3)));

  // Card POS Fee calculations (Shop-specific & applied ONLY when paymentMethod === 'card')
  const isCardFeeEnabled = Boolean(shopSettings.cardFeeEnabled);
  const cardFeePercentage = shopSettings.cardFeePercentage ?? 2.5;
  const isCardPayment = !isPartialPayment && paymentMethod === 'card';
  const cardFeeAmount = isCardPayment && isCardFeeEnabled
    ? Number(((grandTotal * cardFeePercentage) / 100).toFixed(3))
    : 0;
  const netSalesAmount = isCardPayment && isCardFeeEnabled
    ? Number(Math.max(0, grandTotal - cardFeeAmount).toFixed(3))
    : grandTotal;

  // Split payment remainder
  const splitPart1 = roundBHD(Math.min(grandTotal, Math.max(0, parseFloat(splitAmount1) || 0)));
  const splitPart2 = roundBHD(Math.max(0, grandTotal - splitPart1));

  // Filtered customer list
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

  // Filtered products for quick-search suggestion dropdown & catalog drawer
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

  // Minimize window intentionally (Requirement 8 & 9: keep all temporary sale data intact when minimized)
  const handleMinimize = () => {
    if (onMinimize) {
      onMinimize();
    }
  };

  // Close modal with X / Close (Requirement 1, 3, 6, 9: Closing with X clears temporary selected items)
  const handleClose = () => {
    setLastSavedSale(null);
    resetSaleSession();
    onClose();
  };

  // When minimized and not open, show floating Minimized Sale bar at the bottom-left side of the app
  if (!isOpen) {
    if (isMinimized) {
      const minTotalQty = cart.reduce((acc, it) => acc + it.quantity, 0);
      return (
        <div
          id="minimized-sale-bar"
          role="button"
          tabIndex={0}
          onClick={() => onRestore && onRestore()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onRestore && onRestore();
            }
          }}
          className="fixed bottom-16 lg:bottom-4 left-4 z-50 bg-slate-900 hover:bg-slate-800 text-white px-3.5 py-2.5 rounded-2xl shadow-2xl border border-blue-500/50 flex items-center gap-3.5 cursor-pointer transition-all animate-in fade-in slide-in-from-bottom-4 max-w-[calc(100vw-2rem)] sm:max-w-md group"
          title="Click to restore minimized Sale window"
        >
          <div className="w-8 h-8 rounded-xl bg-blue-600/25 border border-blue-500/40 flex items-center justify-center text-blue-400 shrink-0 group-hover:bg-blue-600 group-hover:text-white transition-colors">
            <ShoppingCart className="w-4 h-4" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="text-xs font-extrabold flex items-center gap-2 flex-wrap">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
              <span className="truncate">Active Sale ({nextInvoiceNumber})</span>
              <span className="px-2 py-0.5 rounded-full bg-blue-600/30 text-blue-200 border border-blue-500/40 font-mono text-[10px] shrink-0">
                {cart.length} {cart.length === 1 ? 'item' : 'items'} ({minTotalQty} pcs) • {formatBHD(grandTotal)}
              </span>
            </div>
            <div className="text-[10px] text-slate-400 truncate mt-0.5">
              {selectedCustomer ? selectedCustomer.name : 'Walk-in Customer'} • Click bar to restore
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="px-2.5 py-1 bg-blue-600 group-hover:bg-blue-500 text-white rounded-xl text-[11px] font-bold flex items-center gap-1 transition-colors shadow-xs">
              <Maximize2 className="w-3 h-3" />
              <span>Restore</span>
            </span>
            <button
              type="button"
              id="btn-close-minimized-sale-x"
              onClick={(e) => {
                e.stopPropagation();
                handleClose();
              }}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-rose-600 rounded-xl transition-colors cursor-pointer"
              title="Close sale and clear temporary items (X)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      );
    }
    return null;
  }

  // Notification helper
  const notify = (type: 'success' | 'error', message: string) => {
    if (notificationTimerRef.current) {
      clearTimeout(notificationTimerRef.current);
    }
    setNotification({ type, message });
    notificationTimerRef.current = setTimeout(() => {
      setNotification(null);
    }, 4500);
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
        const unitCost = (phoneObj?.purchasePrice ?? phoneObj?.purchaseCost) || product.costPrice || 0;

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

      // Non-serialized Shop-Owned item — merge ONLY if same product AND same stock location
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
        unitCost: initialFifo.allocations.length > 0 ? initialFifo.averageUnitCost : (product.costPrice || 0),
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
        : `Added ${product.name} (${qtyToCommit} × ${locName}) to invoice`
    );
  };

  // Add regular, IMEI-tracked, or Consignment product to cart
  const handleAddToCart = (
    product: Product,
    specificImei?: string,
    consignmentSource?: ConsignmentStockItem
  ) => {
    // If explicitly adding from a Supplier Consignment Stock source:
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
      notify(
        'success',
        `Added ${product.name} (Consignment — ${consignmentSource.supplierName})`
      );
      return;
    }

    // If product has 0 Shop-Owned stock, auto-select available Consignment source when present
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

    // Services do not track physical warehouse stock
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

  // Select IMEI from modal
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

  // Fast Barcode / Direct IMEI scan enter handler
  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const query = itemSearchQuery.trim();
    if (!query) return;
    const qLower = query.toLowerCase();

    // 1. Direct IMEI / Serial / Phone Barcode Match Check
    const matchedImeiRecord = state.product_imei.find(
      (pi) =>
        pi.imei1.trim().toLowerCase() === qLower ||
        (pi.imei2 && pi.imei2.trim().toLowerCase() === qLower) ||
        (pi.serialNumber && pi.serialNumber.trim().toLowerCase() === qLower) ||
        (pi.barcode && pi.barcode.trim().toLowerCase() === qLower)
    );

    if (matchedImeiRecord) {
      if (matchedImeiRecord.status === 'sold') {
        notify('error', `⚠️ IMEI ${matchedImeiRecord.imei1} has already been SOLD on Invoice ${matchedImeiRecord.soldInvoiceNo || 'N/A'}!`);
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

    // 2. Barcode / SKU Match Check
    const matchedBarcode = storage.findProductByBarcode(query);
    if (matchedBarcode) {
      handleAddToCart(matchedBarcode);
      setItemSearchQuery('');
      return;
    }

    // 3. Top Search Result Match
    if (filteredProducts.length > 0) {
      handleAddToCart(filteredProducts[0]);
      setItemSearchQuery('');
      return;
    }

    notify('error', `No matching product or IMEI found for "${query}"`);
  };

  // Update quantity for non-serialized items (validates against selected Stock Source & Warehouse Location)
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

  // Switch Stock Source for a Cart Item between Shop-Owned and a Supplier Consignment Stock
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
        const unitCost = fifo.allocations.length > 0 ? fifo.averageUnitCost : (prod.costPrice || 0);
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

  // Flexible Selling Rate: update unit price per sale item on the fly (supports Excl or Incl entry)
  const handleUpdateUnitPrice = (index: number, newPrice: number, enteredAsInclusive: boolean = false) => {
    setCart((prev) => {
      const updated = [...prev];
      const item = updated[index];
      if (!item) return prev;

      const isVatItem =
        vatEnabled && item.vatApplicable !== false && normalizeVatRatePercent(item.taxRate ?? taxRatePercent) > 0;
      const itemRate = isVatItem ? normalizeVatRatePercent(item.taxRate ?? taxRatePercent) : 0;
      const converted = enteredAsInclusive && isVatItem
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

  // Toggle per-item VAT between shop VAT rate and Exempt 0%
  const handleToggleItemVat = (index: number) => {
    if (!vatEnabled) return;
    setCart((prev) => {
      const updated = [...prev];
      const item = updated[index];
      if (!item) return prev;
      const currentlyVat = item.vatApplicable !== false && normalizeVatRatePercent(item.taxRate ?? taxRatePercent) > 0;
      const nextVatApplicable = !currentlyVat && taxRatePercent > 0;
      updated[index] = {
        ...item,
        vatApplicable: nextVatApplicable,
        taxRate: nextVatApplicable ? taxRatePercent : 0,
        sellingVatMode: nextVatApplicable ? (shopPricesIncludeTax ? 'inclusive' : 'exclusive') : 'exempt',
      };
      return updated;
    });
  };

  // Toggle price entry mode between Excl. VAT and Incl. VAT display for that line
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

  // Per-item independent discount handler (supports Fixed BHD or Percent %)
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
      const gross = Number((item.quantity * item.unitPrice).toFixed(3));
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

  // Remove single line item
  const handleRemoveItem = (index: number) => {
    setCart((prev) => prev.filter((_, i) => i !== index));
  };

  // Clear entire cart
  const handleClearCart = () => {
    setCart([]);
    setSelectedCustomer(null);
    setSelectedSalesmanId('');
    setDiscountAmount(0);
    setPaidAmountInput('');
    setCashTendered('');
    setOrderNotes('');
    try {
      localStorage.removeItem('pos_active_cart');
    } catch {
      // ignore
    }
  };

  // Hold current cart
  const handleHoldCart = () => {
    if (cart.length === 0) {
      notify('error', 'Cannot hold an empty invoice.');
      return;
    }

    const note = prompt('Enter reference note for this held invoice (e.g. Customer Name or Counter #):', selectedCustomer?.name || 'Walk-in Customer');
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
      notes: note || 'Held at POS Register',
    });
    setCart([]);
    setSelectedCustomer(null);
    setSelectedSalesmanId('');
    setDiscountAmount(0);
    setPaidAmountInput('');
    setCashTendered('');
    notify('success', 'Sale invoice held successfully!');
  };

  // Restore held cart
  const handleRestoreCart = (held: HeldCart) => {
    storage.deleteHeldSale(held.id);
    setCart(held.items);
    if (held.customerId) {
      const foundCust = state.customers.find((c) => c.id === held.customerId);
      if (foundCust) setSelectedCustomer(foundCust);
    } else {
      setSelectedCustomer(null);
    }
    if (held.assignmentMode === 'staff' && held.assignedStaffId) {
      setSelectedSalesmanId(`staff:${held.assignedStaffId}`);
    } else {
      setSelectedSalesmanId(held.salesmanId || '');
    }
    setDiscountAmount(held.discountAmount || 0);
    setDiscountType(held.discountType || 'fixed');
    setHoldModalOpen(false);
    notify('success', `Restored held invoice (${held.items.length} items)`);
  };

  const doesCheckoutUseBankChannel = () => {
    if (useAdvance && effectiveAdvanceAmount > 0) {
      const remainingAfterAdvance = Math.max(0, Number((grandTotal - effectiveAdvanceAmount).toFixed(3)));
      return remainingAfterAdvance > 0 && (advanceRemainderMethod === 'card' || advanceRemainderMethod === 'benefit_pay');
    }
    if (!isPartialPayment && paymentMethod === 'customer_credit') return false;
    if (isPartialPayment) {
      return calculatedPaidAmount > 0 && (partialReceivedMethod === 'card' || partialReceivedMethod === 'benefit_pay');
    }
    if (paymentMethod === 'split') {
      return (splitMethod1 !== 'cash' && splitPart1 > 0) || (splitMethod2 !== 'cash' && splitPart2 > 0);
    }
    return (paymentMethod === 'card' || paymentMethod === 'benefit_pay') && calculatedPaidAmount > 0;
  };

  // Complete Sale transaction (Supports Save, Sale & Print, and Sale & WhatsApp)
  const executeSaleCompletion = async (
    andPrint: boolean = false,
    andWhatsApp: boolean = false,
    explicitBankAccount?: BankAccount
  ) => {
    if (isProcessing) return;

    const chosenBankAcct = explicitBankAccount || selectedBankAccount;
    setIsProcessing(true);

    try {
      const activeCashier = storage.getActiveUser();
      const formattedDate = saleDate.trim();
      const formattedTime = saleTime.trim() ? saleTime.trim() : '00:00';
      const transactionDateTime = `${formattedDate} ${formattedTime}`;

      let paidAmount = calculatedPaidAmount;
      let dueAmount = calculatedDueAmount;
      let effectivePaymentMethod: PaymentMethod = isPartialPayment ? partialReceivedMethod : paymentMethod;
      let splitDetails: { cash?: number; benefitPay?: number; card?: number } | undefined = undefined;

      if (useAdvance && effectiveAdvanceAmount > 0) {
        const remainingAfterAdvance = Math.max(0, Number((grandTotal - effectiveAdvanceAmount).toFixed(3)));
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
      const selectedStaffId = isStaffSelected ? selectedSalesmanId.slice('staff:'.length) : undefined;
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
      // Strict separation: Staff sales are NEVER field sales and NEVER enter Field Agent Hand Cash
      const isFieldSale = Boolean(selectedSalesman && !selectedStaffUser);
      const resolvedCashierId = selectedStaffUser
        ? selectedStaffUser.id
        : selectedSalesman
        ? selectedSalesman.id
        : isOwnerAdminSelected
        ? '__owner_admin__'
        : '__not_assigned__';
      const resolvedCashierName = salesmanName;

      // Concurrently-safe atomic invoice acquisition occurs ONLY when sale is successfully completed and saved.
      // Every shop maintains its own sequence independently.
      const resolvedSaleShopId = currentShopId;
      const invoiceNumber = await storage.acquireNextInvoiceNumber(resolvedSaleShopId);

      const useBankAcct = doesCheckoutUseBankChannel() && chosenBankAcct;

      const completed = storage.completeSale({
        shopId: resolvedSaleShopId,
        customerId: selectedCustomer?.id || undefined,
        customerName: selectedCustomer?.name || 'Walk-in Customer',
        customerPhone: selectedCustomer?.phone || '',
        advanceAmountUsed: (useAdvance && effectiveAdvanceAmount > 0) ? effectiveAdvanceAmount : undefined,
        items: computedCartItems.map((it) => ({ ...it })),
        subtotal,
        discount: discountValue,
        discountType: discountType,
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
        expectedSettlementAmount: isCardPayment ? (isCardFeeEnabled ? netSalesAmount : grandTotal) : undefined,
        bankAccountId: useBankAcct ? useBankAcct.id : undefined,
        bankAccountName: useBankAcct ? `${useBankAcct.bankName} — ${useBankAcct.accountName}` : undefined,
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
        notes: notes || undefined,
        date: transactionDateTime,
        invoiceNumber,
      });

      // Clear current register temporary session state completely for a fresh new sale
      resetSaleSession();
      setLastSavedSale(completed);
      notify(
        'success',
        `Invoice ${completed.invoiceNumber} (${formatBHD(completed.grandTotal)}) completed & saved! Ready for next sale.`
      );

      const shouldOpenModal = Boolean(andWhatsApp || (andPrint && !isDesktopApp()));
      onSaleCompleted(completed, andPrint, andWhatsApp, shouldOpenModal);
      if (!andPrint && !andWhatsApp) {
        setTimeout(() => {
          searchInputRef.current?.focus();
        }, 50);
      }
    } catch (err: any) {
      console.error('Sale transaction failed:', err);
      notify('error', err.message || 'Failed to complete transaction.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCompleteSale = async (andPrint: boolean = false, andWhatsApp: boolean = false) => {
    if (isProcessing) return;
    if (cart.length === 0) {
      notify('error', 'Invoice is empty. Please add items before checking out.');
      return;
    }

    // STRICT CHECK: For mobile phones, exact IMEI must be selected!
    for (let i = 0; i < cart.length; i++) {
      const it = cart[i];
      if (it.category === 'phones') {
        if (!it.imeiNumbers || it.imeiNumbers.length === 0 || !it.imeiNumbers[0]) {
          notify('error', `⚠️ IMEI is required for "${it.productName}". Click "Assign IMEI" on the item row.`);
          return;
        }
      }
    }

    // Customer Credit & Partial Payment Validation
    if (!isPartialPayment && paymentMethod === 'customer_credit') {
      if (!selectedCustomer || selectedCustomer.id === 'cust_walkin') {
        notify('error', 'Customer Credit requires selecting a registered customer account. Please select or create a customer.');
        return;
      }
    }

    if (isPartialPayment && calculatedDueAmount > 0) {
      if (!selectedCustomer || selectedCustomer.id === 'cust_walkin') {
        notify('error', 'Partial Payment with a remaining Due balance requires selecting a customer account. Please select or create a customer.');
        return;
      }
    }

    if (useAdvance && effectiveAdvanceAmount > 0 && !advanceConfirmed) {
      notify('error', 'Please check the confirmation box to authorize deducting the customer advance balance.');
      return;
    }

    // Multiple Bank Accounts Routing Check:
    // - 1 active bank account -> auto-selected automatically.
    // - >1 active bank accounts & not yet chosen -> open Bank Account Selection Popup.
    if (doesCheckoutUseBankChannel() && activeShopBankAccounts.length > 1 && !selectedBankAccount) {
      setPendingCheckoutAction({ andPrint, andWhatsApp });
      setBankPickerModalOpen(true);
      return;
    }

    await executeSaleCompletion(andPrint, andWhatsApp, selectedBankAccount);
  };

  const totalQuantity = cart.reduce((acc, it) => acc + it.quantity, 0);

  return (
    <div
      id="new-sale-modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center p-1 sm:p-3 md:p-4 bg-slate-950/75 backdrop-blur-xs animate-in fade-in"
    >
      <div
        id="vyapar-sale-window"
        className="bg-white rounded-2xl shadow-2xl border border-slate-300 flex flex-col w-full max-w-[1380px] h-[94vh] max-h-[960px] overflow-hidden"
      >
        {/* ========================================================= */}
        {/* TOP FIXED HEADER (Vyapar Accounting Style)                 */}
        {/* ========================================================= */}
        <div className="px-4 sm:px-6 py-2.5 bg-slate-900 text-white flex items-center justify-between shrink-0 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600/20 text-blue-400 border border-blue-500/30 flex items-center justify-center shrink-0">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-extrabold text-white tracking-tight">Sale / Tax Invoice</h2>
                <span className="text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-blue-950 text-blue-300 border border-blue-800">
                  {nextInvoiceNumber}
                </span>
                <span className="hidden sm:inline-flex text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-800 items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  Register 01
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                Kingdom of Bahrain VAT 10% • Flexible Selling Rate • Serial IMEI Tracking
              </p>
            </div>
          </div>

          {/* Date & Time Header Inputs + Secondary Actions */}
          <div className="flex items-center gap-2">
            <div className="hidden md:flex items-center gap-1.5 bg-slate-800 px-2.5 py-1 rounded-lg border border-slate-700 text-xs">
              <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                type="date"
                value={saleDate}
                onChange={(e) => handleDateChange(e.target.value)}
                className="bg-transparent text-white font-mono text-xs focus:outline-hidden cursor-pointer"
                title="Transaction Date"
              />
            </div>
            <div className="hidden md:flex items-center gap-1.5 bg-slate-800 px-2.5 py-1 rounded-lg border border-slate-700 text-xs">
              <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                type="time"
                value={saleTime}
                onChange={(e) => handleTimeChange(e.target.value)}
                className="bg-transparent text-white font-mono text-xs focus:outline-hidden cursor-pointer"
                title="Transaction Time"
              />
              <span className="text-[10px] font-mono font-bold text-emerald-400 bg-slate-900/90 px-1.5 py-0.5 rounded border border-slate-700 whitespace-nowrap">
                {formatTime12h(saleTime)}
              </span>
            </div>

            {/* Held Carts trigger */}
            <button
              type="button"
              onClick={() => setHoldModalOpen(true)}
              className="relative px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 border border-slate-700 transition-colors"
              title="View held transactions (F4)"
            >
              <Clock3 className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Held</span>
              {heldCartsCount > 0 && (
                <span className="px-1.5 py-0.2 bg-amber-500 text-slate-950 rounded-full font-bold text-[10px]">
                  {heldCartsCount}
                </span>
              )}
            </button>

            {/* Returns / Refund trigger */}
            <button
              type="button"
              onClick={() => setReturnsModalOpen(true)}
              className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 border border-slate-700 transition-colors"
              title="Issue return or exchange from invoice"
            >
              <RotateCcw className="w-3.5 h-3.5 text-blue-400" />
              <span className="hidden sm:inline">Returns</span>
            </button>

            {/* Minimize Window (Requirement 1, 2, 5, 6, 7 & Ctrl+Z: hides window & keeps session data intact) */}
            {onMinimize && (
              <button
                type="button"
                id="btn-minimize-sale-window"
                onClick={handleMinimize}
                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white rounded-lg text-xs font-semibold flex items-center gap-1 border border-slate-700 transition-colors cursor-pointer"
                title="Minimize Sale window (Ctrl+Z — keeps all current sale data intact)"
              >
                <Minus className="w-4 h-4" />
                <span>Minimize</span>
              </button>
            )}

            {/* Close / Cancel Window with X (Requirement 1, 3, 9: clears temporary selected items) */}
            <button
              type="button"
              id="btn-close-sale-window-x"
              onClick={handleClose}
              className="p-1 text-slate-400 hover:text-white hover:bg-rose-600 rounded-lg transition-colors ml-1 cursor-pointer"
              title="Close window & clear temporary session (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Notification Banner */}
        {notification && (
          <div
            className={`px-4 py-2 text-xs font-semibold flex items-center justify-between gap-2 animate-in fade-in shrink-0 ${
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
                <div className="inline-flex items-center gap-1.5 ml-1">
                  <button
                    type="button"
                    onClick={() => onSaleCompleted(lastSavedSale, false, false, true)}
                    className="px-2 py-0.5 rounded bg-white/20 hover:bg-white/30 text-white font-bold text-[11px] flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <Receipt className="w-3 h-3" />
                    <span>View / Print Invoice ({lastSavedSale.invoiceNumber})</span>
                  </button>
                </div>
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

        {/* Mobile Date/Time Bar */}
        <div className="md:hidden grid grid-cols-2 gap-2 px-3 py-1.5 bg-slate-100 border-b border-slate-200 text-xs shrink-0">
          <div className="flex items-center gap-1">
            <Calendar className="w-3 h-3 text-slate-500" />
            <input
              type="date"
              value={saleDate}
              onChange={(e) => handleDateChange(e.target.value)}
              className="w-full bg-white border border-slate-300 rounded px-1.5 py-0.5 text-xs font-mono"
            />
          </div>
          <div className="flex items-center gap-1">
            <Clock className="w-3 h-3 text-slate-500" />
            <input
              type="time"
              value={saleTime}
              onChange={(e) => handleTimeChange(e.target.value)}
              className="w-full bg-white border border-slate-300 rounded px-1.5 py-0.5 text-xs font-mono"
            />
            <span className="text-[10px] font-mono font-bold text-blue-700 whitespace-nowrap">
              {formatTime12h(saleTime)}
            </span>
          </div>
        </div>

        {/* ========================================================= */}
        {/* MAIN BODY AREA: Left Large Table + Right Customer/Payment  */}
        {/* ========================================================= */}
        <div className="flex-1 flex flex-col lg:flex-row overflow-hidden min-h-0 bg-slate-50">
          {/* ======================================================= */}
          {/* LEFT: Large Item / Product Table & Fast Search (~65%)   */}
          {/* ======================================================= */}
          <div className="flex-1 flex flex-col min-w-0 overflow-hidden border-b lg:border-b-0 lg:border-r border-slate-200">
            {/* 1. Fast Item Search & Barcode Scan Bar */}
            <div className="p-3 bg-white border-b border-slate-200 shrink-0">
              <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
                <div className="relative flex-1">
                  <div className="absolute left-3 top-1/2 -translate-y-1/2 flex items-center gap-1 text-slate-400">
                    <Search className="w-4 h-4 text-blue-600" />
                    <Barcode className="w-4 h-4 text-slate-400" />
                  </div>
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={itemSearchQuery}
                    onChange={(e) => {
                      setItemSearchQuery(e.target.value);
                      setIsSearchFocused(true);
                    }}
                    onFocus={() => setIsSearchFocused(true)}
                    placeholder="Scan barcode or search product name, brand, SKU or IMEI (F1)..."
                    className="w-full pl-16 pr-8 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs sm:text-sm font-medium focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all shadow-2xs"
                  />
                  {itemSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setItemSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}

                  {/* Autocomplete Suggestions Popup */}
                  {isSearchFocused && itemSearchQuery.trim().length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1.5 bg-white rounded-xl shadow-xl border border-slate-200 z-30 max-h-72 overflow-y-auto divide-y divide-slate-100">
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
                              className="p-2.5 hover:bg-blue-50/50 transition-colors space-y-1.5"
                            >
                              <div
                                onClick={() =>
                                  handleAddToCart(product, searchedImeiUnit ? searchedImeiUnit.imei1 : undefined)
                                }
                                className="cursor-pointer flex items-center justify-between gap-3"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0 text-xs">
                                    {product.category === 'phones' ? '📱' : product.category === 'spare_parts' ? '🔧' : '🎧'}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="font-bold text-xs text-slate-900 truncate">
                                      {displayTitle}
                                    </div>
                                    <div className="text-[10px] text-slate-500 flex flex-wrap items-center gap-2">
                                      <span>SKU: {product.code || product.sku || 'N/A'}</span>
                                      <span>•</span>
                                      <span className={product.stock > 0 ? 'text-emerald-600 font-semibold' : 'text-rose-600 font-semibold'}>
                                        {shopGodowns.length > 0
                                          ? `Showroom: ${getLocationAvailableQty(product, MAIN_SHOWROOM_ID)} · Total: ${product.stock}`
                                          : `Shop Owned: ${product.stock} pcs`}
                                      </span>
                                      {product.hasImei && (
                                        <span className="px-1.5 py-0.2 bg-purple-50 text-purple-700 rounded text-[9px] font-bold border border-purple-200 font-mono">
                                          {displayImei ? `IMEI: ${displayImei}` : 'IMEI Tracked'}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                                <div className="text-right shrink-0">
                                  <div className="font-mono font-extrabold text-xs text-blue-700">
                                    {formatBHD(searchedImeiUnit?.sellingPrice || product.sellingPrice)}
                                  </div>
                                  <span className="text-[10px] text-blue-600 font-semibold hover:underline">
                                    + Add Shop Owned
                                  </span>
                                </div>
                              </div>

                              {/* If Consignment Stock exists for this item, clearly show each Supplier Consignment stock source */}
                              {productConsignments.length > 0 && (
                                <div className="pl-9 flex flex-wrap items-center gap-1.5 pt-1 border-t border-amber-100">
                                  {productConsignments.map((cs) => (
                                    <button
                                      key={cs.id}
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleAddToCart(product, undefined, cs);
                                      }}
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold transition shadow-2xs cursor-pointer"
                                    >
                                      <span>
                                        + Consignment — {cs.supplierName}: {cs.remainingQuantity} pcs
                                      </span>
                                      <span className="font-mono text-amber-700">
                                        ({formatBHD(cs.sellingPrice)})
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
                </div>

                <button
                  type="submit"
                  className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white rounded-xl text-xs font-bold shrink-0 transition-colors shadow-xs flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add</span>
                </button>

                {/* Quick Catalog Drawer Toggle */}
                <button
                  type="button"
                  onClick={() => setShowCatalogDrawer(!showCatalogDrawer)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold shrink-0 transition-colors border flex items-center gap-1.5 cursor-pointer ${
                    showCatalogDrawer
                      ? 'bg-slate-800 text-white border-slate-800'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                  }`}
                  title="Browse Catalog Grid"
                >
                  <Layers className="w-4 h-4 text-blue-500" />
                  <span className="hidden sm:inline">Catalog</span>
                </button>

                {/* Requirement 7: Add Item / New Item directly available */}
                <button
                  type="button"
                  id="btn-sale-add-new-item"
                  onClick={() => setNewItemModalOpen(true)}
                  className="px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold shrink-0 transition-colors flex items-center gap-1.5 cursor-pointer"
                  title="Create a new inventory item"
                >
                  <Plus className="w-4 h-4 text-emerald-600" />
                  <span className="hidden sm:inline">New Item</span>
                </button>
              </form>

              {/* Category Pills & Quick Filters */}
              <div className="flex items-center gap-1.5 mt-2 overflow-x-auto pb-1 text-xs no-scrollbar">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider shrink-0 mr-1">
                  Filter:
                </span>
                {[
                  { id: 'all', label: 'All Items' },
                  { id: 'phones', label: '📱 Mobile Phones' },
                  { id: 'accessories', label: '🎧 Accessories' },
                  { id: 'spare_parts', label: '🔧 Spare Parts' },
                  { id: 'services', label: '⚡ Services' },
                ].map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategoryTab(cat.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      selectedCategoryTab === cat.id
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Optional Expandable Quick Catalog Drawer */}
            {showCatalogDrawer && (
              <div className="p-3 bg-slate-100 border-b border-slate-200 max-h-44 overflow-y-auto shrink-0 animate-in slide-in-from-top duration-150">
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                  {filteredProducts.slice(0, 12).map((product) => {
                    const productConsignments = (state.consignment_stocks || []).filter(
                      (cs) => cs.productId === product.id && cs.remainingQuantity > 0
                    );
                    return (
                      <div
                        key={product.id}
                        className="p-2 bg-white hover:bg-blue-50/40 border border-slate-200 rounded-xl text-left transition-all shadow-2xs flex flex-col justify-between gap-1.5"
                      >
                        <button
                          type="button"
                          onClick={() => handleAddToCart(product)}
                          className="text-left w-full group cursor-pointer"
                        >
                          <div className="font-bold text-xs text-slate-900 line-clamp-1 group-hover:text-blue-600">
                            {product.name}
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-slate-500 mt-0.5">
                            <span>Shop Owned: {product.stock} pcs</span>
                            <span className="font-mono font-bold text-xs text-blue-700">
                              {formatBHD(product.sellingPrice)}
                            </span>
                          </div>
                        </button>
                        {productConsignments.length > 0 && (
                          <div className="space-y-1 pt-1 border-t border-amber-100">
                            {productConsignments.map((cs) => (
                              <button
                                key={cs.id}
                                type="button"
                                onClick={() => handleAddToCart(product, undefined, cs)}
                                className="w-full px-1.5 py-0.5 rounded bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-[9px] font-bold flex items-center justify-between cursor-pointer"
                              >
                                <span className="truncate">
                                  Consignment — {cs.supplierName}: {cs.remainingQuantity}
                                </span>
                                <span className="font-mono shrink-0 ml-1">
                                  {formatBHD(cs.sellingPrice)}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 2. Large Accounting Item Table */}
            <div className="flex-1 overflow-y-auto min-h-0 bg-white">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-slate-100 text-slate-700 text-[11px] font-extrabold uppercase tracking-wider border-b border-slate-200 shadow-2xs z-10">
                  <tr>
                    <th className="py-2.5 px-2.5 text-center w-10">#</th>
                    <th className="py-2.5 px-3 min-w-[200px]">Item Description</th>
                    <th className="py-2.5 px-3 w-44">Serial / IMEI</th>
                    <th className="py-2.5 px-2 text-center w-16">Stock</th>
                    <th className="py-2.5 px-2 text-center w-28">Qty</th>
                    <th className="py-2.5 px-3 text-right w-32">Rate (BHD)</th>
                    <th className="py-2.5 px-2 text-right w-36">Discount</th>
                    <th className="py-2.5 px-2 text-center w-14">VAT</th>
                    <th className="py-2.5 px-3 text-right w-28">Amount</th>
                    <th className="py-2.5 px-2 text-center w-10">✕</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {cart.map((item, index) => {
                    const prod = state.products.find((p) => p.id === item.productId);
                    const isPhone = item.category === 'phones';
                    const hasImeiAssigned = item.imeiNumbers && item.imeiNumbers.length > 0;

                    return (
                      <tr
                        key={`${item.productId}-${index}`}
                        onClick={() => setSelectedCartIndex(index)}
                        className={`transition-colors group cursor-pointer ${
                          selectedCartIndex === index
                            ? 'bg-blue-50/80 ring-1 ring-inset ring-blue-300'
                            : 'hover:bg-blue-50/40'
                        }`}
                      >
                        {/* 1. Row # */}
                        <td className="py-2 px-2.5 text-center text-slate-400 font-mono text-xs font-semibold">
                          {index + 1}
                        </td>

                        {/* 2. Item Description & Stock Source (Shop-Owned vs Consignment) */}
                        <td className="py-2 px-3">
                          <div className="font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                            <span>{item.productName}</span>
                            {item.stockType === 'consignment' ? (
                              <span className="px-1.5 py-0.5 text-[9px] font-extrabold uppercase rounded bg-amber-100 text-amber-800 border border-amber-300">
                                Consignment — {item.consignmentSupplierName || 'Supplier'}
                              </span>
                            ) : (
                              <>
                                <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase rounded bg-blue-50 text-blue-700 border border-blue-200">
                                  Shop Owned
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
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[9.5px] font-semibold rounded border border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100 cursor-pointer"
                                    title="Click to select or switch fulfillment godown"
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
                          </div>
                          {item.warranty && (
                            <div className="mt-0.5">
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 rounded-sm">
                                <span>Warranty: {item.warranty}</span>
                                <span className="font-extrabold text-emerald-800">• Verified ✓</span>
                              </span>
                            </div>
                          )}
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                            <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded-sm bg-slate-100 text-slate-600 uppercase">
                              {item.category}
                            </span>
                            {prod?.sku && (
                              <span className="text-[10px] font-mono text-slate-400">
                                SKU: {prod.sku}
                              </span>
                            )}
                            <input
                              type="text"
                              value={item.warranty || ''}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => {
                                const val = e.target.value;
                                setCart((prev) =>
                                  prev.map((ci, idx) =>
                                    idx === index ? { ...ci, warranty: val } : ci
                                  )
                                );
                              }}
                              placeholder="Warranty (optional)..."
                              className="text-[10px] px-1.5 py-0.2 rounded border border-slate-200 bg-white text-slate-700 focus:border-emerald-500 focus:outline-hidden w-36"
                              title="Optional warranty for this invoice item"
                            />
                            {/* Stock Source Selector if Consignment stock exists for this item */}
                            {(() => {
                              const itemConsignments = (state.consignment_stocks || []).filter(
                                (cs) =>
                                  cs.productId === item.productId &&
                                  (cs.remainingQuantity > 0 || cs.id === item.consignmentStockId)
                              );
                              if (itemConsignments.length === 0) return null;
                              return (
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
                                  className="text-[10px] font-bold px-1.5 py-0.5 rounded border border-amber-300 bg-amber-50 text-amber-900 cursor-pointer"
                                  title="Select Stock Source (Shop Owned vs Supplier Consignment)"
                                >
                                  <option value="shop_owned">
                                    Stock Source: Shop Owned ({prod?.stock ?? 0} pcs)
                                  </option>
                                  {itemConsignments.map((cs) => (
                                    <option key={cs.id} value={cs.id}>
                                      Stock Source: Consignment — {cs.supplierName} (
                                      {cs.remainingQuantity} pcs)
                                    </option>
                                  ))}
                                </select>
                              );
                            })()}
                          </div>
                        </td>

                        {/* 3. Serial / IMEI Column */}
                        <td className="py-2 px-3">
                          {isPhone ? (
                            hasImeiAssigned ? (
                              <div className="flex items-center gap-1">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono text-[11px] font-bold">
                                  <Smartphone className="w-3 h-3 text-emerald-600" />
                                  <span>{item.imeiNumbers![0]}</span>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (prod) {
                                      setActiveProductForImei(prod);
                                      setEditingCartItemIndex(index);
                                      setImeiModalOpen(true);
                                    }
                                  }}
                                  className="text-[10px] text-blue-600 hover:underline ml-1"
                                  title="Change IMEI"
                                >
                                  Edit
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  if (prod) {
                                    setActiveProductForImei(prod);
                                    setEditingCartItemIndex(index);
                                    setImeiModalOpen(true);
                                  }
                                }}
                                className="px-2 py-0.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded text-[10px] flex items-center gap-1 shadow-xs animate-pulse cursor-pointer"
                              >
                                <AlertCircle className="w-3 h-3" />
                                <span>Assign IMEI</span>
                              </button>
                            )
                          ) : (
                            <span className="text-slate-300 font-mono text-xs">—</span>
                          )}
                        </td>

                        {/* 4. In Stock (Shows Consignment Remaining if Consignment, else Shop-Owned Stock) */}
                        <td className="py-2 px-2 text-center">
                          {(() => {
                            if (item.stockType === 'consignment' && item.consignmentStockId) {
                              const cs = (state.consignment_stocks || []).find(
                                (c) => c.id === item.consignmentStockId
                              );
                              const rem = cs?.remainingQuantity ?? 0;
                              return (
                                <span
                                  className={`font-mono text-xs font-bold ${
                                    rem > 0 ? 'text-amber-700' : 'text-rose-600'
                                  }`}
                                  title={`Consignment Stock (${cs?.supplierName || 'Supplier'})`}
                                >
                                  {rem} (Cons)
                                </span>
                              );
                            }
                            const locId = item.sourceLocationId || MAIN_SHOWROOM_ID;
                            const locAvail = prod
                              ? getLocationAvailableQty(prod, locId)
                              : null;
                            return (
                              <span
                                className={`font-mono text-xs font-semibold ${
                                  (locAvail || 0) > 0 ? 'text-slate-600' : 'text-rose-600 font-bold'
                                }`}
                                title={`Available in ${resolveLocationName(
                                  locId,
                                  shopGodowns,
                                  item.sourceLocationName
                                )}`}
                              >
                                {locAvail ?? '—'}
                              </span>
                            );
                          })()}
                        </td>

                        {/* 5. Quantity (Interactive with stock limit) */}
                        <td className="py-2 px-2">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleUpdateQuantity(index, item.quantity - 1)}
                              className="w-6 h-6 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold text-xs"
                              title="Decrease Qty"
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
                              onChange={(e) => handleUpdateQuantity(index, parseInt(e.target.value) || 1)}
                              disabled={isPhone} // Serialized phone line items are 1:1 with IMEI
                              title="Edit item quantity (F2)"
                              className="w-12 py-0.5 text-center font-mono font-bold text-xs bg-slate-50 border border-slate-200 rounded focus:bg-white focus:outline-hidden focus:border-blue-500 focus:ring-2 focus:ring-blue-400"
                            />
                            <button
                              type="button"
                              onClick={() => handleUpdateQuantity(index, item.quantity + 1)}
                              disabled={isPhone}
                              className={`w-6 h-6 rounded-md flex items-center justify-center font-bold text-xs ${
                                isPhone
                                  ? 'bg-slate-100 text-slate-300 cursor-not-allowed'
                                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                              }`}
                              title={isPhone ? 'Serialized devices require individual line items with unique IMEI' : 'Increase Qty'}
                            >
                              +
                            </button>
                          </div>
                        </td>

                        {/* 6. Flexible Selling Rate (Excl or Incl VAT entry, stored Excl VAT) */}
                        <td className="py-2 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                          {(() => {
                            const isVatItem =
                              vatEnabled &&
                              item.vatApplicable !== false &&
                              (item.taxRate ?? taxRatePercent) > 0;
                            const itemRate = isVatItem
                              ? Number(item.taxRate ?? taxRatePercent)
                              : 0;
                            const isInclMode =
                              isVatItem && item.sellingVatMode === 'inclusive';
                            const displayPrice = isInclMode
                              ? roundBHD(item.unitPrice * (1 + itemRate / 100))
                              : item.unitPrice;
                            return (
                              <div className="inline-flex flex-col items-end gap-0.5">
                                <div className="inline-flex items-center justify-end gap-1 bg-slate-50 hover:bg-white focus-within:bg-white border border-slate-200 focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500 rounded-md px-1.5 py-0.5">
                                  <span className="text-[10px] text-slate-400 font-mono">BD</span>
                                  <input
                                    type="number"
                                    step="0.05"
                                    min="0"
                                    value={displayPrice}
                                    onChange={(e) =>
                                      handleUpdateUnitPrice(
                                        index,
                                        parseFloat(e.target.value) || 0,
                                        isInclMode
                                      )
                                    }
                                    className="w-20 text-right font-mono font-bold text-xs bg-transparent focus:outline-hidden"
                                    title={
                                      isInclMode
                                        ? 'VAT-Inclusive Selling Price (auto-extracts Excl. VAT base)'
                                        : 'VAT-Exclusive Selling Price'
                                    }
                                  />
                                </div>
                                {isVatItem && (
                                  <button
                                    type="button"
                                    onClick={() => handleToggleItemPriceMode(index)}
                                    className="text-[9px] font-mono text-blue-600 hover:underline cursor-pointer"
                                    title="Switch between VAT-Exclusive and VAT-Inclusive unit price entry"
                                  >
                                    {isInclMode
                                      ? `Incl (Excl: ${formatBHD(item.unitPrice)})`
                                      : `Excl (Incl: ${formatBHD(roundBHD(item.unitPrice * (1 + itemRate / 100)))})`}
                                  </button>
                                )}
                              </div>
                            );
                          })()}
                        </td>

                        {/* 7. Per-Item Discount (Independent Fixed BHD or %) */}
                        <td className="py-2 px-2 text-right" onClick={(e) => e.stopPropagation()}>
                          {(() => {
                            const discMode: 'fixed' | 'percent' =
                              item.discountType === 'percent' ? 'percent' : 'fixed';
                            const grossLine = Number((item.quantity * item.unitPrice).toFixed(3));
                            const inputVal =
                              typeof item.discountValue === 'number' && !Number.isNaN(item.discountValue)
                                ? item.discountValue
                                : discMode === 'percent'
                                ? Number(item.discountPercent || 0)
                                : Number(item.discount || 0);
                            const actualDisc = Math.max(0, Number(item.discount) || 0);
                            const pctShown =
                              typeof item.discountPercent === 'number' && item.discountPercent > 0
                                ? item.discountPercent
                                : grossLine > 0 && actualDisc > 0
                                ? Number(((actualDisc / grossLine) * 100).toFixed(1))
                                : 0;

                            return (
                              <div className="inline-flex flex-col items-end gap-0.5">
                                <div className="inline-flex items-center gap-1 bg-slate-50 hover:bg-white focus-within:bg-white border border-slate-200 focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500 rounded-md px-1 py-0.5">
                                  <div className="inline-flex rounded border border-slate-200 bg-white p-0.2 text-[9px]">
                                    <button
                                      type="button"
                                      onClick={() => handleUpdateItemDiscount(index, 0, 'fixed')}
                                      className={`px-1 rounded-xs cursor-pointer ${
                                        discMode === 'fixed'
                                          ? 'bg-blue-600 text-white font-bold'
                                          : 'text-slate-500 hover:text-slate-800'
                                      }`}
                                      title="Fixed BHD discount"
                                    >
                                      BD
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleUpdateItemDiscount(index, 0, 'percent')}
                                      className={`px-1 rounded-xs cursor-pointer ${
                                        discMode === 'percent'
                                          ? 'bg-blue-600 text-white font-bold'
                                          : 'text-slate-500 hover:text-slate-800'
                                      }`}
                                      title="Percentage discount (%)"
                                    >
                                      %
                                    </button>
                                  </div>
                                  <input
                                    type="number"
                                    min="0"
                                    max={discMode === 'percent' ? 100 : grossLine}
                                    step={discMode === 'percent' ? '1' : '0.050'}
                                    value={inputVal || ''}
                                    placeholder="0"
                                    onFocus={() => setSelectedCartIndex(index)}
                                    onChange={(e) =>
                                      handleUpdateItemDiscount(
                                        index,
                                        parseFloat(e.target.value) || 0,
                                        discMode
                                      )
                                    }
                                    className="w-14 text-right font-mono font-bold text-xs bg-transparent focus:outline-hidden text-rose-700"
                                    title="Per-item discount amount"
                                  />
                                </div>
                                {actualDisc > 0 && (
                                  <span className="text-[9.5px] font-mono font-bold text-rose-600 leading-none">
                                    -{formatBHD(actualDisc)} ({Math.abs(pctShown - Math.round(pctShown)) < 0.05 ? Math.round(pctShown) : Number(pctShown.toFixed(1))}%)
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </td>

                        {/* 8. VAT Rate (Click to toggle Taxable vs Exempt 0% when shop VAT is enabled) */}
                        <td className="py-2 px-2 text-center" onClick={(e) => e.stopPropagation()}>
                          {(() => {
                            const computedItem = computedCartItems[index];
                            const itemIsVat =
                              vatEnabled &&
                              item.vatApplicable !== false &&
                              (item.taxRate ?? taxRatePercent) > 0;
                            const itemRate = itemIsVat
                              ? Number(item.taxRate ?? taxRatePercent)
                              : 0;
                            return (
                              <button
                                type="button"
                                disabled={!vatEnabled}
                                onClick={() => handleToggleItemVat(index)}
                                title={
                                  vatEnabled
                                    ? 'Click to toggle VAT vs Exempt (0%) for this item'
                                    : 'Shop VAT is disabled'
                                }
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded border transition cursor-pointer disabled:cursor-default ${
                                  itemIsVat
                                    ? 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                                    : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                                }`}
                              >
                                <div>{itemIsVat ? `${itemRate}%` : 'Exempt'}</div>
                                {vatEnabled && computedItem && (
                                  <div className="text-[8.5px] font-mono font-normal">
                                    {formatBHD(computedItem.taxAmount || 0)}
                                  </div>
                                )}
                              </button>
                            );
                          })()}
                        </td>

                        {/* 9. Total Amount (BHD) */}
                        <td className="py-2 px-3 text-right font-mono font-bold text-slate-900 text-xs">
                          {item.discount && item.discount > 0 ? (
                            <div className="flex flex-col items-end leading-tight">
                              <span className="text-[10px] text-slate-400 line-through font-normal">
                                {formatBHD(item.quantity * item.unitPrice)}
                              </span>
                              <span className="font-bold text-slate-900">
                                {formatBHD(item.total)}
                              </span>
                            </div>
                          ) : (
                            formatBHD(item.total)
                          )}
                        </td>

                        {/* 10. Action (Remove row) */}
                        <td className="py-2 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(index)}
                            className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors"
                            title="Remove line item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}

                  {/* Empty Invoice State */}
                  {cart.length === 0 && (
                    <tr>
                      <td colSpan={10} className="py-16 text-center text-slate-400">
                        <div className="max-w-xs mx-auto space-y-2">
                          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                            <ShoppingCart className="w-6 h-6" />
                          </div>
                          <h4 className="font-bold text-sm text-slate-700">Invoice Items Empty</h4>
                          <p className="text-xs text-slate-500">
                            Scan a barcode, enter an IMEI, or search products above to add items to this transaction.
                          </p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Table Bottom Quick Summary Strip */}
            <div className="px-4 py-2 bg-slate-100 border-t border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-600 shrink-0">
              <div className="flex items-center gap-4">
                <span>Total Items: <strong className="text-slate-900">{cart.length}</strong></span>
                <span>Total Quantity: <strong className="text-slate-900">{totalQuantity}</strong> pcs</span>
                {totalItemDiscounts > 0 && (
                  <span className="text-emerald-700">
                    Item Savings: <strong className="font-mono">-{formatBHD(totalItemDiscounts)}</strong>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span>Net Subtotal:</span>
                <strong className="text-slate-900 font-mono text-sm">{formatBHD(subtotal)}</strong>
              </div>
            </div>
          </div>

          {/* ======================================================= */}
          {/* RIGHT: Customer, Payment & Bottom Totals (~35%)         */}
          {/* ======================================================= */}
          <div className="w-full lg:w-[440px] xl:w-[480px] bg-white flex flex-col overflow-y-auto shrink-0 divide-y divide-slate-200">
            {/* 1. Customer Section */}
            <div className="p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-blue-600" />
                  <span>Customer Details</span>
                </span>
                <button
                  type="button"
                  id="btn-pos-new-customer-f3"
                  onClick={() => setFullCustomerModalOpen(true)}
                  className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 transition-colors cursor-pointer shadow-2xs"
                  title="Open full new customer registration form (F3)"
                >
                  <UserPlus className="w-3.5 h-3.5 text-blue-600" />
                  <span>+ New (F3)</span>
                </button>
              </div>

              {/* Quick action bar: Walk-in & Quick Customer (Requirements 4 & 5) */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  id="btn-pos-walkin-button"
                  onClick={() => {
                    setSelectedCustomer(null);
                    setCustomerDropdownOpen(false);
                  }}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    !selectedCustomer
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
                  }`}
                  title="Quick cash retail sale without linked CRM customer"
                >
                  <User className="w-3.5 h-3.5" />
                  <span>Walk-in Customer</span>
                  {!selectedCustomer && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                  )}
                </button>

                <button
                  type="button"
                  id="btn-pos-quick-customer-button"
                  onClick={() => setQuickCustomerModalOpen(true)}
                  className="flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-lg text-xs font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 transition-colors cursor-pointer shadow-2xs"
                  title="Fast customer add with Customer Name & Mobile Number (Ctrl+D)"
                >
                  <Zap className="w-3.5 h-3.5 text-emerald-600" />
                  <span>+ Quick Customer (Ctrl+D)</span>
                </button>
              </div>

              {/* Customer Dropdown / Selector */}
              <div className="relative">
                <div
                  id="pos-customer-selector-trigger"
                  onClick={() => setCustomerDropdownOpen(!customerDropdownOpen)}
                  className="p-2.5 bg-slate-50 hover:bg-white border border-slate-300 hover:border-blue-400 rounded-xl flex items-center justify-between cursor-pointer transition-colors shadow-2xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-xs text-slate-900 truncate">
                        {selectedCustomer ? selectedCustomer.name : 'Walk-in Customer (General)'}
                      </span>
                      {selectedCustomer ? (
                        <span className="text-[10px] px-1.5 py-0.2 bg-blue-100 text-blue-700 rounded font-semibold shrink-0">
                          CRM Client
                        </span>
                      ) : (
                        <span className="text-[10px] px-1.5 py-0.2 bg-slate-200 text-slate-700 rounded font-semibold shrink-0">
                          Retail Walk-in
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono truncate">
                      {selectedCustomer?.phone ? `${selectedCustomer.phone}` : 'Standard retail walk-in sale'}
                      {selectedCustomer?.cprNumber ? ` • CPR: ${selectedCustomer.cprNumber}` : ''}
                      {selectedCustomer?.address ? ` • ${selectedCustomer.address}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 ml-2 shrink-0">
                    {selectedCustomer && (
                      <button
                        type="button"
                        id="btn-clear-selected-customer"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedCustomer(null);
                        }}
                        className="p-1 hover:bg-slate-200 rounded text-slate-400 hover:text-slate-600 cursor-pointer"
                        title="Reset to Walk-in Customer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  </div>
                </div>

                {customerDropdownOpen && (
                  <div
                    id="pos-customer-dropdown-menu"
                    className="absolute left-0 right-0 top-full mt-1 bg-white rounded-xl shadow-xl border border-slate-200 z-30 overflow-hidden divide-y divide-slate-100"
                  >
                    <div className="p-2 bg-slate-50">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                        <input
                          type="text"
                          id="input-pos-customer-search"
                          placeholder="Search name, phone, or CPR..."
                          value={customerSearch}
                          onChange={(e) => setCustomerSearch(e.target.value)}
                          className="w-full pl-8 pr-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs focus:outline-hidden focus:border-blue-500"
                          autoFocus
                        />
                      </div>
                    </div>
                    <div className="max-h-56 overflow-y-auto">
                      {/* Walk-in Customer option */}
                      <div
                        id="option-select-walkin"
                        onClick={() => {
                          setSelectedCustomer(null);
                          setCustomerDropdownOpen(false);
                          setUseAdvance(false);
                          setAdvanceConfirmed(false);
                          setAdvanceAmountToUse('');
                        }}
                        className={`p-2.5 hover:bg-blue-50 cursor-pointer text-xs flex items-center justify-between ${
                          !selectedCustomer ? 'bg-blue-50/70' : ''
                        }`}
                      >
                        <div>
                          <div className="font-bold text-slate-900 flex items-center gap-1.5">
                            <span>Walk-in Customer (General)</span>
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 font-semibold">
                              Default
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-500">Standard retail cash sale • No credit account</div>
                        </div>
                        {!selectedCustomer && <Check className="w-4 h-4 text-blue-600" />}
                      </div>

                      {/* Quick Customer option within dropdown */}
                      <div
                        id="option-trigger-quick-customer"
                        onClick={() => {
                          setCustomerDropdownOpen(false);
                          setQuickCustomerModalOpen(true);
                        }}
                        className="p-2.5 hover:bg-emerald-50 cursor-pointer text-xs flex items-center justify-between text-emerald-800 border-t border-b border-emerald-100 bg-emerald-50/40"
                      >
                        <div className="flex items-center gap-2">
                          <Zap className="w-3.5 h-3.5 text-emerald-600" />
                          <span className="font-bold">+ Quick Customer (Name &amp; Phone)</span>
                        </div>
                        <span className="text-[10px] text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded font-medium">
                          Quick Add
                        </span>
                      </div>

                      {/* Filtered Existing Customers */}
                      {filteredCustomers.length > 0 ? (
                        filteredCustomers.map((cust) => (
                          <div
                            key={cust.id}
                            id={`option-customer-${cust.id}`}
                            onClick={() => {
                              setSelectedCustomer(cust);
                              setCustomerDropdownOpen(false);
                              setUseAdvance(false);
                              setAdvanceConfirmed(false);
                              setAdvanceAmountToUse('');
                            }}
                            className={`p-2.5 hover:bg-blue-50 cursor-pointer text-xs flex items-center justify-between gap-2 ${
                              selectedCustomer?.id === cust.id ? 'bg-blue-50 font-bold' : ''
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 truncate">{cust.name}</div>
                              <div className="text-[10px] text-slate-500 font-mono truncate">
                                {cust.phone} {cust.cprNumber ? `• CPR: ${cust.cprNumber}` : ''}
                                {cust.address ? ` • ${cust.address}` : ''}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {cust.advanceBalance && cust.advanceBalance > 0 ? (
                                <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                                  Adv: +{formatBHD(cust.advanceBalance)}
                                </span>
                              ) : null}
                              {cust.balanceDue > 0 && (
                                <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200">
                                  Due: {formatBHD(cust.balanceDue)}
                                </span>
                              )}
                              {selectedCustomer?.id === cust.id && <Check className="w-4 h-4 text-blue-600" />}
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="p-3 text-center text-xs text-slate-400">
                          No matching customers found.
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Outstanding customer dues reminder */}
              {selectedCustomer && selectedCustomer.balanceDue > 0 && (
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-center justify-between animate-in fade-in">
                  <div>
                    <span className="font-bold block text-amber-800">Outstanding Balance:</span>
                    <span className="text-[11px] text-amber-700">Customer has unpaid balance on file</span>
                  </div>
                  <strong className="font-mono text-sm text-rose-700">{formatBHD(selectedCustomer.balanceDue)}</strong>
                </div>
              )}

              {/* Customer advance deposit reminder - ONLY if customer has positive advance balance */}
              {selectedCustomer && (selectedCustomer.advanceBalance || 0) > 0 && (
                <div className="p-2.5 bg-emerald-50 border border-emerald-300 rounded-xl text-xs text-emerald-900 flex items-center justify-between animate-in fade-in">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                      <span className="font-bold text-emerald-950">Customer Advance Deposit:</span>
                    </div>
                    <span className="text-[11px] text-emerald-700">Available client deposit held by shop</span>
                  </div>
                  <div className="text-right">
                    <strong className="font-mono text-sm text-emerald-900 font-bold block">
                      +{formatBHD(selectedCustomer.advanceBalance || 0)}
                    </strong>
                    {!useAdvance ? (
                      <button
                        type="button"
                        onClick={() => {
                          setUseAdvance(true);
                          setAdvanceConfirmed(true);
                          setAdvanceAmountToUse(Math.min(selectedCustomer.advanceBalance || 0, grandTotal).toFixed(3));
                          setIsPartialPayment(false);
                        }}
                        className="text-[10px] font-bold text-emerald-800 bg-emerald-200/90 hover:bg-emerald-300 px-2 py-0.5 rounded cursor-pointer transition-colors mt-0.5 inline-block"
                      >
                        Use Advance Balance
                      </button>
                    ) : (
                      <span className="text-[10px] font-bold text-emerald-800 bg-emerald-200/70 px-1.5 py-0.5 rounded">
                        Active in Payment
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Staff / Field Sales Agent Assignment */}
              <div className="pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-bold text-slate-700 flex items-center gap-1.5">
                    <Briefcase className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Staff / Field Agent:</span>
                  </span>
                  {selectedSalesmanId && selectedSalesmanId !== '__not_assigned__' ? (
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border flex items-center gap-1 ${
                        selectedSalesmanId.startsWith('staff:')
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full animate-pulse ${
                          selectedSalesmanId.startsWith('staff:') ? 'bg-emerald-500' : 'bg-indigo-500'
                        }`}
                      ></span>
                      {selectedSalesmanId === '__owner_admin__'
                        ? 'Owner / Admin'
                        : selectedSalesmanId.startsWith('staff:')
                        ? 'Staff (Main Cash Drawer)'
                        : 'Field Agent (Hand Cash)'}
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-400 font-medium">Not Assigned</span>
                  )}
                </div>

                <div className="relative">
                  <select
                    id="new-sale-salesman-select"
                    value={selectedSalesmanId}
                    onChange={(e) => setSelectedSalesmanId(e.target.value)}
                    className={`w-full text-xs font-semibold rounded-xl px-3 py-2 border transition-all cursor-pointer shadow-2xs appearance-none pr-8 ${
                      selectedSalesmanId && selectedSalesmanId !== '__not_assigned__'
                        ? 'bg-indigo-50/40 border-indigo-300 text-indigo-950 font-bold focus:ring-2 focus:ring-indigo-500'
                        : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400 focus:ring-2 focus:ring-blue-500'
                    }`}
                  >
                    <option value="">Not Assigned (No Staff / Salesman)</option>
                    <option value="__owner_admin__">Owner / Admin</option>
                    {eligibleShopStaff.length > 0 && (
                      <optgroup label="Shop Staff (Main Shop Cash Drawer — No Hand Cash)">
                        {eligibleShopStaff.map((u) => (
                          <option key={`staff:${u.id}`} value={`staff:${u.id}`}>
                            {u.name} • {u.customRoleName || u.role} (Main Cash Drawer)
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {shopFieldAgents.length > 0 && (
                      <optgroup label="Field Sales Agents (Hand Cash Ledger)">
                        {shopFieldAgents.map((sm) => {
                          const stats = storage.getSalesmanStats(sm.id);
                          return (
                            <option key={sm.id} value={sm.id}>
                              {sm.name} (Hand Cash: {formatBHD(stats.currentHandCash)}) {sm.phone ? `• ${sm.phone}` : ''} {!sm.active ? '• Inactive' : ''}
                            </option>
                          );
                        })}
                      </optgroup>
                    )}
                  </select>
                  <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2.5 text-slate-400">
                    <ChevronDown className="w-4 h-4" />
                  </div>
                </div>
                {selectedSalesmanId && selectedSalesmanId !== '__not_assigned__' && (
                  <div
                    className={`mt-1.5 px-2.5 py-1.5 rounded-lg border flex items-center justify-between text-[11px] ${
                      selectedSalesmanId.startsWith('staff:')
                        ? 'bg-emerald-50 border-emerald-200'
                        : 'bg-indigo-50 border-indigo-200'
                    }`}
                  >
                    <span
                      className={`font-semibold flex items-center gap-1 ${
                        selectedSalesmanId.startsWith('staff:') ? 'text-emerald-900' : 'text-indigo-800'
                      }`}
                    >
                      <UserCheck
                        className={`w-3.5 h-3.5 ${
                          selectedSalesmanId.startsWith('staff:') ? 'text-emerald-600' : 'text-indigo-600'
                        }`}
                      />
                      {selectedSalesmanId === '__owner_admin__'
                        ? 'Owner / Admin'
                        : selectedSalesmanId.startsWith('staff:')
                        ? eligibleShopStaff.find((u) => `staff:${u.id}` === selectedSalesmanId)?.name || 'Staff'
                        : (shopFieldAgents.find((s) => s.id === selectedSalesmanId) ||
                            state.salesmen?.find((s) => s.id === selectedSalesmanId))?.name}
                    </span>
                    {selectedSalesmanId.startsWith('staff:') ? (
                      <span className="font-bold text-emerald-900 bg-emerald-100 px-2 py-0.5 rounded">
                        Main Shop Cash Drawer
                      </span>
                    ) : selectedSalesmanId !== '__owner_admin__' ? (
                      <span className="font-mono font-bold text-indigo-950 bg-indigo-100/70 px-2 py-0.5 rounded">
                        Hand Cash: {formatBHD(storage.getSalesmanStats(selectedSalesmanId).currentHandCash)}
                      </span>
                    ) : null}
                  </div>
                )}
              </div>
            </div>

            {/* 2. Payment Method Selector */}
            <div className="p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900 block">
                  Payment Method
                </span>
                {selectedCustomer && (selectedCustomer.advanceBalance || 0) > 0 && (
                  <span className="text-[10px] font-mono font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                    Advance: {formatBHD(selectedCustomer.advanceBalance || 0)}
                  </span>
                )}
              </div>

              {/* "Use Advance Balance" Card - ONLY shown if customer has positive advance balance */}
              {selectedCustomer && (selectedCustomer.advanceBalance || 0) > 0 && (
                <div
                  className={`p-2.5 rounded-xl border transition-all ${
                    useAdvance
                      ? 'bg-emerald-50/90 border-emerald-400 shadow-xs'
                      : 'bg-emerald-50/30 hover:bg-emerald-50/60 border-emerald-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className={`p-1.5 rounded-lg shrink-0 ${useAdvance ? 'bg-emerald-600 text-white' : 'bg-emerald-100 text-emerald-800'}`}>
                        <Banknote className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                          <span>Use Advance Balance</span>
                          <span className="text-[10px] font-mono font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.2 rounded">
                            Avail: {formatBHD(selectedCustomer.advanceBalance || 0)}
                          </span>
                        </div>
                        <div className="text-[10.5px] text-slate-500 truncate">
                          {useAdvance ? 'Applied to this invoice upon explicit confirmation' : 'Click "Apply Advance" to use deposited funds'}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (useAdvance) {
                          setUseAdvance(false);
                          setAdvanceConfirmed(false);
                          setAdvanceAmountToUse('');
                        } else {
                          setUseAdvance(true);
                          setAdvanceConfirmed(true);
                          setAdvanceAmountToUse(Math.min(selectedCustomer.advanceBalance || 0, grandTotal).toFixed(3));
                          setIsPartialPayment(false);
                        }
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer shrink-0 ${
                        useAdvance
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'bg-white text-emerald-800 border border-emerald-300 hover:bg-emerald-50'
                      }`}
                    >
                      {useAdvance ? '✓ Using Advance' : 'Apply Advance'}
                    </button>
                  </div>

                  {useAdvance && (
                    <div className="mt-2.5 pt-2.5 border-t border-emerald-200/80 space-y-2 text-xs animate-in fade-in">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10.5px] font-bold text-slate-700 mb-0.5">
                            Advance Amount to Deduct:
                          </label>
                          <div className="relative flex items-center">
                            <span className="absolute left-2.5 text-xs font-mono font-bold text-slate-500">BD</span>
                            <input
                              type="number"
                              min="0.001"
                              max={Math.min(selectedCustomer.advanceBalance || 0, grandTotal)}
                              step="0.001"
                              value={advanceAmountToUse}
                              onChange={(e) => setAdvanceAmountToUse(e.target.value)}
                              className="w-full pl-8 pr-2 py-1 border border-emerald-300 rounded-lg text-xs font-mono font-bold focus:ring-2 focus:ring-emerald-500 bg-white"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[10.5px] font-bold text-slate-700 mb-0.5">
                            Remaining Invoice Amount:
                          </label>
                          <div className="py-1 px-2.5 bg-white border border-slate-200 rounded-lg font-mono font-bold text-slate-900 text-xs flex items-center h-[30px]">
                            {formatBHD(Math.max(0, Number((grandTotal - effectiveAdvanceAmount).toFixed(3))))}
                          </div>
                        </div>
                      </div>

                      {/* Remainder selector if advance does not cover 100% of grand total */}
                      {Number((grandTotal - effectiveAdvanceAmount).toFixed(3)) > 0 && (
                        <div className="p-2 bg-amber-50/80 border border-amber-200 rounded-lg space-y-1">
                          <span className="font-bold text-[10.5px] text-amber-950 block">
                            Remaining {formatBHD(Number((grandTotal - effectiveAdvanceAmount).toFixed(3)))} will be paid via:
                          </span>
                          <div className="grid grid-cols-4 gap-1">
                            {[
                              { id: 'cash' as const, label: 'Cash' },
                              { id: 'card' as const, label: 'Card' },
                              { id: 'benefit_pay' as const, label: 'BenefitPay' },
                              { id: 'customer_credit' as const, label: 'Credit (Due)' },
                            ].map((rem) => (
                              <button
                                key={rem.id}
                                type="button"
                                onClick={() => setAdvanceRemainderMethod(rem.id)}
                                className={`px-1.5 py-1 rounded-md text-[10.5px] font-bold transition-all cursor-pointer ${
                                  advanceRemainderMethod === rem.id
                                    ? 'bg-blue-600 text-white shadow-xs'
                                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {rem.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Explicit confirmation checkbox (Requirement 3) */}
                      <label className="flex items-center gap-2 cursor-pointer pt-0.5 select-none">
                        <input
                          type="checkbox"
                          checked={advanceConfirmed}
                          onChange={(e) => setAdvanceConfirmed(e.target.checked)}
                          className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                        />
                        <span className="text-[11px] font-bold text-emerald-950">
                          Confirm deducting {formatBHD(effectiveAdvanceAmount)} from {selectedCustomer.name}'s deposit balance
                        </span>
                      </label>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: 'cash' as PaymentMethod, label: 'Cash', icon: Banknote },
                  { id: 'benefit_pay' as PaymentMethod, label: 'BenefitPay', icon: QrCode },
                  { id: 'card' as PaymentMethod, label: 'Card / POS', icon: CreditCard },
                  { id: 'customer_credit' as PaymentMethod, label: 'Credit (Due)', icon: Users },
                  { id: 'partial' as const, label: 'Partial Payment', icon: DollarSign },
                  { id: 'split' as PaymentMethod, label: 'Split Pay', icon: Split },
                ].map((m) => {
                  const Icon = m.icon;
                  const isSelected = m.id === 'partial' ? isPartialPayment : (!isPartialPayment && paymentMethod === m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        if (m.id === 'partial') {
                          setIsPartialPayment(true);
                          setPaymentMethod(partialReceivedMethod);
                        } else {
                          setIsPartialPayment(false);
                          setPaymentMethod(m.id);
                          setPaidAmountInput('');
                          if (m.id === 'cash' || m.id === 'benefit_pay' || m.id === 'card') {
                            setPartialReceivedMethod(m.id);
                          }
                        }
                      }}
                      className={`p-2 rounded-xl text-xs font-bold flex flex-col items-center justify-center gap-1 border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span className="text-[11px]">{m.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Partial Payment Option Panel */}
              {isPartialPayment && (
                <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-xl space-y-2.5 text-xs animate-in fade-in">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-amber-950">Partial Payment Received Via:</span>
                    <div className="inline-flex rounded-lg border border-amber-300 bg-white p-0.5 text-[11px]">
                      {[
                        { id: 'cash' as const, label: 'Cash' },
                        { id: 'benefit_pay' as const, label: 'BenefitPay' },
                        { id: 'card' as const, label: 'Card' },
                      ].map((ch) => (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => {
                            setPartialReceivedMethod(ch.id);
                            setPaymentMethod(ch.id);
                          }}
                          className={`px-2 py-0.5 rounded-md font-bold transition-colors cursor-pointer ${
                            partialReceivedMethod === ch.id
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {ch.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-bold text-slate-800">
                        Amount Actually Received:
                      </label>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setPaidAmountInput((grandTotal / 2).toFixed(3))}
                          className="px-1.5 py-0.5 bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 rounded text-[10px] font-bold cursor-pointer"
                        >
                          50%
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaidAmountInput('')}
                          className="px-1.5 py-0.5 bg-white hover:bg-slate-100 text-slate-600 border border-slate-300 rounded text-[10px] font-semibold cursor-pointer"
                        >
                          Clear
                        </button>
                      </div>
                    </div>
                    <div className="relative flex items-center">
                      <span className="absolute left-2.5 text-xs font-mono font-bold text-slate-500">BD</span>
                      <input
                        type="number"
                        min="0"
                        max={grandTotal}
                        step="0.001"
                        value={paidAmountInput}
                        onChange={(e) => setPaidAmountInput(e.target.value)}
                        placeholder="Enter amount received (e.g. 10.000)"
                        className="w-full pl-9 pr-3 py-1.5 bg-white border border-amber-300 rounded-lg text-xs font-mono font-extrabold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                  </div>

                  <div className="pt-1.5 border-t border-amber-200/80 flex items-center justify-between">
                    <span className="font-bold text-amber-950">Remaining Balance (Due):</span>
                    <span className="font-mono font-extrabold text-rose-700 text-sm">
                      {formatBHD(calculatedDueAmount)}
                    </span>
                  </div>
                </div>
              )}

              {/* BenefitPay Reference Input */}
              {paymentMethod === 'benefit_pay' && (
                <div className="p-2.5 bg-rose-50/70 border border-rose-200 rounded-xl space-y-1 animate-in fade-in">
                  <span className="text-[11px] font-bold text-rose-900 block">
                    BenefitPay Reference / Approval # (Optional)
                  </span>
                  <input
                    type="text"
                    value={benefitRef}
                    onChange={(e) => setBenefitRef(e.target.value)}
                    placeholder="e.g. BEN-984214"
                    className="w-full px-2.5 py-1.5 bg-white border border-rose-300 rounded-lg text-xs font-mono"
                  />
                </div>
              )}

              {/* Card Auth Code & POS Fee Calculation Panel */}
              {paymentMethod === 'card' && (
                <div className="p-3 bg-indigo-50/70 border border-indigo-200 rounded-xl space-y-2.5 animate-in fade-in">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 font-bold text-indigo-950 text-xs">
                      <CreditCard className="w-4 h-4 text-indigo-600" />
                      <span>Card / POS Surcharge</span>
                    </div>
                    {isCardFeeEnabled ? (
                      <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-indigo-600 text-white font-mono">
                        {cardFeePercentage}% Rate Active
                      </span>
                    ) : (
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-200 text-slate-600">
                        Fee Disabled (0%)
                      </span>
                    )}
                  </div>

                  {isCardFeeEnabled ? (
                    <div className="p-2.5 bg-white border border-indigo-100 rounded-lg space-y-1.5 text-xs shadow-2xs">
                      <div className="flex items-center justify-between text-slate-600">
                        <span>Card POS Fee Rate:</span>
                        <span className="font-mono font-bold text-indigo-900">{cardFeePercentage}%</span>
                      </div>
                      <div className="flex items-center justify-between text-slate-600">
                        <span>Gross Sale Amount:</span>
                        <span className="font-mono font-semibold text-slate-900">{formatBHD(grandTotal)}</span>
                      </div>
                      <div className="flex items-center justify-between text-slate-600">
                        <span>Card POS Fee:</span>
                        <span className="font-mono font-bold text-rose-600">-{formatBHD(cardFeeAmount)}</span>
                      </div>
                      <div className="pt-1.5 border-t border-slate-200 flex items-center justify-between font-bold">
                        <span className="text-indigo-950 font-extrabold">Net Sales Amount:</span>
                        <span className="font-mono font-black text-indigo-700 text-xs">{formatBHD(netSalesAmount)}</span>
                      </div>
                      <p className="text-[10px] text-slate-400 pt-0.5 leading-tight">
                        Customer pays {formatBHD(grandTotal)}. Card POS fee {formatBHD(cardFeeAmount)} is deducted once from net sales and recognized profit.
                      </p>
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-500 leading-tight">
                      Card POS fee is deactivated in Settings. Customer pays gross amount {formatBHD(grandTotal)} with zero fee deducted.
                    </p>
                  )}

                  <div className="space-y-1 pt-0.5">
                    <span className="text-[11px] font-bold text-indigo-900 block">
                      Card Terminal Auth / Trace # (Optional)
                    </span>
                    <input
                      type="text"
                      value={cardAuthRef}
                      onChange={(e) => setCardAuthRef(e.target.value)}
                      placeholder="e.g. AUTH-654321"
                      className="w-full px-2.5 py-1.5 bg-white border border-indigo-300 rounded-lg text-xs font-mono"
                    />
                  </div>

                  {/* Settlement / Accounting Date Selector (Applied ONLY when Card is selected) */}
                  <div className="pt-2 border-t border-indigo-200/80 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-bold text-indigo-950 flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                        <span>Settlement / Accounting Date:</span>
                      </label>
                      <span className="text-[10px] font-mono text-indigo-800 bg-indigo-100 px-1.5 py-0.2 rounded font-semibold">
                        Bank Payout Date
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="date"
                        value={settlementDate}
                        onChange={(e) => {
                          userModifiedSettlementDateRef.current = true;
                          setSettlementDate(e.target.value);
                        }}
                        className="flex-1 px-2.5 py-1.5 bg-white border border-indigo-300 rounded-lg text-xs font-mono font-bold text-indigo-950 focus:outline-hidden focus:ring-1 focus:ring-indigo-500 shadow-2xs"
                      />
                    </div>

                    {/* Quick Settlement Delay Presets */}
                    <div className="flex flex-wrap gap-1 text-[10px]">
                      <button
                        type="button"
                        onClick={() => {
                          userModifiedSettlementDateRef.current = true;
                          setSettlementDate(saleDate);
                        }}
                        className={`px-2 py-0.5 rounded font-mono font-semibold border transition-colors cursor-pointer ${
                          settlementDate === saleDate
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                            : 'bg-white text-slate-700 border-indigo-200 hover:bg-indigo-50'
                        }`}
                        title="Same calendar day as actual sale transaction"
                      >
                        Same Day (T+0)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          userModifiedSettlementDateRef.current = true;
                          setSettlementDate(addDaysToDate(saleDate, 1));
                        }}
                        className={`px-2 py-0.5 rounded font-mono font-semibold border transition-colors cursor-pointer ${
                          settlementDate === addDaysToDate(saleDate, 1)
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                            : 'bg-white text-slate-700 border-indigo-200 hover:bg-indigo-50'
                        }`}
                        title="Next calendar day bank deposit (Standard POS T+1)"
                      >
                        Next Day (T+1)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          userModifiedSettlementDateRef.current = true;
                          setSettlementDate(addDaysToDate(saleDate, 2));
                        }}
                        className={`px-2 py-0.5 rounded font-mono font-semibold border transition-colors cursor-pointer ${
                          settlementDate === addDaysToDate(saleDate, 2)
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                            : 'bg-white text-slate-700 border-indigo-200 hover:bg-indigo-50'
                        }`}
                        title="Weekend delay (Friday/Saturday) settlement"
                      >
                        +2 Days (Weekend)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          userModifiedSettlementDateRef.current = true;
                          setSettlementDate(addDaysToDate(saleDate, 3));
                        }}
                        className={`px-2 py-0.5 rounded font-mono font-semibold border transition-colors cursor-pointer ${
                          settlementDate === addDaysToDate(saleDate, 3)
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                            : 'bg-white text-slate-700 border-indigo-200 hover:bg-indigo-50'
                        }`}
                        title="Bank holiday or long weekend delay settlement"
                      >
                        +3 Days (Holiday)
                      </button>
                    </div>

                    <div className="p-2 rounded-lg bg-indigo-100/60 border border-indigo-200/80 text-[10px] space-y-0.5 text-indigo-950">
                      <div className="flex justify-between">
                        <span>Actual Sale Date:</span>
                        <strong className="font-mono text-slate-800">{saleDate}</strong>
                      </div>
                      <div className="flex justify-between">
                        <span>Expected Bank Settlement:</span>
                        <strong className="font-mono text-indigo-700">{formatBHD(isCardFeeEnabled ? netSalesAmount : grandTotal)} on {settlementDate}</strong>
                      </div>
                      <p className="text-slate-500 pt-0.5 leading-tight">
                        Stock deduction and customer receipt remain on actual sale date ({saleDate}). Recognized net revenue and profit are attributed to {settlementDate} in accounting reports.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Split Payment Options */}
              {paymentMethod === 'split' && (
                <div className="p-2.5 bg-blue-50/70 border border-blue-200 rounded-xl space-y-2 text-xs animate-in fade-in">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800">Split Part 1</span>
                    <select
                      value={splitMethod1}
                      onChange={(e) => setSplitMethod1(e.target.value as any)}
                      className="bg-white border border-slate-300 rounded px-2 py-0.5 text-xs font-semibold"
                    >
                      <option value="cash">Cash</option>
                      <option value="benefit_pay">BenefitPay</option>
                      <option value="card">Card</option>
                    </select>
                  </div>
                  <input
                    type="number"
                    step="0.1"
                    placeholder={`Amount in BD (e.g. ${(grandTotal / 2).toFixed(3)})`}
                    value={splitAmount1}
                    onChange={(e) => setSplitAmount1(e.target.value)}
                    className="w-full px-2.5 py-1 bg-white border border-slate-300 rounded text-xs font-mono"
                  />
                  <div className="flex items-center justify-between pt-1 border-t border-blue-200/60">
                    <span className="font-bold text-slate-800">Part 2: Remainder</span>
                    <span className="font-mono font-bold text-blue-700">{formatBHD(splitPart2)}</span>
                  </div>
                </div>
              )}

              {/* Cash Quick Tender Buttons */}
              {paymentMethod === 'cash' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>Quick Cash Tender:</span>
                    {changeDue > 0 && (
                      <span className="text-emerald-700 font-bold">
                        Change: {formatBHD(changeDue)}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {[5, 10, 20, 50].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setCashTendered(amt.toFixed(3))}
                        className="py-1 px-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded text-[11px] font-mono font-bold border border-slate-200"
                      >
                        BD {amt}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="0.5"
                      placeholder={`Received (e.g. ${grandTotal.toFixed(3)})`}
                      value={cashTendered}
                      onChange={(e) => setCashTendered(e.target.value)}
                      className="flex-1 px-2.5 py-1 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setCashTendered(grandTotal.toFixed(3))}
                      className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-lg text-xs font-bold shrink-0"
                    >
                      Exact
                    </button>
                  </div>
                </div>
              )}

              {/* Bank Account Destination Strip (for Bank / BenefitPay / Card / Split) */}
              {doesCheckoutUseBankChannel() && activeShopBankAccounts.length > 0 && (
                <div className="p-2.5 bg-blue-50/80 border border-blue-200 rounded-xl space-y-1.5 animate-in fade-in">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-blue-950 flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-blue-600" />
                      <span>Destination Bank Account</span>
                    </span>
                    {activeShopBankAccounts.length === 1 ? (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                        Auto-Selected
                      </span>
                    ) : (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                        {activeShopBankAccounts.length} Accounts
                      </span>
                    )}
                  </div>

                  {activeShopBankAccounts.length === 1 ? (
                    <div className="text-[11px] font-semibold text-blue-900 bg-white px-2.5 py-1.5 rounded-lg border border-blue-200 flex items-center justify-between">
                      <span>{activeShopBankAccounts[0].bankName} — {activeShopBankAccounts[0].accountName}</span>
                      <span className="font-mono text-[10px] text-slate-500">{activeShopBankAccounts[0].accountNumber}</span>
                    </div>
                  ) : (
                    <select
                      value={selectedBankAccountId}
                      onChange={(e) => setSelectedBankAccountId(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-blue-300 rounded-lg text-xs font-semibold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">Ask me on checkout (Select Bank Account popup)</option>
                      {activeShopBankAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.bankName} — {acc.accountName} ({acc.accountNumber})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}
            </div>

            {/* 3. Invoice Remarks / Notes */}
            <div className="p-3.5 space-y-1">
              <span className="text-[11px] font-bold text-slate-600 block">
                Invoice Notes / Terms (Optional)
              </span>
              <input
                type="text"
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                placeholder="e.g. 6 Months Warranty, Screen Protector Applied"
                className="w-full px-2.5 py-1 bg-slate-50 border border-slate-300 rounded-lg text-xs"
              />
            </div>

            {/* 4. Financial Calculations Summary (Vyapar-Style Bottom Breakdown) */}
            <div className="p-4 bg-slate-50/70 space-y-2 text-xs mt-auto">
              {totalItemDiscounts > 0 && (
                <div className="flex items-center justify-between text-emerald-700">
                  <span className="font-semibold">Item Discounts Saved (You Saved):</span>
                  <span className="font-mono font-bold">-{formatBHD(totalItemDiscounts)}</span>
                </div>
              )}
              <div className="flex items-center justify-between text-slate-600">
                <span>Subtotal (Excl. VAT):</span>
                <span className="font-mono font-bold text-slate-800">{formatBHD(subtotal)}</span>
              </div>

              {/* Discount Row with Fixed / Percent Toggle */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <span className="text-slate-600">Discount:</span>
                  <div className="inline-flex rounded border border-slate-300 p-0.5 bg-white text-[10px]">
                    <button
                      type="button"
                      onClick={() => setDiscountType('fixed')}
                      className={`px-1 rounded ${discountType === 'fixed' ? 'bg-blue-600 text-white font-bold' : 'text-slate-500'}`}
                    >
                      BD
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiscountType('percent')}
                      className={`px-1 rounded ${discountType === 'percent' ? 'bg-blue-600 text-white font-bold' : 'text-slate-500'}`}
                    >
                      %
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-1">
                  <input
                    type="number"
                    min="0"
                    max={discountType === 'percent' ? 100 : subtotal}
                    step={discountType === 'percent' ? '1' : '0.5'}
                    value={discountAmount || ''}
                    onChange={(e) => {
                      const raw = Math.max(0, parseFloat(e.target.value) || 0);
                      setDiscountAmount(discountType === 'percent' ? Math.min(100, raw) : raw);
                    }}
                    placeholder="0.000"
                    className="w-20 px-2 py-0.5 text-right font-mono font-bold bg-white border border-slate-300 rounded text-xs"
                  />
                  {discountValue > 0 && (
                    <span className="text-rose-600 font-mono font-semibold text-[11px]">
                      (-{formatBHD(discountValue)})
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between text-slate-600">
                <span>{vatEnabled ? `Bahrain VAT (${taxRatePercent}%):` : 'Bahrain VAT (Disabled - 0%):'}</span>
                <span className="font-mono font-bold text-slate-800">{formatBHD(taxAmount)}</span>
              </div>

              {/* Grand Total Highlight */}
              <div className="pt-2 border-t border-slate-300 flex items-baseline justify-between">
                <span className="text-sm font-extrabold text-slate-900 uppercase tracking-tight">
                  Grand Total {isCardPayment && isCardFeeEnabled ? '(Gross)' : ''}
                </span>
                <span className="text-xl font-extrabold text-blue-700 font-mono tracking-tight">
                  {formatBHD(grandTotal)}
                </span>
              </div>

              {/* Card POS Fee Deduction Breakdown (Applied ONLY when Card is selected) */}
              {isCardPayment && isCardFeeEnabled && (
                <div className="p-2.5 bg-indigo-50/85 border border-indigo-200 rounded-xl space-y-1 text-xs animate-in fade-in">
                  <div className="flex items-center justify-between text-indigo-900">
                    <span className="flex items-center gap-1.5 font-semibold">
                      <CreditCard className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Card POS Fee ({cardFeePercentage}%):</span>
                    </span>
                    <span className="font-mono font-bold text-rose-600">
                      -{formatBHD(cardFeeAmount)}
                    </span>
                  </div>
                  <div className="pt-1 border-t border-indigo-200/70 flex items-center justify-between font-bold">
                    <span className="text-indigo-950 font-extrabold">Recognized Net Sales:</span>
                    <span className="font-mono font-black text-indigo-700 text-sm">
                      {formatBHD(netSalesAmount)}
                    </span>
                  </div>
                </div>
              )}

              {/* Paid & Due Amounts */}
              <div className="pt-2 border-t border-slate-200 grid grid-cols-2 gap-2 text-xs">
                <div className="p-2 bg-white rounded-lg border border-slate-200">
                  <span className="text-[10px] text-slate-500 font-bold block mb-0.5">Paid Amount</span>
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-slate-400 font-mono">BD</span>
                    <input
                      type="number"
                      step="0.5"
                      disabled={!isPartialPayment && paymentMethod === 'customer_credit'}
                      value={
                        !isPartialPayment && paymentMethod === 'customer_credit'
                          ? '0.000'
                          : isPartialPayment
                          ? paidAmountInput
                          : paidAmountInput || grandTotal.toFixed(3)
                      }
                      placeholder={isPartialPayment ? '0.000' : grandTotal.toFixed(3)}
                      onChange={(e) => setPaidAmountInput(e.target.value)}
                      className="w-full font-mono font-extrabold text-slate-900 bg-transparent focus:outline-hidden text-xs"
                    />
                  </div>
                </div>

                <div className={`p-2 rounded-lg border ${
                  calculatedDueAmount > 0
                    ? 'bg-rose-50 border-rose-200 text-rose-900'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}>
                  <span className="text-[10px] font-bold block mb-0.5">Balance Due</span>
                  <div className="font-mono font-extrabold text-xs">
                    {formatBHD(calculatedDueAmount)}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ========================================================= */}
        {/* FIXED BOTTOM ACTION BAR (Accounting Software Footers)      */}
        {/* ========================================================= */}
        <div className="px-4 sm:px-6 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 shrink-0 border-t border-slate-800">
          {/* Left Controls */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClearCart}
              disabled={cart.length === 0}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 hover:text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
            >
              Clear Cart
            </button>
            {storage.hasFeatureAccess('action.pos_hold_cart') && (
              <button
                type="button"
                onClick={handleHoldCart}
                disabled={cart.length === 0}
                className="px-3 py-1.5 bg-slate-800 hover:bg-amber-900/40 text-amber-300 hover:text-amber-200 rounded-xl text-xs font-semibold border border-slate-700 transition-colors cursor-pointer"
              >
                Hold Cart
              </button>
            )}
            <div className="hidden sm:block text-xs text-slate-400 border-l border-slate-700 pl-3">
              Total: <strong className="text-white font-mono">{formatBHD(grandTotal)}</strong>
            </div>
          </div>

          {/* Right Primary Action Buttons */}
          <div className="flex items-center gap-2.5">
            {onMinimize && (
              <button
                type="button"
                onClick={handleMinimize}
                className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 border border-slate-700"
                title="Minimize window without clearing selected items"
              >
                <Minus className="w-3.5 h-3.5" />
                <span>Minimize</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 bg-slate-800 hover:bg-rose-600/90 text-slate-300 hover:text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
              title="Close sale window and clear temporary items"
            >
              Close (X)
            </button>

            {/* One-Click Sale & WhatsApp (Saves sale once & triggers 1-click WhatsApp invoice with PDF) */}
            {storage.hasFeatureAccess('whatsapp.send_invoice') && (
              <button
                type="button"
                id="btn-sale-and-whatsapp"
                onClick={() => handleCompleteSale(false, true)}
                disabled={isProcessing || cart.length === 0}
                className="px-3.5 py-2 bg-teal-600 hover:bg-teal-500 active:bg-teal-700 disabled:opacity-50 text-white rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
                title={
                  selectedCustomer?.phone
                    ? `Complete sale & send invoice on WhatsApp to ${selectedCustomer.phone}`
                    : 'Complete sale & send invoice on WhatsApp'
                }
              >
                <MessageCircle className="w-4 h-4 fill-current text-white" />
                <span>Sale &amp; WhatsApp</span>
              </button>
            )}

            {/* Sale & Print (80mm Thermal Receipt using saved Thermal Printer) */}
            <button
              type="button"
              id="btn-sale-and-print"
              onClick={() => handleCompleteSale(true, false)}
              disabled={isProcessing || cart.length === 0}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
              title={`Complete sale & print 80mm thermal receipt on ${state.settings.thermalPrinterName || 'saved Thermal Printer'}`}
            >
              <Printer className="w-4 h-4 text-white" />
              <span>Sale &amp; Print (80mm)</span>
            </button>

            {/* Save / Complete Sale */}
            <button
              type="button"
              onClick={() => handleCompleteSale(false, false)}
              disabled={isProcessing || cart.length === 0}
              className="px-6 py-2 bg-blue-600 hover:bg-blue-500 active:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-extrabold flex items-center gap-2 transition-all cursor-pointer shadow-md hover:shadow-blue-500/20"
            >
              <Check className="w-4 h-4 stroke-[3]" />
              <span>{isProcessing ? 'Processing...' : 'Complete Sale'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Secondary Sub-Modals (Stacked cleanly at z-[70]) */}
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

      {/* Full Customer Modal: + New (F3) */}
      <POSNewCustomerModal
        isOpen={fullCustomerModalOpen}
        onClose={() => setFullCustomerModalOpen(false)}
        onCustomerCreated={(cust) => {
          setSelectedCustomer(cust);
          setFullCustomerModalOpen(false);
          notify('success', `Selected customer: ${cust.name}`);
        }}
      />

      {/* Quick Customer Modal: Name & Phone only */}
      <POSQuickCustomerModal
        isOpen={quickCustomerModalOpen}
        onClose={() => setQuickCustomerModalOpen(false)}
        onCustomerCreated={(cust) => {
          setSelectedCustomer(cust);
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

      {/* Requirement 7: New Item / Add Item Modal accessible from Sale */}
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

      {/* Bank Account Selection Popup (Multiple Bank Accounts during POS Checkout) */}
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
                  Choose which bank account receives this {formatBHD(calculatedPaidAmount)} payment
                </p>
              </div>
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {activeShopBankAccounts.map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  onClick={async () => {
                    const action = pendingCheckoutAction || { andPrint: false, andWhatsApp: false };
                    setSelectedBankAccountId(acc.id);
                    setBankPickerModalOpen(false);
                    setPendingCheckoutAction(null);
                    await executeSaleCompletion(action.andPrint, action.andWhatsApp, acc);
                  }}
                  className="w-full p-3.5 rounded-xl border border-slate-200 hover:border-blue-500 hover:bg-blue-50/70 text-left transition flex items-center justify-between gap-3 group cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-slate-900 group-hover:text-blue-900">
                        {acc.bankName}
                      </span>
                      {acc.isDefault && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">
                          Default
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-medium text-slate-600 mt-0.5">{acc.accountName}</div>
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                      A/C: {acc.accountNumber}{acc.iban ? ` • IBAN: ${acc.iban}` : ''}
                    </div>
                  </div>
                  <div className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold shrink-0 group-hover:bg-blue-700">
                    Select &rarr;
                  </div>
                </button>
              ))}
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setBankPickerModalOpen(false);
                  setPendingCheckoutAction(null);
                }}
                className="px-4 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                Cancel
              </button>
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
