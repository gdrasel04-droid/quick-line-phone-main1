import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  X,
  FileMinus,
  ArrowDownLeft,
  ArrowUpRight,
  ClipboardList,
  FileText,
  Search,
  Calendar,
  AlertCircle,
  CheckCircle2,
  Package,
  Layers,
  ChevronRight,
  Clock,
  Printer,
  Undo2,
  RotateCcw,
  Sparkles,
  Info,
  Wallet,
  Landmark,
  Trash2,
  Eye,
  Building2,
  UserCheck,
  Plus,
  Check,
  ExternalLink,
  DollarSign,
  Send,
  CalendarDays,
  ShoppingBag,
  ArrowRight,
  Ban,
  Tag,
} from 'lucide-react';
import { useStorage } from '../../../hooks/useStorage';
import { formatBHD } from '../../../services/storage';
import { formatDateTime12h } from '../../../utils/dateUtils';
import { ConfirmDeleteModal } from '../../../components/common/ConfirmDeleteModal';
import {
  CreditNote,
  CreditNoteItem,
  Customer,
  Product,
  Sale,
  Supplier,
  BusinessPaymentTransaction,
  BusinessOrderDocument,
  BusinessOrderItem,
  BusinessDocType,
  BusinessDocStatus,
  PaymentMethod,
} from '../../../types';

interface BusinessTransactionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialOption?: 'credit_note' | 'payment_in' | 'payment_out' | 'sale_order' | 'proforma_invoice' | null;
}

interface BusinessTransactionsContentProps {
  isOpen?: boolean;
  onClose?: () => void;
  initialOption?: 'credit_note' | 'payment_in' | 'payment_out' | 'sale_order' | 'proforma_invoice' | null;
  inline?: boolean;
}

const BusinessTransactionsContent: React.FC<BusinessTransactionsContentProps> = ({
  isOpen = true,
  onClose,
  initialOption,
  inline = false,
}) => {
  const { state, storage, activeUser } = useStorage();
  const permissions = storage.getUserPermissions(activeUser);
  const canDeleteHistoryItem = Boolean(
    permissions.isAdmin ||
      permissions.isSuperAdmin ||
      permissions.canDeleteRecords ||
      permissions.actions?.delete ||
      permissions.actions?.create
  );

  // Active view: 'menu' (shows 5 options) or one of the 5 options
  const [activeView, setActiveView] = useState<
    'menu' | 'credit_note' | 'payment_in' | 'payment_out' | 'sale_order' | 'proforma_invoice'
  >(initialOption || 'menu');

  useEffect(() => {
    if (isOpen && initialOption) {
      setActiveView(initialOption);
    }
  }, [isOpen, initialOption]);

  // Sub-tab for Credit Note: 'create' or 'history'
  const [creditTab, setCreditTab] = useState<'create' | 'history'>('create');

  // --- Credit Note Form State ---
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [customerSearchQuery, setCustomerSearchQuery] = useState('');
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);

  const [selectedInvoiceNumber, setSelectedInvoiceNumber] = useState('');
  const [customInvoiceNumber, setCustomInvoiceNumber] = useState('');

  const [creditAmount, setCreditAmount] = useState<string>('');
  const [creditDate, setCreditDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [creditReasonPreset, setCreditReasonPreset] = useState<string>('Price Adjustment / Discount');
  const [customReason, setCustomReason] = useState<string>('');
  const [creditNotes, setCreditNotes] = useState<string>('');

  // Optional Product Return State
  const [includeProductReturn, setIncludeProductReturn] = useState<boolean>(false);
  const [returnItems, setReturnItems] = useState<CreditNoteItem[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [showProductDropdown, setShowProductDropdown] = useState(false);

  // Status & Feedback
  const [feedbackMessage, setFeedbackMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [historySearch, setHistorySearch] = useState('');

  // --- Payment In Sub-tabs & Form State ---
  const [payInTab, setPayInTab] = useState<'create' | 'history'>('create');
  const [payInAmount, setPayInAmount] = useState<string>('');
  const [payInDate, setPayInDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [payInDestination, setPayInDestination] = useState<'cash' | 'bank'>('cash');
  const [payInMethod, setPayInMethod] = useState<string>('cash');
  const [payInPartyType, setPayInPartyType] = useState<'none' | 'customer' | 'supplier' | 'other'>('customer');
  const [payInCustomerId, setPayInCustomerId] = useState<string>('');
  const [payInCustomerSearch, setPayInCustomerSearch] = useState<string>('');
  const [payInShowCustomerDropdown, setPayInShowCustomerDropdown] = useState<boolean>(false);
  const [payInSupplierId, setPayInSupplierId] = useState<string>('');
  const [payInSupplierSearch, setPayInSupplierSearch] = useState<string>('');
  const [payInShowSupplierDropdown, setPayInShowSupplierDropdown] = useState<boolean>(false);
  const [payInCustomPartyName, setPayInCustomPartyName] = useState<string>('');
  const [payInReference, setPayInReference] = useState<string>('');
  const [payInNotes, setPayInNotes] = useState<string>('');
  const [payInHistorySearch, setPayInHistorySearch] = useState<string>('');
  const [payInHistoryFilter, setPayInHistoryFilter] = useState<'all' | 'cash' | 'bank'>('all');

  // --- Payment Out Sub-tabs & Form State ---
  const [payOutTab, setPayOutTab] = useState<'create' | 'history'>('create');
  const [payOutAmount, setPayOutAmount] = useState<string>('');
  const [payOutDate, setPayOutDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [payOutSource, setPayOutSource] = useState<'cash' | 'bank'>('cash');
  const [payOutMethod, setPayOutMethod] = useState<string>('cash');
  const [payOutPartyType, setPayOutPartyType] = useState<'none' | 'customer' | 'supplier' | 'other'>('supplier');
  const [payOutCustomerId, setPayOutCustomerId] = useState<string>('');
  const [payOutCustomerSearch, setPayOutCustomerSearch] = useState<string>('');
  const [payOutShowCustomerDropdown, setPayOutShowCustomerDropdown] = useState<boolean>(false);
  const [payOutSupplierId, setPayOutSupplierId] = useState<string>('');
  const [payOutSupplierSearch, setPayOutSupplierSearch] = useState<string>('');
  const [payOutShowSupplierDropdown, setPayOutShowSupplierDropdown] = useState<boolean>(false);
  const [payOutCustomPartyName, setPayOutCustomPartyName] = useState<string>('');
  const [payOutReference, setPayOutReference] = useState<string>('');
  const [payOutNotes, setPayOutNotes] = useState<string>('');
  const [payOutHistorySearch, setPayOutHistorySearch] = useState<string>('');
  const [payOutHistoryFilter, setPayOutHistoryFilter] = useState<'all' | 'cash' | 'bank'>('all');

  // Shared Receipt / Voucher Modal State
  const [selectedPaymentForVoucher, setSelectedPaymentForVoucher] = useState<BusinessPaymentTransaction | null>(null);

  // Selected Customer details
  const selectedCustomer: Customer | undefined = useMemo(() => {
    return state.customers.find((c) => c.id === selectedCustomerId);
  }, [state.customers, selectedCustomerId]);

  // Invoices for selected customer
  const customerInvoices = useMemo(() => {
    if (!selectedCustomer) return [];
    const customerPhoneClean = (selectedCustomer.phone || '').replace(/\D/g, '');
    return state.sales.filter((s) => {
      if (s.status === 'refunded') return false;
      const isIdMatch = s.customerId === selectedCustomer.id;
      const isNameMatch = s.customerName && s.customerName.trim().toLowerCase() === selectedCustomer.name.trim().toLowerCase();
      const isPhoneMatch = customerPhoneClean.length >= 6 && (s.customerPhone || '').replace(/\D/g, '') === customerPhoneClean;
      return isIdMatch || isNameMatch || isPhoneMatch;
    }).slice(0, 15);
  }, [state.sales, selectedCustomer]);

  // Filtered customer list for search
  const filteredCustomers = useMemo(() => {
    const q = customerSearchQuery.trim().toLowerCase();
    if (!q) return state.customers.slice(0, 15);
    return state.customers
      .filter((c) => c.name.toLowerCase().includes(q) || (c.phone || '').includes(q))
      .slice(0, 15);
  }, [state.customers, customerSearchQuery]);

  // Filtered products list for product return
  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return state.products.slice(0, 8);
    return state.products
      .filter((p) => p.name.toLowerCase().includes(q) || (p.barcode || '').includes(q) || (p.sku || '').toLowerCase().includes(q))
      .slice(0, 8);
  }, [state.products, productSearch]);

  // Credit notes history
  const allCreditNotes = useMemo(() => {
    return storage.getCreditNotes();
  }, [state.credit_notes, storage]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return allCreditNotes;
    return allCreditNotes.filter(
      (cn) =>
        cn.creditNoteNumber.toLowerCase().includes(q) ||
        (cn.customerName || '').toLowerCase().includes(q) ||
        (cn.invoiceNumber || '').toLowerCase().includes(q) ||
        cn.reason.toLowerCase().includes(q)
    );
  }, [allCreditNotes, historySearch]);

  // Handle adding an item to return list
  const handleAddReturnProduct = (prod: Product) => {
    const existingIndex = returnItems.findIndex((it) => it.productId === prod.id);
    if (existingIndex >= 0) {
      const updated = [...returnItems];
      updated[existingIndex].quantity += 1;
      updated[existingIndex].total = updated[existingIndex].quantity * updated[existingIndex].unitPrice;
      setReturnItems(updated);
    } else {
      const unitPrice = prod.sellingPrice || 0;
      setReturnItems([
        ...returnItems,
        {
          productId: prod.id,
          productName: prod.name,
          quantity: 1,
          unitPrice,
          total: unitPrice,
          returnToStock: true,
        },
      ]);
    }
    setProductSearch('');
    setShowProductDropdown(false);
  };

  const handleUpdateItemQuantity = (index: number, newQty: number) => {
    if (newQty <= 0) {
      setReturnItems(returnItems.filter((_, i) => i !== index));
      return;
    }
    const updated = [...returnItems];
    updated[index].quantity = newQty;
    updated[index].total = Number((newQty * updated[index].unitPrice).toFixed(3));
    setReturnItems(updated);
  };

  const handleUpdateItemRate = (index: number, newRate: number) => {
    const updated = [...returnItems];
    updated[index].unitPrice = Math.max(0, newRate);
    updated[index].total = Number((updated[index].quantity * Math.max(0, newRate)).toFixed(3));
    setReturnItems(updated);
  };

  // Submit Credit Note
  const handleSubmitCreditNote = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedbackMessage(null);

    const parsedAmount = parseFloat(creditAmount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      setFeedbackMessage({ type: 'error', text: 'Please enter a valid credit amount greater than 0.000 BHD.' });
      return;
    }

    const finalReason = creditReasonPreset === 'Other'
      ? customReason.trim() || 'Manual Credit Note'
      : creditReasonPreset;

    const finalInvoiceNumber = selectedInvoiceNumber || customInvoiceNumber.trim() || undefined;

    setIsSubmitting(true);
    try {
      const result = storage.addCreditNote({
        amount: parsedAmount,
        date: creditDate,
        customerId: selectedCustomerId || undefined,
        customerName: selectedCustomer?.name,
        customerPhone: selectedCustomer?.phone,
        invoiceNumber: finalInvoiceNumber,
        reason: finalReason,
        notes: creditNotes.trim() || undefined,
        hasProductReturn: includeProductReturn && returnItems.length > 0,
        items: includeProductReturn ? returnItems : [],
      });

      if (!result.success || !result.creditNote) {
        setFeedbackMessage({ type: 'error', text: result.error || 'Failed to issue credit note.' });
        setIsSubmitting(false);
        return;
      }

      setFeedbackMessage({
        type: 'success',
        text: `Credit Note ${result.creditNote.creditNoteNumber} of ${formatBHD(result.creditNote.amount)} successfully issued!`,
      });

      // Reset form
      setCreditAmount('');
      setSelectedInvoiceNumber('');
      setCustomInvoiceNumber('');
      setCreditNotes('');
      setCustomReason('');
      setIncludeProductReturn(false);
      setReturnItems([]);

      // Switch to history tab immediately so the user sees the newly recorded Credit Note right away
      setCreditTab('history');
    } catch (err: any) {
      setFeedbackMessage({ type: 'error', text: err?.message || 'Unexpected error creating credit note.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Payment In & Out Lists
  const allPaymentInRecords = useMemo(() => {
    return storage.getBusinessPayments('in');
  }, [state.business_payments, storage]);

  const allPaymentOutRecords = useMemo(() => {
    return storage.getBusinessPayments('out');
  }, [state.business_payments, storage]);

  const cashBankSummary = useMemo(() => {
    return storage.getCashAndBankSummary();
  }, [state.sales, state.expenses, state.purchases, state.payments, state.business_payments, storage]);

  const filteredPayInHistory = useMemo(() => {
    const q = payInHistorySearch.trim().toLowerCase();
    return allPaymentInRecords.filter((bp) => {
      if (payInHistoryFilter !== 'all' && bp.destinationSource !== payInHistoryFilter) return false;
      if (!q) return true;
      return (
        bp.paymentNumber.toLowerCase().includes(q) ||
        (bp.partyName || '').toLowerCase().includes(q) ||
        (bp.reference || '').toLowerCase().includes(q) ||
        (bp.notes || '').toLowerCase().includes(q)
      );
    });
  }, [allPaymentInRecords, payInHistorySearch, payInHistoryFilter]);

  const filteredPayOutHistory = useMemo(() => {
    const q = payOutHistorySearch.trim().toLowerCase();
    return allPaymentOutRecords.filter((bp) => {
      if (payOutHistoryFilter !== 'all' && bp.destinationSource !== payOutHistoryFilter) return false;
      if (!q) return true;
      return (
        bp.paymentNumber.toLowerCase().includes(q) ||
        (bp.partyName || '').toLowerCase().includes(q) ||
        (bp.reference || '').toLowerCase().includes(q) ||
        (bp.notes || '').toLowerCase().includes(q)
      );
    });
  }, [allPaymentOutRecords, payOutHistorySearch, payOutHistoryFilter]);

  const filteredSuppliersForIn = useMemo(() => {
    const q = payInSupplierSearch.trim().toLowerCase();
    if (!q) return state.suppliers.slice(0, 8);
    return state.suppliers
      .filter((s) => (s.companyName || s.name || '').toLowerCase().includes(q) || (s.phone || '').includes(q))
      .slice(0, 8);
  }, [state.suppliers, payInSupplierSearch]);

  const filteredSuppliersForOut = useMemo(() => {
    const q = payOutSupplierSearch.trim().toLowerCase();
    if (!q) return state.suppliers.slice(0, 8);
    return state.suppliers
      .filter((s) => (s.companyName || s.name || '').toLowerCase().includes(q) || (s.phone || '').includes(q))
      .slice(0, 8);
  }, [state.suppliers, payOutSupplierSearch]);

  const filteredCustomersForIn = useMemo(() => {
    const q = payInCustomerSearch.trim().toLowerCase();
    if (!q) return state.customers.slice(0, 8);
    return state.customers
      .filter((c) => c.name.toLowerCase().includes(q) || (c.phone || '').includes(q))
      .slice(0, 8);
  }, [state.customers, payInCustomerSearch]);

  const filteredCustomersForOut = useMemo(() => {
    const q = payOutCustomerSearch.trim().toLowerCase();
    if (!q) return state.customers.slice(0, 8);
    return state.customers
      .filter((c) => c.name.toLowerCase().includes(q) || (c.phone || '').includes(q))
      .slice(0, 8);
  }, [state.customers, payOutCustomerSearch]);

  // Handle Payment In submission
  const handleCreatePaymentIn = (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = parseFloat(payInAmount);
    if (isNaN(numAmount) || numAmount <= 0) {
      setFeedbackMessage({ type: 'error', text: 'Please enter a valid amount greater than 0.000 BHD.' });
      return;
    }

    let partyName = '';
    let partyPhone = '';
    let partyId = undefined;
    if (payInPartyType === 'customer') {
      const cust = state.customers.find((c) => c.id === payInCustomerId);
      if (cust) {
        partyName = cust.name;
        partyPhone = cust.phone;
        partyId = cust.id;
      } else if (payInCustomerSearch.trim()) {
        partyName = payInCustomerSearch.trim();
      }
    } else if (payInPartyType === 'supplier') {
      const sup = state.suppliers.find((s) => s.id === payInSupplierId);
      if (sup) {
        partyName = sup.companyName || sup.name || 'Supplier';
        partyPhone = sup.phone;
        partyId = sup.id;
      } else if (payInSupplierSearch.trim()) {
        partyName = payInSupplierSearch.trim();
      }
    } else if (payInPartyType === 'other') {
      partyName = payInCustomPartyName.trim();
    }

    setIsSubmitting(true);
    try {
      const res = storage.addBusinessPayment({
        direction: 'in',
        amount: numAmount,
        date: payInDate,
        destinationSource: payInDestination,
        paymentMethod: payInMethod,
        partyType: payInPartyType === 'none' ? undefined : payInPartyType,
        partyId,
        partyName: partyName || undefined,
        partyPhone: partyPhone || undefined,
        reference: payInReference.trim() || undefined,
        notes: payInNotes.trim() || undefined,
      });

      if (res.success && res.payment) {
        setFeedbackMessage({
          type: 'success',
          text: `Payment In ${res.payment.paymentNumber} of ${formatBHD(res.payment.amount)} credited to ${res.payment.destinationSource === 'cash' ? 'Shop Cash' : 'Bank'} successfully.`,
        });
        // Reset form
        setPayInAmount('');
        setPayInReference('');
        setPayInNotes('');
        setPayInCustomerId('');
        setPayInCustomerSearch('');
        setPayInSupplierId('');
        setPayInSupplierSearch('');
        setPayInCustomPartyName('');
        setPayInTab('history');
      } else {
        setFeedbackMessage({ type: 'error', text: res.error || 'Failed to save Payment In transaction.' });
      }
    } catch (err: any) {
      setFeedbackMessage({ type: 'error', text: err?.message || 'Unexpected error occurred.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Payment Out submission
  const handleCreatePaymentOut = (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = parseFloat(payOutAmount);
    if (isNaN(numAmount) || numAmount <= 0) {
      setFeedbackMessage({ type: 'error', text: 'Please enter a valid amount greater than 0.000 BHD.' });
      return;
    }

    let partyName = '';
    let partyPhone = '';
    let partyId = undefined;
    if (payOutPartyType === 'supplier') {
      const sup = state.suppliers.find((s) => s.id === payOutSupplierId);
      if (sup) {
        partyName = sup.companyName || sup.name || 'Supplier';
        partyPhone = sup.phone;
        partyId = sup.id;
      } else if (payOutSupplierSearch.trim()) {
        partyName = payOutSupplierSearch.trim();
      }
    } else if (payOutPartyType === 'customer') {
      const cust = state.customers.find((c) => c.id === payOutCustomerId);
      if (cust) {
        partyName = cust.name;
        partyPhone = cust.phone;
        partyId = cust.id;
      } else if (payOutCustomerSearch.trim()) {
        partyName = payOutCustomerSearch.trim();
      }
    } else if (payOutPartyType === 'other') {
      partyName = payOutCustomPartyName.trim();
    }

    setIsSubmitting(true);
    try {
      const res = storage.addBusinessPayment({
        direction: 'out',
        amount: numAmount,
        date: payOutDate,
        destinationSource: payOutSource,
        paymentMethod: payOutMethod,
        partyType: payOutPartyType === 'none' ? undefined : payOutPartyType,
        partyId,
        partyName: partyName || undefined,
        partyPhone: partyPhone || undefined,
        reference: payOutReference.trim() || undefined,
        notes: payOutNotes.trim() || undefined,
      });

      if (res.success && res.payment) {
        setFeedbackMessage({
          type: 'success',
          text: `Payment Out ${res.payment.paymentNumber} of ${formatBHD(res.payment.amount)} deducted from ${res.payment.destinationSource === 'cash' ? 'Shop Cash' : 'Bank'} successfully.`,
        });
        // Reset form
        setPayOutAmount('');
        setPayOutReference('');
        setPayOutNotes('');
        setPayOutCustomerId('');
        setPayOutCustomerSearch('');
        setPayOutSupplierId('');
        setPayOutSupplierSearch('');
        setPayOutCustomPartyName('');
        setPayOutTab('history');
      } else {
        setFeedbackMessage({ type: 'error', text: res.error || 'Failed to save Payment Out transaction.' });
      }
    } catch (err: any) {
      setFeedbackMessage({ type: 'error', text: err?.message || 'Unexpected error occurred.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const [pendingDeleteTarget, setPendingDeleteTarget] = useState<
    | { type: 'credit_note'; creditNote: CreditNote }
    | { type: 'payment'; payment: BusinessPaymentTransaction }
    | { type: 'order'; doc: BusinessOrderDocument }
    | null
  >(null);
  const [isDeletingRecord, setIsDeletingRecord] = useState(false);
  const deletingRecordRef = useRef(false);

  // Handle Credit Note deletion
  const handleDeleteCreditNote = (creditNote: CreditNote) => {
    setPendingDeleteTarget({ type: 'credit_note', creditNote });
  };

  // Handle Payment In / Out deletion
  const handleDeletePayment = (payment: BusinessPaymentTransaction) => {
    setPendingDeleteTarget({ type: 'payment', payment });
  };

  // =========================================================================
  // SALE ORDER & PROFORMA INVOICE STATE & HOOKS
  // =========================================================================

  // --- Sale Order State ---
  const [soTab, setSoTab] = useState<'create' | 'history'>('create');
  const [soDate, setSoDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [soValidUntil, setSoValidUntil] = useState<string>('');
  const [soCustomerId, setSoCustomerId] = useState<string>('');
  const [soCustomerSearch, setSoCustomerSearch] = useState<string>('');
  const [soShowCustomerDropdown, setSoShowCustomerDropdown] = useState<boolean>(false);
  const [soCustomerName, setSoCustomerName] = useState<string>('');
  const [soCustomerPhone, setSoCustomerPhone] = useState<string>('');
  const [soCustomerEmail, setSoCustomerEmail] = useState<string>('');
  const [soCustomerAddress, setSoCustomerAddress] = useState<string>('');
  const [soNotes, setSoNotes] = useState<string>('');
  const [soDiscount, setSoDiscount] = useState<string>('0');
  const [soItems, setSoItems] = useState<BusinessOrderItem[]>([]);
  const [soProductSearch, setSoProductSearch] = useState<string>('');
  const [soShowProductDropdown, setSoShowProductDropdown] = useState<boolean>(false);
  const [soHistorySearch, setSoHistorySearch] = useState<string>('');
  const [soHistoryFilter, setSoHistoryFilter] = useState<'all' | 'pending' | 'converted' | 'cancelled'>('all');

  // --- Proforma Invoice State ---
  const [piTab, setPiTab] = useState<'create' | 'history'>('create');
  const [piDate, setPiDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [piValidUntil, setPiValidUntil] = useState<string>('');
  const [piCustomerId, setPiCustomerId] = useState<string>('');
  const [piCustomerSearch, setPiCustomerSearch] = useState<string>('');
  const [piShowCustomerDropdown, setPiShowCustomerDropdown] = useState<boolean>(false);
  const [piCustomerName, setPiCustomerName] = useState<string>('');
  const [piCustomerPhone, setPiCustomerPhone] = useState<string>('');
  const [piCustomerEmail, setPiCustomerEmail] = useState<string>('');
  const [piCustomerAddress, setPiCustomerAddress] = useState<string>('');
  const [piNotes, setPiNotes] = useState<string>('');
  const [piDiscount, setPiDiscount] = useState<string>('0');
  const [piItems, setPiItems] = useState<BusinessOrderItem[]>([]);
  const [piProductSearch, setPiProductSearch] = useState<string>('');
  const [piShowProductDropdown, setPiShowProductDropdown] = useState<boolean>(false);
  const [piHistorySearch, setPiHistorySearch] = useState<string>('');
  const [piHistoryFilter, setPiHistoryFilter] = useState<'all' | 'pending' | 'converted' | 'cancelled'>('all');

  // Dropdown container refs for outside-click detection
  const creditCustomerRef = useRef<HTMLDivElement>(null);
  const creditProductRef = useRef<HTMLDivElement>(null);
  const payInCustomerRef = useRef<HTMLDivElement>(null);
  const payInSupplierRef = useRef<HTMLDivElement>(null);
  const payOutCustomerRef = useRef<HTMLDivElement>(null);
  const payOutSupplierRef = useRef<HTMLDivElement>(null);
  const soCustomerRef = useRef<HTMLDivElement>(null);
  const soProductRef = useRef<HTMLDivElement>(null);
  const piCustomerRef = useRef<HTMLDivElement>(null);
  const piProductRef = useRef<HTMLDivElement>(null);

  // Close any open dropdown when clicking outside
  useEffect(() => {
    const handleDocumentClick = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (creditCustomerRef.current && !creditCustomerRef.current.contains(target)) {
        setShowCustomerDropdown(false);
      }
      if (creditProductRef.current && !creditProductRef.current.contains(target)) {
        setShowProductDropdown(false);
      }
      if (payInCustomerRef.current && !payInCustomerRef.current.contains(target)) {
        setPayInShowCustomerDropdown(false);
      }
      if (payInSupplierRef.current && !payInSupplierRef.current.contains(target)) {
        setPayInShowSupplierDropdown(false);
      }
      if (payOutCustomerRef.current && !payOutCustomerRef.current.contains(target)) {
        setPayOutShowCustomerDropdown(false);
      }
      if (payOutSupplierRef.current && !payOutSupplierRef.current.contains(target)) {
        setPayOutShowSupplierDropdown(false);
      }
      if (soCustomerRef.current && !soCustomerRef.current.contains(target)) {
        setSoShowCustomerDropdown(false);
      }
      if (soProductRef.current && !soProductRef.current.contains(target)) {
        setSoShowProductDropdown(false);
      }
      if (piCustomerRef.current && !piCustomerRef.current.contains(target)) {
        setPiShowCustomerDropdown(false);
      }
      if (piProductRef.current && !piProductRef.current.contains(target)) {
        setPiShowProductDropdown(false);
      }
    };

    if (
      showCustomerDropdown ||
      showProductDropdown ||
      payInShowCustomerDropdown ||
      payInShowSupplierDropdown ||
      payOutShowCustomerDropdown ||
      payOutShowSupplierDropdown ||
      soShowCustomerDropdown ||
      soShowProductDropdown ||
      piShowCustomerDropdown ||
      piShowProductDropdown
    ) {
      document.addEventListener('mousedown', handleDocumentClick);
      document.addEventListener('touchstart', handleDocumentClick);
    }

    return () => {
      document.removeEventListener('mousedown', handleDocumentClick);
      document.removeEventListener('touchstart', handleDocumentClick);
    };
  }, [
    showCustomerDropdown,
    showProductDropdown,
    payInShowCustomerDropdown,
    payInShowSupplierDropdown,
    payOutShowCustomerDropdown,
    payOutShowSupplierDropdown,
    soShowCustomerDropdown,
    soShowProductDropdown,
    piShowCustomerDropdown,
    piShowProductDropdown,
  ]);

  // --- Convert to Sale Modal State ---
  const [convertingDoc, setConvertingDoc] = useState<BusinessOrderDocument | null>(null);
  const [convertSaleDate, setConvertSaleDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [convertPaymentMethod, setConvertPaymentMethod] = useState<string>('cash');
  const [convertPaidAmount, setConvertPaidAmount] = useState<string>('');
  const [convertSaleNotes, setConvertSaleNotes] = useState<string>('');
  const [isConverting, setIsConverting] = useState<boolean>(false);

  // --- Document Preview / Voucher Modal State ---
  const [previewDoc, setPreviewDoc] = useState<BusinessOrderDocument | null>(null);

  // --- Document Cancel Prompt State ---
  const [cancellingDoc, setCancellingDoc] = useState<BusinessOrderDocument | null>(null);
  const [cancelReasonText, setCancelReasonText] = useState<string>('');

  // Data queries
  const allSaleOrders = useMemo(() => {
    return storage.getBusinessOrders('sale_order');
  }, [state.business_orders, storage]);

  const allProformaInvoices = useMemo(() => {
    return storage.getBusinessOrders('proforma_invoice');
  }, [state.business_orders, storage]);

  const filteredSaleOrders = useMemo(() => {
    const q = soHistorySearch.trim().toLowerCase();
    return allSaleOrders.filter((o) => {
      if (soHistoryFilter !== 'all' && o.status !== soHistoryFilter) return false;
      if (!q) return true;
      return (
        o.docNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        (o.customerPhone || '').includes(q) ||
        (o.notes || '').toLowerCase().includes(q) ||
        o.items.some((it) => it.productName.toLowerCase().includes(q))
      );
    });
  }, [allSaleOrders, soHistorySearch, soHistoryFilter]);

  const filteredProformaInvoices = useMemo(() => {
    const q = piHistorySearch.trim().toLowerCase();
    return allProformaInvoices.filter((o) => {
      if (piHistoryFilter !== 'all' && o.status !== piHistoryFilter) return false;
      if (!q) return true;
      return (
        o.docNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        (o.customerPhone || '').includes(q) ||
        (o.notes || '').toLowerCase().includes(q) ||
        o.items.some((it) => it.productName.toLowerCase().includes(q))
      );
    });
  }, [allProformaInvoices, piHistorySearch, piHistoryFilter]);

  const filteredProductsForSO = useMemo(() => {
    const q = soProductSearch.trim().toLowerCase();
    if (!q) return state.products.slice(0, 8);
    return state.products
      .filter((p) => p.name.toLowerCase().includes(q) || (p.barcode || '').includes(q) || (p.sku || '').toLowerCase().includes(q))
      .slice(0, 8);
  }, [state.products, soProductSearch]);

  const filteredProductsForPI = useMemo(() => {
    const q = piProductSearch.trim().toLowerCase();
    if (!q) return state.products.slice(0, 8);
    return state.products
      .filter((p) => p.name.toLowerCase().includes(q) || (p.barcode || '').includes(q) || (p.sku || '').toLowerCase().includes(q))
      .slice(0, 8);
  }, [state.products, piProductSearch]);

  const filteredCustomersForSO = useMemo(() => {
    const q = soCustomerSearch.trim().toLowerCase();
    if (!q) return state.customers.slice(0, 15);
    return state.customers
      .filter((c) => c.name.toLowerCase().includes(q) || (c.phone || '').includes(q))
      .slice(0, 15);
  }, [state.customers, soCustomerSearch]);

  const filteredCustomersForPI = useMemo(() => {
    const q = piCustomerSearch.trim().toLowerCase();
    if (!q) return state.customers.slice(0, 15);
    return state.customers
      .filter((c) => c.name.toLowerCase().includes(q) || (c.phone || '').includes(q))
      .slice(0, 15);
  }, [state.customers, piCustomerSearch]);

  // Totals calculations
  const soTotals = useMemo(() => {
    let subtotal = 0;
    soItems.forEach((it) => {
      subtotal += it.total;
    });
    subtotal = Number(subtotal.toFixed(3));
    const disc = parseFloat(soDiscount) || 0;
    const grandTotal = Number(Math.max(0, subtotal - disc).toFixed(3));
    return { subtotal, discount: disc, grandTotal };
  }, [soItems, soDiscount]);

  const piTotals = useMemo(() => {
    let subtotal = 0;
    piItems.forEach((it) => {
      subtotal += it.total;
    });
    subtotal = Number(subtotal.toFixed(3));
    const disc = parseFloat(piDiscount) || 0;
    const grandTotal = Number(Math.max(0, subtotal - disc).toFixed(3));
    return { subtotal, discount: disc, grandTotal };
  }, [piItems, piDiscount]);

  // Item manipulation for Sale Order
  const handleAddProductToSO = (prod: Product) => {
    const existingIndex = soItems.findIndex((it) => it.productId === prod.id);
    if (existingIndex >= 0) {
      const updated = [...soItems];
      updated[existingIndex].quantity += 1;
      const rate = updated[existingIndex].rate;
      const disc = updated[existingIndex].discount || 0;
      updated[existingIndex].total = Number(((updated[existingIndex].quantity * rate) - disc).toFixed(3));
      setSoItems(updated);
    } else {
      const rate = prod.sellingPrice || 0;
      setSoItems([
        ...soItems,
        {
          productId: prod.id,
          productName: prod.name,
          barcode: prod.barcode,
          sku: prod.sku,
          quantity: 1,
          rate,
          unitCost: prod.costPrice || 0,
          discount: 0,
          total: rate,
          warranty: prod.warranty,
        },
      ]);
    }
    setSoProductSearch('');
    setSoShowProductDropdown(false);
  };

  const handleAddCustomItemToSO = () => {
    setSoItems([
      ...soItems,
      {
        productName: 'Custom Item / Service',
        quantity: 1,
        rate: 0,
        unitCost: 0,
        discount: 0,
        total: 0,
      },
    ]);
  };

  const handleUpdateSOItem = (index: number, field: keyof BusinessOrderItem, val: any) => {
    const updated = [...soItems];
    const target = { ...updated[index], [field]: val };
    const qty = Math.max(0.001, Number(target.quantity) || 0);
    const rate = Math.max(0, Number(target.rate) || 0);
    const disc = Math.max(0, Number(target.discount) || 0);
    target.total = Number(((qty * rate) - disc).toFixed(3));
    updated[index] = target;
    setSoItems(updated);
  };

  const handleRemoveSOItem = (index: number) => {
    setSoItems(soItems.filter((_, i) => i !== index));
  };

  // Item manipulation for Proforma Invoice
  const handleAddProductToPI = (prod: Product) => {
    const existingIndex = piItems.findIndex((it) => it.productId === prod.id);
    if (existingIndex >= 0) {
      const updated = [...piItems];
      updated[existingIndex].quantity += 1;
      const rate = updated[existingIndex].rate;
      const disc = updated[existingIndex].discount || 0;
      updated[existingIndex].total = Number(((updated[existingIndex].quantity * rate) - disc).toFixed(3));
      setPiItems(updated);
    } else {
      const rate = prod.sellingPrice || 0;
      setPiItems([
        ...piItems,
        {
          productId: prod.id,
          productName: prod.name,
          barcode: prod.barcode,
          sku: prod.sku,
          quantity: 1,
          rate,
          unitCost: prod.costPrice || 0,
          discount: 0,
          total: rate,
          warranty: prod.warranty,
        },
      ]);
    }
    setPiProductSearch('');
    setPiShowProductDropdown(false);
  };

  const handleAddCustomItemToPI = () => {
    setPiItems([
      ...piItems,
      {
        productName: 'Custom Item / Service',
        quantity: 1,
        rate: 0,
        unitCost: 0,
        discount: 0,
        total: 0,
      },
    ]);
  };

  const handleUpdatePIItem = (index: number, field: keyof BusinessOrderItem, val: any) => {
    const updated = [...piItems];
    const target = { ...updated[index], [field]: val };
    const qty = Math.max(0.001, Number(target.quantity) || 0);
    const rate = Math.max(0, Number(target.rate) || 0);
    const disc = Math.max(0, Number(target.discount) || 0);
    target.total = Number(((qty * rate) - disc).toFixed(3));
    updated[index] = target;
    setPiItems(updated);
  };

  const handleRemovePIItem = (index: number) => {
    setPiItems(piItems.filter((_, i) => i !== index));
  };

  // Submit Sale Order
  const handleSubmitSaleOrder = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedbackMessage(null);

    const custName = soCustomerName.trim() || soCustomerSearch.trim();
    if (!custName) {
      setFeedbackMessage({ type: 'error', text: 'Please select or enter a customer name for the Sale Order.' });
      return;
    }
    if (soItems.length === 0) {
      setFeedbackMessage({ type: 'error', text: 'Please add at least one item to the Sale Order.' });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = storage.addBusinessOrder({
        docType: 'sale_order',
        date: soDate,
        validUntil: soValidUntil.trim() || undefined,
        customerId: soCustomerId || undefined,
        customerName: custName,
        customerPhone: soCustomerPhone.trim() || undefined,
        customerEmail: soCustomerEmail.trim() || undefined,
        customerAddress: soCustomerAddress.trim() || undefined,
        items: soItems,
        discount: parseFloat(soDiscount) || 0,
        notes: soNotes.trim() || undefined,
      });

      if (res.success && res.order) {
        setFeedbackMessage({
          type: 'success',
          text: `Sale Order ${res.order.docNumber} (${formatBHD(res.order.grandTotal)}) created as a pending reservation. No stock or financial balances were modified.`,
        });
        // Reset form
        setSoItems([]);
        setSoCustomerId('');
        setSoCustomerSearch('');
        setSoCustomerName('');
        setSoCustomerPhone('');
        setSoCustomerEmail('');
        setSoCustomerAddress('');
        setSoNotes('');
        setSoDiscount('0');
        setSoTab('history');
      } else {
        setFeedbackMessage({ type: 'error', text: res.error || 'Failed to create Sale Order.' });
      }
    } catch (err: any) {
      setFeedbackMessage({ type: 'error', text: err?.message || 'Unexpected error occurred.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Submit Proforma Invoice
  const handleSubmitProformaInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedbackMessage(null);

    const custName = piCustomerName.trim() || piCustomerSearch.trim();
    if (!custName) {
      setFeedbackMessage({ type: 'error', text: 'Please select or enter a customer name for the Proforma Invoice.' });
      return;
    }
    if (piItems.length === 0) {
      setFeedbackMessage({ type: 'error', text: 'Please add at least one item to the Proforma Invoice.' });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = storage.addBusinessOrder({
        docType: 'proforma_invoice',
        date: piDate,
        validUntil: piValidUntil.trim() || undefined,
        customerId: piCustomerId || undefined,
        customerName: custName,
        customerPhone: piCustomerPhone.trim() || undefined,
        customerEmail: piCustomerEmail.trim() || undefined,
        customerAddress: piCustomerAddress.trim() || undefined,
        items: piItems,
        discount: parseFloat(piDiscount) || 0,
        notes: piNotes.trim() || undefined,
      });

      if (res.success && res.order) {
        setFeedbackMessage({
          type: 'success',
          text: `Proforma Invoice ${res.order.docNumber} (${formatBHD(res.order.grandTotal)}) generated as a formal quotation. No stock or financial balances were modified.`,
        });
        // Reset form
        setPiItems([]);
        setPiCustomerId('');
        setPiCustomerSearch('');
        setPiCustomerName('');
        setPiCustomerPhone('');
        setPiCustomerEmail('');
        setPiCustomerAddress('');
        setPiNotes('');
        setPiDiscount('0');
        setPiTab('history');
      } else {
        setFeedbackMessage({ type: 'error', text: res.error || 'Failed to generate Proforma Invoice.' });
      }
    } catch (err: any) {
      setFeedbackMessage({ type: 'error', text: err?.message || 'Unexpected error occurred.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Open Convert to Sale Modal
  const handleOpenConvertToSale = (doc: BusinessOrderDocument) => {
    if (doc.status === 'converted') {
      alert(`This document has already been converted to Sale Invoice #${doc.convertedInvoiceNumber}. Duplicate conversion is prevented.`);
      return;
    }
    if (doc.status === 'cancelled') {
      alert('Cancelled documents cannot be converted.');
      return;
    }
    setConvertingDoc(doc);
    setConvertSaleDate(new Date().toISOString().slice(0, 10));
    setConvertPaymentMethod('cash');
    setConvertPaidAmount(doc.grandTotal.toFixed(3));
    setConvertSaleNotes(`Converted from ${doc.docType === 'sale_order' ? 'Sale Order' : 'Proforma Invoice'} ${doc.docNumber}`);
  };

  // Execute Convert to Sale
  const handleExecuteConvertToSale = async () => {
    if (!convertingDoc) return;
    if (!convertSaleDate) {
      alert('Please select the actual sale date.');
      return;
    }

    const numPaid = parseFloat(convertPaidAmount);
    const finalPaid = isNaN(numPaid)
      ? convertPaymentMethod === 'credit' ? 0 : convertingDoc.grandTotal
      : Math.max(0, numPaid);

    setIsConverting(true);
    try {
      const res = await storage.convertBusinessOrderToSale({
        orderId: convertingDoc.id,
        saleDate: convertSaleDate,
        paymentMethod: convertPaymentMethod as any,
        paidAmount: finalPaid,
        customSaleNotes: convertSaleNotes,
      });

      if (res.success && res.sale) {
        setFeedbackMessage({
          type: 'success',
          text: `Successfully converted ${convertingDoc.docNumber} to official Sales Invoice #${res.sale.invoiceNumber} on date ${convertSaleDate}! Stock, reports, customer dues, and profit have been updated according to normal sales rules.`,
        });
        setConvertingDoc(null);
      } else {
        alert(res.error || 'Failed to convert document to sale.');
      }
    } catch (err: any) {
      alert(err?.message || 'Unexpected error converting document.');
    } finally {
      setIsConverting(false);
    }
  };

  // Cancel order document
  const handleExecuteCancelDocument = () => {
    if (!cancellingDoc) return;
    const res = storage.updateBusinessOrderStatus(cancellingDoc.id, 'cancelled', cancelReasonText);
    if (res.success) {
      setFeedbackMessage({
        type: 'success',
        text: `Document ${cancellingDoc.docNumber} has been marked as Cancelled.`,
      });
      setCancellingDoc(null);
      setCancelReasonText('');
    } else {
      setFeedbackMessage({ type: 'error', text: res.error || 'Failed to cancel document.' });
    }
  };

  // Delete order document
  const handleDeleteOrderDoc = (doc: BusinessOrderDocument) => {
    if (doc.status === 'converted') {
      setFeedbackMessage({
        type: 'error',
        text: 'Cannot delete a converted document. It is linked to an official Sales Invoice.',
      });
      return;
    }
    setPendingDeleteTarget({ type: 'order', doc });
  };

  const handleConfirmPendingDelete = () => {
    if (!pendingDeleteTarget || isDeletingRecord || deletingRecordRef.current) return;
    deletingRecordRef.current = true;
    setIsDeletingRecord(true);
    try {
      if (pendingDeleteTarget.type === 'credit_note') {
        const cn = pendingDeleteTarget.creditNote;
        const ok = storage.deleteCreditNote(cn.id);
        if (ok) {
          setFeedbackMessage({
            type: 'success',
            text: `Credit Note ${cn.creditNoteNumber} deleted and customer balance/stock reversed successfully.`,
          });
          setPendingDeleteTarget(null);
        } else {
          setFeedbackMessage({ type: 'error', text: 'Failed to delete Credit Note.' });
        }
      } else if (pendingDeleteTarget.type === 'payment') {
        const payment = pendingDeleteTarget.payment;
        const res = storage.deleteBusinessPayment(payment.id);
        if (res.success) {
          setFeedbackMessage({
            type: 'success',
            text: `${payment.direction === 'in' ? 'Payment In' : 'Payment Out'} ${payment.paymentNumber} deleted and balance reversed successfully.`,
          });
          setPendingDeleteTarget(null);
        } else {
          setFeedbackMessage({ type: 'error', text: res.error || 'Failed to delete transaction.' });
        }
      } else {
        const doc = pendingDeleteTarget.doc;
        const res = storage.deleteBusinessOrder(doc.id);
        if (res.success) {
          setFeedbackMessage({
            type: 'success',
            text: `Document ${doc.docNumber} deleted successfully.`,
          });
          setPendingDeleteTarget(null);
        } else {
          setFeedbackMessage({ type: 'error', text: res.error || 'Failed to delete document.' });
        }
      }
    } finally {
      deletingRecordRef.current = false;
      setIsDeletingRecord(false);
    }
  };

  if (!inline && !isOpen) return null;

  return (
    <div
      className={
        inline
          ? 'space-y-5 pb-10'
          : 'fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/70 backdrop-blur-xs animate-in fade-in overflow-y-auto'
      }
    >
      <div
        className={
          inline
            ? 'bg-white rounded-2xl shadow-sm border border-slate-200 w-full text-slate-800 flex flex-col overflow-hidden'
            : 'bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-4xl w-full text-slate-800 animate-in zoom-in-95 my-4 flex flex-col max-h-[92vh] overflow-hidden'
        }
      >
        {/* Header */}
        <div className="bg-slate-900 text-white p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600/30 border border-blue-400/30 flex items-center justify-center text-blue-400 shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black tracking-tight text-white">
                Business Transactions
              </h2>
              <p className="text-xs text-slate-400 font-medium">
                Credit Notes, Payment In / Out, Sale Orders &amp; Proforma Invoices
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {activeView !== 'menu' && (
              <button
                type="button"
                onClick={() => setActiveView('menu')}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>&larr; All Transactions</span>
              </button>
            )}
            {!inline && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* Body */}
        <div className={inline ? 'p-4 sm:p-6 bg-slate-50/40' : 'flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-50/50'}>

          {/* Feedback Banner */}
          {feedbackMessage && (
            <div
              className={`mb-4 p-3 rounded-xl border flex items-center justify-between text-xs font-semibold ${
                feedbackMessage.type === 'success'
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  : 'bg-rose-50 border-rose-300 text-rose-900'
              }`}
            >
              <div className="flex items-center gap-2">
                {feedbackMessage.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span>{feedbackMessage.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setFeedbackMessage(null)}
                className="text-slate-400 hover:text-slate-700 font-bold ml-2 cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          {/* =========================================================================
              VIEW 1: THE 5 BUSINESS TRANSACTIONS OPTIONS MENU
              1. Credit Note
              2. Payment In
              3. Payment Out
              4. Sale Order
              5. Proforma Invoice
             ========================================================================= */}
          {activeView === 'menu' && (
            <div className="space-y-4">
              <div className="text-center max-w-lg mx-auto mb-6">
                <h3 className="text-base sm:text-lg font-black text-slate-900">
                  Select a Business Transaction
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Choose a transaction type below to process commercial documents, customer adjustments, or formal vouchers.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {/* 1. Credit Note (ACTIVE / FULL FEATURE) */}
                <div
                  onClick={() => setActiveView('credit_note')}
                  className="bg-white rounded-2xl p-4 sm:p-5 border-2 border-blue-500/40 hover:border-blue-600 shadow-sm hover:shadow-md transition-all cursor-pointer group relative overflow-hidden"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="w-11 h-11 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold shrink-0 group-hover:bg-blue-600 group-hover:text-white transition-colors">
                      <FileMinus className="w-6 h-6" />
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black uppercase tracking-wider">
                      Active
                    </span>
                  </div>
                  <div className="mt-3">
                    <h4 className="text-sm font-black text-slate-900 group-hover:text-blue-700 transition-colors flex items-center gap-1.5">
                      <span>1. Credit Note</span>
                      <ChevronRight className="w-4 h-4 text-blue-600" />
                    </h4>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                      Issue manual customer credit, refund allowances, or price adjustments. Reduces sales and updates customer ledger without affecting inventory.
                    </p>
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                    <span className="font-semibold text-blue-600">Manual &amp; Return Modes</span>
                    <span>{allCreditNotes.length} recorded</span>
                  </div>
                </div>

                {/* 2. Payment In (ACTIVE) */}
                <div
                  onClick={() => {
                    setActiveView('payment_in');
                    setPayInTab('create');
                  }}
                  className="bg-white rounded-2xl p-4 sm:p-5 border-2 border-emerald-500/40 hover:border-emerald-600 shadow-sm hover:shadow-md transition-all cursor-pointer group relative overflow-hidden"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="w-11 h-11 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold shrink-0 group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                      <ArrowDownLeft className="w-6 h-6" />
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black uppercase tracking-wider">
                      Active
                    </span>
                  </div>
                  <div className="mt-3">
                    <h4 className="text-sm font-black text-slate-900 group-hover:text-emerald-700 transition-colors flex items-center gap-1.5">
                      <span>2. Payment In</span>
                      <ChevronRight className="w-4 h-4 text-emerald-600" />
                    </h4>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                      Credit incoming funds directly to Shop Cash or Bank. Enter custom amount, date, method, notes, and optional customer/supplier link.
                    </p>
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                    <span className="font-semibold text-emerald-600">Shop Cash &amp; Bank Inflow</span>
                    <span>{allPaymentInRecords.length} recorded</span>
                  </div>
                </div>

                {/* 3. Payment Out (ACTIVE) */}
                <div
                  onClick={() => {
                    setActiveView('payment_out');
                    setPayOutTab('create');
                  }}
                  className="bg-white rounded-2xl p-4 sm:p-5 border-2 border-amber-500/40 hover:border-amber-600 shadow-sm hover:shadow-md transition-all cursor-pointer group relative overflow-hidden"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="w-11 h-11 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center font-bold shrink-0 group-hover:bg-amber-600 group-hover:text-white transition-colors">
                      <ArrowUpRight className="w-6 h-6" />
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black uppercase tracking-wider">
                      Active
                    </span>
                  </div>
                  <div className="mt-3">
                    <h4 className="text-sm font-black text-slate-900 group-hover:text-amber-700 transition-colors flex items-center gap-1.5">
                      <span>3. Payment Out</span>
                      <ChevronRight className="w-4 h-4 text-amber-600" />
                    </h4>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                      Deduct outgoing disbursements directly from Shop Cash or Bank. Enter custom amount, date, method, notes, and optional supplier/customer link.
                    </p>
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                    <span className="font-semibold text-amber-600">Shop Cash &amp; Bank Outflow</span>
                    <span>{allPaymentOutRecords.length} recorded</span>
                  </div>
                </div>

                {/* 4. Sale Order */}
                <div
                  onClick={() => setActiveView('sale_order')}
                  className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 hover:border-purple-300 shadow-xs hover:shadow-sm transition-all cursor-pointer group"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="w-11 h-11 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center font-bold shrink-0 group-hover:bg-purple-600 group-hover:text-white transition-colors">
                      <ClipboardList className="w-6 h-6" />
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold uppercase tracking-wider">
                      Suite Feature
                    </span>
                  </div>
                  <div className="mt-3">
                    <h4 className="text-sm font-black text-slate-900 group-hover:text-purple-700 transition-colors flex items-center gap-1.5">
                      <span>4. Sale Order</span>
                      <ChevronRight className="w-4 h-4 text-slate-400" />
                    </h4>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                      Create customer pre-orders, confirmed order bookings, or delivery reservations prior to final invoice billing.
                    </p>
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                    <span className="font-semibold text-purple-600">Pending Orders</span>
                    <span>{allSaleOrders.filter((o) => o.status === 'pending').length} pending ({allSaleOrders.length} total)</span>
                  </div>
                </div>

                {/* 5. Proforma Invoice */}
                <div
                  onClick={() => setActiveView('proforma_invoice')}
                  className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 hover:border-indigo-300 shadow-xs hover:shadow-sm transition-all cursor-pointer group md:col-span-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center font-bold shrink-0 group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                      <FileText className="w-6 h-6" />
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold uppercase tracking-wider">
                      Suite Feature
                    </span>
                  </div>
                  <div className="mt-3">
                    <h4 className="text-sm font-black text-slate-900 group-hover:text-indigo-700 transition-colors flex items-center gap-1.5">
                      <span>5. Proforma Invoice</span>
                      <ChevronRight className="w-4 h-4 text-slate-400" />
                    </h4>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                      Generate quotations and preliminary commercial proforma invoices with payment terms, validity dates, and itemized specs without affecting inventory or ledger accounting.
                    </p>
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                    <span className="font-semibold text-indigo-600">Pending Estimates</span>
                    <span>{allProformaInvoices.filter((o) => o.status === 'pending').length} pending ({allProformaInvoices.length} total)</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* =========================================================================
              VIEW 2: CREDIT NOTE FEATURE (FULLY IMPLEMENTED & COMPLIANT)
             ========================================================================= */}
          {activeView === 'credit_note' && (
            <div className="space-y-4">
              
              {/* Tab Navigation (Issue Credit Note vs Credit Note History) */}
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCreditTab('create')}
                    className={`px-3 py-1.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
                      creditTab === 'create'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    + Issue Credit Note
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreditTab('history')}
                    className={`px-3 py-1.5 rounded-xl font-bold text-xs transition-all cursor-pointer flex items-center gap-1.5 ${
                      creditTab === 'history'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>Credit Note History ({allCreditNotes.length})</span>
                  </button>
                </div>

                <div className="text-[11px] text-slate-500 font-mono hidden sm:block">
                  Next #: <strong className="text-blue-700">{storage.generateNextCreditNoteNumber()}</strong>
                </div>
              </div>

              {/* TAB 1: CREATE CREDIT NOTE */}
              {creditTab === 'create' && (
                <form onSubmit={handleSubmitCreditNote} className="space-y-4">

                  {/* Informational Policy Notice */}
                  <div className="p-3 bg-blue-50/80 rounded-xl border border-blue-200 text-xs text-blue-900 flex items-start gap-2.5">
                    <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <div className="font-bold">Credit Note Policy &amp; Rules:</div>
                      <div className="text-[11px] text-blue-800">
                        • Manual Credit Note reduces the selected date's sales total and adjusts customer ledger balance.
                        <br />
                        • Inventory stock is <strong>NOT</strong> reduced. Stock is adjusted only if you explicitly choose to record returned items below.
                        <br />
                        • Customer and invoice selection are completely optional.
                      </div>
                    </div>
                  </div>

                  {/* Form Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

                    {/* 1. Customer Selection (Optional) */}
                    <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-2 relative">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                          <span>Customer</span>
                          <span className="text-[10px] text-slate-400 font-normal">(Optional)</span>
                        </label>
                        {selectedCustomer && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCustomerId('');
                              setSelectedInvoiceNumber('');
                              setCustomerSearchQuery('');
                            }}
                            className="text-[10px] text-rose-600 hover:underline font-semibold cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </div>

                      {selectedCustomer ? (
                        <div className="p-2.5 bg-blue-50/70 rounded-lg border border-blue-200 text-xs">
                          <div className="font-bold text-slate-900">{selectedCustomer.name}</div>
                          <div className="text-[11px] text-slate-500 font-mono mt-0.5 flex flex-wrap gap-x-2">
                            <span>Phone: {selectedCustomer.phone}</span>
                            {selectedCustomer.cprNumber && <span>CPR: {selectedCustomer.cprNumber}</span>}
                          </div>
                          <div className="mt-1.5 pt-1.5 border-t border-blue-200/60 flex items-center justify-between text-[11px]">
                            <span className="text-slate-600">Current Due:</span>
                            <span className="font-mono font-bold text-rose-700">
                              {formatBHD(selectedCustomer.dueBalance ?? selectedCustomer.balanceDue ?? 0)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-slate-600">Advance Balance:</span>
                            <span className="font-mono font-bold text-blue-700">
                              {formatBHD(selectedCustomer.advanceBalance || 0)}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div ref={creditCustomerRef} className="relative">
                          <div className="flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500">
                            <Search className="w-3.5 h-3.5 text-slate-400 ml-2.5" />
                            <input
                              type="text"
                              value={customerSearchQuery}
                              onChange={(e) => {
                                setCustomerSearchQuery(e.target.value);
                                setShowCustomerDropdown(true);
                              }}
                              onFocus={() => setShowCustomerDropdown(true)}
                              onClick={() => setShowCustomerDropdown(true)}
                              placeholder="Search customer by name or phone..."
                              className="w-full px-2.5 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:outline-none"
                            />
                          </div>

                          {showCustomerDropdown && (
                            <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto">
                              <div
                                onClick={() => {
                                  setSelectedCustomerId('');
                                  setShowCustomerDropdown(false);
                                  setCustomerSearchQuery('');
                                }}
                                className="px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer border-b border-slate-100"
                              >
                                None (General Walk-in Customer)
                              </div>
                              {filteredCustomers.map((c) => (
                                <div
                                  key={c.id}
                                  onClick={() => {
                                    setSelectedCustomerId(c.id);
                                    setShowCustomerDropdown(false);
                                    setCustomerSearchQuery('');
                                  }}
                                  className="px-3 py-2 text-xs hover:bg-blue-50 cursor-pointer border-b border-slate-50 flex items-center justify-between"
                                >
                                  <div>
                                    <div className="font-bold text-slate-800">{c.name}</div>
                                    <div className="text-[10px] text-slate-400 font-mono">{c.phone}</div>
                                  </div>
                                  <div className="text-right">
                                    <div className="text-[10px] text-slate-400">Due:</div>
                                    <div className="text-xs font-mono font-bold text-rose-700">
                                      {formatBHD(c.dueBalance ?? c.balanceDue ?? 0)}
                                    </div>
                                  </div>
                                </div>
                              ))}
                              {filteredCustomers.length === 0 && (
                                <div className="p-3 text-center text-xs text-slate-400 italic">
                                  No customer found matching "{customerSearchQuery}"
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* 2. Related Invoice (Optional) */}
                    <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-2">
                      <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                        <span>Related Invoice #</span>
                        <span className="text-[10px] text-slate-400 font-normal">(Optional)</span>
                      </label>

                      {customerInvoices.length > 0 ? (
                        <select
                          value={selectedInvoiceNumber}
                          onChange={(e) => {
                            setSelectedInvoiceNumber(e.target.value);
                            setCustomInvoiceNumber('');
                          }}
                          className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-800 focus:outline-none focus:border-blue-500"
                        >
                          <option value="">None / Standalone Credit Note</option>
                          {customerInvoices.map((inv) => (
                            <option key={inv.id} value={inv.invoiceNumber}>
                              {inv.invoiceNumber} — {formatBHD(inv.grandTotal)} (Due: {formatBHD(inv.dueAmount || 0)}) [{inv.date.slice(0, 10)}]
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={customInvoiceNumber}
                          onChange={(e) => setCustomInvoiceNumber(e.target.value)}
                          placeholder="e.g. INV-10025 (Optional)"
                          className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500"
                        />
                      )}

                      <div className="text-[11px] text-slate-400">
                        {customerInvoices.length > 0
                          ? 'Select from customer invoice history or leave blank for a general credit note.'
                          : 'Manually specify an invoice reference or leave empty.'}
                      </div>
                    </div>

                    {/* 3. Custom Credit Amount (Mandatory, supports any decimal) */}
                    <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-2">
                      <label className="text-xs font-bold text-slate-700 flex items-center justify-between">
                        <span>Credit Amount (BHD) *</span>
                        <span className="text-[10px] text-blue-600 font-semibold">Any decimal allowed</span>
                      </label>

                      <div className="relative">
                        <input
                          type="number"
                          step="0.001"
                          min="0.001"
                          required
                          value={creditAmount}
                          onChange={(e) => setCreditAmount(e.target.value)}
                          placeholder="e.g. 2.000, 5.500, 10.000"
                          className="w-full pl-3 pr-16 py-2 bg-white border border-slate-300 rounded-lg text-sm font-mono font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
                        />
                        <span className="absolute right-3 top-2.5 text-xs font-bold text-slate-400">
                          BHD
                        </span>
                      </div>

                      {/* Quick Amount Presets */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="text-[10px] text-slate-400">Presets:</span>
                        {[1, 2, 5, 10, 20, 50].map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => setCreditAmount(amt.toFixed(3))}
                            className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-mono font-bold transition-colors cursor-pointer"
                          >
                            +{amt} BD
                          </button>
                        ))}
                        {selectedCustomer && (selectedCustomer.dueBalance ?? selectedCustomer.balanceDue ?? 0) > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              const due = selectedCustomer.dueBalance ?? selectedCustomer.balanceDue ?? 0;
                              setCreditAmount(due.toFixed(3));
                            }}
                            className="px-2 py-0.5 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-mono font-bold transition-colors cursor-pointer border border-rose-200"
                          >
                            Full Due ({formatBHD(selectedCustomer.dueBalance ?? selectedCustomer.balanceDue ?? 0)})
                          </button>
                        )}
                      </div>
                    </div>

                    {/* 4. Credit Date */}
                    <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-2">
                      <label className="text-xs font-bold text-slate-700 flex items-center justify-between">
                        <span>Credit Note Date *</span>
                        <span className="text-[10px] text-slate-400 font-mono">Deducts from this day's sales</span>
                      </label>

                      <div className="relative">
                        <input
                          type="date"
                          required
                          value={creditDate}
                          onChange={(e) => setCreditDate(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
                        />
                      </div>
                      <div className="text-[11px] text-slate-400">
                        The Credit Note will reduce the sales total for the chosen date.
                      </div>
                    </div>

                    {/* 5. Reason for Credit */}
                    <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-2">
                      <label className="text-xs font-bold text-slate-700">
                        Reason for Credit *
                      </label>
                      <select
                        value={creditReasonPreset}
                        onChange={(e) => setCreditReasonPreset(e.target.value)}
                        className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:border-blue-500"
                      >
                        <option value="Price Adjustment / Discount">Price Adjustment / Discount</option>
                        <option value="Customer Goodwill / Concession">Customer Goodwill / Concession</option>
                        <option value="Defective / Damaged Item Allowance">Defective / Damaged Item Allowance</option>
                        <option value="Billing Correction / Overcharge">Billing Correction / Overcharge</option>
                        <option value="Sales Return / Product Return">Sales Return / Product Return</option>
                        <option value="Warranty Settlement">Warranty Settlement</option>
                        <option value="Other">Other (Custom Reason)</option>
                      </select>

                      {creditReasonPreset === 'Other' && (
                        <input
                          type="text"
                          required
                          value={customReason}
                          onChange={(e) => setCustomReason(e.target.value)}
                          placeholder="Type custom reason..."
                          className="w-full px-3 py-1.5 mt-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:border-blue-500"
                        />
                      )}
                    </div>

                    {/* 6. Remarks / Notes */}
                    <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-2">
                      <label className="text-xs font-bold text-slate-700 flex items-center justify-between">
                        <span>Notes / Particulars</span>
                        <span className="text-[10px] text-slate-400 font-normal">(Optional)</span>
                      </label>
                      <textarea
                        value={creditNotes}
                        onChange={(e) => setCreditNotes(e.target.value)}
                        rows={2}
                        placeholder="Additional remarks, approval note, or justification..."
                        className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>

                  {/* =========================================================================
                      OPTIONAL: Product Return Section (Stock Adjustment ONLY if Checked)
                     ========================================================================= */}
                  <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          id="includeProductReturn"
                          checked={includeProductReturn}
                          onChange={(e) => setIncludeProductReturn(e.target.checked)}
                          className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                        />
                        <label htmlFor="includeProductReturn" className="text-xs font-bold text-slate-800 cursor-pointer select-none">
                          Record Product Return (Adjust Inventory Stock)
                        </label>
                      </div>
                      <span className="text-[10px] text-slate-400">Optional</span>
                    </div>

                    {!includeProductReturn ? (
                      <div className="text-[11px] text-slate-500 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                        <strong className="text-slate-700">Financial Credit Note:</strong> No inventory items are selected. Inventory stock will <strong>NOT</strong> be changed.
                      </div>
                    ) : (
                      <div className="space-y-3 pt-2 border-t border-slate-100">
                        <div className="text-[11px] text-emerald-800 bg-emerald-50 p-2 rounded-lg border border-emerald-200">
                          Returned goods will be restored back to shop inventory with movement type <code>return</code>.
                        </div>

                        {/* Product Search */}
                        <div ref={creditProductRef} className="relative">
                          <div className="flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden focus-within:border-blue-500">
                            <Search className="w-3.5 h-3.5 text-slate-400 ml-2.5" />
                            <input
                              type="text"
                              value={productSearch}
                              onChange={(e) => {
                                setProductSearch(e.target.value);
                                setShowProductDropdown(true);
                              }}
                              onFocus={() => setShowProductDropdown(true)}
                              onClick={() => setShowProductDropdown(true)}
                              placeholder="Search product from inventory to add as returned item..."
                              className="w-full px-2.5 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:outline-none"
                            />
                          </div>

                          {showProductDropdown && (
                            <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto">
                              {filteredProducts.map((p) => (
                                <div
                                  key={p.id}
                                  onClick={() => handleAddReturnProduct(p)}
                                  className="px-3 py-2 text-xs hover:bg-blue-50 cursor-pointer border-b border-slate-50 flex items-center justify-between"
                                >
                                  <div>
                                    <div className="font-bold text-slate-800">{p.name}</div>
                                    <div className="text-[10px] text-slate-400 font-mono">
                                      SKU: {p.sku || p.code || 'N/A'} &bull; Current Stock: {p.stock || 0}
                                    </div>
                                  </div>
                                  <div className="font-mono font-bold text-slate-800">
                                    {formatBHD(p.sellingPrice)}
                                  </div>
                                </div>
                              ))}
                              {filteredProducts.length === 0 && (
                                <div className="p-3 text-center text-xs text-slate-400 italic">
                                  No product found
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Selected Return Items Table */}
                        {returnItems.length > 0 && (
                          <div className="border border-slate-200 rounded-xl overflow-hidden">
                            <table className="w-full text-left text-xs border-collapse">
                              <thead>
                                <tr className="bg-slate-100 text-slate-600 text-[10px] uppercase font-bold">
                                  <th className="py-2 px-3">Product Name</th>
                                  <th className="py-2 px-3 text-center w-24">Return Qty</th>
                                  <th className="py-2 px-3 text-right w-28">Rate (BHD)</th>
                                  <th className="py-2 px-3 text-right w-28">Total</th>
                                  <th className="py-2 px-3 text-center w-12">Action</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 text-slate-700">
                                {returnItems.map((item, idx) => (
                                  <tr key={idx} className="hover:bg-slate-50">
                                    <td className="py-2 px-3 font-semibold text-slate-800">
                                      {item.productName}
                                    </td>
                                    <td className="py-2 px-3 text-center">
                                      <input
                                        type="number"
                                        min="1"
                                        value={item.quantity}
                                        onChange={(e) => handleUpdateItemQuantity(idx, parseInt(e.target.value) || 1)}
                                        className="w-16 px-1.5 py-1 text-center font-mono border border-slate-300 rounded text-xs"
                                      />
                                    </td>
                                    <td className="py-2 px-3 text-right font-mono">
                                      <input
                                        type="number"
                                        step="0.001"
                                        min="0"
                                        value={item.unitPrice}
                                        onChange={(e) => handleUpdateItemRate(idx, parseFloat(e.target.value) || 0)}
                                        className="w-20 px-1.5 py-1 text-right font-mono border border-slate-300 rounded text-xs"
                                      />
                                    </td>
                                    <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                                      {formatBHD(item.total)}
                                    </td>
                                    <td className="py-2 px-3 text-center">
                                      <button
                                        type="button"
                                        onClick={() => handleUpdateItemQuantity(idx, 0)}
                                        className="text-rose-600 hover:text-rose-800 text-xs font-bold cursor-pointer"
                                      >
                                        ✕
                                      </button>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Submission Action Bar */}
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-slate-200">
                    <div className="text-xs text-slate-500">
                      Credit Note will be permanently recorded with number{' '}
                      <span className="font-mono font-bold text-blue-800">
                        {storage.generateNextCreditNoteNumber()}
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5 w-full sm:w-auto">
                      <button
                        type="button"
                        onClick={() => setActiveView('menu')}
                        className="flex-1 sm:flex-none px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="flex-1 sm:flex-none px-6 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold text-xs shadow-xs transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <FileMinus className="w-4 h-4" />
                        <span>{isSubmitting ? 'Recording...' : 'Issue Credit Note'}</span>
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {/* TAB 2: CREDIT NOTE HISTORY & AUDIT LOG */}
              {creditTab === 'history' && (
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="relative flex-1 max-w-sm">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        value={historySearch}
                        onChange={(e) => setHistorySearch(e.target.value)}
                        placeholder="Search history by CN#, customer, invoice, reason..."
                        className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-xl text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div className="text-xs font-semibold text-slate-600">
                      Total Credit Notes: <strong className="text-blue-800">{filteredHistory.length}</strong> &bull; Total Amount:{' '}
                      <strong className="text-rose-700 font-mono">
                        {formatBHD(filteredHistory.reduce((sum, cn) => sum + (cn.amount || 0), 0))}
                      </strong>
                    </div>
                  </div>

                  {filteredHistory.length > 0 ? (
                    <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-100 text-slate-700 text-[10px] uppercase font-bold border-b border-slate-200">
                            <th className="py-2.5 px-3">CN #</th>
                            <th className="py-2.5 px-3">Date</th>
                            <th className="py-2.5 px-3">Customer</th>
                            <th className="py-2.5 px-3">Ref Invoice</th>
                            <th className="py-2.5 px-3">Reason &amp; Notes</th>
                            <th className="py-2.5 px-3 text-center">Type</th>
                            <th className="py-2.5 px-3 text-right">Credit Amount</th>
                            <th className="py-2.5 px-3 text-center">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-slate-700 text-[11px]">
                          {filteredHistory.map((cn) => (
                            <tr key={cn.id} className="hover:bg-slate-50/70">
                              <td className="py-2 px-3 font-mono font-bold text-blue-800 whitespace-nowrap">
                                {cn.creditNoteNumber}
                              </td>
                              <td className="py-2 px-3 font-mono text-slate-500 whitespace-nowrap">
                                {cn.date}
                              </td>
                              <td className="py-2 px-3">
                                <div className="font-semibold text-slate-900">
                                  {cn.customerName || 'General Customer'}
                                </div>
                                {cn.customerPhone && (
                                  <div className="text-[10px] text-slate-400 font-mono">
                                    {cn.customerPhone}
                                  </div>
                                )}
                              </td>
                              <td className="py-2 px-3 font-mono text-slate-600">
                                {cn.invoiceNumber || '—'}
                              </td>
                              <td className="py-2 px-3 max-w-xs">
                                <div className="font-medium text-slate-800">{cn.reason}</div>
                                {cn.notes && (
                                  <div className="text-[10px] text-slate-400 truncate">
                                    {cn.notes}
                                  </div>
                                )}
                              </td>
                              <td className="py-2 px-3 text-center whitespace-nowrap">
                                {cn.hasProductReturn ? (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                    Stock Return ({cn.items?.length || 0})
                                  </span>
                                ) : (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                                    Manual Financial
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-right font-mono font-bold text-rose-700 whitespace-nowrap">
                                -{formatBHD(cn.amount)}
                              </td>
                              <td className="py-2 px-3 text-center whitespace-nowrap">
                                {canDeleteHistoryItem && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteCreditNote(cn)}
                                    title="Delete Credit Note & Reverse Balance"
                                    className="p-1 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-slate-400 italic text-xs">
                      No credit note records found.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* =========================================================================
              VIEWS 2, 3, 4, 5: PLACEHOLDERS FOR UPCOMING MODULES
              (Per prompt instruction: "Do not start Payment In, Payment Out,
               Sale Order or Proforma Invoice implementation yet.")
             ========================================================================= */}
          {/* =========================================================================
              VIEW 2: PAYMENT IN (ACTIVE)
             ========================================================================= */}
          {activeView === 'payment_in' && (
            <div className="space-y-4">
              {/* Top View Header & Navigation */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
                    <ArrowDownLeft className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                      <span>Payment In</span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                        Cash &amp; Bank Inflow
                      </span>
                    </h3>
                    <p className="text-xs text-slate-500">
                      Credit incoming funds directly to Shop Cash or Bank balance without altering sales revenue.
                    </p>
                  </div>
                </div>

                {/* Sub-tabs */}
                <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl shrink-0 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setPayInTab('create')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      payInTab === 'create'
                        ? 'bg-white text-emerald-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    + New Payment In
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayInTab('history')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      payInTab === 'history'
                        ? 'bg-white text-emerald-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>History</span>
                    <span className="px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-800 text-[10px]">
                      {allPaymentInRecords.length}
                    </span>
                  </button>
                </div>
              </div>

              {/* Live Funds Status Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-slate-900 rounded-xl text-white shadow-inner">
                <div className="p-2.5 rounded-lg bg-slate-800/80 border border-slate-700/50">
                  <div className="text-[11px] text-slate-400 font-semibold flex items-center justify-between">
                    <span>Shop Cash (Till)</span>
                    <Wallet className="w-3.5 h-3.5 text-emerald-400" />
                  </div>
                  <div className="text-base font-black font-mono text-emerald-400 mt-1">
                    {formatBHD(cashBankSummary.mainShopCashBalance)}
                  </div>
                  <div className="text-[10px] text-slate-400">Current counter drawer cash</div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-800/80 border border-slate-700/50">
                  <div className="text-[11px] text-slate-400 font-semibold flex items-center justify-between">
                    <span>Bank Account</span>
                    <Landmark className="w-3.5 h-3.5 text-blue-400" />
                  </div>
                  <div className="text-base font-black font-mono text-blue-400 mt-1">
                    {formatBHD(cashBankSummary.bankBalance)}
                  </div>
                  <div className="text-[10px] text-slate-400">BenefitPay &amp; bank ledger</div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-800/80 border border-slate-700/50">
                  <div className="text-[11px] text-slate-400 font-semibold flex items-center justify-between">
                    <span>Total Available Funds</span>
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  </div>
                  <div className="text-base font-black font-mono text-white mt-1">
                    {formatBHD(cashBankSummary.totalCashAvailable)}
                  </div>
                  <div className="text-[10px] text-slate-400">Cash + Bank + Field balances</div>
                </div>
              </div>

              {/* SUB-TAB 1: CREATE PAYMENT IN */}
              {payInTab === 'create' && (
                <form onSubmit={handleCreatePaymentIn} className="space-y-4">
                  {/* Card: Primary Parameters */}
                  <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-4 shadow-2xs">
                    
                    {/* Destination Selection (Shop Cash or Bank) */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        Destination Account <span className="text-rose-500">*</span>
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setPayInDestination('cash');
                            setPayInMethod('cash');
                          }}
                          className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer flex items-center justify-between ${
                            payInDestination === 'cash'
                              ? 'border-emerald-600 bg-emerald-50/50 text-emerald-950 shadow-xs'
                              : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold ${
                              payInDestination === 'cash' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-500'
                            }`}>
                              <Wallet className="w-4 h-4" />
                            </div>
                            <div>
                              <div className="text-xs font-black">Shop Cash (Drawer Till)</div>
                              <div className="text-[10px] text-slate-500">Adds directly to till cash balance</div>
                            </div>
                          </div>
                          {payInDestination === 'cash' && (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setPayInDestination('bank');
                            setPayInMethod('benefit_pay');
                          }}
                          className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer flex items-center justify-between ${
                            payInDestination === 'bank'
                              ? 'border-blue-600 bg-blue-50/50 text-blue-950 shadow-xs'
                              : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold ${
                              payInDestination === 'bank' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500'
                            }`}>
                              <Landmark className="w-4 h-4" />
                            </div>
                            <div>
                              <div className="text-xs font-black">Bank Account</div>
                              <div className="text-[10px] text-slate-500">Adds to BenefitPay / Bank balance</div>
                            </div>
                          </div>
                          {payInDestination === 'bank' && (
                            <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Amount, Date & Payment Method */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Amount (BHD) <span className="text-rose-500">*</span>
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            step="0.001"
                            min="0.001"
                            required
                            placeholder="0.000"
                            value={payInAmount}
                            onChange={(e) => setPayInAmount(e.target.value)}
                            className="w-full px-3 py-2 pl-8 border border-slate-300 rounded-xl text-sm font-mono font-bold focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                          />
                          <span className="absolute left-2.5 top-2.5 text-xs text-slate-400 font-bold">BD</span>
                        </div>
                        <div className="text-[10px] text-slate-400 mt-1">Exact custom amount (3 decimals)</div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Payment Date <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="date"
                          required
                          value={payInDate}
                          onChange={(e) => setPayInDate(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Payment Method <span className="text-rose-500">*</span>
                        </label>
                        <select
                          value={payInMethod}
                          onChange={(e) => setPayInMethod(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 bg-white"
                        >
                          {payInDestination === 'cash' ? (
                            <>
                              <option value="cash">Cash (Till Drawer)</option>
                              <option value="other">Other Cash Handling</option>
                            </>
                          ) : (
                            <>
                              <option value="benefit_pay">BenefitPay</option>
                              <option value="bank_transfer">Bank Transfer (IBAN)</option>
                              <option value="card">Credit / Debit Card</option>
                              <option value="cheque">Cheque</option>
                              <option value="other">Other Bank Inflow</option>
                            </>
                          )}
                        </select>
                      </div>
                    </div>

                    {/* Party Selector (Customer / Supplier / Other / None) */}
                    <div className="pt-2 border-t border-slate-100">
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-xs font-bold text-slate-700">
                          Payer / Received From <span className="text-slate-400 text-[10px] font-normal">(Optional)</span>
                        </label>
                        <div className="flex items-center gap-1.5 text-xs">
                          {(['customer', 'supplier', 'other', 'none'] as const).map((type) => (
                            <button
                              key={type}
                              type="button"
                              onClick={() => setPayInPartyType(type)}
                              className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer capitalize ${
                                payInPartyType === type
                                  ? 'bg-slate-900 text-white'
                                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                              }`}
                            >
                              {type}
                            </button>
                          ))}
                        </div>
                      </div>

                      {payInPartyType === 'customer' && (
                        <div ref={payInCustomerRef} className="relative">
                          <input
                            type="text"
                            placeholder="Search customer by name or phone..."
                            value={payInCustomerSearch}
                            onFocus={() => setPayInShowCustomerDropdown(true)}
                            onClick={() => setPayInShowCustomerDropdown(true)}
                            onChange={(e) => {
                              setPayInCustomerSearch(e.target.value);
                              setPayInCustomerId('');
                              setPayInShowCustomerDropdown(true);
                            }}
                            className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                          />
                          {payInShowCustomerDropdown && filteredCustomersForIn.length > 0 && (
                            <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-lg z-20 max-h-48 overflow-y-auto divide-y divide-slate-100">
                              {filteredCustomersForIn.map((cust) => (
                                <div
                                  key={cust.id}
                                  onClick={() => {
                                    setPayInCustomerId(cust.id);
                                    setPayInCustomerSearch(`${cust.name}${cust.phone ? ` (${cust.phone})` : ''}`);
                                    setPayInShowCustomerDropdown(false);
                                  }}
                                  className="p-2.5 hover:bg-emerald-50 cursor-pointer flex items-center justify-between text-xs"
                                >
                                  <div>
                                    <div className="font-bold text-slate-900">{cust.name}</div>
                                    <div className="text-[10px] text-slate-500">{cust.phone || 'No phone'}</div>
                                  </div>
                                  <div className="text-right text-[10px]">
                                    {((cust.dueBalance || cust.balanceDue || 0) > 0) && (
                                      <span className="text-rose-600 font-semibold font-mono">
                                        Due: {formatBHD(cust.dueBalance || cust.balanceDue || 0)}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {payInPartyType === 'supplier' && (
                        <div ref={payInSupplierRef} className="relative">
                          <input
                            type="text"
                            placeholder="Search supplier by company name or phone..."
                            value={payInSupplierSearch}
                            onFocus={() => setPayInShowSupplierDropdown(true)}
                            onClick={() => setPayInShowSupplierDropdown(true)}
                            onChange={(e) => {
                              setPayInSupplierSearch(e.target.value);
                              setPayInSupplierId('');
                              setPayInShowSupplierDropdown(true);
                            }}
                            className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                          />
                          {payInShowSupplierDropdown && filteredSuppliersForIn.length > 0 && (
                            <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-lg z-20 max-h-48 overflow-y-auto divide-y divide-slate-100">
                              {filteredSuppliersForIn.map((sup) => (
                                <div
                                  key={sup.id}
                                  onClick={() => {
                                    setPayInSupplierId(sup.id);
                                    setPayInSupplierSearch(`${sup.companyName || sup.name}${sup.phone ? ` (${sup.phone})` : ''}`);
                                    setPayInShowSupplierDropdown(false);
                                  }}
                                  className="p-2.5 hover:bg-emerald-50 cursor-pointer flex items-center justify-between text-xs"
                                >
                                  <div>
                                    <div className="font-bold text-slate-900">{sup.companyName || sup.name}</div>
                                    <div className="text-[10px] text-slate-500">{sup.phone || 'No phone'}</div>
                                  </div>
                                  <div className="text-right text-[10px]">
                                    {((sup.dueBalance || sup.balanceDue || 0) > 0) && (
                                      <span className="text-amber-600 font-semibold font-mono">
                                        Payable: {formatBHD(sup.dueBalance || sup.balanceDue || 0)}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {payInPartyType === 'other' && (
                        <input
                          type="text"
                          placeholder="Enter payer or party name (e.g. Partner, Director, Return of Deposit)..."
                          value={payInCustomPartyName}
                          onChange={(e) => setPayInCustomPartyName(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                        />
                      )}
                    </div>

                    {/* Reference & Notes */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Transaction Reference <span className="text-slate-400 text-[10px] font-normal">(Optional)</span>
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Cheque #4928, Slip #1029, BenefitPay ref..."
                          value={payInReference}
                          onChange={(e) => setPayInReference(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Notes &amp; Description <span className="text-slate-400 text-[10px] font-normal">(Optional)</span>
                        </label>
                        <input
                          type="text"
                          placeholder="Context or memo for this incoming payment..."
                          value={payInNotes}
                          onChange={(e) => setPayInNotes(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Accounting Safety Notice */}
                  <div className="p-3 bg-emerald-50/80 border border-emerald-200 rounded-xl flex items-start gap-2 text-xs text-emerald-900">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div className="leading-relaxed">
                      <span className="font-bold">Accounting Protection:</span> Payment In strictly adds funds to your selected{' '}
                      <span className="font-semibold underline">
                        {payInDestination === 'cash' ? 'Shop Cash (Till)' : 'Bank Account'}
                      </span>
                      . It will <strong>NOT</strong> generate duplicate sales or distort merchandise gross profit.
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center justify-end gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => setActiveView('menu')}
                      className="px-4 py-2 border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-xl text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting || !payInAmount || parseFloat(payInAmount) <= 0}
                      className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-sm flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      <ArrowDownLeft className="w-4 h-4" />
                      <span>
                        {isSubmitting
                          ? 'Recording Payment In...'
                          : `Credit ${payInAmount ? `${formatBHD(parseFloat(payInAmount) || 0)}` : ''} to ${
                              payInDestination === 'cash' ? 'Shop Cash' : 'Bank'
                            }`}
                      </span>
                    </button>
                  </div>
                </form>
              )}

              {/* SUB-TAB 2: PAYMENT IN HISTORY */}
              {payInTab === 'history' && (
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Search by Payment #, party, notes, reference..."
                        value={payInHistorySearch}
                        onChange={(e) => setPayInHistorySearch(e.target.value)}
                        className="w-full pl-9 pr-3 py-1.5 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div className="flex items-center gap-1.5 self-start sm:self-auto text-xs">
                      {(['all', 'cash', 'bank'] as const).map((filter) => (
                        <button
                          key={filter}
                          type="button"
                          onClick={() => setPayInHistoryFilter(filter)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize transition-colors cursor-pointer ${
                            payInHistoryFilter === filter
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {filter === 'all' ? 'All Accounts' : filter === 'cash' ? 'Shop Cash' : 'Bank'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {filteredPayInHistory.length > 0 ? (
                    <div className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-2xs">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-100 text-slate-700 text-[10px] uppercase font-bold border-b border-slate-200">
                            <th className="py-2.5 px-3">Payment #</th>
                            <th className="py-2.5 px-3">Date</th>
                            <th className="py-2.5 px-3">Destination</th>
                            <th className="py-2.5 px-3">Method</th>
                            <th className="py-2.5 px-3">Payer / Party</th>
                            <th className="py-2.5 px-3">Reference &amp; Notes</th>
                            <th className="py-2.5 px-3 text-right">Amount (BHD)</th>
                            <th className="py-2.5 px-3 text-center">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-slate-700 text-[11px]">
                          {filteredPayInHistory.map((bp) => (
                            <tr key={bp.id} className="hover:bg-slate-50/70">
                              <td className="py-2 px-3 font-mono font-bold text-emerald-800 whitespace-nowrap">
                                {bp.paymentNumber}
                              </td>
                              <td className="py-2 px-3 font-mono text-slate-500 whitespace-nowrap">
                                {bp.date}
                              </td>
                              <td className="py-2 px-3 whitespace-nowrap">
                                {bp.destinationSource === 'cash' ? (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 flex items-center gap-1 w-fit">
                                    <Wallet className="w-3 h-3" /> Shop Cash
                                  </span>
                                ) : (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800 flex items-center gap-1 w-fit">
                                    <Landmark className="w-3 h-3" /> Bank
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 capitalize whitespace-nowrap font-medium text-slate-600">
                                {bp.paymentMethod?.replace('_', ' ')}
                              </td>
                              <td className="py-2 px-3">
                                <div className="font-semibold text-slate-900">
                                  {bp.partyName || 'Direct / General'}
                                </div>
                                {bp.partyPhone && (
                                  <div className="text-[10px] text-slate-400 font-mono">
                                    {bp.partyPhone}
                                  </div>
                                )}
                              </td>
                              <td className="py-2 px-3 max-w-xs">
                                {bp.reference && (
                                  <div className="font-mono text-[10px] text-slate-500 font-medium">
                                    Ref: {bp.reference}
                                  </div>
                                )}
                                {bp.notes && (
                                  <div className="text-[11px] text-slate-600 truncate">
                                    {bp.notes}
                                  </div>
                                )}
                              </td>
                              <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700 whitespace-nowrap">
                                +{formatBHD(bp.amount)}
                              </td>
                              <td className="py-2 px-3 text-center whitespace-nowrap">
                                <div className="flex items-center justify-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedPaymentForVoucher(bp)}
                                    title="View & Print Voucher"
                                    className="p-1 text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                                  >
                                    <Printer className="w-3.5 h-3.5" />
                                  </button>
                                  {canDeleteHistoryItem && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeletePayment(bp)}
                                      title="Delete & Reverse Balance"
                                      className="p-1 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="bg-slate-50 text-slate-900 font-bold border-t border-slate-200">
                            <td colSpan={6} className="py-2 px-3 text-right text-[11px]">
                              Total Filtered Payment In:
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-emerald-700">
                              +{formatBHD(filteredPayInHistory.reduce((s, p) => s + p.amount, 0))}
                            </td>
                            <td></td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  ) : (
                    <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-slate-400 italic text-xs">
                      No Payment In records found.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* =========================================================================
              VIEW 3: PAYMENT OUT (ACTIVE)
             ========================================================================= */}
          {activeView === 'payment_out' && (
            <div className="space-y-4">
              {/* Top View Header & Navigation */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center font-bold">
                    <ArrowUpRight className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                      <span>Payment Out</span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                        Cash &amp; Bank Outflow
                      </span>
                    </h3>
                    <p className="text-xs text-slate-500">
                      Deduct outgoing disbursements directly from Shop Cash or Bank balance without altering store profit loss.
                    </p>
                  </div>
                </div>

                {/* Sub-tabs */}
                <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl shrink-0 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setPayOutTab('create')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      payOutTab === 'create'
                        ? 'bg-white text-amber-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    + New Payment Out
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayOutTab('history')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      payOutTab === 'history'
                        ? 'bg-white text-amber-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>History</span>
                    <span className="px-1.5 py-0.2 rounded-full bg-amber-100 text-amber-800 text-[10px]">
                      {allPaymentOutRecords.length}
                    </span>
                  </button>
                </div>
              </div>

              {/* Live Funds Status Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-slate-900 rounded-xl text-white shadow-inner">
                <div className="p-2.5 rounded-lg bg-slate-800/80 border border-slate-700/50">
                  <div className="text-[11px] text-slate-400 font-semibold flex items-center justify-between">
                    <span>Shop Cash (Till)</span>
                    <Wallet className="w-3.5 h-3.5 text-emerald-400" />
                  </div>
                  <div className="text-base font-black font-mono text-emerald-400 mt-1">
                    {formatBHD(cashBankSummary.mainShopCashBalance)}
                  </div>
                  <div className="text-[10px] text-slate-400">Current counter drawer cash</div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-800/80 border border-slate-700/50">
                  <div className="text-[11px] text-slate-400 font-semibold flex items-center justify-between">
                    <span>Bank Account</span>
                    <Landmark className="w-3.5 h-3.5 text-blue-400" />
                  </div>
                  <div className="text-base font-black font-mono text-blue-400 mt-1">
                    {formatBHD(cashBankSummary.bankBalance)}
                  </div>
                  <div className="text-[10px] text-slate-400">BenefitPay &amp; bank ledger</div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-800/80 border border-slate-700/50">
                  <div className="text-[11px] text-slate-400 font-semibold flex items-center justify-between">
                    <span>Total Available Funds</span>
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  </div>
                  <div className="text-base font-black font-mono text-white mt-1">
                    {formatBHD(cashBankSummary.totalCashAvailable)}
                  </div>
                  <div className="text-[10px] text-slate-400">Cash + Bank + Field balances</div>
                </div>
              </div>

              {/* SUB-TAB 1: CREATE PAYMENT OUT */}
              {payOutTab === 'create' && (
                <form onSubmit={handleCreatePaymentOut} className="space-y-4">
                  {/* Card: Primary Parameters */}
                  <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-4 shadow-2xs">
                    
                    {/* Source Selection (Shop Cash or Bank) */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        Source Account <span className="text-rose-500">*</span>
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setPayOutSource('cash');
                            setPayOutMethod('cash');
                          }}
                          className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer flex items-center justify-between ${
                            payOutSource === 'cash'
                              ? 'border-amber-600 bg-amber-50/50 text-amber-950 shadow-xs'
                              : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold ${
                              payOutSource === 'cash' ? 'bg-amber-600 text-white' : 'bg-slate-100 text-slate-500'
                            }`}>
                              <Wallet className="w-4 h-4" />
                            </div>
                            <div>
                              <div className="text-xs font-black">Shop Cash (Drawer Till)</div>
                              <div className="text-[10px] text-slate-500">Deducts directly from till cash balance</div>
                            </div>
                          </div>
                          {payOutSource === 'cash' && (
                            <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setPayOutSource('bank');
                            setPayOutMethod('bank_transfer');
                          }}
                          className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer flex items-center justify-between ${
                            payOutSource === 'bank'
                              ? 'border-blue-600 bg-blue-50/50 text-blue-950 shadow-xs'
                              : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold ${
                              payOutSource === 'bank' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500'
                            }`}>
                              <Landmark className="w-4 h-4" />
                            </div>
                            <div>
                              <div className="text-xs font-black">Bank Account</div>
                              <div className="text-[10px] text-slate-500">Deducts from BenefitPay / Bank balance</div>
                            </div>
                          </div>
                          {payOutSource === 'bank' && (
                            <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Amount, Date & Payment Method */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Amount (BHD) <span className="text-rose-500">*</span>
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            step="0.001"
                            min="0.001"
                            required
                            placeholder="0.000"
                            value={payOutAmount}
                            onChange={(e) => setPayOutAmount(e.target.value)}
                            className="w-full px-3 py-2 pl-8 border border-slate-300 rounded-xl text-sm font-mono font-bold focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
                          />
                          <span className="absolute left-2.5 top-2.5 text-xs text-slate-400 font-bold">BD</span>
                        </div>
                        <div className="text-[10px] text-slate-400 mt-1">Exact custom amount (3 decimals)</div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Payment Date <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="date"
                          required
                          value={payOutDate}
                          onChange={(e) => setPayOutDate(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Payment Method <span className="text-rose-500">*</span>
                        </label>
                        <select
                          value={payOutMethod}
                          onChange={(e) => setPayOutMethod(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-amber-500 focus:border-amber-500 bg-white"
                        >
                          {payOutSource === 'cash' ? (
                            <>
                              <option value="cash">Cash (Till Drawer)</option>
                              <option value="other">Other Cash Disbursement</option>
                            </>
                          ) : (
                            <>
                              <option value="bank_transfer">Bank Transfer (IBAN)</option>
                              <option value="benefit_pay">BenefitPay</option>
                              <option value="cheque">Cheque</option>
                              <option value="card">Credit / Debit Card</option>
                              <option value="other">Other Bank Outflow</option>
                            </>
                          )}
                        </select>
                      </div>
                    </div>

                    {/* Party Selector (Supplier / Customer / Other / None) */}
                    <div className="pt-2 border-t border-slate-100">
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-xs font-bold text-slate-700">
                          Beneficiary / Paid To <span className="text-slate-400 text-[10px] font-normal">(Optional)</span>
                        </label>
                        <div className="flex items-center gap-1.5 text-xs">
                          {(['supplier', 'customer', 'other', 'none'] as const).map((type) => (
                            <button
                              key={type}
                              type="button"
                              onClick={() => setPayOutPartyType(type)}
                              className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer capitalize ${
                                payOutPartyType === type
                                  ? 'bg-slate-900 text-white'
                                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                              }`}
                            >
                              {type}
                            </button>
                          ))}
                        </div>
                      </div>

                      {payOutPartyType === 'supplier' && (
                        <div ref={payOutSupplierRef} className="relative">
                          <input
                            type="text"
                            placeholder="Search supplier by company name or phone..."
                            value={payOutSupplierSearch}
                            onFocus={() => setPayOutShowSupplierDropdown(true)}
                            onClick={() => setPayOutShowSupplierDropdown(true)}
                            onChange={(e) => {
                              setPayOutSupplierSearch(e.target.value);
                              setPayOutSupplierId('');
                              setPayOutShowSupplierDropdown(true);
                            }}
                            className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
                          />
                          {payOutShowSupplierDropdown && filteredSuppliersForOut.length > 0 && (
                            <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-lg z-20 max-h-48 overflow-y-auto divide-y divide-slate-100">
                              {filteredSuppliersForOut.map((sup) => (
                                <div
                                  key={sup.id}
                                  onClick={() => {
                                    setPayOutSupplierId(sup.id);
                                    setPayOutSupplierSearch(`${sup.companyName || sup.name}${sup.phone ? ` (${sup.phone})` : ''}`);
                                    setPayOutShowSupplierDropdown(false);
                                  }}
                                  className="p-2.5 hover:bg-amber-50 cursor-pointer flex items-center justify-between text-xs"
                                >
                                  <div>
                                    <div className="font-bold text-slate-900">{sup.companyName || sup.name}</div>
                                    <div className="text-[10px] text-slate-500">{sup.phone || 'No phone'}</div>
                                  </div>
                                  <div className="text-right text-[10px]">
                                    {((sup.dueBalance || sup.balanceDue || 0) > 0) && (
                                      <span className="text-amber-600 font-semibold font-mono">
                                        Payable: {formatBHD(sup.dueBalance || sup.balanceDue || 0)}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {payOutPartyType === 'customer' && (
                        <div ref={payOutCustomerRef} className="relative">
                          <input
                            type="text"
                            placeholder="Search customer by name or phone..."
                            value={payOutCustomerSearch}
                            onFocus={() => setPayOutShowCustomerDropdown(true)}
                            onClick={() => setPayOutShowCustomerDropdown(true)}
                            onChange={(e) => {
                              setPayOutCustomerSearch(e.target.value);
                              setPayOutCustomerId('');
                              setPayOutShowCustomerDropdown(true);
                            }}
                            className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
                          />
                          {payOutShowCustomerDropdown && filteredCustomersForOut.length > 0 && (
                            <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-lg z-20 max-h-48 overflow-y-auto divide-y divide-slate-100">
                              {filteredCustomersForOut.map((cust) => (
                                <div
                                  key={cust.id}
                                  onClick={() => {
                                    setPayOutCustomerId(cust.id);
                                    setPayOutCustomerSearch(`${cust.name}${cust.phone ? ` (${cust.phone})` : ''}`);
                                    setPayOutShowCustomerDropdown(false);
                                  }}
                                  className="p-2.5 hover:bg-amber-50 cursor-pointer flex items-center justify-between text-xs"
                                >
                                  <div>
                                    <div className="font-bold text-slate-900">{cust.name}</div>
                                    <div className="text-[10px] text-slate-500">{cust.phone || 'No phone'}</div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {payOutPartyType === 'other' && (
                        <input
                          type="text"
                          placeholder="Enter beneficiary or payee name (e.g. Office Owner, Service Vendor, Petty Cash)..."
                          value={payOutCustomPartyName}
                          onChange={(e) => setPayOutCustomPartyName(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
                        />
                      )}
                    </div>

                    {/* Reference & Notes */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Transaction Reference <span className="text-slate-400 text-[10px] font-normal">(Optional)</span>
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Cheque #1042, Vendor Bill #881, Withdrawal slip..."
                          value={payOutReference}
                          onChange={(e) => setPayOutReference(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Notes &amp; Description <span className="text-slate-400 text-[10px] font-normal">(Optional)</span>
                        </label>
                        <input
                          type="text"
                          placeholder="Reason or memo for this disbursement..."
                          value={payOutNotes}
                          onChange={(e) => setPayOutNotes(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Accounting Safety Notice */}
                  <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-xl flex items-start gap-2 text-xs text-amber-900">
                    <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div className="leading-relaxed">
                      <span className="font-bold">Accounting Protection:</span> Payment Out strictly deducts from your selected{' '}
                      <span className="font-semibold underline">
                        {payOutSource === 'cash' ? 'Shop Cash (Till)' : 'Bank Account'}
                      </span>
                      . It will <strong>NOT</strong> generate duplicate expenses or distort store profit loss.
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center justify-end gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => setActiveView('menu')}
                      className="px-4 py-2 border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-xl text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting || !payOutAmount || parseFloat(payOutAmount) <= 0}
                      className="px-5 py-2.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-sm flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      <ArrowUpRight className="w-4 h-4" />
                      <span>
                        {isSubmitting
                          ? 'Recording Payment Out...'
                          : `Deduct ${payOutAmount ? `${formatBHD(parseFloat(payOutAmount) || 0)}` : ''} from ${
                              payOutSource === 'cash' ? 'Shop Cash' : 'Bank'
                            }`}
                      </span>
                    </button>
                  </div>
                </form>
              )}

              {/* SUB-TAB 2: PAYMENT OUT HISTORY */}
              {payOutTab === 'history' && (
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Search by Payment #, party, notes, reference..."
                        value={payOutHistorySearch}
                        onChange={(e) => setPayOutHistorySearch(e.target.value)}
                        className="w-full pl-9 pr-3 py-1.5 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                    <div className="flex items-center gap-1.5 self-start sm:self-auto text-xs">
                      {(['all', 'cash', 'bank'] as const).map((filter) => (
                        <button
                          key={filter}
                          type="button"
                          onClick={() => setPayOutHistoryFilter(filter)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize transition-colors cursor-pointer ${
                            payOutHistoryFilter === filter
                              ? 'bg-amber-600 text-white'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {filter === 'all' ? 'All Accounts' : filter === 'cash' ? 'Shop Cash' : 'Bank'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {filteredPayOutHistory.length > 0 ? (
                    <div className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-2xs">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-100 text-slate-700 text-[10px] uppercase font-bold border-b border-slate-200">
                            <th className="py-2.5 px-3">Payment #</th>
                            <th className="py-2.5 px-3">Date</th>
                            <th className="py-2.5 px-3">Source</th>
                            <th className="py-2.5 px-3">Method</th>
                            <th className="py-2.5 px-3">Beneficiary / Party</th>
                            <th className="py-2.5 px-3">Reference &amp; Notes</th>
                            <th className="py-2.5 px-3 text-right">Amount (BHD)</th>
                            <th className="py-2.5 px-3 text-center">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-slate-700 text-[11px]">
                          {filteredPayOutHistory.map((bp) => (
                            <tr key={bp.id} className="hover:bg-slate-50/70">
                              <td className="py-2 px-3 font-mono font-bold text-amber-800 whitespace-nowrap">
                                {bp.paymentNumber}
                              </td>
                              <td className="py-2 px-3 font-mono text-slate-500 whitespace-nowrap">
                                {bp.date}
                              </td>
                              <td className="py-2 px-3 whitespace-nowrap">
                                {bp.destinationSource === 'cash' ? (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 flex items-center gap-1 w-fit">
                                    <Wallet className="w-3 h-3" /> Shop Cash
                                  </span>
                                ) : (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800 flex items-center gap-1 w-fit">
                                    <Landmark className="w-3 h-3" /> Bank
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 capitalize whitespace-nowrap font-medium text-slate-600">
                                {bp.paymentMethod?.replace('_', ' ')}
                              </td>
                              <td className="py-2 px-3">
                                <div className="font-semibold text-slate-900">
                                  {bp.partyName || 'Direct Disbursement'}
                                </div>
                                {bp.partyPhone && (
                                  <div className="text-[10px] text-slate-400 font-mono">
                                    {bp.partyPhone}
                                  </div>
                                )}
                              </td>
                              <td className="py-2 px-3 max-w-xs">
                                {bp.reference && (
                                  <div className="font-mono text-[10px] text-slate-500 font-medium">
                                    Ref: {bp.reference}
                                  </div>
                                )}
                                {bp.notes && (
                                  <div className="text-[11px] text-slate-600 truncate">
                                    {bp.notes}
                                  </div>
                                )}
                              </td>
                              <td className="py-2 px-3 text-right font-mono font-bold text-rose-700 whitespace-nowrap">
                                -{formatBHD(bp.amount)}
                              </td>
                              <td className="py-2 px-3 text-center whitespace-nowrap">
                                <div className="flex items-center justify-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedPaymentForVoucher(bp)}
                                    title="View & Print Voucher"
                                    className="p-1 text-slate-400 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition-colors cursor-pointer"
                                  >
                                    <Printer className="w-3.5 h-3.5" />
                                  </button>
                                  {canDeleteHistoryItem && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeletePayment(bp)}
                                      title="Delete & Reverse Balance"
                                      className="p-1 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="bg-slate-50 text-slate-900 font-bold border-t border-slate-200">
                            <td colSpan={6} className="py-2 px-3 text-right text-[11px]">
                              Total Filtered Payment Out:
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-rose-700">
                              -{formatBHD(filteredPayOutHistory.reduce((s, p) => s + p.amount, 0))}
                            </td>
                            <td></td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  ) : (
                    <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-slate-400 italic text-xs">
                      No Payment Out records found.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* =========================================================================
              VIEW 4: SALE ORDER MODULE (FULLY IMPLEMENTED & COMPLIANT)
             ========================================================================= */}
          {activeView === 'sale_order' && (
            <div className="space-y-4">
              {/* Header & Subtabs */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setActiveView('menu')}
                    className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer transition-colors"
                    title="Back to Business Transactions"
                  >
                    <Undo2 className="w-4 h-4" />
                  </button>
                  <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center font-bold shrink-0">
                    <ClipboardList className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900 tracking-tight">
                      Sale Order (Order Booking)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Pre-orders, reservations &amp; quotations. Zero stock or financial impact until converted to sale.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-start sm:self-auto bg-slate-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setSoTab('create')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      soTab === 'create'
                        ? 'bg-white text-purple-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    + New Sale Order
                  </button>
                  <button
                    type="button"
                    onClick={() => setSoTab('history')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      soTab === 'history'
                        ? 'bg-white text-purple-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>Order History</span>
                    <span className="px-1.5 py-0.2 rounded-full bg-purple-100 text-purple-700 text-[10px] font-black">
                      {allSaleOrders.length}
                    </span>
                  </button>
                </div>
              </div>

              {/* TAB 1: CREATE SALE ORDER */}
              {soTab === 'create' && (
                <form onSubmit={handleSubmitSaleOrder} className="space-y-4">
                  {/* Customer & Dates Section */}
                  <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 space-y-4">
                    <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                      <UserCheck className="w-4 h-4 text-purple-600" />
                      <span>Customer &amp; Booking Details</span>
                    </h4>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {/* Customer Picker / Search */}
                      <div ref={soCustomerRef} className="relative md:col-span-1">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Select Existing Customer
                        </label>
                        <div className="relative">
                          <input
                            type="text"
                            placeholder="Search name or phone..."
                            value={soCustomerSearch}
                            onChange={(e) => {
                              setSoCustomerSearch(e.target.value);
                              setSoShowCustomerDropdown(true);
                              if (soCustomerId) setSoCustomerId('');
                            }}
                            onFocus={() => setSoShowCustomerDropdown(true)}
                            onClick={() => setSoShowCustomerDropdown(true)}
                            className="w-full px-3 py-2 pl-9 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-purple-500 outline-hidden"
                          />
                          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                        </div>

                        {soShowCustomerDropdown && (
                          <div className="absolute z-20 top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto">
                            {filteredCustomersForSO.length > 0 ? (
                              filteredCustomersForSO.map((c) => (
                                <div
                                  key={c.id}
                                  onClick={() => {
                                    setSoCustomerId(c.id);
                                    setSoCustomerSearch(`${c.name} (${c.phone || 'No phone'})`);
                                    setSoCustomerName(c.name);
                                    setSoCustomerPhone(c.phone || '');
                                    setSoCustomerAddress(c.address || '');
                                    setSoShowCustomerDropdown(false);
                                  }}
                                  className="px-3 py-2 hover:bg-purple-50 cursor-pointer border-b border-slate-50 text-xs"
                                >
                                  <div className="font-bold text-slate-900">{c.name}</div>
                                  <div className="text-[11px] text-slate-400 font-mono">{c.phone || 'No phone'}</div>
                                </div>
                              ))
                            ) : (
                              <div className="p-3 text-xs text-slate-400 text-center">No customer found</div>
                            )}
                            <div
                              onClick={() => setSoShowCustomerDropdown(false)}
                              className="p-1.5 text-center text-[11px] text-purple-600 bg-purple-50 font-semibold cursor-pointer border-t border-purple-100"
                            >
                              Close Dropdown
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Customer Name */}
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Customer Name <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="e.g. Ali Ahmed"
                          value={soCustomerName}
                          onChange={(e) => setSoCustomerName(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-purple-500 outline-hidden"
                        />
                      </div>

                      {/* Customer Phone */}
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Phone Number (Optional)
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. 33123456"
                          value={soCustomerPhone}
                          onChange={(e) => setSoCustomerPhone(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono focus:ring-2 focus:ring-purple-500 outline-hidden"
                        />
                      </div>

                      {/* Order Date */}
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Order Date <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="date"
                          required
                          value={soDate}
                          onChange={(e) => setSoDate(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono focus:ring-2 focus:ring-purple-500 outline-hidden"
                        />
                      </div>

                      {/* Delivery / Validity Date */}
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Expected Delivery / Valid Until
                        </label>
                        <input
                          type="date"
                          value={soValidUntil}
                          onChange={(e) => setSoValidUntil(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono focus:ring-2 focus:ring-purple-500 outline-hidden"
                        />
                      </div>

                      {/* Address / Location */}
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Customer Address / Notes
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Manama, Flat 12"
                          value={soCustomerAddress}
                          onChange={(e) => setSoCustomerAddress(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-purple-500 outline-hidden"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Line Items Section */}
                  <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
                      <div className="flex items-center gap-2">
                        <ShoppingBag className="w-4 h-4 text-purple-600" />
                        <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                          Order Items &amp; Pricing
                        </h4>
                      </div>
                      <button
                        type="button"
                        onClick={handleAddCustomItemToSO}
                        className="px-3 py-1.5 rounded-lg border border-purple-200 bg-purple-50 hover:bg-purple-100 text-purple-700 text-xs font-bold flex items-center gap-1 cursor-pointer self-start sm:self-auto"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Custom Line</span>
                      </button>
                    </div>

                    {/* Product Search Bar */}
                    <div ref={soProductRef} className="relative">
                      <input
                        type="text"
                        placeholder="Search product from inventory to add to order..."
                        value={soProductSearch}
                        onChange={(e) => {
                          setSoProductSearch(e.target.value);
                          setSoShowProductDropdown(true);
                        }}
                        onFocus={() => setSoShowProductDropdown(true)}
                        onClick={() => setSoShowProductDropdown(true)}
                        className="w-full px-3 py-2 pl-9 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-purple-500 outline-hidden"
                      />
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />

                      {soShowProductDropdown && soProductSearch.trim() && (
                        <div className="absolute z-20 top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto">
                          {filteredProductsForSO.length > 0 ? (
                            filteredProductsForSO.map((p) => (
                              <div
                                key={p.id}
                                onClick={() => handleAddProductToSO(p)}
                                className="px-3 py-2 hover:bg-purple-50 cursor-pointer border-b border-slate-50 flex items-center justify-between text-xs"
                              >
                                <div>
                                  <div className="font-bold text-slate-900">{p.name}</div>
                                  <div className="text-[10px] text-slate-400 font-mono">
                                    SKU: {p.sku || p.barcode || 'N/A'} • Stock: {p.stock ?? 0}
                                  </div>
                                </div>
                                <div className="font-mono font-bold text-purple-700">
                                  {formatBHD(p.sellingPrice || 0)}
                                </div>
                              </div>
                            ))
                          ) : (
                            <div className="p-3 text-xs text-slate-400 text-center">No product matched</div>
                          )}
                          <div
                            onClick={() => setSoShowProductDropdown(false)}
                            className="p-1.5 text-center text-[11px] text-purple-600 bg-purple-50 font-semibold cursor-pointer border-t border-purple-100"
                          >
                            Close
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Line Items Table */}
                    {soItems.length > 0 ? (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 text-slate-500 text-[10px] uppercase font-bold tracking-wider">
                            <tr>
                              <th className="p-2">Item Description</th>
                              <th className="p-2 w-20">Qty</th>
                              <th className="p-2 w-28">Rate (BHD)</th>
                              <th className="p-2 w-24">Disc (BHD)</th>
                              <th className="p-2 w-28 text-right">Total</th>
                              <th className="p-2 w-10 text-center">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-medium">
                            {soItems.map((item, idx) => (
                              <tr key={idx} className="hover:bg-slate-50/50">
                                <td className="p-2">
                                  <input
                                    type="text"
                                    value={item.productName}
                                    onChange={(e) => handleUpdateSOItem(idx, 'productName', e.target.value)}
                                    className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs font-semibold focus:ring-1 focus:ring-purple-500 outline-hidden"
                                  />
                                </td>
                                <td className="p-2">
                                  <input
                                    type="number"
                                    min="0.001"
                                    step="any"
                                    value={item.quantity}
                                    onChange={(e) => handleUpdateSOItem(idx, 'quantity', e.target.value)}
                                    className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs font-mono text-center focus:ring-1 focus:ring-purple-500 outline-hidden"
                                  />
                                </td>
                                <td className="p-2">
                                  <input
                                    type="number"
                                    min="0"
                                    step="0.001"
                                    value={item.rate}
                                    onChange={(e) => handleUpdateSOItem(idx, 'rate', e.target.value)}
                                    className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs font-mono text-right focus:ring-1 focus:ring-purple-500 outline-hidden"
                                  />
                                </td>
                                <td className="p-2">
                                  <input
                                    type="number"
                                    min="0"
                                    step="0.001"
                                    value={item.discount || 0}
                                    onChange={(e) => handleUpdateSOItem(idx, 'discount', e.target.value)}
                                    className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs font-mono text-right focus:ring-1 focus:ring-purple-500 outline-hidden"
                                  />
                                </td>
                                <td className="p-2 text-right font-mono font-bold text-slate-900">
                                  {formatBHD(item.total)}
                                </td>
                                <td className="p-2 text-center">
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveSOItem(idx)}
                                    className="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="p-6 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/50 text-slate-400 text-xs">
                        No items added yet. Search products from inventory above or click &ldquo;Add Custom Line&rdquo;.
                      </div>
                    )}
                  </div>

                  {/* Summary & Notes Section */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Notes */}
                    <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-2">
                      <label className="block text-xs font-bold text-slate-700">
                        Order Notes &amp; Terms
                      </label>
                      <textarea
                        rows={3}
                        placeholder="Add special instructions, delivery terms, deposit received notes, etc..."
                        value={soNotes}
                        onChange={(e) => setSoNotes(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-purple-500 outline-hidden"
                      />
                    </div>

                    {/* Calculation Card */}
                    <div className="bg-purple-50/50 rounded-2xl p-4 border border-purple-100 space-y-2">
                      <div className="flex justify-between text-xs text-slate-600">
                        <span>Items Subtotal:</span>
                        <span className="font-mono font-bold">{formatBHD(soTotals.subtotal)}</span>
                      </div>
                      <div className="flex justify-between items-center text-xs text-slate-600">
                        <span>Order Discount:</span>
                        <div className="flex items-center gap-1">
                          <span className="font-mono text-[11px] text-slate-400">BHD</span>
                          <input
                            type="number"
                            min="0"
                            step="0.001"
                            value={soDiscount}
                            onChange={(e) => setSoDiscount(e.target.value)}
                            className="w-24 px-2 py-1 bg-white rounded-lg border border-purple-200 text-xs font-mono text-right focus:ring-1 focus:ring-purple-500 outline-hidden"
                          />
                        </div>
                      </div>
                      <div className="pt-2 border-t border-purple-200/60 flex justify-between items-center">
                        <span className="text-xs font-black text-slate-900 uppercase tracking-wide">
                          Grand Total:
                        </span>
                        <span className="text-lg font-black font-mono text-purple-700">
                          {formatBHD(soTotals.grandTotal)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Strict Protection Notice */}
                  <div className="p-3 bg-amber-50/60 rounded-xl border border-amber-200/60 flex items-start gap-2 text-xs text-amber-900">
                    <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <p className="leading-relaxed">
                      <strong>Pending Document:</strong> Saving this Sale Order will NOT deduct stock, affect daily sales reports, alter cash/bank registers, or create customer dues until it is converted to sale.
                    </p>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center justify-end gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSoItems([]);
                        setSoCustomerName('');
                        setSoNotes('');
                      }}
                      className="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-bold cursor-pointer"
                    >
                      Clear
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting || soItems.length === 0}
                      className="px-6 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer flex items-center gap-1.5"
                    >
                      {isSubmitting ? 'Saving...' : 'Create Sale Order'}
                    </button>
                  </div>
                </form>
              )}

              {/* TAB 2: SALE ORDER HISTORY */}
              {soTab === 'history' && (
                <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden space-y-3 p-4">
                  {/* Filter & Search Bar */}
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                    <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl self-start sm:self-auto text-xs font-bold">
                      {(['all', 'pending', 'converted', 'cancelled'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setSoHistoryFilter(st)}
                          className={`px-3 py-1 rounded-lg capitalize transition-all cursor-pointer ${
                            soHistoryFilter === st
                              ? 'bg-white text-purple-700 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {st} ({allSaleOrders.filter((o) => st === 'all' || o.status === st).length})
                        </button>
                      ))}
                    </div>

                    <div className="relative w-full sm:w-64">
                      <input
                        type="text"
                        placeholder="Search order #, customer, item..."
                        value={soHistorySearch}
                        onChange={(e) => setSoHistorySearch(e.target.value)}
                        className="w-full px-3 py-1.5 pl-8 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-purple-500 outline-hidden"
                      />
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                    </div>
                  </div>

                  {/* History Table */}
                  {filteredSaleOrders.length > 0 ? (
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-500 text-[10px] uppercase font-bold tracking-wider">
                          <tr>
                            <th className="p-3">Doc # &amp; Date</th>
                            <th className="p-3">Customer</th>
                            <th className="p-3">Items</th>
                            <th className="p-3 text-right">Grand Total</th>
                            <th className="p-3 text-center">Status</th>
                            <th className="p-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredSaleOrders.map((order) => (
                            <tr key={order.id} className="hover:bg-slate-50/60 transition-colors">
                              <td className="p-3">
                                <div className="font-mono font-bold text-slate-900">{order.docNumber}</div>
                                <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                                  <Calendar className="w-3 h-3" />
                                  <span>{order.date}</span>
                                </div>
                              </td>
                              <td className="p-3">
                                <div className="font-bold text-slate-900">{order.customerName}</div>
                                {order.customerPhone && (
                                  <div className="text-[11px] text-slate-400 font-mono">{order.customerPhone}</div>
                                )}
                              </td>
                              <td className="p-3">
                                <div className="text-slate-700 font-medium">
                                  {order.items.length} line item{order.items.length > 1 ? 's' : ''}
                                </div>
                                <div className="text-[10px] text-slate-400 truncate max-w-xs">
                                  {order.items.map((it) => it.productName).join(', ')}
                                </div>
                              </td>
                              <td className="p-3 text-right font-mono font-bold text-slate-900">
                                {formatBHD(order.grandTotal)}
                              </td>
                              <td className="p-3 text-center">
                                {order.status === 'pending' && (
                                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold uppercase tracking-wider">
                                    Pending
                                  </span>
                                )}
                                {order.status === 'converted' && (
                                  <div className="inline-flex flex-col items-center">
                                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1">
                                      <CheckCircle2 className="w-3 h-3" />
                                      <span>Converted</span>
                                    </span>
                                    <span className="text-[10px] font-mono text-emerald-700 font-semibold mt-0.5">
                                      #{order.convertedInvoiceNumber}
                                    </span>
                                  </div>
                                )}
                                {order.status === 'cancelled' && (
                                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold uppercase tracking-wider">
                                    Cancelled
                                  </span>
                                )}
                              </td>
                              <td className="p-3 text-right">
                                <div className="flex items-center justify-end gap-1.5">
                                  {order.status === 'pending' && (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenConvertToSale(order)}
                                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 shadow-xs cursor-pointer transition-colors"
                                      title="Convert to Sales Invoice"
                                    >
                                      <CheckCircle2 className="w-3 h-3" />
                                      <span>Convert to Sale</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setPreviewDoc(order)}
                                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
                                    title="View / Print Document"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </button>
                                  {order.status === 'pending' && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setCancellingDoc(order);
                                        setCancelReasonText('');
                                      }}
                                      className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
                                      title="Cancel Document"
                                    >
                                      <Ban className="w-3.5 h-3.5 text-amber-600" />
                                    </button>
                                  )}
                                  {order.status !== 'converted' && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteOrderDoc(order)}
                                      className="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 hover:border-red-200 text-slate-400 hover:text-red-600 cursor-pointer"
                                      title="Delete Document"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="p-8 text-center text-slate-400 text-xs italic bg-slate-50/50 rounded-xl border border-slate-100">
                      No Sale Order records match the filter.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* =========================================================================
              VIEW 5: PROFORMA INVOICE MODULE (FULLY IMPLEMENTED & COMPLIANT)
             ========================================================================= */}
          {activeView === 'proforma_invoice' && (
            <div className="space-y-4">
              {/* Header & Subtabs */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setActiveView('menu')}
                    className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer transition-colors"
                    title="Back to Business Transactions"
                  >
                    <Undo2 className="w-4 h-4" />
                  </button>
                  <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center font-bold shrink-0">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900 tracking-tight">
                      Proforma Invoice (Commercial Quotation)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Formal estimates and price quotes with terms. Zero ledger, inventory, or cash impact until converted.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-start sm:self-auto bg-slate-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setPiTab('create')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      piTab === 'create'
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    + New Proforma Invoice
                  </button>
                  <button
                    type="button"
                    onClick={() => setPiTab('history')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      piTab === 'history'
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>Proforma History</span>
                    <span className="px-1.5 py-0.2 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-black">
                      {allProformaInvoices.length}
                    </span>
                  </button>
                </div>
              </div>

              {/* TAB 1: CREATE PROFORMA INVOICE */}
              {piTab === 'create' && (
                <form onSubmit={handleSubmitProformaInvoice} className="space-y-4">
                  {/* Customer & Quote Details */}
                  <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 space-y-4">
                    <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                      <UserCheck className="w-4 h-4 text-indigo-600" />
                      <span>Customer &amp; Commercial Terms</span>
                    </h4>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {/* Customer Picker / Search */}
                      <div ref={piCustomerRef} className="relative md:col-span-1">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Select Existing Customer
                        </label>
                        <div className="relative">
                          <input
                            type="text"
                            placeholder="Search name or phone..."
                            value={piCustomerSearch}
                            onChange={(e) => {
                              setPiCustomerSearch(e.target.value);
                              setPiShowCustomerDropdown(true);
                              if (piCustomerId) setPiCustomerId('');
                            }}
                            onFocus={() => setPiShowCustomerDropdown(true)}
                            onClick={() => setPiShowCustomerDropdown(true)}
                            className="w-full px-3 py-2 pl-9 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-indigo-500 outline-hidden"
                          />
                          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                        </div>

                        {piShowCustomerDropdown && (
                          <div className="absolute z-20 top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto">
                            {filteredCustomersForPI.length > 0 ? (
                              filteredCustomersForPI.map((c) => (
                                <div
                                  key={c.id}
                                  onClick={() => {
                                    setPiCustomerId(c.id);
                                    setPiCustomerSearch(`${c.name} (${c.phone || 'No phone'})`);
                                    setPiCustomerName(c.name);
                                    setPiCustomerPhone(c.phone || '');
                                    setPiCustomerAddress(c.address || '');
                                    setPiShowCustomerDropdown(false);
                                  }}
                                  className="px-3 py-2 hover:bg-indigo-50 cursor-pointer border-b border-slate-50 text-xs"
                                >
                                  <div className="font-bold text-slate-900">{c.name}</div>
                                  <div className="text-[11px] text-slate-400 font-mono">{c.phone || 'No phone'}</div>
                                </div>
                              ))
                            ) : (
                              <div className="p-3 text-xs text-slate-400 text-center">No customer found</div>
                            )}
                            <div
                              onClick={() => setPiShowCustomerDropdown(false)}
                              className="p-1.5 text-center text-[11px] text-indigo-600 bg-indigo-50 font-semibold cursor-pointer border-t border-indigo-100"
                            >
                              Close Dropdown
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Customer Name */}
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Customer / Organization <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="e.g. Al-Noor Trading W.L.L"
                          value={piCustomerName}
                          onChange={(e) => setPiCustomerName(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-indigo-500 outline-hidden"
                        />
                      </div>

                      {/* Customer Phone */}
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Phone Number (Optional)
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. 17123456"
                          value={piCustomerPhone}
                          onChange={(e) => setPiCustomerPhone(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono focus:ring-2 focus:ring-indigo-500 outline-hidden"
                        />
                      </div>

                      {/* Proforma Date */}
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Proforma Date <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="date"
                          required
                          value={piDate}
                          onChange={(e) => setPiDate(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono focus:ring-2 focus:ring-indigo-500 outline-hidden"
                        />
                      </div>

                      {/* Validity Date */}
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Quote Validity Date
                        </label>
                        <input
                          type="date"
                          value={piValidUntil}
                          onChange={(e) => setPiValidUntil(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono focus:ring-2 focus:ring-indigo-500 outline-hidden"
                        />
                      </div>

                      {/* Address / Company Info */}
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Address / Commercial Reg.
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Seef District, Bahrain"
                          value={piCustomerAddress}
                          onChange={(e) => setPiCustomerAddress(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-indigo-500 outline-hidden"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Line Items Section */}
                  <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
                      <div className="flex items-center gap-2">
                        <ShoppingBag className="w-4 h-4 text-indigo-600" />
                        <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                          Itemized Specification &amp; Pricing
                        </h4>
                      </div>
                      <button
                        type="button"
                        onClick={handleAddCustomItemToPI}
                        className="px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center gap-1 cursor-pointer self-start sm:self-auto"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Custom Line</span>
                      </button>
                    </div>

                    {/* Product Search Bar */}
                    <div ref={piProductRef} className="relative">
                      <input
                        type="text"
                        placeholder="Search product from inventory to quote..."
                        value={piProductSearch}
                        onChange={(e) => {
                          setPiProductSearch(e.target.value);
                          setPiShowProductDropdown(true);
                        }}
                        onFocus={() => setPiShowProductDropdown(true)}
                        onClick={() => setPiShowProductDropdown(true)}
                        className="w-full px-3 py-2 pl-9 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-indigo-500 outline-hidden"
                      />
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />

                      {piShowProductDropdown && piProductSearch.trim() && (
                        <div className="absolute z-20 top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto">
                          {filteredProductsForPI.length > 0 ? (
                            filteredProductsForPI.map((p) => (
                              <div
                                key={p.id}
                                onClick={() => handleAddProductToPI(p)}
                                className="px-3 py-2 hover:bg-indigo-50 cursor-pointer border-b border-slate-50 flex items-center justify-between text-xs"
                              >
                                <div>
                                  <div className="font-bold text-slate-900">{p.name}</div>
                                  <div className="text-[10px] text-slate-400 font-mono">
                                    SKU: {p.sku || p.barcode || 'N/A'} • Stock: {p.stock ?? 0}
                                  </div>
                                </div>
                                <div className="font-mono font-bold text-indigo-700">
                                  {formatBHD(p.sellingPrice || 0)}
                                </div>
                              </div>
                            ))
                          ) : (
                            <div className="p-3 text-xs text-slate-400 text-center">No product matched</div>
                          )}
                          <div
                            onClick={() => setPiShowProductDropdown(false)}
                            className="p-1.5 text-center text-[11px] text-indigo-600 bg-indigo-50 font-semibold cursor-pointer border-t border-indigo-100"
                          >
                            Close
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Line Items Table */}
                    {piItems.length > 0 ? (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 text-slate-500 text-[10px] uppercase font-bold tracking-wider">
                            <tr>
                              <th className="p-2">Item Description</th>
                              <th className="p-2 w-20">Qty</th>
                              <th className="p-2 w-28">Rate (BHD)</th>
                              <th className="p-2 w-24">Disc (BHD)</th>
                              <th className="p-2 w-28 text-right">Total</th>
                              <th className="p-2 w-10 text-center">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-medium">
                            {piItems.map((item, idx) => (
                              <tr key={idx} className="hover:bg-slate-50/50">
                                <td className="p-2">
                                  <input
                                    type="text"
                                    value={item.productName}
                                    onChange={(e) => handleUpdatePIItem(idx, 'productName', e.target.value)}
                                    className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs font-semibold focus:ring-1 focus:ring-indigo-500 outline-hidden"
                                  />
                                </td>
                                <td className="p-2">
                                  <input
                                    type="number"
                                    min="0.001"
                                    step="any"
                                    value={item.quantity}
                                    onChange={(e) => handleUpdatePIItem(idx, 'quantity', e.target.value)}
                                    className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs font-mono text-center focus:ring-1 focus:ring-indigo-500 outline-hidden"
                                  />
                                </td>
                                <td className="p-2">
                                  <input
                                    type="number"
                                    min="0"
                                    step="0.001"
                                    value={item.rate}
                                    onChange={(e) => handleUpdatePIItem(idx, 'rate', e.target.value)}
                                    className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs font-mono text-right focus:ring-1 focus:ring-indigo-500 outline-hidden"
                                  />
                                </td>
                                <td className="p-2">
                                  <input
                                    type="number"
                                    min="0"
                                    step="0.001"
                                    value={item.discount || 0}
                                    onChange={(e) => handleUpdatePIItem(idx, 'discount', e.target.value)}
                                    className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs font-mono text-right focus:ring-1 focus:ring-indigo-500 outline-hidden"
                                  />
                                </td>
                                <td className="p-2 text-right font-mono font-bold text-slate-900">
                                  {formatBHD(item.total)}
                                </td>
                                <td className="p-2 text-center">
                                  <button
                                    type="button"
                                    onClick={() => handleRemovePIItem(idx)}
                                    className="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="p-6 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/50 text-slate-400 text-xs">
                        No items added yet. Search products from inventory above or click &ldquo;Add Custom Line&rdquo;.
                      </div>
                    )}
                  </div>

                  {/* Summary & Notes Section */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Notes */}
                    <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-2">
                      <label className="block text-xs font-bold text-slate-700">
                        Quotation Terms &amp; Conditions
                      </label>
                      <textarea
                        rows={3}
                        placeholder="e.g. Prices valid for 15 days, payment within 30 days upon delivery, standard warranty included..."
                        value={piNotes}
                        onChange={(e) => setPiNotes(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-indigo-500 outline-hidden"
                      />
                    </div>

                    {/* Calculation Card */}
                    <div className="bg-indigo-50/50 rounded-2xl p-4 border border-indigo-100 space-y-2">
                      <div className="flex justify-between text-xs text-slate-600">
                        <span>Items Subtotal:</span>
                        <span className="font-mono font-bold">{formatBHD(piTotals.subtotal)}</span>
                      </div>
                      <div className="flex justify-between items-center text-xs text-slate-600">
                        <span>Quote Discount:</span>
                        <div className="flex items-center gap-1">
                          <span className="font-mono text-[11px] text-slate-400">BHD</span>
                          <input
                            type="number"
                            min="0"
                            step="0.001"
                            value={piDiscount}
                            onChange={(e) => setPiDiscount(e.target.value)}
                            className="w-24 px-2 py-1 bg-white rounded-lg border border-indigo-200 text-xs font-mono text-right focus:ring-1 focus:ring-indigo-500 outline-hidden"
                          />
                        </div>
                      </div>
                      <div className="pt-2 border-t border-indigo-200/60 flex justify-between items-center">
                        <span className="text-xs font-black text-slate-900 uppercase tracking-wide">
                          Grand Total:
                        </span>
                        <span className="text-lg font-black font-mono text-indigo-700">
                          {formatBHD(piTotals.grandTotal)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Strict Protection Notice */}
                  <div className="p-3 bg-amber-50/60 rounded-xl border border-amber-200/60 flex items-start gap-2 text-xs text-amber-900">
                    <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <p className="leading-relaxed">
                      <strong>Pending Document:</strong> Generating this Proforma Invoice will NOT deduct stock, affect daily sales reports, alter cash/bank registers, or create customer dues until it is converted to sale.
                    </p>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center justify-end gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPiItems([]);
                        setPiCustomerName('');
                        setPiNotes('');
                      }}
                      className="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-bold cursor-pointer"
                    >
                      Clear
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting || piItems.length === 0}
                      className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer flex items-center gap-1.5"
                    >
                      {isSubmitting ? 'Generating...' : 'Generate Proforma Invoice'}
                    </button>
                  </div>
                </form>
              )}

              {/* TAB 2: PROFORMA INVOICE HISTORY */}
              {piTab === 'history' && (
                <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden space-y-3 p-4">
                  {/* Filter & Search Bar */}
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                    <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl self-start sm:self-auto text-xs font-bold">
                      {(['all', 'pending', 'converted', 'cancelled'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setPiHistoryFilter(st)}
                          className={`px-3 py-1 rounded-lg capitalize transition-all cursor-pointer ${
                            piHistoryFilter === st
                              ? 'bg-white text-indigo-700 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {st} ({allProformaInvoices.filter((o) => st === 'all' || o.status === st).length})
                        </button>
                      ))}
                    </div>

                    <div className="relative w-full sm:w-64">
                      <input
                        type="text"
                        placeholder="Search proforma #, customer, item..."
                        value={piHistorySearch}
                        onChange={(e) => setPiHistorySearch(e.target.value)}
                        className="w-full px-3 py-1.5 pl-8 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-indigo-500 outline-hidden"
                      />
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                    </div>
                  </div>

                  {/* History Table */}
                  {filteredProformaInvoices.length > 0 ? (
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-500 text-[10px] uppercase font-bold tracking-wider">
                          <tr>
                            <th className="p-3">Doc # &amp; Date</th>
                            <th className="p-3">Customer</th>
                            <th className="p-3">Items</th>
                            <th className="p-3 text-right">Grand Total</th>
                            <th className="p-3 text-center">Status</th>
                            <th className="p-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredProformaInvoices.map((order) => (
                            <tr key={order.id} className="hover:bg-slate-50/60 transition-colors">
                              <td className="p-3">
                                <div className="font-mono font-bold text-slate-900">{order.docNumber}</div>
                                <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                                  <Calendar className="w-3 h-3" />
                                  <span>{order.date}</span>
                                </div>
                              </td>
                              <td className="p-3">
                                <div className="font-bold text-slate-900">{order.customerName}</div>
                                {order.customerPhone && (
                                  <div className="text-[11px] text-slate-400 font-mono">{order.customerPhone}</div>
                                )}
                              </td>
                              <td className="p-3">
                                <div className="text-slate-700 font-medium">
                                  {order.items.length} line item{order.items.length > 1 ? 's' : ''}
                                </div>
                                <div className="text-[10px] text-slate-400 truncate max-w-xs">
                                  {order.items.map((it) => it.productName).join(', ')}
                                </div>
                              </td>
                              <td className="p-3 text-right font-mono font-bold text-slate-900">
                                {formatBHD(order.grandTotal)}
                              </td>
                              <td className="p-3 text-center">
                                {order.status === 'pending' && (
                                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold uppercase tracking-wider">
                                    Pending
                                  </span>
                                )}
                                {order.status === 'converted' && (
                                  <div className="inline-flex flex-col items-center">
                                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1">
                                      <CheckCircle2 className="w-3 h-3" />
                                      <span>Converted</span>
                                    </span>
                                    <span className="text-[10px] font-mono text-emerald-700 font-semibold mt-0.5">
                                      #{order.convertedInvoiceNumber}
                                    </span>
                                  </div>
                                )}
                                {order.status === 'cancelled' && (
                                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold uppercase tracking-wider">
                                    Cancelled
                                  </span>
                                )}
                              </td>
                              <td className="p-3 text-right">
                                <div className="flex items-center justify-end gap-1.5">
                                  {order.status === 'pending' && (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenConvertToSale(order)}
                                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 shadow-xs cursor-pointer transition-colors"
                                      title="Convert to Sales Invoice"
                                    >
                                      <CheckCircle2 className="w-3 h-3" />
                                      <span>Convert to Sale</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setPreviewDoc(order)}
                                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
                                    title="View / Print Document"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </button>
                                  {order.status === 'pending' && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setCancellingDoc(order);
                                        setCancelReasonText('');
                                      }}
                                      className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
                                      title="Cancel Document"
                                    >
                                      <Ban className="w-3.5 h-3.5 text-amber-600" />
                                    </button>
                                  )}
                                  {order.status !== 'converted' && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteOrderDoc(order)}
                                      className="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 hover:border-red-200 text-slate-400 hover:text-red-600 cursor-pointer"
                                      title="Delete Document"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="p-8 text-center text-slate-400 text-xs italic bg-slate-50/50 rounded-xl border border-slate-100">
                      No Proforma Invoice records match the filter.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

        </div>

        {/* =========================================================================
            MODAL: CONVERT TO SALE (WITH DATE PICKER & NORMAL SALES CALCULATION)
           ========================================================================= */}
        {convertingDoc && (
          <div className="fixed inset-0 z-60 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 animate-in fade-in overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden animate-in zoom-in-95 my-4">
              {/* Convert Header */}
              <div className="p-4 bg-emerald-700 text-white flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center font-bold">
                    <CheckCircle2 className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <h4 className="text-sm font-black tracking-tight">
                      Convert to Official Sales Invoice
                    </h4>
                    <div className="text-[11px] font-mono opacity-90">
                      From {convertingDoc.docType === 'sale_order' ? 'Sale Order' : 'Proforma Invoice'} #{convertingDoc.docNumber}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setConvertingDoc(null)}
                  className="p-1.5 rounded-lg hover:bg-white/20 text-white cursor-pointer transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Convert Body */}
              <div className="p-5 space-y-4 text-xs text-slate-700">
                {/* Document Summary Card */}
                <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Customer:</span>
                    <span className="font-bold text-slate-900">{convertingDoc.customerName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Items:</span>
                    <span className="font-semibold text-slate-800">{convertingDoc.items.length} item(s)</span>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-slate-200">
                    <span className="font-bold text-slate-700">Document Total:</span>
                    <span className="font-mono font-black text-emerald-700 text-sm">
                      {formatBHD(convertingDoc.grandTotal)}
                    </span>
                  </div>
                </div>

                {/* Form Inputs */}
                <div className="space-y-3">
                  {/* Actual Sale Date - Required Date Picker */}
                  <div>
                    <label className="block text-xs font-bold text-slate-900 mb-1 flex items-center gap-1.5">
                      <CalendarDays className="w-4 h-4 text-emerald-600" />
                      <span>Actual Sale Date <span className="text-red-500">*</span></span>
                    </label>
                    <input
                      type="date"
                      required
                      value={convertSaleDate}
                      onChange={(e) => setConvertSaleDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs focus:ring-2 focus:ring-emerald-500 outline-hidden font-bold text-slate-900"
                    />
                    <p className="text-[10px] text-slate-500 mt-1">
                      Daily reports, VAT reports, profit calculations, and customer ledger will record this sale on this exact selected date.
                    </p>
                  </div>

                  {/* Payment Method */}
                  <div>
                    <label className="block text-xs font-bold text-slate-900 mb-1">
                      Payment Method
                    </label>
                    <select
                      value={convertPaymentMethod}
                      onChange={(e) => {
                        const m = e.target.value;
                        setConvertPaymentMethod(m);
                        if (m === 'credit') {
                          setConvertPaidAmount('0.000');
                        } else {
                          setConvertPaidAmount(convertingDoc.grandTotal.toFixed(3));
                        }
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold focus:ring-2 focus:ring-emerald-500 outline-hidden bg-white"
                    >
                      <option value="cash">Cash (Full Received)</option>
                      <option value="card">Card / Debit</option>
                      <option value="bank">Bank Transfer</option>
                      <option value="credit">Credit / Customer Due (Unpaid / Partial)</option>
                      <option value="split">Split Payment</option>
                    </select>
                  </div>

                  {/* Paid Amount */}
                  <div>
                    <label className="block text-xs font-bold text-slate-900 mb-1">
                      Paid Amount (BHD)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-2 text-xs font-mono text-slate-400 font-bold">BHD</span>
                      <input
                        type="number"
                        min="0"
                        max={convertingDoc.grandTotal}
                        step="0.001"
                        value={convertPaidAmount}
                        onChange={(e) => setConvertPaidAmount(e.target.value)}
                        className="w-full px-3 py-2 pl-12 rounded-xl border border-slate-300 font-mono text-xs font-bold focus:ring-2 focus:ring-emerald-500 outline-hidden"
                      />
                    </div>
                    {convertPaymentMethod === 'credit' && (
                      <p className="text-[10px] text-amber-700 mt-1">
                        Any unpaid balance ({formatBHD(Math.max(0, convertingDoc.grandTotal - (parseFloat(convertPaidAmount) || 0)))}) will be recorded as customer outstanding due.
                      </p>
                    )}
                  </div>

                  {/* Sale Notes */}
                  <div>
                    <label className="block text-xs font-bold text-slate-900 mb-1">
                      Sale Notes
                    </label>
                    <input
                      type="text"
                      value={convertSaleNotes}
                      onChange={(e) => setConvertSaleNotes(e.target.value)}
                      placeholder="Notes for invoice..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500 outline-hidden"
                    />
                  </div>
                </div>

                {/* Normal Sales Warning */}
                <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-emerald-900 text-xs space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <Check className="w-4 h-4 text-emerald-600" />
                    <span>Conversion Effect:</span>
                  </div>
                  <ul className="text-[11px] list-disc list-inside space-y-0.5 text-emerald-800">
                    <li>Deducts inventory stock for catalog products</li>
                    <li>Generates official consecutive sales invoice number</li>
                    <li>Updates sales reports, profit, and customer due for the selected date</li>
                    <li>Marks {convertingDoc.docNumber} as Converted (duplicate conversion blocked)</li>
                  </ul>
                </div>
              </div>

              {/* Convert Actions */}
              <div className="p-3 bg-slate-100 border-t border-slate-200 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setConvertingDoc(null)}
                  className="px-3.5 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isConverting}
                  onClick={handleExecuteConvertToSale}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm flex items-center gap-1.5 cursor-pointer"
                >
                  {isConverting ? (
                    <span>Processing Sale...</span>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Confirm &amp; Complete Sale</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* =========================================================================
            MODAL: PRINTABLE DOCUMENT VOUCHER / QUOTATION PREVIEW
           ========================================================================= */}
        {previewDoc && (
          <div className="fixed inset-0 z-60 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 animate-in fade-in overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-slate-200 overflow-hidden animate-in zoom-in-95 my-4">
              {/* Header */}
              <div className={`p-4 text-white flex items-center justify-between ${
                previewDoc.docType === 'sale_order' ? 'bg-purple-700' : 'bg-indigo-700'
              }`}>
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center font-bold">
                    {previewDoc.docType === 'sale_order' ? (
                      <ClipboardList className="w-5 h-5 text-white" />
                    ) : (
                      <FileText className="w-5 h-5 text-white" />
                    )}
                  </div>
                  <div>
                    <h4 className="text-sm font-black tracking-tight">
                      {previewDoc.docType === 'sale_order' ? 'SALE ORDER VOUCHER' : 'PROFORMA INVOICE ESTIMATE'}
                    </h4>
                    <div className="text-[11px] font-mono opacity-90">{previewDoc.docNumber}</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="p-1.5 rounded-lg hover:bg-white/20 text-white cursor-pointer transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Printable Area */}
              <div className="p-5 space-y-4 text-xs text-slate-700 bg-slate-50/40">
                {/* Store Header */}
                <div className="text-center pb-3 border-b border-slate-200">
                  <h3 className="text-base font-black text-slate-900 tracking-tight">
                    {state.settings.shopName || state.settings.storeName || ''}
                  </h3>
                  {(state.settings.address || state.settings.location) && (
                    <p className="text-[11px] text-slate-500 font-medium">
                      {state.settings.address || state.settings.location}
                    </p>
                  )}
                  {(state.settings.crNumber || state.settings.vatNumber) && (
                    <div className="flex items-center justify-center gap-3 text-[10px] text-slate-400 mt-0.5 font-mono">
                      {state.settings.crNumber && <span>CR: {state.settings.crNumber}</span>}
                      {state.settings.crNumber && state.settings.vatNumber && <span>•</span>}
                      {state.settings.vatNumber && <span>VAT: {state.settings.vatNumber}</span>}
                    </div>
                  )}
                </div>

                {/* Doc Meta & Customer Info Grid */}
                <div className="grid grid-cols-2 gap-3 bg-white p-3.5 rounded-xl border border-slate-200 text-[11px]">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">
                      Customer / Client:
                    </span>
                    <div className="font-bold text-slate-900 text-xs">{previewDoc.customerName}</div>
                    {previewDoc.customerPhone && (
                      <div className="text-slate-500 font-mono mt-0.5">{previewDoc.customerPhone}</div>
                    )}
                    {previewDoc.customerAddress && (
                      <div className="text-slate-400 text-[10px] mt-0.5">{previewDoc.customerAddress}</div>
                    )}
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">
                      Document Details:
                    </span>
                    <div className="font-mono font-bold text-slate-900">Doc #: {previewDoc.docNumber}</div>
                    <div className="text-slate-500 mt-0.5">Date: {previewDoc.date}</div>
                    {previewDoc.validUntil && (
                      <div className="text-purple-700 font-semibold mt-0.5">Valid Until: {previewDoc.validUntil}</div>
                    )}
                    <div className="mt-1">
                      <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                        previewDoc.status === 'converted'
                          ? 'bg-emerald-100 text-emerald-800'
                          : previewDoc.status === 'cancelled'
                          ? 'bg-slate-100 text-slate-600'
                          : 'bg-amber-100 text-amber-800'
                      }`}>
                        {previewDoc.status === 'converted'
                          ? `Converted (Inv #${previewDoc.convertedInvoiceNumber || ''})`
                          : previewDoc.status}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Items Table */}
                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 text-[10px] uppercase font-bold tracking-wider">
                      <tr>
                        <th className="p-2.5">Description</th>
                        <th className="p-2.5 text-center">Qty</th>
                        <th className="p-2.5 text-right">Rate</th>
                        <th className="p-2.5 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {previewDoc.items.map((item, i) => (
                        <tr key={i}>
                          <td className="p-2.5 font-semibold text-slate-900">{item.productName}</td>
                          <td className="p-2.5 text-center font-mono">{item.quantity}</td>
                          <td className="p-2.5 text-right font-mono">{formatBHD(item.rate)}</td>
                          <td className="p-2.5 text-right font-mono font-bold text-slate-900">{formatBHD(item.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-50 font-bold border-t border-slate-200 text-xs">
                      <tr>
                        <td colSpan={3} className="p-2 text-right text-slate-600">Subtotal:</td>
                        <td className="p-2 text-right font-mono text-slate-900">{formatBHD(previewDoc.subtotal)}</td>
                      </tr>
                      {previewDoc.discount > 0 && (
                        <tr>
                          <td colSpan={3} className="p-2 text-right text-slate-600">Discount:</td>
                          <td className="p-2 text-right font-mono text-red-600">-{formatBHD(previewDoc.discount)}</td>
                        </tr>
                      )}
                      <tr className="border-t border-slate-200 text-sm">
                        <td colSpan={3} className="p-2.5 text-right text-slate-900 font-black">Grand Total:</td>
                        <td className={`p-2.5 text-right font-mono font-black ${
                          previewDoc.docType === 'sale_order' ? 'text-purple-700' : 'text-indigo-700'
                        }`}>
                          {formatBHD(previewDoc.grandTotal)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* Notes */}
                {previewDoc.notes && (
                  <div className="bg-white p-3 rounded-xl border border-slate-200 text-[11px]">
                    <span className="font-bold text-slate-700 block mb-0.5">Notes &amp; Terms:</span>
                    <p className="text-slate-600 italic">{previewDoc.notes}</p>
                  </div>
                )}

                {/* Signatures */}
                <div className="grid grid-cols-2 gap-4 pt-4 border-t border-slate-200 text-center">
                  <div>
                    <div className="h-8 border-b border-dashed border-slate-300"></div>
                    <div className="text-[10px] text-slate-500 font-semibold mt-1">Authorized Signature</div>
                  </div>
                  <div>
                    <div className="h-8 border-b border-dashed border-slate-300"></div>
                    <div className="text-[10px] text-slate-500 font-semibold mt-1">Customer Acceptance</div>
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="p-3 bg-slate-100 border-t border-slate-200 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="px-3.5 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className={`px-4 py-1.5 text-white rounded-xl text-xs font-bold shadow-sm flex items-center gap-1.5 cursor-pointer ${
                    previewDoc.docType === 'sale_order' ? 'bg-purple-600 hover:bg-purple-700' : 'bg-indigo-600 hover:bg-indigo-700'
                  }`}
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Document</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* =========================================================================
            MODAL: CANCEL ORDER / PROFORMA CONFIRMATION PROMPT
           ========================================================================= */}
        {cancellingDoc && (
          <div className="fixed inset-0 z-60 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 animate-in fade-in">
            <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-slate-200 space-y-4">
              <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                <Ban className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-black text-slate-900">
                  Cancel {cancellingDoc.docType === 'sale_order' ? 'Sale Order' : 'Proforma Invoice'}?
                </h4>
                <p className="text-xs text-slate-500 mt-1">
                  Are you sure you want to cancel document <span className="font-mono font-bold">{cancellingDoc.docNumber}</span>?
                </p>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Cancellation Reason (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Customer cancelled, changed requirements..."
                  value={cancelReasonText}
                  onChange={(e) => setCancelReasonText(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-amber-500 outline-hidden"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCancellingDoc(null)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleExecuteCancelDocument}
                  className="px-4 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                  Confirm Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        {/* =========================================================================
            SHARED VOUCHER / RECEIPT PRINT PREVIEW MODAL
           ========================================================================= */}
        {selectedPaymentForVoucher && (
          <div className="fixed inset-0 z-60 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 animate-in fade-in overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden animate-in zoom-in-95 my-4">
              
              {/* Voucher Header */}
              <div className={`p-4 text-white flex items-center justify-between ${
                selectedPaymentForVoucher.direction === 'in' ? 'bg-emerald-700' : 'bg-amber-700'
              }`}>
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center font-bold">
                    {selectedPaymentForVoucher.direction === 'in' ? (
                      <ArrowDownLeft className="w-5 h-5 text-white" />
                    ) : (
                      <ArrowUpRight className="w-5 h-5 text-white" />
                    )}
                  </div>
                  <div>
                    <h4 className="text-sm font-black tracking-tight">
                      {selectedPaymentForVoucher.direction === 'in'
                        ? 'COMMERCIAL PAYMENT IN RECEIPT'
                        : 'COMMERCIAL PAYMENT OUT VOUCHER'}
                    </h4>
                    <div className="text-[11px] font-mono opacity-90">
                      {selectedPaymentForVoucher.paymentNumber}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedPaymentForVoucher(null)}
                  className="p-1.5 rounded-lg hover:bg-white/20 text-white cursor-pointer transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Printable Body */}
              <div className="p-5 space-y-4 text-xs text-slate-700 bg-slate-50/40">
                {/* Store Info */}
                <div className="text-center pb-3 border-b border-slate-200">
                  <h3 className="text-base font-black text-slate-900 tracking-tight">
                    {state.settings.shopName || state.settings.storeName || ''}
                  </h3>
                  {(state.settings.address || state.settings.location) && (
                    <p className="text-[11px] text-slate-500 font-medium">
                      {state.settings.address || state.settings.location}
                    </p>
                  )}
                  {(state.settings.crNumber || state.settings.vatNumber) && (
                    <div className="flex items-center justify-center gap-3 text-[10px] text-slate-400 mt-0.5 font-mono">
                      {state.settings.crNumber && <span>CR: {state.settings.crNumber}</span>}
                      {state.settings.crNumber && state.settings.vatNumber && <span>•</span>}
                      {state.settings.vatNumber && <span>VAT: {state.settings.vatNumber}</span>}
                    </div>
                  )}
                </div>

                {/* Amount Highlight Banner */}
                <div className={`p-4 rounded-xl text-center border ${
                  selectedPaymentForVoucher.direction === 'in'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-amber-50 border-amber-200 text-amber-950'
                }`}>
                  <div className="text-[10px] uppercase font-bold tracking-wider opacity-75">
                    {selectedPaymentForVoucher.direction === 'in' ? 'Total Amount Received' : 'Total Amount Disbursed'}
                  </div>
                  <div className={`text-2xl font-black font-mono mt-0.5 ${
                    selectedPaymentForVoucher.direction === 'in' ? 'text-emerald-700' : 'text-amber-700'
                  }`}>
                    {formatBHD(selectedPaymentForVoucher.amount)}
                  </div>
                  <div className="text-[11px] font-semibold mt-1">
                    Account: {selectedPaymentForVoucher.destinationSource === 'cash' ? 'Shop Cash (Drawer Till)' : 'Bank Account'}
                  </div>
                </div>

                {/* Details Grid */}
                <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2 text-[11px]">
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-400 font-medium">Transaction Date:</span>
                    <span className="font-mono font-bold text-slate-900">{selectedPaymentForVoucher.date}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-400 font-medium">Payment Method:</span>
                    <span className="font-semibold capitalize text-slate-900">
                      {selectedPaymentForVoucher.paymentMethod?.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-400 font-medium">
                      {selectedPaymentForVoucher.direction === 'in' ? 'Received From (Party):' : 'Paid To (Beneficiary):'}
                    </span>
                    <span className="font-bold text-slate-900">
                      {selectedPaymentForVoucher.partyName || 'Direct / General'}
                    </span>
                  </div>
                  {selectedPaymentForVoucher.partyPhone && (
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-400 font-medium">Party Phone:</span>
                      <span className="font-mono text-slate-700">{selectedPaymentForVoucher.partyPhone}</span>
                    </div>
                  )}
                  {selectedPaymentForVoucher.reference && (
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-400 font-medium">Reference No:</span>
                      <span className="font-mono font-semibold text-slate-900">{selectedPaymentForVoucher.reference}</span>
                    </div>
                  )}
                  {selectedPaymentForVoucher.notes && (
                    <div className="py-1">
                      <span className="text-slate-400 font-medium block mb-0.5">Notes / Purpose:</span>
                      <p className="text-slate-700 italic bg-slate-50 p-2 rounded-lg border border-slate-100">
                        {selectedPaymentForVoucher.notes}
                      </p>
                    </div>
                  )}
                  <div className="flex justify-between py-1 pt-1.5 text-[10px] text-slate-400">
                    <span>Recorded By: {selectedPaymentForVoucher.createdByName || 'Authorized Staff'}</span>
                    <span>System Record ID: {selectedPaymentForVoucher.id}</span>
                  </div>
                </div>

                {/* Signatures */}
                <div className="grid grid-cols-2 gap-4 pt-4 border-t border-slate-200 text-center">
                  <div>
                    <div className="h-10 border-b border-dashed border-slate-300"></div>
                    <div className="text-[10px] text-slate-500 font-semibold mt-1">Authorized Cashier</div>
                  </div>
                  <div>
                    <div className="h-10 border-b border-dashed border-slate-300"></div>
                    <div className="text-[10px] text-slate-500 font-semibold mt-1">
                      {selectedPaymentForVoucher.direction === 'in' ? 'Depositor / Customer' : 'Receiver / Payee'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Voucher Footer Actions */}
              <div className="p-3 bg-slate-100 border-t border-slate-200 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setSelectedPaymentForVoucher(null)}
                  className="px-3.5 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className={`px-4 py-1.5 text-white rounded-xl text-xs font-bold shadow-sm flex items-center gap-1.5 cursor-pointer ${
                    selectedPaymentForVoucher.direction === 'in'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-amber-600 hover:bg-amber-700'
                  }`}
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Voucher</span>
                </button>
              </div>

            </div>
          </div>
        )}

        <ConfirmDeleteModal
          isOpen={Boolean(pendingDeleteTarget)}
          title={
            pendingDeleteTarget?.type === 'credit_note'
              ? 'Delete Credit Note?'
              : pendingDeleteTarget?.type === 'payment'
              ? `Delete ${pendingDeleteTarget.payment.direction === 'in' ? 'Payment In' : 'Payment Out'}?`
              : `Delete ${pendingDeleteTarget?.doc.docType === 'sale_order' ? 'Sale Order' : 'Proforma Invoice'}?`
          }
          itemName={
            pendingDeleteTarget?.type === 'credit_note'
              ? `${pendingDeleteTarget.creditNote.creditNoteNumber} (${formatBHD(pendingDeleteTarget.creditNote.amount)})`
              : pendingDeleteTarget?.type === 'payment'
              ? `${pendingDeleteTarget.payment.paymentNumber} (${formatBHD(pendingDeleteTarget.payment.amount)})`
              : pendingDeleteTarget?.doc.docNumber
          }
          details={
            pendingDeleteTarget?.type === 'credit_note'
              ? 'This will reverse the customer credit adjustment and any returned stock.'
              : pendingDeleteTarget?.type === 'payment'
              ? `This will reverse the ${pendingDeleteTarget.payment.destinationSource === 'cash' ? 'Shop Cash' : 'Bank'} balance.`
              : undefined
          }
          isDeleting={isDeletingRecord}
          onCancel={() => setPendingDeleteTarget(null)}
          onConfirm={handleConfirmPendingDelete}
        />

      </div>
    </div>
  );
};

export const BusinessTransactionsModal: React.FC<BusinessTransactionsModalProps> = ({
  isOpen,
  onClose,
  initialOption,
}) => (
  <BusinessTransactionsContent
    isOpen={isOpen}
    onClose={onClose}
    initialOption={initialOption}
    inline={false}
  />
);

export const BusinessTransactionsView: React.FC<{
  initialOption?: 'credit_note' | 'payment_in' | 'payment_out' | 'sale_order' | 'proforma_invoice' | null;
}> = ({ initialOption }) => (
  <BusinessTransactionsContent
    isOpen={true}
    initialOption={initialOption}
    inline={true}
  />
);
