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
import { POSImeiModal } from './POSImeiModal';
import { POSNewCustomerModal } from './POSNewCustomerModal';
import { POSQuickCustomerModal } from './POSQuickCustomerModal';
import { POSHoldModal } from './POSHoldModal';
import { POSReturnsModal } from './POSReturnsModal';
import { ProductModal } from '../../Inventory/components/ProductModal';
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

  const [settlementDate, setSettlementDate] = useState<string>(initialDateTime.date);
  const userModifiedSettlementDateRef = useRef(false);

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
        if (!userModifiedSettlementDateRef.current) {
          setSettlementDate(current.date);
        }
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

  const addDaysToDate = (baseDateStr: string, days: number): string => {
    try {
      const parts = baseDateStr.split('-');
      if (parts.length === 3) {
        const d = new Date(
          parseInt(parts[0], 10),
          parseInt(parts[1], 10) - 1,
          parseInt(parts[2], 10)
        );
        d.setDate(d.getDate() + days);
        const yr = d.getFullYear();
        const mo = String(d.getMonth() + 1).padStart(2, '0');
        const da = String(d.getDate()).padStart(2, '0');
        return `${yr}-${mo}-${da}`;
      }
    } catch {
      // ignore
    }
    return baseDateStr;
  };

  // Core Billing State (preserved across Minimize / Restore)
  const [cart, setCart] = useState<SaleItem[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [customerPhoneInput, setCustomerPhoneInput] = useState<string>('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerDropdownOpen, setCustomerDropdownOpen] = useState(false);

  const [selectedSalesmanId, setSelectedSalesmanId] = useState<string>('');

  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [discountType, setDiscountType] = useState<'fixed' | 'percent'>('fixed');
  const [additionalChargesInput, setAdditionalChargesInput] = useState<string>('');
  const [additionalChargesLabel, setAdditionalChargesLabel] = useState<string>('');

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [isPartialPayment, setIsPartialPayment] = useState<boolean>(false);
  const [partialReceivedMethod, setPartialReceivedMethod] = useState<'cash' | 'benefit_pay' | 'card'>('cash');
  const [paidAmountInput, setPaidAmountInput] = useState<string>('');
  const [cashTendered, setCashTendered] = useState<string>('');
  const [orderNotes, setOrderNotes] = useState('');
  const [benefitRef, setBenefitRef] = useState('');
  const [cardAuthRef, setCardAuthRef] = useState('');

  // Customer Advance Balance state
  const [useAdvance, setUseAdvance] = useState<boolean>(false);
  const [advanceAmountToUse, setAdvanceAmountToUse] = useState<string>('');
  const [advanceRemainderMethod, setAdvanceRemainderMethod] = useState<
    'cash' | 'benefit_pay' | 'card' | 'customer_credit'
  >('cash');
  const [advanceConfirmed, setAdvanceConfirmed] = useState<boolean>(false);

  // Split payment state
  const [splitMethod1, setSplitMethod1] = useState<'cash' | 'benefit_pay' | 'card'>('cash');
  const [splitMethod2, setSplitMethod2] = useState<'benefit_pay' | 'card' | 'cash'>('benefit_pay');
  const [splitAmount1, setSplitAmount1] = useState<string>('');

  // Multi-Bank Account selection
  const [selectedBankAccountId, setSelectedBankAccountId] = useState<string>('');
  const [bankPickerModalOpen, setBankPickerModalOpen] = useState<boolean>(false);
  const [pendingCheckoutAction, setPendingCheckoutAction] = useState<{
    mode: 'save_new' | 'print' | 'whatsapp';
  } | null>(null);

  // Item search & sub-modals
  const [itemSearchQuery, setItemSearchQuery] = useState('');
  const [selectedCategoryTab, setSelectedCategoryTab] = useState<string>('all');
  const [showCatalogDrawer, setShowCatalogDrawer] = useState(false);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);

  const [isProcessing, setIsProcessing] = useState(false);
  const isProcessingRef = useRef(false);
  const [notification, setNotification] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [lastSavedSale, setLastSavedSale] = useState<Sale | null>(null);
  const notificationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  const resetQuickSaleSession = (keepNotification: boolean = false) => {
    setCart([]);
    setSelectedCustomer(null);
    setCustomerPhoneInput('');
    setCustomerSearch('');
    setCustomerDropdownOpen(false);
    setSelectedSalesmanId('');
    setDiscountAmount(0);
    setDiscountType('fixed');
    setAdditionalChargesInput('');
    setAdditionalChargesLabel('');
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
    if (!keepNotification) {
      setNotification(null);
    }
    userModifiedDateTimeRef.current = false;
    setSaleDate(now.date);
    setSaleTime(now.time);
  };

  const handleMinimize = () => {
    if (onMinimize) onMinimize();
  };

  const handleClose = () => {
    setLastSavedSale(null);
    resetQuickSaleSession(false);
    onClose();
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

    const displayName =
      product.brand && !product.name.toLowerCase().startsWith(product.brand.toLowerCase())
        ? `${product.brand} ${product.name}`
        : product.name;

    setCart((prev) => {
      if (resolvedImei) {
        const phoneObj = (state.product_imei || []).find(
          (ph) =>
            ph.imei1.trim().toLowerCase() === resolvedImei!.trim().toLowerCase() ||
            (ph.imei2 && ph.imei2.trim().toLowerCase() === resolvedImei!.trim().toLowerCase())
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
          imeiNumbers: [phoneObj?.imei1 || resolvedImei],
          warranty: phoneObj?.warranty || phoneObj?.warrantyPeriod || product.warranty,
          stockType: 'shop_owned',
        };
        return [...prev, newItem];
      }

      const existingIdx = prev.findIndex(
        (it) =>
          it.productId === product.id &&
          !it.imeiNumbers &&
          it.stockType !== 'consignment'
      );
      if (existingIdx >= 0) {
        const updated = [...prev];
        const current = updated[existingIdx];
        const newQty = current.quantity + 1;
        const fifo = storage.previewFifoCost(product.id, newQty);
        const nextPricing = recalculateSaleItemWithDiscount(current, newQty, current.unitPrice);
        updated[existingIdx] = {
          ...current,
          quantity: newQty,
          unitCost: fifo.allocations.length > 0 ? fifo.averageUnitCost : current.unitCost,
          totalCost: fifo.allocations.length > 0 ? fifo.totalCost : undefined,
          ...nextPricing,
        };
        return updated;
      }

      const initialFifo = storage.previewFifoCost(product.id, 1);
      const pricing = resolveCatalogSellingPricing(product.sellingPrice);
      const newItem: SaleItem = {
        productId: product.id,
        productName: product.name,
        sku: product.sku || product.code,
        category: product.category,
        quantity: 1,
        unitPrice: pricing.unitPrice,
        unitCost:
          initialFifo.allocations.length > 0 ? initialFifo.averageUnitCost : product.costPrice || 0,
        totalCost: initialFifo.allocations.length > 0 ? initialFifo.totalCost : undefined,
        subtotal: pricing.unitPrice,
        discount: 0,
        total: pricing.unitPrice,
        vatApplicable: pricing.vatApplicable,
        taxRate: pricing.taxRate,
        sellingVatMode: pricing.sellingVatMode,
        warranty: product.warranty?.trim() || undefined,
        stockType: 'shop_owned',
      };
      return [...prev, newItem];
    });

    setItemSearchQuery('');
    setIsSearchFocused(false);
    notify(
      'success',
      resolvedImei
        ? `Added ${displayName} (IMEI: ${resolvedImei})`
        : `Added ${product.name} to Quick Sale`
    );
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
    const rawUnitPrice = phoneObj?.sellingPrice || activeProductForImei.sellingPrice;
    const pricing = resolveCatalogSellingPricing(rawUnitPrice);
    const unitCost =
      (phoneObj?.purchasePrice ?? phoneObj?.purchaseCost) ||
      activeProductForImei.costPrice ||
      0;
    const displayName =
      activeProductForImei.brand &&
      !activeProductForImei.name.toLowerCase().startsWith(activeProductForImei.brand.toLowerCase())
        ? `${activeProductForImei.brand} ${activeProductForImei.name}`
        : activeProductForImei.name;

    const newItem: SaleItem = {
      productId: activeProductForImei.id,
      productName: displayName,
      category: activeProductForImei.category,
      quantity: 1,
      unitPrice: pricing.unitPrice,
      unitCost,
      subtotal: pricing.unitPrice,
      discount: 0,
      total: pricing.unitPrice,
      vatApplicable: pricing.vatApplicable,
      taxRate: pricing.taxRate,
      sellingVatMode: pricing.sellingVatMode,
      imeiNumbers: [imei],
      warranty:
        phoneObj?.warranty || phoneObj?.warrantyPeriod || activeProductForImei.warranty,
      stockType: 'shop_owned',
    };

    setCart((prev) => [...prev, newItem]);
    setActiveProductForImei(null);
    setItemSearchQuery('');
    setIsSearchFocused(false);
    notify('success', `Added device with IMEI ${imei}`);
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

    setCart((prev) => {
      const updated = [...prev];
      const item = updated[index];
      if (!item) return prev;

      if (item.stockType === 'consignment' && item.consignmentStockId) {
        const consStock = (state.consignment_stocks || []).find(
          (cs) => cs.id === item.consignmentStockId
        );
        if (consStock && consStock.remainingQuantity < newQty) {
          notify(
            'error',
            `Only ${consStock.remainingQuantity} consignment units available from ${consStock.supplierName}!`
          );
          return prev;
        }
      } else {
        const prod = state.products.find((p) => p.id === item.productId);
        if (prod && prod.stock < newQty) {
          notify('error', `Only ${prod.stock} units available in Shop-Owned stock!`);
          return prev;
        }
      }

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
        const nextPricing = recalculateSaleItemWithDiscount(item, item.quantity, pricing.unitPrice);
        updated[index] = {
          ...item,
          stockType: 'shop_owned',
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
    setCart(held.items);
    if (held.customerId) {
      const foundCust = state.customers.find((c) => c.id === held.customerId);
      if (foundCust) {
        selectCustomerAndSyncPhone(foundCust);
      } else {
        selectCustomerAndSyncPhone(null);
      }
    } else {
      selectCustomerAndSyncPhone(null);
    }
    if (held.assignmentMode === 'staff' && held.assignedStaffId) {
      setSelectedSalesmanId(`staff:${held.assignedStaffId}`);
    } else {
      setSelectedSalesmanId(held.salesmanId || '');
    }
    setDiscountAmount(held.discountAmount || 0);
    setDiscountType(held.discountType || 'fixed');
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

      // Reset bill immediately for next customer while keeping Quick Sale open
      resetQuickSaleSession(true);
      setLastSavedSale(completed);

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
        notify('success', `Saved Invoice ${completed.invoiceNumber} — Opening Print Bill.`);
        onSaleCompleted(completed, true, false, true);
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
      onSaleCompleted(lastSavedSale, true, false, true);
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
        bankPickerModalOpen;

      if (e.key === 'Escape') {
        if (subModalOpen) {
          setFullCustomerModalOpen(false);
          setQuickCustomerModalOpen(false);
          setImeiModalOpen(false);
          setHoldModalOpen(false);
          setReturnsModalOpen(false);
          setNewItemModalOpen(false);
          setBankPickerModalOpen(false);
          setPendingCheckoutAction(null);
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

      if (e.key === 'F1') {
        e.preventDefault();
        e.stopPropagation();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (e.key === 'F2') {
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
        return;
      }

      if (e.key === 'F3') {
        e.preventDefault();
        e.stopPropagation();
        setFullCustomerModalOpen(true);
        return;
      }

      if (e.key === 'F4') {
        if (!subModalOpen && cart.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          const targetIdx = Math.min(Math.max(0, selectedCartIndex), cart.length - 1);
          const targetItem = cart[targetIdx];
          handleRemoveItem(targetIdx);
          if (targetItem) {
            notify('success', `Removed "${targetItem.productName}" from bill`);
          }
        }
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

        if (keyLower === 'n' || code === 'KeyN') {
          if (!subModalOpen) {
            e.preventDefault();
            e.stopPropagation();
            void handleSaveAndNew();
          }
          return;
        }

        if (keyLower === 'p' || code === 'KeyP') {
          if (!subModalOpen) {
            e.preventDefault();
            e.stopPropagation();
            void handleSaveAndPrint();
          }
          return;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [
    isOpen,
    isMinimized,
    imeiModalOpen,
    fullCustomerModalOpen,
    quickCustomerModalOpen,
    holdModalOpen,
    returnsModalOpen,
    newItemModalOpen,
    bankPickerModalOpen,
    customerDropdownOpen,
    isSearchFocused,
    cart,
    selectedCartIndex,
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
          className={`fixed ${bottomPositionClass} left-4 z-50 bg-slate-900 hover:bg-slate-800 text-white px-3.5 py-2.5 rounded-2xl shadow-2xl border border-emerald-500/60 flex items-center gap-3.5 cursor-pointer transition-all animate-in fade-in slide-in-from-bottom-4 max-w-[calc(100vw-2rem)] sm:max-w-md group`}
          title="Click to restore minimized Quick Sale window"
        >
          <div className="w-8 h-8 rounded-xl bg-emerald-600/25 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0 group-hover:bg-emerald-600 group-hover:text-white transition-colors">
            <Zap className="w-4 h-4" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="text-xs font-extrabold flex items-center gap-2 flex-wrap">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
              <span className="truncate">New Quick Sale</span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-600/30 text-emerald-200 border border-emerald-500/40 font-mono text-[10px] shrink-0">
                {cart.length} {cart.length === 1 ? 'item' : 'items'} ({minTotalQty} pcs) •{' '}
                {formatBHD(grandTotal)}
              </span>
            </div>
            <div className="text-[10px] text-slate-400 truncate mt-0.5">
              {selectedCustomer ? selectedCustomer.name : 'Walk-in Customer'}
              {customerPhoneInput ? ` • ${customerPhoneInput}` : ''} • Click bar to restore
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="px-2.5 py-1 bg-emerald-600 group-hover:bg-emerald-500 text-white rounded-xl text-[11px] font-bold flex items-center gap-1 transition-colors shadow-xs">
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
              className="p-1.5 text-slate-400 hover:text-white hover:bg-rose-600 rounded-xl transition-colors cursor-pointer"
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

  return (
    <div
      id="quick-sale-modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center p-1 sm:p-2 md:p-3 bg-slate-950/75 backdrop-blur-xs animate-in fade-in"
    >
      <div
        id="vyapar-quick-sale-window"
        className="bg-white rounded-2xl shadow-2xl border border-slate-300 flex flex-col w-[98vw] max-w-[1540px] h-[95vh] max-h-[980px] overflow-hidden"
      >
        {/* TOP WINDOW HEADER */}
        <div className="px-4 sm:px-5 py-2.5 bg-slate-900 text-white flex items-center justify-between shrink-0 border-b border-slate-800 gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/35 flex items-center justify-center shrink-0">
              <Zap className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-extrabold text-white tracking-tight">
                  New Quick Sale
                </h2>
                {lastSavedSale && cart.length === 0 && (
                  <span className="text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-700">
                    Last Saved: {lastSavedSale.invoiceNumber}
                  </span>
                )}
                {currentShopRecord?.name && (
                  <span className="hidden sm:inline-flex text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700 items-center gap-1">
                    {currentShopRecord.name}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block truncate">
                Express Billing Window • Ctrl+N Save &amp; New • Ctrl+P Save &amp; Print • F1 Search • F2 Qty • Ctrl+D Quick Customer
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden md:flex items-center gap-1.5 bg-slate-800 px-2.5 py-1 rounded-lg border border-slate-700 text-xs">
              <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                type="date"
                value={saleDate}
                onChange={(e) => handleDateChange(e.target.value)}
                className="bg-transparent text-white font-mono text-xs focus:outline-hidden cursor-pointer"
                title="Invoice Date"
              />
            </div>
            <div className="hidden md:flex items-center gap-1.5 bg-slate-800 px-2.5 py-1 rounded-lg border border-slate-700 text-xs">
              <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                type="time"
                value={saleTime}
                onChange={(e) => handleTimeChange(e.target.value)}
                className="bg-transparent text-white font-mono text-xs focus:outline-hidden cursor-pointer"
                title="Invoice Time"
              />
              <span className="text-[10px] font-mono font-bold text-emerald-400 bg-slate-900/90 px-1.5 py-0.5 rounded border border-slate-700 whitespace-nowrap">
                {formatTime12h(saleTime)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setHoldModalOpen(true)}
              className="relative px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 border border-slate-700 transition-colors cursor-pointer"
              title="View held transactions"
            >
              <Clock3 className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Held</span>
              {heldCartsCount > 0 && (
                <span className="px-1.5 py-0.2 bg-amber-500 text-slate-950 rounded-full font-bold text-[10px]">
                  {heldCartsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setReturnsModalOpen(true)}
              className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 border border-slate-700 transition-colors cursor-pointer"
              title="Issue return or refund"
            >
              <RotateCcw className="w-3.5 h-3.5 text-blue-400" />
              <span className="hidden sm:inline">Returns</span>
            </button>

            {onMinimize && (
              <button
                type="button"
                id="btn-minimize-quick-sale"
                onClick={handleMinimize}
                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white rounded-lg text-xs font-semibold flex items-center gap-1 border border-slate-700 transition-colors cursor-pointer"
                title="Minimize Quick Sale without losing entered bill data"
              >
                <Minus className="w-4 h-4" />
                <span>Minimize</span>
              </button>
            )}

            <button
              type="button"
              id="btn-close-quick-sale-x"
              onClick={handleClose}
              className="p-1 text-slate-400 hover:text-white hover:bg-rose-600 rounded-lg transition-colors ml-0.5 cursor-pointer"
              title="Close Quick Sale window (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* STATUS / NOTIFICATION BANNER */}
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

        {/* MOBILE DATE/TIME BAR */}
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
          </div>
        </div>

        {/* MAIN SPLIT BODY: LEFT BILLING TABLE + RIGHT CUSTOMER/PAYMENT PANEL */}
        <div className="flex-1 flex flex-col lg:flex-row overflow-hidden min-h-0 bg-slate-50">
          {/* LEFT: ITEM SEARCH & VYAPAR BILLING GRID */}
          <div className="flex-1 flex flex-col min-w-0 overflow-hidden border-b lg:border-b-0 lg:border-r border-slate-200">
            {/* Search & Action Toolbar */}
            <div className="p-3 bg-white border-b border-slate-200 shrink-0">
              <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
                <div className="relative flex-1">
                  <div className="absolute left-3 top-1/2 -translate-y-1/2 flex items-center gap-1 text-slate-400">
                    <Search className="w-4 h-4 text-emerald-600" />
                    <Barcode className="w-4 h-4 text-slate-400" />
                  </div>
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
                    placeholder="Scan barcode, IMEI or type item name / SKU (F1)..."
                    className="w-full pl-16 pr-8 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs sm:text-sm font-medium focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-all shadow-2xs"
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
                              className="p-2.5 hover:bg-emerald-50/40 transition-colors space-y-1.5"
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
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0 text-xs">
                                    {product.category === 'phones'
                                      ? '📱'
                                      : product.category === 'spare_parts'
                                      ? '🔧'
                                      : '🎧'}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="font-bold text-xs text-slate-900 truncate">
                                      {displayTitle}
                                    </div>
                                    <div className="text-[10px] text-slate-500 flex flex-wrap items-center gap-2">
                                      <span>SKU: {product.code || product.sku || 'N/A'}</span>
                                      <span>•</span>
                                      <span
                                        className={
                                          product.stock > 0
                                            ? 'text-emerald-600 font-semibold'
                                            : 'text-rose-600 font-semibold'
                                        }
                                      >
                                        Stock: {product.stock} pcs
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
                                  <div className="font-mono font-extrabold text-xs text-emerald-700">
                                    {formatBHD(searchedImeiUnit?.sellingPrice || product.sellingPrice)}
                                  </div>
                                  <span className="text-[10px] text-emerald-700 font-semibold hover:underline">
                                    + Add Item
                                  </span>
                                </div>
                              </div>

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
                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shrink-0 transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowCatalogDrawer(!showCatalogDrawer)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold shrink-0 transition-colors border flex items-center gap-1.5 cursor-pointer ${
                    showCatalogDrawer
                      ? 'bg-slate-800 text-white border-slate-800'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                  }`}
                >
                  <Layers className="w-4 h-4 text-emerald-600" />
                  <span className="hidden sm:inline">Catalog</span>
                </button>

                <button
                  type="button"
                  onClick={() => setNewItemModalOpen(true)}
                  className="px-3 py-2 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded-xl text-xs font-bold shrink-0 transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-blue-600" />
                  <span className="hidden sm:inline">New Item</span>
                </button>
              </form>

              <div className="flex items-center gap-1.5 mt-2 overflow-x-auto pb-0.5 text-xs no-scrollbar">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider shrink-0 mr-1">
                  Category:
                </span>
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
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      selectedCategoryTab === cat.id
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            {showCatalogDrawer && (
              <div className="p-3 bg-slate-100 border-b border-slate-200 max-h-44 overflow-y-auto shrink-0 animate-in slide-in-from-top duration-150">
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                  {filteredProducts.slice(0, 12).map((product) => (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => handleAddToCart(product)}
                      className="p-2 bg-white hover:bg-emerald-50/50 border border-slate-200 rounded-xl text-left transition-all shadow-2xs cursor-pointer group"
                    >
                      <div className="font-bold text-xs text-slate-900 line-clamp-1 group-hover:text-emerald-700">
                        {product.name}
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-slate-500 mt-0.5">
                        <span>Stock: {product.stock}</span>
                        <span className="font-mono font-bold text-xs text-emerald-700">
                          {formatBHD(product.sellingPrice)}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Billing Table */}
            <div className="flex-1 overflow-auto bg-white">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="py-2.5 px-3 w-8 text-center">#</th>
                    <th className="py-2.5 px-3 min-w-[200px]">Item / Description</th>
                    <th className="py-2.5 px-3 min-w-[140px]">IMEI / Serial</th>
                    <th className="py-2.5 px-2 text-center w-20">Stock</th>
                    <th className="py-2.5 px-2 text-center w-28">Qty</th>
                    <th className="py-2.5 px-3 text-right w-32">Price / Unit</th>
                    <th className="py-2.5 px-2 text-right w-32">Discount</th>
                    <th className="py-2.5 px-2 text-center w-20">VAT</th>
                    <th className="py-2.5 px-3 text-right w-28">Amount</th>
                    <th className="py-2.5 px-2 text-center w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {cart.map((item, index) => {
                    const prod = state.products.find((p) => p.id === item.productId);
                    const isPhone = item.category === 'phones';
                    const hasImeiAssigned = Boolean(item.imeiNumbers && item.imeiNumbers.length > 0);
                    const itemConsignments = (state.consignment_stocks || []).filter(
                      (cs) => cs.productId === item.productId && cs.remainingQuantity > 0
                    );

                    return (
                      <tr
                        key={`${item.productId}-${index}`}
                        onClick={() => setSelectedCartIndex(index)}
                        className={`transition-colors ${
                          selectedCartIndex === index ? 'bg-emerald-50/40' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-2 px-3 text-center font-mono font-bold text-slate-400">
                          {index + 1}
                        </td>

                        <td className="py-2 px-3">
                          <div className="font-bold text-slate-900 leading-snug">
                            {item.productName}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                            {item.sku && (
                              <span className="text-[10px] font-mono text-slate-400">
                                {item.sku}
                              </span>
                            )}
                            {item.warranty && (
                              <span className="text-[9.5px] font-semibold px-1.5 py-0.2 rounded bg-blue-50 text-blue-700 border border-blue-200">
                                {item.warranty}
                              </span>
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
                                className="text-[10px] font-bold px-1.5 py-0.5 rounded border border-amber-300 bg-amber-50 text-amber-900 cursor-pointer"
                              >
                                <option value="shop_owned">
                                  Shop Owned ({prod?.stock ?? 0} pcs)
                                </option>
                                {itemConsignments.map((cs) => (
                                  <option key={cs.id} value={cs.id}>
                                    Consignment — {cs.supplierName} ({cs.remainingQuantity} pcs)
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        </td>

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
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (prod) {
                                      setActiveProductForImei(prod);
                                      setEditingCartItemIndex(index);
                                      setImeiModalOpen(true);
                                    }
                                  }}
                                  className="text-[10px] text-blue-600 hover:underline ml-1 cursor-pointer"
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

                        <td className="py-2 px-2 text-center font-mono text-xs">
                          {item.stockType === 'consignment' && item.consignmentStockId ? (
                            <span className="font-bold text-amber-700">
                              {(state.consignment_stocks || []).find(
                                (c) => c.id === item.consignmentStockId
                              )?.remainingQuantity ?? 0}{' '}
                              (Cons)
                            </span>
                          ) : (
                            <span
                              className={`font-semibold ${
                                (prod?.stock || 0) > 0 ? 'text-slate-600' : 'text-rose-600 font-bold'
                              }`}
                            >
                              {prod?.stock ?? '—'}
                            </span>
                          )}
                        </td>

                        <td className="py-2 px-2">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleUpdateQuantity(index, item.quantity - 1);
                              }}
                              className="w-6 h-6 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold text-xs cursor-pointer"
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
                              className="w-12 py-0.5 text-center font-mono font-bold text-xs bg-slate-50 border border-slate-200 rounded focus:bg-white focus:outline-hidden focus:border-emerald-500 focus:ring-2 focus:ring-emerald-400"
                            />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleUpdateQuantity(index, item.quantity + 1);
                              }}
                              disabled={isPhone}
                              className={`w-6 h-6 rounded-md flex items-center justify-center font-bold text-xs ${
                                isPhone
                                  ? 'bg-slate-100 text-slate-300 cursor-not-allowed'
                                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer'
                              }`}
                            >
                              +
                            </button>
                          </div>
                        </td>

                        <td className="py-2 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                          {(() => {
                            const isVatItem =
                              vatEnabled &&
                              item.vatApplicable !== false &&
                              (item.taxRate ?? taxRatePercent) > 0;
                            const itemRate = isVatItem
                              ? Number(item.taxRate ?? taxRatePercent)
                              : 0;
                            const isInclMode = isVatItem && item.sellingVatMode === 'inclusive';
                            const displayPrice = isInclMode
                              ? roundBHD(item.unitPrice * (1 + itemRate / 100))
                              : item.unitPrice;
                            return (
                              <div className="inline-flex flex-col items-end gap-0.5">
                                <div className="inline-flex items-center justify-end gap-1 bg-slate-50 hover:bg-white focus-within:bg-white border border-slate-200 focus-within:border-emerald-500 rounded-md px-1.5 py-0.5">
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
                                  />
                                </div>
                                {isVatItem && (
                                  <button
                                    type="button"
                                    onClick={() => handleToggleItemPriceMode(index)}
                                    className="text-[9px] font-mono text-blue-600 hover:underline cursor-pointer"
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

                        <td className="py-2 px-2 text-right" onClick={(e) => e.stopPropagation()}>
                          {(() => {
                            const discMode: 'fixed' | 'percent' =
                              item.discountType === 'percent' ? 'percent' : 'fixed';
                            const grossLine = roundBHD(item.quantity * item.unitPrice);
                            const inputVal =
                              typeof item.discountValue === 'number' && !Number.isNaN(item.discountValue)
                                ? item.discountValue
                                : discMode === 'percent'
                                ? Number(item.discountPercent || 0)
                                : Number(item.discount || 0);
                            const actualDisc = Math.max(0, Number(item.discount) || 0);

                            return (
                              <div className="inline-flex flex-col items-end gap-0.5">
                                <div className="inline-flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-md px-1 py-0.5">
                                  <div className="inline-flex rounded border border-slate-200 bg-white text-[9px]">
                                    <button
                                      type="button"
                                      onClick={() => handleUpdateItemDiscount(index, 0, 'fixed')}
                                      className={`px-1 cursor-pointer ${
                                        discMode === 'fixed'
                                          ? 'bg-emerald-600 text-white font-bold'
                                          : 'text-slate-500'
                                      }`}
                                    >
                                      BD
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleUpdateItemDiscount(index, 0, 'percent')}
                                      className={`px-1 cursor-pointer ${
                                        discMode === 'percent'
                                          ? 'bg-emerald-600 text-white font-bold'
                                          : 'text-slate-500'
                                      }`}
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
                                    onChange={(e) =>
                                      handleUpdateItemDiscount(
                                        index,
                                        parseFloat(e.target.value) || 0,
                                        discMode
                                      )
                                    }
                                    className="w-14 text-right font-mono font-bold text-xs bg-transparent focus:outline-hidden text-rose-700"
                                  />
                                </div>
                                {actualDisc > 0 && (
                                  <span className="text-[9.5px] font-mono font-bold text-rose-600 leading-none">
                                    -{formatBHD(actualDisc)}
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </td>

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

                        <td className="py-2 px-3 text-right font-mono font-bold text-slate-900 text-xs">
                          {item.discount && item.discount > 0 ? (
                            <div className="flex flex-col items-end leading-tight">
                              <span className="text-[10px] text-slate-400 line-through font-normal">
                                {formatBHD(item.quantity * item.unitPrice)}
                              </span>
                              <span>{formatBHD(item.total)}</span>
                            </div>
                          ) : (
                            formatBHD(item.total)
                          )}
                        </td>

                        <td className="py-2 px-2 text-center">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveItem(index);
                            }}
                            className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                            title="Remove row (F4)"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}

                  {cart.length === 0 && (
                    <tr>
                      <td colSpan={10} className="py-16 text-center text-slate-400">
                        <div className="max-w-xs mx-auto space-y-2">
                          <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border border-emerald-200">
                            <Zap className="w-6 h-6" />
                          </div>
                          <h4 className="font-bold text-sm text-slate-700">
                            {lastSavedSale
                              ? `Ready for Next Quick Sale (Last: ${lastSavedSale.invoiceNumber})`
                              : 'Start New Quick Sale'}
                          </h4>
                          <p className="text-xs text-slate-500">
                            Scan a barcode, enter an IMEI, or search items above (F1) to add to the bill.
                          </p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Bottom Summary Strip */}
            <div className="px-4 py-2 bg-slate-100 border-t border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-600 shrink-0">
              <div className="flex items-center gap-4">
                <span>
                  Items: <strong className="text-slate-900">{cart.length}</strong>
                </span>
                <span>
                  Qty: <strong className="text-slate-900">{totalQuantity}</strong> pcs
                </span>
                {totalItemDiscounts > 0 && (
                  <span className="text-emerald-700">
                    Item Savings: <strong className="font-mono">-{formatBHD(totalItemDiscounts)}</strong>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span>Subtotal:</span>
                <strong className="text-slate-900 font-mono text-sm">{formatBHD(subtotal)}</strong>
              </div>
            </div>
          </div>

          {/* RIGHT SIDEBAR: CUSTOMER, MOBILE, SALESMAN, PAYMENT & TOTALS */}
          <div className="w-full lg:w-[440px] xl:w-[470px] bg-white flex flex-col overflow-y-auto shrink-0 divide-y divide-slate-200">
            {/* 1. Customer & Mobile Number */}
            <div className="p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Customer &amp; Mobile</span>
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setQuickCustomerModalOpen(true)}
                    className="text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 cursor-pointer"
                    title="Quick Customer (Ctrl+D)"
                  >
                    + Quick (Ctrl+D)
                  </button>
                  <button
                    type="button"
                    onClick={() => setFullCustomerModalOpen(true)}
                    className="text-[11px] font-bold text-blue-700 hover:bg-blue-100 px-2 py-0.5 rounded-lg bg-blue-50 border border-blue-200 cursor-pointer flex items-center gap-1"
                    title="Full New Customer (F3)"
                  >
                    <UserPlus className="w-3 h-3" />
                    <span>+ New (F3)</span>
                  </button>
                </div>
              </div>

              {/* Customer Dropdown */}
              <div className="relative">
                <div
                  onClick={() => setCustomerDropdownOpen(!customerDropdownOpen)}
                  className="p-2 bg-slate-50 hover:bg-white border border-slate-300 hover:border-emerald-500 rounded-xl flex items-center justify-between cursor-pointer transition-colors shadow-2xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-xs text-slate-900 truncate">
                        {selectedCustomer ? selectedCustomer.name : 'Walk-in Customer'}
                      </span>
                      <span
                        className={`text-[10px] px-1.5 py-0.2 rounded font-semibold shrink-0 ${
                          selectedCustomer
                            ? 'bg-blue-100 text-blue-700'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {selectedCustomer ? 'Saved Client' : 'Walk-in'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 ml-2 shrink-0">
                    {selectedCustomer && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          selectCustomerAndSyncPhone(null);
                        }}
                        className="p-0.5 hover:bg-slate-200 rounded text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  </div>
                </div>

                {customerDropdownOpen && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white rounded-xl shadow-xl border border-slate-200 z-30 overflow-hidden divide-y divide-slate-100">
                    <div className="p-2 bg-slate-50">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                        <input
                          type="text"
                          placeholder="Search name, mobile, or CPR..."
                          value={customerSearch}
                          onChange={(e) => setCustomerSearch(e.target.value)}
                          className="w-full pl-8 pr-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs focus:outline-hidden focus:border-emerald-500"
                          autoFocus
                        />
                      </div>
                    </div>
                    <div className="max-h-52 overflow-y-auto">
                      <div
                        onClick={() => selectCustomerAndSyncPhone(null)}
                        className={`p-2.5 hover:bg-slate-50 cursor-pointer text-xs flex items-center justify-between ${
                          !selectedCustomer ? 'bg-emerald-50/60 font-bold' : ''
                        }`}
                      >
                        <span>Walk-in Customer (General)</span>
                        {!selectedCustomer && <Check className="w-4 h-4 text-emerald-600" />}
                      </div>
                      {filteredCustomers.map((cust) => (
                        <div
                          key={cust.id}
                          onClick={() => selectCustomerAndSyncPhone(cust)}
                          className={`p-2.5 hover:bg-emerald-50/40 cursor-pointer text-xs flex items-center justify-between gap-2 ${
                            selectedCustomer?.id === cust.id ? 'bg-emerald-50 font-bold' : ''
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 truncate">{cust.name}</div>
                            <div className="text-[10px] text-slate-500 font-mono truncate">
                              {cust.phone || 'No mobile'}{' '}
                              {cust.cprNumber ? `• CPR: ${cust.cprNumber}` : ''}
                            </div>
                          </div>
                          {cust.balanceDue > 0 && (
                            <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200 shrink-0">
                              Due: {formatBHD(cust.balanceDue)}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Inline Mobile / WhatsApp Number Input */}
              <div>
                <label className="text-[10.5px] font-bold text-slate-600 mb-1 flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <Phone className="w-3 h-3 text-teal-600" />
                    <span>Customer Mobile / WhatsApp Number</span>
                  </span>
                  {customerPhoneInput.trim() && (
                    <span
                      className={`text-[10px] font-mono font-bold ${
                        normalizeWhatsAppNumber(customerPhoneInput).isValid
                          ? 'text-emerald-600'
                          : 'text-rose-600'
                      }`}
                    >
                      {normalizeWhatsAppNumber(customerPhoneInput).isValid
                        ? normalizeWhatsAppNumber(customerPhoneInput).displayPhone
                        : 'Invalid number'}
                    </span>
                  )}
                </label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    ref={phoneInputRef}
                    id="quick-sale-customer-phone"
                    type="tel"
                    value={customerPhoneInput}
                    onChange={(e) => setCustomerPhoneInput(e.target.value)}
                    placeholder="e.g. 33445566 or +973 3344 5566 (for WhatsApp)"
                    className="w-full pl-8 pr-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono font-semibold focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-teal-500 focus:border-teal-500"
                  />
                </div>
              </div>

              {/* Customer Advance Deposit Reminder */}
              {selectedCustomer && (selectedCustomer.advanceBalance || 0) > 0 && (
                <div className="p-2 bg-emerald-50 border border-emerald-300 rounded-xl text-xs text-emerald-900 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-emerald-950 block">Customer Advance Deposit</span>
                    <span className="text-[11px] font-mono font-bold text-emerald-800">
                      +{formatBHD(selectedCustomer.advanceBalance || 0)}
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
                      className="text-[10px] font-bold text-emerald-900 bg-emerald-200 hover:bg-emerald-300 px-2 py-1 rounded cursor-pointer"
                    >
                      Use Advance
                    </button>
                  ) : (
                    <span className="text-[10px] font-bold bg-emerald-600 text-white px-2 py-0.5 rounded">
                      Active
                    </span>
                  )}
                </div>
              )}

              {/* Salesman / Staff Selector */}
              <div className="pt-1">
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-bold text-slate-700 flex items-center gap-1.5">
                    <Briefcase className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Salesman / Staff:</span>
                  </span>
                  {selectedSalesmanId && (
                    <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.2 rounded-full border border-indigo-200 flex items-center gap-1">
                      <UserCheck className="w-3 h-3" />
                      {selectedSalesmanId === '__owner_admin__'
                        ? 'Owner / Admin'
                        : selectedSalesmanId.startsWith('staff:')
                        ? 'Staff'
                        : 'Field Agent'}
                    </span>
                  )}
                </div>
                <div className="relative">
                  <select
                    id="quick-sale-salesman-select"
                    value={selectedSalesmanId}
                    onChange={(e) => setSelectedSalesmanId(e.target.value)}
                    className="w-full text-xs font-semibold rounded-xl px-3 py-1.5 border border-slate-300 bg-white text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 appearance-none pr-8 cursor-pointer"
                  >
                    <option value="">Not Assigned</option>
                    <option value="__owner_admin__">Owner / Admin</option>
                    {eligibleShopStaff.length > 0 && (
                      <optgroup label="Shop Staff (Main Cash Drawer)">
                        {eligibleShopStaff.map((u) => (
                          <option key={`staff:${u.id}`} value={`staff:${u.id}`}>
                            {u.name} • {u.customRoleName || u.role}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {shopFieldAgents.length > 0 && (
                      <optgroup label="Field Sales Agents (Hand Cash)">
                        {shopFieldAgents.map((sm) => (
                          <option key={sm.id} value={sm.id}>
                            {sm.name} {sm.phone ? `• ${sm.phone}` : ''}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                </div>
              </div>
            </div>

            {/* 2. Payment Mode, Received Amount & Change */}
            <div className="p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">Payment Mode</span>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isPartialPayment}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setIsPartialPayment(next);
                      if (next) {
                        setUseAdvance(false);
                        setAdvanceConfirmed(false);
                      }
                    }}
                    className="rounded border-amber-400 text-amber-600 focus:ring-amber-500"
                  />
                  <span>Partial Payment</span>
                </label>
              </div>

              {useAdvance && (selectedCustomer?.advanceBalance || 0) > 0 && (
                <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-emerald-950">Advance Applied:</span>
                    <button
                      type="button"
                      onClick={() => {
                        setUseAdvance(false);
                        setAdvanceConfirmed(false);
                        setAdvanceAmountToUse('');
                      }}
                      className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      max={Math.min(customerAdvanceBalance, grandTotal)}
                      value={advanceAmountToUse}
                      onChange={(e) => setAdvanceAmountToUse(e.target.value)}
                      className="w-28 px-2 py-1 bg-white border border-emerald-300 rounded font-mono font-bold text-xs"
                    />
                    <label className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-emerald-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={advanceConfirmed}
                        onChange={(e) => setAdvanceConfirmed(e.target.checked)}
                      />
                      <span>Confirm deduction</span>
                    </label>
                  </div>
                  {grandTotal - effectiveAdvanceAmount > 0 && (
                    <div className="flex items-center justify-between pt-1 border-t border-emerald-200">
                      <span className="text-[11px] font-semibold">
                        Remainder ({formatBHD(grandTotal - effectiveAdvanceAmount)}):
                      </span>
                      <select
                        value={advanceRemainderMethod}
                        onChange={(e) => setAdvanceRemainderMethod(e.target.value as any)}
                        className="px-2 py-0.5 bg-white border border-emerald-300 rounded text-[11px] font-bold"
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

              {!useAdvance && !isPartialPayment && (
                <div className="grid grid-cols-5 gap-1">
                  {[
                    { id: 'cash', label: 'Cash', icon: Banknote },
                    { id: 'benefit_pay', label: 'Benefit', icon: QrCode },
                    { id: 'card', label: 'Card', icon: CreditCard },
                    { id: 'customer_credit', label: 'Credit', icon: User },
                    { id: 'split', label: 'Split', icon: Split },
                  ].map((pm) => {
                    const Icon = pm.icon;
                    const active = paymentMethod === pm.id;
                    return (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => setPaymentMethod(pm.id as PaymentMethod)}
                        className={`py-1.5 px-1 rounded-lg border text-[10.5px] font-bold flex flex-col items-center gap-0.5 transition-all cursor-pointer ${
                          active
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{pm.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {!useAdvance && isPartialPayment && (
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-amber-950">Paid via:</span>
                    <div className="flex gap-1">
                      {(['cash', 'benefit_pay', 'card'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setPartialReceivedMethod(m)}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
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
                    placeholder="Amount received now (BHD)"
                    className="w-full px-2.5 py-1.5 bg-white border border-amber-300 rounded-lg text-xs font-mono font-bold"
                  />
                </div>
              )}

              {paymentMethod === 'split' && !isPartialPayment && !useAdvance && (
                <div className="p-2.5 bg-blue-50 border border-blue-200 rounded-xl space-y-1.5 text-xs">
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
                      className="w-24 px-2 py-1 bg-white border border-slate-300 rounded text-right font-mono font-bold text-xs"
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] pt-1 border-t border-blue-200">
                    <select
                      value={splitMethod2}
                      onChange={(e) => setSplitMethod2(e.target.value as any)}
                      className="bg-white border border-slate-300 rounded px-2 py-0.5 text-[11px] font-semibold"
                    >
                      <option value="benefit_pay">Part 2: BenefitPay</option>
                      <option value="card">Part 2: Card</option>
                      <option value="cash">Part 2: Cash</option>
                    </select>
                    <span className="font-mono font-extrabold text-blue-800">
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
                  className="w-full px-2.5 py-1.5 bg-rose-50/50 border border-rose-200 rounded-lg text-xs font-mono"
                />
              )}

              {paymentMethod === 'card' && !isPartialPayment && !useAdvance && (
                <div className="p-2 bg-indigo-50/70 border border-indigo-200 rounded-xl space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={cardAuthRef}
                      onChange={(e) => setCardAuthRef(e.target.value)}
                      placeholder="Card Auth # (Optional)"
                      className="flex-1 px-2 py-1 bg-white border border-indigo-300 rounded text-xs font-mono"
                    />
                    <input
                      type="date"
                      value={settlementDate}
                      onChange={(e) => {
                        userModifiedSettlementDateRef.current = true;
                        setSettlementDate(e.target.value);
                      }}
                      className="px-2 py-1 bg-white border border-indigo-300 rounded text-xs font-mono"
                      title="Bank Settlement Date"
                    />
                  </div>
                  {isCardFeeEnabled && (
                    <div className="flex items-center justify-between text-[10.5px] text-indigo-900 font-semibold">
                      <span>Card Fee ({cardFeePercentage}%): -{formatBHD(cardFeeAmount)}</span>
                      <span className="font-mono font-bold">Net: {formatBHD(netSalesAmount)}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Amount Received & Change To Return */}
              {paymentMethod === 'cash' && !isPartialPayment && !useAdvance && (
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                    <span>Amount Received (BHD):</span>
                    <div className="flex items-center gap-1">
                      {[5, 10, 20, 50].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setCashTendered(amt.toFixed(3))}
                          className="px-1.5 py-0.5 bg-white hover:bg-slate-200 border border-slate-300 rounded text-[10px] font-mono font-bold cursor-pointer"
                        >
                          {amt}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setCashTendered(grandTotal.toFixed(3))}
                        className="px-1.5 py-0.5 bg-emerald-100 hover:bg-emerald-200 text-emerald-900 border border-emerald-300 rounded text-[10px] font-bold cursor-pointer"
                      >
                        Exact
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 items-center">
                    <input
                      id="quick-sale-amount-received"
                      type="number"
                      step="0.001"
                      min="0"
                      value={cashTendered}
                      onChange={(e) => setCashTendered(e.target.value)}
                      placeholder={grandTotal.toFixed(3)}
                      className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono font-extrabold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                    />
                    <div
                      className={`px-2.5 py-1.5 rounded-lg border text-right ${
                        changeDue > 0
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      <span className="text-[9.5px] font-bold uppercase block leading-none">
                        Change to Return
                      </span>
                      <span className="font-mono font-extrabold text-xs">
                        {formatBHD(changeDue)}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Destination Bank Account Strip */}
              {doesCheckoutUseBankChannel() && activeShopBankAccounts.length > 0 && (
                <div className="p-2 bg-blue-50 border border-blue-200 rounded-xl space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-bold text-blue-950">
                    <span className="flex items-center gap-1">
                      <Building2 className="w-3.5 h-3.5 text-blue-600" />
                      <span>Bank Account</span>
                    </span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-blue-100 text-blue-800">
                      {activeShopBankAccounts.length === 1 ? 'Auto' : `${activeShopBankAccounts.length} Accounts`}
                    </span>
                  </div>
                  {activeShopBankAccounts.length === 1 ? (
                    <div className="text-[11px] font-semibold text-blue-900 bg-white px-2 py-1 rounded border border-blue-200 truncate">
                      {activeShopBankAccounts[0].bankName} — {activeShopBankAccounts[0].accountName}
                    </div>
                  ) : (
                    <select
                      value={selectedBankAccountId}
                      onChange={(e) => setSelectedBankAccountId(e.target.value)}
                      className="w-full px-2 py-1 bg-white border border-blue-300 rounded text-xs font-semibold"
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
            </div>

            {/* 3. Remarks */}
            <div className="px-3.5 py-2.5 space-y-1">
              <label className="text-[11px] font-bold text-slate-600 block">
                Remarks / Invoice Notes (Optional)
              </label>
              <input
                type="text"
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                placeholder="e.g. Warranty terms, device note..."
                className="w-full px-2.5 py-1 bg-slate-50 border border-slate-300 rounded-lg text-xs"
              />
            </div>

            {/* 4. Totals, Discount, Additional Charges & VAT */}
            <div className="p-3.5 bg-slate-50/80 space-y-2 text-xs mt-auto">
              <div className="flex items-center justify-between text-slate-600">
                <span>Subtotal (Excl. VAT):</span>
                <span className="font-mono font-bold text-slate-900">{formatBHD(subtotal)}</span>
              </div>

              {/* Invoice Discount */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <span className="text-slate-600">Discount:</span>
                  <div className="inline-flex rounded border border-slate-300 bg-white text-[10px]">
                    <button
                      type="button"
                      onClick={() => setDiscountType('fixed')}
                      className={`px-1.5 cursor-pointer ${
                        discountType === 'fixed' ? 'bg-emerald-600 text-white font-bold' : 'text-slate-500'
                      }`}
                    >
                      BD
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiscountType('percent')}
                      className={`px-1.5 cursor-pointer ${
                        discountType === 'percent' ? 'bg-emerald-600 text-white font-bold' : 'text-slate-500'
                      }`}
                    >
                      %
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <input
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
                    className="w-20 px-2 py-0.5 text-right font-mono font-bold bg-white border border-slate-300 rounded text-xs"
                  />
                  {discountValue > 0 && (
                    <span className="text-rose-600 font-mono text-[10.5px] font-bold">
                      (-{formatBHD(discountValue)})
                    </span>
                  )}
                </div>
              </div>

              {/* Additional Charges */}
              <div className="flex items-center justify-between gap-2">
                <input
                  type="text"
                  value={additionalChargesLabel}
                  onChange={(e) => setAdditionalChargesLabel(e.target.value)}
                  placeholder="Additional Charges"
                  className="flex-1 min-w-0 px-2 py-0.5 bg-white border border-slate-300 rounded text-[11px] font-medium text-slate-700"
                  title="Optional label (e.g. Delivery, Setup Fee)"
                />
                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-[10px] font-mono text-slate-400">+BD</span>
                  <input
                    id="quick-sale-additional-charges"
                    type="number"
                    min="0"
                    step="0.100"
                    value={additionalChargesInput}
                    onChange={(e) => setAdditionalChargesInput(e.target.value)}
                    placeholder="0.000"
                    className="w-20 px-2 py-0.5 text-right font-mono font-bold bg-white border border-slate-300 rounded text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between text-slate-600">
                <span>
                  {vatEnabled ? `VAT (${taxRatePercent}%):` : 'VAT (Disabled - 0%):'}
                </span>
                <span className="font-mono font-bold text-slate-900">{formatBHD(taxAmount)}</span>
              </div>

              <div className="pt-2 border-t border-slate-300 flex items-baseline justify-between">
                <span className="text-sm font-extrabold text-slate-900 uppercase">Grand Total</span>
                <span className="text-xl font-extrabold text-emerald-700 font-mono">
                  {formatBHD(grandTotal)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <div className="p-2 bg-white rounded-lg border border-slate-200 flex items-center justify-between">
                  <span className="text-[10px] font-bold text-slate-500">Paid</span>
                  <span className="font-mono font-extrabold text-slate-900 text-xs">
                    {formatBHD(calculatedPaidAmount)}
                  </span>
                </div>
                <div
                  className={`p-2 rounded-lg border flex items-center justify-between ${
                    calculatedDueAmount > 0
                      ? 'bg-rose-50 border-rose-200 text-rose-900'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  }`}
                >
                  <span className="text-[10px] font-bold">Due</span>
                  <span className="font-mono font-extrabold text-xs">
                    {formatBHD(calculatedDueAmount)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* FIXED BOTTOM ACTION FOOTER */}
        <div className="px-4 sm:px-6 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 shrink-0 border-t border-slate-800">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => resetQuickSaleSession(false)}
              disabled={cart.length === 0}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 hover:text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
            >
              Clear
            </button>
            {storage.hasFeatureAccess('action.pos_hold_cart', currentShopId) && (
              <button
                type="button"
                onClick={handleHoldCart}
                disabled={cart.length === 0}
                className="px-3 py-1.5 bg-slate-800 hover:bg-amber-900/40 disabled:opacity-40 text-amber-300 rounded-xl text-xs font-semibold border border-slate-700 transition-colors cursor-pointer"
              >
                Hold
              </button>
            )}
            <div className="hidden md:block text-xs text-slate-400 border-l border-slate-700 pl-3">
              Total: <strong className="text-white font-mono">{formatBHD(grandTotal)}</strong>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onMinimize && (
              <button
                type="button"
                onClick={handleMinimize}
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 border border-slate-700"
              >
                <Minus className="w-3.5 h-3.5" />
                <span>Minimize</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleClose}
              className="px-3 py-2 bg-slate-800 hover:bg-rose-600 text-slate-300 hover:text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
            >
              Close
            </button>

            {/* Dedicated WhatsApp Button */}
            {whatsappEnabledForShop && (
              <button
                type="button"
                id="btn-quick-sale-whatsapp"
                onClick={() => void handleQuickSaleWhatsApp()}
                disabled={isProcessing || (cart.length === 0 && !lastSavedSale)}
                className="px-4 py-2 bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
                title="Validate mobile number, save invoice, and send via existing WhatsApp workflow"
              >
                <MessageCircle className="w-4 h-4 fill-current text-white" />
                <span>WhatsApp</span>
              </button>
            )}

            {/* Independent Save & Print Bill [Ctrl+P] */}
            <button
              type="button"
              id="btn-quick-sale-print"
              onClick={() => void handleSaveAndPrint()}
              disabled={isProcessing || (cart.length === 0 && !lastSavedSale)}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
              title="Save bill and open print receipt [Ctrl+P]"
            >
              <Printer className="w-4 h-4 text-white" />
              <span>Save &amp; Print Bill [Ctrl+P]</span>
            </button>

            {/* Save & New [Ctrl+N] */}
            <button
              type="button"
              id="btn-quick-sale-save-new"
              onClick={() => void handleSaveAndNew()}
              disabled={isProcessing || cart.length === 0}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer shadow-md"
              title="Save invoice, clear bill, and start a fresh Quick Sale [Ctrl+N]"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>{isProcessing ? 'Saving...' : 'Save & New [Ctrl+N]'}</span>
            </button>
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
    </div>
  );
};
