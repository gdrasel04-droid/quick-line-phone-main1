import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Receipt,
  Search,
  Calendar,
  Printer,
  Eye,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  CreditCard,
  Banknote,
  Tag,
  DollarSign,
  Trash2,
  TrendingUp,
  ShoppingBag,
  ArrowRight,
  Filter,
  Download,
  FileText,
  ShieldAlert,
  AlertTriangle,
  X,
  Info,
  Package,
  UserCheck,
  Check,
  MessageCircle,
  Edit3,
  Plus,
  MoreVertical,
  RefreshCw,
  Clock,
  Mail,
  Send,
  Loader2,
} from 'lucide-react';
import { Sale, SaleItem, PaymentMethod, Customer, Product, CreditNote } from '../../types';
import { useStorage } from '../../hooks/useStorage';
import { formatBHD, getSaleRevenue, getSaleCost, getSaleProfit, getSaleAttributionDate, getUnifiedSalesAndRepairInvoices } from '../../services/storage';
import { formatDateTime12h, splitDateTime12h } from '../../utils/dateUtils';
import { resolveInvoiceStaffName, generateInvoicePdfBlob, triggerBlobDownload } from '../../utils/invoicePdfGenerator';
import { generateSalesVatInvoicesPdfBlob } from '../../utils/vatInvoicePdfGenerator';
import { CollectDueModal } from '../PaymentsDue/CollectDueModal';
import { DetailedInvoiceReportModal } from './components/DetailedInvoiceReportModal';
import { PortalActionMenu } from '../../components/common/PortalActionMenu';
import { SendEmailModal } from '../../components/common/SendEmailModal';
import {
  recalculateSaleItemWithDiscount,
  resolveSaleVatPresentation,
  roundBHD,
} from '../../utils/invoiceDiscountSummary';
import {
  computeConsignmentSellingVat,
  computeSaleLineVat,
  normalizeVatRatePercent,
} from '../../utils/consignmentVat';
import { buildOriginalInvoiceWarrantyRemarks } from '../../utils/warrantyReplacementService';
import {
  executeOneClickWhatsAppSend,
  executeInvoiceListQuickSend,
} from '../../utils/whatsappInvoiceService';
import { emitWhatsAppToast } from '../../utils/whatsappToast';

interface InvoicesViewProps {
  onPrintInvoice: (sale: Sale, options?: { autoSendWhatsApp?: boolean }) => void;
  initialSelectedSaleId?: string | null;
  onClearInitialSelectedSale?: () => void;
}

export type InvoiceDateFilter = 'today' | 'yesterday' | 'this_week' | 'this_month' | 'custom' | 'all';

export const InvoicesView: React.FC<InvoicesViewProps> = ({
  onPrintInvoice,
  initialSelectedSaleId,
  onClearInitialSelectedSale,
}) => {
  const { state, storage, activeUser } = useStorage();

  const [dateFilter, setDateFilter] = useState<InvoiceDateFilter>('today');
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [methodFilter, setMethodFilter] = useState<string>('all');
  const [selectedInvoice, setSelectedInvoice] = useState<Sale | null>(null);
  const [selectedItemIndex, setSelectedItemIndex] = useState<number>(0);
  const [isInvoiceEditMode, setIsInvoiceEditMode] = useState<boolean>(false);
  const [addItemSearch, setAddItemSearch] = useState<string>('');
  const [selectedAddProductId, setSelectedAddProductId] = useState<string>('');
  const [addItemQty, setAddItemQty] = useState<number>(1);
  const [modalNotice, setModalNotice] = useState<string>('');
  const qtyInputRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const [detailedPdfModalOpen, setDetailedPdfModalOpen] = useState(false);

  // Admin-Only Delete Modal State (Requirements 1 & 2)
  const [deleteModalOpen, setDeleteModalOpen] = useState<boolean>(false);
  const [invoiceToDelete, setInvoiceToDelete] = useState<Sale | null>(null);
  const [deleteError, setDeleteError] = useState<string>('');
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const deletingSaleRef = useRef<boolean>(false);

  // Refund Modal State
  const [refundModalOpen, setRefundModalOpen] = useState<boolean>(false);
  const [invoiceToRefund, setInvoiceToRefund] = useState<Sale | null>(null);
  const [refundMethod, setRefundMethod] = useState<'cash' | 'benefit_pay' | 'card'>('cash');
  const [refundNotes, setRefundNotes] = useState<string>('');
  const [isProcessingRefund, setIsProcessingRefund] = useState<boolean>(false);
  const [refundError, setRefundError] = useState<string>('');

  // Return Items Modal State
  const [returnModalOpen, setReturnModalOpen] = useState<boolean>(false);
  const [invoiceToReturn, setInvoiceToReturn] = useState<Sale | null>(null);
  const [returnQuantities, setReturnQuantities] = useState<Record<number, number>>({});
  const [isProcessingReturn, setIsProcessingReturn] = useState<boolean>(false);
  const [returnError, setReturnError] = useState<string>('');
  const [isGeneratingDirectPdf, setIsGeneratingDirectPdf] = useState<boolean>(false);
  const [isGeneratingSalesVatPdf, setIsGeneratingSalesVatPdf] = useState<boolean>(false);

  // Customized Invoice Date & Time State (Requirement: past or future date customization for accounting & reports)
  const [editInvoiceDate, setEditInvoiceDate] = useState<string>('');
  const [editInvoiceTime, setEditInvoiceTime] = useState<string>('');
  const [editSettlementDate, setEditSettlementDate] = useState<string>('');
  const [isSavingInvoiceDate, setIsSavingInvoiceDate] = useState<boolean>(false);

  // Post-Sale Staff / Salesman Reassignment State
  const [isStaffReassignOpen, setIsStaffReassignOpen] = useState<boolean>(false);
  const [selectedReassignStaffValue, setSelectedReassignStaffValue] = useState<string>('__not_assigned__');
  const [staffReassignReason, setStaffReassignReason] = useState<string>('');
  const [staffReassignError, setStaffReassignError] = useState<string>('');
  const [isSavingStaffReassign, setIsSavingStaffReassign] = useState<boolean>(false);


  // User Notifications
  const [actionSuccessNotice, setActionSuccessNotice] = useState<string>('');
  const [permissionNotice, setPermissionNotice] = useState<string>('');
  const [quickSendingSaleId, setQuickSendingSaleId] = useState<string | null>(null);
  const [emailInvoice, setEmailInvoice] = useState<Sale | null>(null);

  // Invoice List Download Section Quick Sent Modal (always prompts for phone number on every click)
  const [listQuickSendModalOpen, setListQuickSendModalOpen] = useState<boolean>(false);
  const [listQuickSendPhone, setListQuickSendPhone] = useState<string>('');
  const [listQuickSendError, setListQuickSendError] = useState<string>('');
  const [isListQuickSending, setIsListQuickSending] = useState<boolean>(false);

  const handleQuickSentWhatsApp = async (sale: Sale) => {
    if (quickSendingSaleId) return;
    const resolvedShopId = sale.shopId || state.activeShopId || 'branch_1';
    if (!storage.hasFeatureAccess('special.auto_backend_whatsapp', resolvedShopId)) {
      emitWhatsAppToast('error', 'Auto Backend WhatsApp Message is disabled on this shop plan.');
      return;
    }
    setQuickSendingSaleId(sale.id);
    try {
      const settings = storage.getShopSettings(resolvedShopId);
      const customerInfo =
        state.customers.find(
          (c) =>
            (sale.customerId && c.id === sale.customerId) ||
            (sale.customerPhone && c.phone === sale.customerPhone)
        ) || null;
      const splitDt = splitDateTime12h(sale.date || sale.createdAt || '');
      const invoiceDateTime = {
        date: splitDt.date || '',
        time: splitDt.time || '',
        full: formatDateTime12h(sale.date || sale.createdAt),
      };
      const payLabel = (sale.paymentMethod || 'cash').replace(/_/g, ' ').toUpperCase();
      const res = await executeOneClickWhatsAppSend({
        sale,
        settings,
        customerInfo,
        customersList: state.customers,
        salesList: state.sales,
        salesmenList: state.salesmen,
        format: settings.thermalWidth === 'a4' ? 'a4' : 'thermal',
        thermalRollWidth: settings.thermalWidth === '58mm' ? '58mm' : '80mm',
        invoiceDateTime,
        paymentInfo: { label: payLabel, short: payLabel, arabic: '' },
        shopId: resolvedShopId,
        silentBackgroundOnly: false,
        requireBackendSend: true,
      });
      if (res.status === 'sent') {
        emitWhatsAppToast('success', 'WhatsApp Sent Successfully');
      } else {
        emitWhatsAppToast('error', res.errorMessage || 'WhatsApp Send Failed');
      }
    } catch {
      emitWhatsAppToast('error', 'WhatsApp Send Failed');
    } finally {
      setQuickSendingSaleId(null);
    }
  };

  const perms = storage.getUserPermissions(activeUser);
  const canViewProfitAndCost = perms.canViewProfitAndCost;
  const canEditInvoice = perms.isSuperAdmin || perms.isAdmin || perms.actions?.edit || perms.canEditInvoices;
  const canAssignStaff = storage.canAssignInvoiceStaff(activeUser);
  const canDeleteInvoice = perms.isSuperAdmin || perms.isAdmin || perms.canDeleteRecords;

  const allSalesAndRepairInvoices = useMemo(() => {
    return getUnifiedSalesAndRepairInvoices(state.sales, state.repairs || [], state.invoices || []);
  }, [state.sales, state.repairs, state.invoices]);

  const liveSelectedInvoice = useMemo(() => {
    if (!selectedInvoice) return null;
    return allSalesAndRepairInvoices.find((s) => s.id === selectedInvoice.id) || null;
  }, [selectedInvoice, allSalesAndRepairInvoices]);

  // Synchronize customized date & time inputs whenever liveSelectedInvoice changes or edit mode toggles
  useEffect(() => {
    if (liveSelectedInvoice) {
      const { date: dPart } = splitDateTime12h(liveSelectedInvoice.date || liveSelectedInvoice.createdAt || '');
      setEditInvoiceDate(dPart || new Date().toISOString().slice(0, 10));
      let cleanTime = '12:00';
      const rawDateStr = liveSelectedInvoice.date || liveSelectedInvoice.createdAt || '';
      const match24 = rawDateStr.match(/(?:T|\s)(\d{1,2}):(\d{2})/);
      if (match24) {
        cleanTime = `${match24[1].padStart(2, '0')}:${match24[2]}`;
      }
      setEditInvoiceTime(cleanTime);
      setEditSettlementDate(liveSelectedInvoice.settlementDate || dPart || new Date().toISOString().slice(0, 10));
      const resolvedStaff = storage.resolveSaleStaffSelection(liveSelectedInvoice, state.salesmen);
      setSelectedReassignStaffValue(
        resolvedStaff.selectionValue === '__legacy_named__' ? '__not_assigned__' : resolvedStaff.selectionValue
      );
      setStaffReassignError('');
      setStaffReassignReason('');
    }
  }, [liveSelectedInvoice?.id, isInvoiceEditMode]);

  const invoiceStaffOptions = useMemo(() => {
    if (!liveSelectedInvoice) return [];
    const rawActiveShop =
      state.activeShopId && state.activeShopId !== 'all' ? state.activeShopId : 'branch_1';
    const invShopId =
      liveSelectedInvoice.shopId && liveSelectedInvoice.shopId !== 'all'
        ? liveSelectedInvoice.shopId
        : rawActiveShop;
    const activeAgents = storage.getActiveShopFieldAgents(invShopId);
    if (
      liveSelectedInvoice.salesmanId &&
      !activeAgents.some((sm) => sm.id === liveSelectedInvoice.salesmanId)
    ) {
      const currentAssigned = (state.salesmen || []).find(
        (sm) =>
          sm.id === liveSelectedInvoice.salesmanId &&
          (sm.shopId || 'branch_1') === invShopId &&
          !(sm as any).isDeleted
      );
      if (currentAssigned) {
        return [...activeAgents, currentAssigned];
      }
    }
    return activeAgents;
  }, [liveSelectedInvoice, state.salesmen, state.users, state.activeShopId, storage]);

  const invoiceShopStaffOptions = useMemo(() => {
    if (!liveSelectedInvoice) return [];
    const rawActiveShop =
      state.activeShopId && state.activeShopId !== 'all' ? state.activeShopId : 'branch_1';
    const invShopId =
      liveSelectedInvoice.shopId && liveSelectedInvoice.shopId !== 'all'
        ? liveSelectedInvoice.shopId
        : rawActiveShop;
    const activeStaff = storage.getEligibleShopStaff(invShopId);
    if (
      liveSelectedInvoice.assignedStaffId &&
      liveSelectedInvoice.assignmentMode !== 'field_agent' &&
      !activeStaff.some((u) => u.id === liveSelectedInvoice.assignedStaffId)
    ) {
      const currentStaff = (state.users || []).find(
        (u) =>
          u.id === liveSelectedInvoice.assignedStaffId &&
          u.role !== 'admin' &&
          !(u as any).isDeleted
      );
      if (currentStaff) {
        return [...activeStaff, currentStaff];
      }
    }
    return activeStaff;
  }, [liveSelectedInvoice, state.users, state.activeShopId, storage]);

  useEffect(() => {
    if (!initialSelectedSaleId) return;
    const found = allSalesAndRepairInvoices.find(
      (s) => s.id === initialSelectedSaleId || s.invoiceNumber === initialSelectedSaleId
    );
    if (found) {
      setSelectedInvoice(found);
      setIsInvoiceEditMode(false);
    }
    onClearInitialSelectedSale?.();
  }, [initialSelectedSaleId, allSalesAndRepairInvoices, onClearInitialSelectedSale]);

  const liveInvoiceStaffHistory = useMemo(() => {
    if (!liveSelectedInvoice) return [];
    return storage.getStaffAssignmentHistory(
      liveSelectedInvoice.id,
      liveSelectedInvoice.shopId || state.activeShopId
    );
  }, [liveSelectedInvoice?.id, liveSelectedInvoice?.shopId, state.staff_assignment_logs, state.activeShopId, storage]);

  const handleSaveStaffReassignment = () => {
    if (!liveSelectedInvoice) return;
    if (!canAssignStaff) {
      setStaffReassignError('Access Denied: You do not have permission to reassign staff on invoices.');
      return;
    }
    if (liveSelectedInvoice.status === 'refunded') {
      setStaffReassignError('Cannot change staff assignment on a refunded invoice.');
      return;
    }

    setIsSavingStaffReassign(true);
    setStaffReassignError('');
    try {
      const isStaffTarget = selectedReassignStaffValue.startsWith('staff:');
      const targetType = isStaffTarget
        ? 'staff'
        : selectedReassignStaffValue === '__owner_admin__'
        ? 'owner_admin'
        : selectedReassignStaffValue === '__not_assigned__'
        ? 'unassigned'
        : 'salesman';

      const res = storage.reassignSaleStaff(liveSelectedInvoice.id, {
        targetType,
        staffId: isStaffTarget ? selectedReassignStaffValue.slice('staff:'.length) : undefined,
        salesmanId: targetType === 'salesman' ? selectedReassignStaffValue : undefined,
        reason: staffReassignReason.trim() || undefined,
      });

      if (!res.success) {
        setStaffReassignError(res.error || 'Failed to update staff assignment.');
        return;
      }

      if (res.noOp) {
        setModalNotice('Staff assignment is already set to this selection.');
        setIsStaffReassignOpen(false);
        setTimeout(() => setModalNotice(''), 3500);
        return;
      }

      if (res.updatedSale) {
        setSelectedInvoice(res.updatedSale);
      }
      setIsStaffReassignOpen(false);
      setStaffReassignReason('');
      const newStaffLabel = res.historyEntry?.newStaffName || 'Selected Staff';
      const msg = `Staff updated to "${newStaffLabel}" on ${liveSelectedInvoice.invoiceNumber}. Sales history & item-wise commission reconciled.`;
      setModalNotice(msg);
      setActionSuccessNotice(msg);
      setTimeout(() => {
        setModalNotice('');
        setActionSuccessNotice('');
      }, 4500);
    } finally {
      setIsSavingStaffReassign(false);
    }
  };

  const availableProductsForEdit = useMemo(() => {
    return state.products.filter((p) => p.status !== 'archived' && (p.stock || 0) > 0);
  }, [state.products]);

  const filteredAddProducts = useMemo(() => {
    const q = addItemSearch.trim().toLowerCase();
    if (!q) return availableProductsForEdit.slice(0, 6);
    return state.products
      .filter(
        (p) =>
          p.status !== 'archived' &&
          ((p.name && p.name.toLowerCase().includes(q)) ||
            (p.sku && p.sku.toLowerCase().includes(q)) ||
            (p.barcode && p.barcode.toLowerCase().includes(q)) ||
            (p.brand && p.brand.toLowerCase().includes(q)) ||
            (p.model && p.model.toLowerCase().includes(q)))
      )
      .slice(0, 8);
  }, [addItemSearch, availableProductsForEdit, state.products]);

  const handleUpdateInvoiceItemQty = (idx: number, newQty: number) => {
    if (!canEditInvoice) {
      setPermissionNotice('Access Denied: Your assigned role does not allow editing invoices.');
      setTimeout(() => setPermissionNotice(''), 4000);
      return;
    }
    if (!liveSelectedInvoice || liveSelectedInvoice.status === 'refunded') return;
    const clampedQty = Math.max(1, newQty);
    const updatedItems = liveSelectedInvoice.items.map((it, i) => {
      if (i !== idx) return it;
      const price = Number(it.unitPrice) || 0;
      const updated = recalculateSaleItemWithDiscount(it, clampedQty, price);
      return {
        ...it,
        quantity: clampedQty,
        ...updated,
      };
    });
    const res = storage.updateSaleItems(liveSelectedInvoice.id, updatedItems);
    if (res.success && res.updatedSale) {
      setSelectedInvoice(res.updatedSale);
      const msg = `Updated "${liveSelectedInvoice.items[idx]?.productName}" quantity to ${clampedQty} (Inventory & Totals synced)`;
      setModalNotice(msg);
      setActionSuccessNotice(msg);
      setTimeout(() => {
        setModalNotice('');
        setActionSuccessNotice('');
      }, 4000);
    }
  };

  const handleRemoveInvoiceItem = (idx: number) => {
    if (!canEditInvoice) {
      setPermissionNotice('Access Denied: Your assigned role does not allow editing invoices.');
      setTimeout(() => setPermissionNotice(''), 4000);
      return;
    }
    if (!liveSelectedInvoice || liveSelectedInvoice.status === 'refunded') return;
    const removedItem = liveSelectedInvoice.items[idx];
    if (!removedItem) return;
    const updatedItems = liveSelectedInvoice.items.filter((_, i) => i !== idx);
    const res = storage.updateSaleItems(liveSelectedInvoice.id, updatedItems);
    if (res.success && res.updatedSale) {
      setSelectedInvoice(res.updatedSale);
      setSelectedItemIndex((prev) => Math.max(0, Math.min(prev, Math.max(0, updatedItems.length - 1))));
      setIsInvoiceEditMode(true);
      const msg = `Removed "${removedItem.productName}" (Qty ${removedItem.quantity}) and returned +${removedItem.quantity} pcs to Inventory`;
      setModalNotice(msg);
      setActionSuccessNotice(msg);
      setTimeout(() => {
        setModalNotice('');
        setActionSuccessNotice('');
      }, 4500);
    }
  };

  const handleAddProductToInvoice = (product: Product, qtyToAdd: number = 1) => {
    if (!canEditInvoice) {
      setPermissionNotice('Access Denied: Your assigned role does not allow editing invoices.');
      setTimeout(() => setPermissionNotice(''), 4000);
      return;
    }
    if (!liveSelectedInvoice || liveSelectedInvoice.status === 'refunded') return;
    const cleanQty = Math.max(1, Number(qtyToAdd) || 1);

    // Check if an IMEI is required/available for serialized phone
    let imeiList: string[] = [];
    if (product.hasImei || product.isImeiTracked) {
      const availableImeis = (state.product_imei || []).filter(
        (im) =>
          im.status === 'in_stock' &&
          (im.productId === product.id ||
            (im.productName && im.productName.toLowerCase() === product.name.toLowerCase()))
      );
      if (availableImeis.length > 0) {
        imeiList = availableImeis.slice(0, cleanQty).map((im) => im.imei1);
      }
    }

    const currentItems = [...liveSelectedInvoice.items];
    const existingIdx = currentItems.findIndex(
      (it) =>
        (it.productId === product.id || it.productName.toLowerCase() === product.name.toLowerCase()) &&
        (!it.imeiNumbers || it.imeiNumbers.length === 0) &&
        imeiList.length === 0
    );

    const invoiceShopSettings = storage.getShopSettings(liveSelectedInvoice.shopId);
    const saleVat = resolveSaleVatPresentation(liveSelectedInvoice, invoiceShopSettings);

    let updatedItems: SaleItem[];
    if (existingIdx >= 0) {
      updatedItems = currentItems.map((it, i) => {
        if (i !== existingIdx) return it;
        const nextQty = (it.quantity || 1) + cleanQty;
        const price = Number(it.unitPrice) || Number(product.sellingPrice) || 0;
        const recalc = recalculateSaleItemWithDiscount(it, nextQty, price);
        return {
          ...it,
          quantity: nextQty,
          ...recalc,
        };
      });
    } else {
      const rawSellingPrice = Math.max(0, Number(product.sellingPrice) || 0);
      const isSaleVatOn = saleVat.isVatApplied && saleVat.taxRatePercent > 0;
      const pricing = isSaleVatOn
        ? invoiceShopSettings.pricesIncludeTax === true
          ? {
              unitPrice: computeConsignmentSellingVat({
                enteredSellingPrice: rawSellingPrice,
                sellingVatApplicable: true,
                sellingVatMode: 'inclusive',
                vatRate: saleVat.taxRatePercent,
                shopVatEnabled: true,
              }).sellingPriceExclVat,
              vatApplicable: true,
              taxRate: saleVat.taxRatePercent,
              sellingVatMode: 'inclusive' as const,
            }
          : {
              unitPrice: roundBHD(rawSellingPrice),
              vatApplicable: true,
              taxRate: saleVat.taxRatePercent,
              sellingVatMode: 'exclusive' as const,
            }
        : {
            unitPrice: roundBHD(rawSellingPrice),
            vatApplicable: false,
            taxRate: 0,
            sellingVatMode: 'exempt' as const,
          };
      const unitCost = Number(product.costPrice) || 0;
      const lineSub = roundBHD(pricing.unitPrice * cleanQty);
      const newItem: SaleItem = {
        productId: product.id,
        productName: product.name,
        sku: product.sku || product.code,
        category: product.category || 'accessories',
        unitCost,
        unitPrice: pricing.unitPrice,
        quantity: cleanQty,
        subtotal: lineSub,
        discount: 0,
        total: lineSub,
        vatApplicable: pricing.vatApplicable,
        taxRate: pricing.taxRate,
        sellingVatMode: pricing.sellingVatMode,
        imeiNumbers: imeiList,
        warranty: product.warranty?.trim() || undefined,
      };
      updatedItems = [...currentItems, newItem];
    }

    const res = storage.updateSaleItems(liveSelectedInvoice.id, updatedItems);
    if (res.success && res.updatedSale) {
      setSelectedInvoice(res.updatedSale);
      setSelectedItemIndex(updatedItems.length - 1);
      setAddItemSearch('');
      setSelectedAddProductId('');
      setAddItemQty(1);
      const msg = `Added "${product.name}" (Qty ${cleanQty}) to ${liveSelectedInvoice.invoiceNumber} and deducted ${cleanQty} pcs from Inventory`;
      setModalNotice(msg);
      setActionSuccessNotice(msg);
      setTimeout(() => {
        setModalNotice('');
        setActionSuccessNotice('');
      }, 4500);
    }
  };

  // Keyboard shortcuts in Invoice Edit / Breakdown Modal (F2 = Edit Qty, F4 = Remove Item & Return Stock)
  useEffect(() => {
    if (!liveSelectedInvoice || liveSelectedInvoice.status === 'refunded' || !canEditInvoice) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (liveSelectedInvoice.items.length === 0) return;
      if (e.key === 'F2') {
        e.preventDefault();
        e.stopPropagation();
        setIsInvoiceEditMode(true);
        const targetIdx = Math.min(Math.max(0, selectedItemIndex), liveSelectedInvoice.items.length - 1);
        setSelectedItemIndex(targetIdx);
        setTimeout(() => {
          const inputEl = qtyInputRefs.current[targetIdx];
          if (inputEl) {
            inputEl.focus();
            inputEl.select();
          }
        }, 20);
      } else if (e.key === 'F4') {
        e.preventDefault();
        e.stopPropagation();
        const targetIdx = Math.min(Math.max(0, selectedItemIndex), liveSelectedInvoice.items.length - 1);
        handleRemoveInvoiceItem(targetIdx);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [liveSelectedInvoice, selectedItemIndex, canEditInvoice]);

  // Open Delete Confirmation Modal
  const handleOpenDelete = (sale: Sale, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!canDeleteInvoice) {
      setPermissionNotice('Access Denied: You do not have permission to delete or void Sales Invoices.');
      setTimeout(() => setPermissionNotice(''), 4500);
      return;
    }
    setInvoiceToDelete(sale);
    setDeleteError('');
    setDeleteModalOpen(true);
  };

  // Confirm and Execute Deletion / Reversal
  const handleConfirmDelete = () => {
    if (!canDeleteInvoice) {
      setDeleteError('Access Denied: You do not have permission to delete or void Sales Invoices.');
      return;
    }
    if (!invoiceToDelete || isDeleting || deletingSaleRef.current) return;

    deletingSaleRef.current = true;
    setIsDeleting(true);
    try {
      const res = storage.deleteSale(invoiceToDelete.id, {
        restockItems: invoiceToDelete.status !== 'refunded',
      });

      if (res.success) {
        setActionSuccessNotice(res.message);
        setDeleteModalOpen(false);
        if (selectedInvoice?.id === invoiceToDelete.id) {
          setSelectedInvoice(null);
        }
        setInvoiceToDelete(null);
        setTimeout(() => setActionSuccessNotice(''), 5500);
      } else {
        setDeleteError(res.message || 'Failed to delete and reverse invoice.');
      }
    } finally {
      deletingSaleRef.current = false;
      setIsDeleting(false);
    }
  };

  // Collect Due modal state for unpaid invoices (Requirements 11, 12, 13)
  const [dueCollectCustomer, setDueCollectCustomer] = useState<Customer | null>(null);
  const [dueCollectInvoiceNumber, setDueCollectInvoiceNumber] = useState<string | undefined>(undefined);

  const handleOpenCollectDue = (sale: Sale) => {
    let cust = state.customers.find(
      (c) => c.id === sale.customerId || (sale.customerName && c.name.toLowerCase() === sale.customerName.toLowerCase())
    );
    if (!cust) {
      cust = {
        id: sale.customerId || `cust_${Date.now()}`,
        name: sale.customerName || 'Customer',
        phone: sale.customerPhone || '',
        totalPurchases: sale.grandTotal,
        totalPaid: sale.paidAmount,
        dueBalance: sale.dueAmount,
        balanceDue: sale.dueAmount,
        createdAt: (sale.date || sale.createdAt || new Date().toISOString()).split('T')[0],
        lastVisit: (sale.date || sale.createdAt || new Date().toISOString()).split('T')[0],
      };
    }
    setDueCollectCustomer(cust);
    setDueCollectInvoiceNumber(sale.invoiceNumber);
  };

  // --- Three-Dot Menu Action Handlers ---

  const handleOpenEditInvoice = (sale: Sale) => {
    if (!canEditInvoice) {
      setPermissionNotice('Access Denied: Your assigned role does not allow editing sales invoices.');
      setTimeout(() => setPermissionNotice(''), 4500);
      return;
    }
    if (sale.status === 'refunded') {
      setPermissionNotice('Cannot edit an invoice that has already been refunded.');
      setTimeout(() => setPermissionNotice(''), 4000);
      return;
    }
    setSelectedInvoice(sale);
    setSelectedItemIndex(0);
    setIsInvoiceEditMode(true);
    const { date: dPart } = splitDateTime12h(sale.date || sale.createdAt || '');
    setEditInvoiceDate(dPart || new Date().toISOString().slice(0, 10));
    let cleanTime = '12:00';
    const match24 = (sale.date || sale.createdAt || '').match(/(?:T|\s)(\d{1,2}:\d{2})/);
    if (match24) {
      cleanTime = `${match24[1].padStart(2, '0')}:${match24[2]}`;
    }
    setEditInvoiceTime(cleanTime);
    setEditSettlementDate(sale.settlementDate || dPart || new Date().toISOString().slice(0, 10));
  };

  const handleSaveInvoiceDateTime = () => {
    if (!canEditInvoice) {
      setPermissionNotice('Access Denied: Your assigned role does not allow customizing invoice dates.');
      setTimeout(() => setPermissionNotice(''), 4500);
      return;
    }
    if (!liveSelectedInvoice || liveSelectedInvoice.status === 'refunded') return;

    if (!editInvoiceDate) {
      setModalNotice('Please select a valid date.');
      return;
    }

    setIsSavingInvoiceDate(true);
    try {
      const res = storage.updateSaleItems(liveSelectedInvoice.id, liveSelectedInvoice.items, {
        customDate: editInvoiceDate,
        customTime: editInvoiceTime,
        settlementDate: liveSelectedInvoice.paymentMethod === 'card' ? editSettlementDate : undefined,
      });

      if (res.success && res.updatedSale) {
        setSelectedInvoice(res.updatedSale);
        const notice = `Invoice date successfully updated to ${res.updatedSale.date}. Attributed to ${editInvoiceDate} for accounting & reports.`;
        setModalNotice(notice);
        setActionSuccessNotice(notice);
        setTimeout(() => {
          setModalNotice('');
          setActionSuccessNotice('');
        }, 5000);
      } else {
        setModalNotice(res.message || 'Failed to update invoice date.');
      }
    } catch (err: any) {
      setModalNotice(err?.message || 'Error updating invoice date.');
    } finally {
      setIsSavingInvoiceDate(false);
    }
  };

  const handleOpenDownloadPdf = (sale: Sale) => {
    onPrintInvoice(sale);
  };

  const handleDirectDownloadPdf = async (sale: Sale, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    try {
      setIsGeneratingDirectPdf(true);
      const blob = await generateInvoicePdfBlob({
        sale,
        settings: state.settings,
        customers: state.customers,
        sales: state.sales,
        salesmen: state.salesmen,
        format: 'a4',
      });
      const filename = `${sale.invoiceNumber || 'Invoice'}_A4.pdf`;
      triggerBlobDownload(blob, filename);
      setActionSuccessNotice(`Downloaded ${filename}`);
      setTimeout(() => setActionSuccessNotice(''), 3500);
    } catch (err) {
      console.error('Direct PDF download failed, opening print viewer', err);
      onPrintInvoice(sale);
    } finally {
      setIsGeneratingDirectPdf(false);
    }
  };

  const handleDownloadSalesVatPdf = async (targetSales: Sale[], invoiceRef?: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (isGeneratingSalesVatPdf) return;
    try {
      setIsGeneratingSalesVatPdf(true);
      const refShopId =
        targetSales.length === 1 && targetSales[0]?.shopId && targetSales[0].shopId !== 'all'
          ? targetSales[0].shopId
          : state.activeShopId && state.activeShopId !== 'all'
          ? state.activeShopId
          : 'branch_1';
      const resolvedSettings = storage.getShopSettings(refShopId);
      const activeShopObj = (state.shops || []).find((sh) => sh.id === refShopId);
      const vatCreditNotes = invoiceRef
        ? periodCreditNotes.filter(
            (cn) =>
              (targetSales[0]?.id && cn.invoiceId === targetSales[0].id) ||
              (targetSales[0]?.invoiceNumber && cn.invoiceNumber === targetSales[0].invoiceNumber)
          )
        : filteredCreditNotes;
      const blob = await generateSalesVatInvoicesPdfBlob({
        sales: targetSales,
        settings: resolvedSettings,
        periodLabel,
        shopName: activeShopObj?.name || resolvedSettings.shopName || 'QUICK BILL',
        shopCr: activeShopObj?.crNumber || resolvedSettings.crNumber,
        shopVatNumber:
          resolvedSettings.vatNumber ||
          activeShopObj?.vatNumber ||
          (resolvedSettings as { trnNumber?: string }).trnNumber,
        customers: state.customers || [],
        products: state.products || [],
        salesmen: state.salesmen || [],
        imeiPhones: state.imeiPhones || [],
        searchQuery: invoiceRef ? '' : searchTerm,
        creditNotes: vatCreditNotes,
      });
      const filename = invoiceRef
        ? `${invoiceRef.replace(/[^a-zA-Z0-9_-]+/g, '_')}_Sales_VAT.pdf`
        : `sales_vat_invoices_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_').toLowerCase()}.pdf`;
      triggerBlobDownload(blob, filename);
      setActionSuccessNotice(
        invoiceRef
          ? `Downloaded Sales VAT Invoice PDF (${invoiceRef})`
          : `Downloaded Sales VAT Invoices PDF (${targetSales.length} invoices)`
      );
      setTimeout(() => setActionSuccessNotice(''), 3500);
    } catch (err) {
      console.error('Failed to download Sales VAT Invoice PDF', err);
    } finally {
      setIsGeneratingSalesVatPdf(false);
    }
  };

  const handleOpenRefundModal = (sale: Sale) => {
    if (!canEditInvoice) {
      setPermissionNotice('Access Denied: Your assigned role does not allow processing invoice refunds.');
      setTimeout(() => setPermissionNotice(''), 4500);
      return;
    }
    if (sale.status === 'refunded') {
      setPermissionNotice('This invoice is already refunded.');
      setTimeout(() => setPermissionNotice(''), 4000);
      return;
    }
    setInvoiceToRefund(sale);
    setRefundMethod(sale.paymentMethod === 'card' ? 'card' : sale.paymentMethod === 'benefit_pay' ? 'benefit_pay' : 'cash');
    setRefundNotes(`Customer refund for invoice ${sale.invoiceNumber}`);
    setRefundError('');
    setRefundModalOpen(true);
  };

  const handleConfirmRefund = () => {
    if (!invoiceToRefund) return;
    if (!canEditInvoice) {
      setRefundError('Access Denied: Edit Records permission required.');
      return;
    }
    if (invoiceToRefund.status === 'refunded') {
      setRefundError('Invoice is already refunded. Duplicate refunds are prevented.');
      return;
    }

    setIsProcessingRefund(true);
    setRefundError('');
    try {
      storage.refundSale(invoiceToRefund.id);
      const totalUnits = (invoiceToRefund.items || []).reduce((acc, it) => acc + (it.quantity || 1), 0);
      const msg = `Invoice ${invoiceToRefund.invoiceNumber} refunded successfully. +${totalUnits} pcs returned to inventory and dues/accounting reconciled.`;
      setActionSuccessNotice(msg);
      setRefundModalOpen(false);
      setInvoiceToRefund(null);
      setTimeout(() => setActionSuccessNotice(''), 5500);
    } catch (err: any) {
      setRefundError(err?.message || 'Failed to process refund.');
    } finally {
      setIsProcessingRefund(false);
    }
  };

  const handleOpenReturnModal = (sale: Sale) => {
    if (!canEditInvoice) {
      setPermissionNotice('Access Denied: Your assigned role does not allow processing item returns.');
      setTimeout(() => setPermissionNotice(''), 4500);
      return;
    }
    if (sale.status === 'refunded') {
      setPermissionNotice('This invoice is already refunded/returned.');
      setTimeout(() => setPermissionNotice(''), 4000);
      return;
    }
    setInvoiceToReturn(sale);
    const initialQtys: Record<number, number> = {};
    (sale.items || []).forEach((_, idx) => {
      initialQtys[idx] = 0;
    });
    setReturnQuantities(initialQtys);
    setReturnError('');
    setReturnModalOpen(true);
  };

  const handleReturnAllItems = () => {
    if (!invoiceToReturn) return;
    const allQtys: Record<number, number> = {};
    (invoiceToReturn.items || []).forEach((item, idx) => {
      allQtys[idx] = item.quantity || 1;
    });
    setReturnQuantities(allQtys);
  };

  const handleConfirmReturn = () => {
    if (!invoiceToReturn) return;
    if (!canEditInvoice) {
      setReturnError('Access Denied: Edit Records permission required.');
      return;
    }
    if (invoiceToReturn.status === 'refunded') {
      setReturnError('Invoice is already refunded.');
      return;
    }

    const totalReturnQty = Object.values(returnQuantities).reduce<number>((sum, q) => sum + (Number(q) || 0), 0);
    if (totalReturnQty <= 0) {
      setReturnError('Please select at least 1 item quantity to return.');
      return;
    }

    setIsProcessingReturn(true);
    setReturnError('');

    try {
      const allOriginalQty = (invoiceToReturn.items || []).reduce((sum, it) => sum + (it.quantity || 1), 0);

      // If returning 100% of all items on invoice: execute full refundSale
      if (totalReturnQty >= allOriginalQty) {
        storage.refundSale(invoiceToReturn.id);
        const msg = `Full order return completed for ${invoiceToReturn.invoiceNumber}. +${totalReturnQty} pcs restored to inventory.`;
        setActionSuccessNotice(msg);
        setReturnModalOpen(false);
        setInvoiceToReturn(null);
        setTimeout(() => setActionSuccessNotice(''), 5500);
        return;
      }

      // Partial Return: Calculate remaining items
      const updatedItems: SaleItem[] = [];
      let totalReturnedValue = 0;

      (invoiceToReturn.items || []).forEach((item, idx) => {
        const returnQty = Math.min(item.quantity || 1, Math.max(0, returnQuantities[idx] || 0));
        const remainingQty = (item.quantity || 1) - returnQty;
        totalReturnedValue += returnQty * (item.unitPrice || 0);

        if (remainingQty > 0) {
          const unitPrice = Number(item.unitPrice) || 0;
          const repriced = recalculateSaleItemWithDiscount(item, remainingQty, unitPrice);
          const normalizedRate = normalizeVatRatePercent(item.taxRate);
          const itemVatApplicable = item.vatApplicable !== false && normalizedRate > 0;
          const lineVat = computeSaleLineVat({
            netLineTotal: repriced.total,
            vatApplicable: itemVatApplicable,
            taxRate: itemVatApplicable ? normalizedRate : 0,
          });
          updatedItems.push({
            ...item,
            quantity: remainingQty,
            ...repriced,
            taxableAmount: lineVat.taxableAmount,
            taxAmount: lineVat.taxAmount,
            totalInclVat: lineVat.totalInclVat,
            imeiNumbers: (item.imeiNumbers || []).slice(0, remainingQty),
          });
        }
      });

      const res = storage.updateSaleItems(invoiceToReturn.id, updatedItems, {
        notes: `${invoiceToReturn.notes ? invoiceToReturn.notes + '; ' : ''}[Return: -${totalReturnQty} pcs on ${new Date().toISOString().slice(0, 10)}]`,
      });

      if (res.success) {
        const msg = `Partial return processed for ${invoiceToReturn.invoiceNumber}. Returned ${totalReturnQty} pcs to inventory (${formatBHD(totalReturnedValue)}).`;
        setActionSuccessNotice(msg);
        setReturnModalOpen(false);
        setInvoiceToReturn(null);
        setTimeout(() => setActionSuccessNotice(''), 5500);
      } else {
        setReturnError(res.message || 'Failed to update invoice items for return.');
      }
    } catch (err: any) {
      setReturnError(err?.message || 'Error processing return.');
    } finally {
      setIsProcessingReturn(false);
    }
  };

  // Date range definitions
  const {
    todayStr,
    yesterdayStr,
    startOfWeekStr,
    endOfWeekStr,
    thisMonthStr,
    periodLabel,
  } = useMemo(() => {
    const now = new Date();
    const formatLocalDate = (d: Date): string => {
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };

    const todayStr = formatLocalDate(now);

    const yesterdayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const yesterdayStr = formatLocalDate(yesterdayDate);

    // Week: Sunday to Saturday
    const startOfWeekDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
    const startOfWeekStr = formatLocalDate(startOfWeekDate);
    const endOfWeekDate = new Date(startOfWeekDate.getFullYear(), startOfWeekDate.getMonth(), startOfWeekDate.getDate() + 6);
    const endOfWeekStr = formatLocalDate(endOfWeekDate);

    const thisMonthStr = todayStr.slice(0, 7);

    let label = 'All Invoices';
    if (dateFilter === 'today') {
      label = `Today (${todayStr})`;
    } else if (dateFilter === 'yesterday') {
      label = `Yesterday (${yesterdayStr})`;
    } else if (dateFilter === 'this_week') {
      label = `This Week (${startOfWeekStr} to ${endOfWeekStr})`;
    } else if (dateFilter === 'this_month') {
      label = `This Month (${now.toLocaleString('default', { month: 'long', year: 'numeric' })})`;
    } else if (dateFilter === 'custom') {
      if (customStartDate && customEndDate) {
        label = `Custom (${customStartDate} to ${customEndDate})`;
      } else if (customStartDate) {
        label = `From ${customStartDate}`;
      } else if (customEndDate) {
        label = `Up to ${customEndDate}`;
      } else {
        label = 'Custom Date';
      }
    }

    return {
      todayStr,
      yesterdayStr,
      startOfWeekStr,
      endOfWeekStr,
      thisMonthStr,
      periodLabel: label,
    };
  }, [dateFilter, customStartDate, customEndDate]);

  // Check if an invoice falls within the selected date filter
  // Card POS sales are included under their selected Settlement Date, not today's date or actual sale date
  const isSaleInPeriod = (sale: Sale): boolean => {
    const d = getSaleAttributionDate(sale);
    if (!d) return false;

    if (dateFilter === 'today') {
      return d === todayStr;
    }
    if (dateFilter === 'yesterday') {
      return d === yesterdayStr;
    }
    if (dateFilter === 'this_week') {
      return d >= startOfWeekStr && d <= endOfWeekStr;
    }
    if (dateFilter === 'this_month') {
      return d.startsWith(thisMonthStr);
    }
    if (dateFilter === 'custom') {
      if (customStartDate && d < customStartDate) return false;
      if (customEndDate && d > customEndDate) return false;
      return true;
    }
    return true; // 'all'
  };

  // Sales filtered by date period (includes handed-over Repair Invoices once)
  const periodSales = useMemo(() => {
    return allSalesAndRepairInvoices.filter((sale) => isSaleInPeriod(sale));
  }, [allSalesAndRepairInvoices, dateFilter, customStartDate, customEndDate, todayStr, yesterdayStr, startOfWeekStr, endOfWeekStr, thisMonthStr]);

  // Credit Notes matching the exact selected entry date / range
  const isCreditNoteInPeriod = (cn: CreditNote): boolean => {
    const raw = String(cn.date || cn.createdAt || '').trim();
    if (!raw) return false;
    const d = raw.split('T')[0].split(' ')[0].slice(0, 10);
    if (!d) return false;
    if (dateFilter === 'today') return d === todayStr;
    if (dateFilter === 'yesterday') return d === yesterdayStr;
    if (dateFilter === 'this_week') return d >= startOfWeekStr && d <= endOfWeekStr;
    if (dateFilter === 'this_month') return d.startsWith(thisMonthStr);
    if (dateFilter === 'custom') {
      if (customStartDate && d < customStartDate) return false;
      if (customEndDate && d > customEndDate) return false;
      return true;
    }
    return true;
  };

  const periodCreditNotes = useMemo(() => {
    return storage.getCreditNotes().filter((cn) => isCreditNoteInPeriod(cn));
  }, [storage, state.credit_notes, state.activeShopId, dateFilter, customStartDate, customEndDate, todayStr, yesterdayStr, startOfWeekStr, endOfWeekStr, thisMonthStr]);

  // Financial summary metrics for the selected period (Requirement 5 + Credit Note deduction)
  const summaryMetrics = useMemo(() => {
    const validSales = periodSales.filter((s) => s.status !== 'refunded');

    const totalInvoices = periodSales.length;
    const grossSalesBeforeCredits = Number(
      validSales.reduce((sum, s) => sum + getSaleRevenue(s), 0).toFixed(3)
    );
    const creditNotesCount = periodCreditNotes.length;
    const creditNotesAmount = Number(
      periodCreditNotes.reduce((sum, cn) => sum + (Number(cn.amount) || 0), 0).toFixed(3)
    );
    const totalSales = Number(
      Math.max(0, grossSalesBeforeCredits - creditNotesAmount).toFixed(3)
    );
    const totalCost = validSales.reduce((sum, s) => sum + getSaleCost(s), 0);
    const grossProfit = Number((totalSales - totalCost).toFixed(3));
    const totalPaid = validSales.reduce((sum, s) => sum + s.paidAmount, 0);
    const totalDue = validSales.reduce((sum, s) => sum + s.dueAmount, 0);

    return {
      totalInvoices,
      grossSalesBeforeCredits,
      creditNotesCount,
      creditNotesAmount,
      totalSales,
      totalCost,
      grossProfit,
      totalPaid,
      totalDue,
    };
  }, [periodSales, periodCreditNotes]);

  // Secondary text & status filter for table
  const filteredSales = useMemo(() => {
    return periodSales.filter((sale) => {
      const matchStatus = statusFilter === 'all' || sale.status === statusFilter;
      const matchMethod =
        methodFilter === 'all'
          ? true
          : methodFilter === 'partial'
          ? sale.dueAmount > 0 && sale.paidAmount > 0
          : sale.paymentMethod === methodFilter;

      const query = searchTerm.toLowerCase();
      const matchSearch =
        !query ||
        (sale.invoiceNumber && sale.invoiceNumber.toLowerCase().includes(query)) ||
        (sale.repairTicketNumber && sale.repairTicketNumber.toLowerCase().includes(query)) ||
        (sale.customerName && sale.customerName.toLowerCase().includes(query)) ||
        (sale.customerPhone && sale.customerPhone.includes(query)) ||
        (sale.cashierName && sale.cashierName.toLowerCase().includes(query)) ||
        (sale.salesmanName && sale.salesmanName.toLowerCase().includes(query)) ||
        (sale.deviceModel && sale.deviceModel.toLowerCase().includes(query)) ||
        (sale.deviceBrand && sale.deviceBrand.toLowerCase().includes(query));

      return matchStatus && matchMethod && matchSearch;
    });
  }, [periodSales, statusFilter, methodFilter, searchTerm]);

  // Filtered credit notes matching search term
  const filteredCreditNotes = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    if (!q) return periodCreditNotes;
    return periodCreditNotes.filter(
      (cn) =>
        (cn.creditNoteNumber && cn.creditNoteNumber.toLowerCase().includes(q)) ||
        (cn.customerName && cn.customerName.toLowerCase().includes(q)) ||
        (cn.customerPhone && cn.customerPhone.includes(q)) ||
        (cn.invoiceNumber && cn.invoiceNumber.toLowerCase().includes(q)) ||
        (cn.reason && cn.reason.toLowerCase().includes(q)) ||
        (cn.notes && cn.notes.toLowerCase().includes(q))
    );
  }, [periodCreditNotes, searchTerm]);

  const filteredTableTotals = useMemo(() => {
    const validFiltered = filteredSales.filter((s) => s.status !== 'refunded');
    const grossTotal = Number(
      validFiltered.reduce((sum, s) => sum + getSaleRevenue(s), 0).toFixed(3)
    );
    const creditTotal = Number(
      filteredCreditNotes.reduce((sum, cn) => sum + (Number(cn.amount) || 0), 0).toFixed(3)
    );
    const netTotal = Number(Math.max(0, grossTotal - creditTotal).toFixed(3));
    const costTotal = validFiltered.reduce((sum, s) => sum + getSaleCost(s), 0);
    const profitTotal = Number((netTotal - costTotal).toFixed(3));
    const paidTotal = validFiltered.reduce((sum, s) => sum + s.paidAmount, 0);
    const dueTotal = validFiltered.reduce((sum, s) => sum + s.dueAmount, 0);
    return {
      grossTotal,
      creditTotal,
      netTotal,
      costTotal,
      profitTotal,
      paidTotal,
      dueTotal,
    };
  }, [filteredSales, filteredCreditNotes]);

  // Opens fresh empty phone-entry popup every time Invoice List Quick Sent is clicked
  const handleOpenListQuickSend = () => {
    setListQuickSendPhone('');
    setListQuickSendError('');
    setListQuickSendModalOpen(true);
  };

  const handleConfirmListQuickSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isListQuickSending) return;
    setListQuickSendError('');
    setIsListQuickSending(true);
    try {
      const resolvedShopId =
        state.activeShopId && state.activeShopId !== 'all' ? state.activeShopId : 'branch_1';
      const resolvedSettings = storage.getShopSettings(resolvedShopId);
      const validFiltered = filteredSales.filter((s) => s.status !== 'refunded');
      const totalDiscount = validFiltered.reduce((sum, s) => sum + (s.discount || 0), 0);
      const totalVAT = validFiltered.reduce((sum, s) => sum + (s.taxAmount || 0), 0);
      const totalItemsCount = validFiltered.reduce(
        (acc, s) => acc + (s.items || []).reduce((sum, item) => sum + (Number(item.quantity) || 0), 0),
        0
      );

      const res = await executeInvoiceListQuickSend({
        overridePhone: listQuickSendPhone,
        periodLabel,
        dateFilter,
        customStartDate,
        customEndDate,
        sales: filteredSales,
        creditNotes: filteredCreditNotes,
        summary: {
          totalInvoices: filteredSales.length,
          grossSalesBeforeCredits: filteredTableTotals.grossTotal,
          creditNotesAmount: filteredTableTotals.creditTotal,
          creditNotesCount: filteredCreditNotes.length,
          totalSales: filteredTableTotals.netTotal,
          totalCOGS: filteredTableTotals.costTotal,
          grossProfit: filteredTableTotals.profitTotal,
          grossMargin:
            filteredTableTotals.netTotal > 0
              ? (filteredTableTotals.profitTotal / filteredTableTotals.netTotal) * 100
              : 0,
          totalPaid: filteredTableTotals.paidTotal,
          totalDue: filteredTableTotals.dueTotal,
          totalDiscount,
          totalVAT,
          totalItemsCount,
        },
        settings: resolvedSettings,
        customers: state.customers,
        products: state.products,
        salesmen: state.salesmen,
        imeiPhones: state.imeiPhones,
        payments: state.payments,
        shopId: resolvedShopId,
        canViewProfitAndCost,
      });

      if (res.status === 'sent') {
        emitWhatsAppToast('success', 'WhatsApp Sent Successfully');
        setActionSuccessNotice(
          `Invoice List Report (${periodLabel}) sent via WhatsApp to ${listQuickSendPhone.trim()}.`
        );
        setListQuickSendModalOpen(false);
        setListQuickSendPhone('');
        setTimeout(() => setActionSuccessNotice(''), 4500);
      } else {
        setListQuickSendError(res.errorMessage || 'Failed to send Invoice List Report via WhatsApp.');
      }
    } catch (err: any) {
      setListQuickSendError(err?.message || 'Failed to send Invoice List Report via WhatsApp.');
    } finally {
      setIsListQuickSending(false);
    }
  };

  const handleProcessRefund = (sale: Sale) => {
    setSelectedInvoice(null);
    handleOpenRefundModal(sale);
  };

  const handleDeleteInvoice = (sale: Sale, e?: React.MouseEvent) => {
    handleOpenDelete(sale, e);
  };

  return (
    <div className="space-y-5 pb-12">
      {/* Dynamic Feedback & Permission Banners */}
      {actionSuccessNotice && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-800 font-semibold flex items-center justify-between shadow-xs animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>{actionSuccessNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionSuccessNotice('')}
            className="text-emerald-600 hover:text-emerald-800 p-1 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {permissionNotice && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-800 font-semibold flex items-center justify-between shadow-xs animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0" />
            <span>{permissionNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setPermissionNotice('')}
            className="text-amber-600 hover:text-amber-800 p-1 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header & Date Filter Bar (Requirement 4) */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h2 className="text-lg lg:text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <Receipt className="w-5 h-5 text-blue-600" />
            Sales Invoices Ledger
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Active Period: <strong className="text-slate-700">{periodLabel}</strong>
          </p>
        </div>

        {/* Date Filter Buttons */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setDateFilter('today')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              dateFilter === 'today'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setDateFilter('yesterday')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              dateFilter === 'yesterday'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            Yesterday
          </button>
          <button
            type="button"
            onClick={() => setDateFilter('this_week')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              dateFilter === 'this_week'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            This Week
          </button>
          <button
            type="button"
            onClick={() => setDateFilter('this_month')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              dateFilter === 'this_month'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            This Month
          </button>
          <button
            type="button"
            onClick={() => setDateFilter('custom')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
              dateFilter === 'custom'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            Custom Date
          </button>
          <button
            type="button"
            onClick={() => setDateFilter('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              dateFilter === 'all'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            All Invoices
          </button>

          {/* Download Detailed PDF Button (Requirement 2) */}
          <button
            type="button"
            onClick={() => setDetailedPdfModalOpen(true)}
            className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer ml-auto sm:ml-1"
            title="Download & Print Detailed A4 PDF Report for active period"
          >
            <FileText className="w-4 h-4" />
            <span>Download Detailed PDF</span>
          </button>

          {/* Dedicated Sales VAT Invoices PDF Download */}
          <button
            type="button"
            onClick={() => handleDownloadSalesVatPdf(filteredSales)}
            disabled={isGeneratingSalesVatPdf || filteredSales.length === 0}
            className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
            title="Download Complete Sales VAT Invoices PDF with itemized prices, discounts, taxable base, VAT rate & total"
          >
            <Download className="w-4 h-4" />
            <span>{isGeneratingSalesVatPdf ? 'Generating...' : 'Sales VAT PDF'}</span>
          </button>

          {/* Invoice List Download Section Quick Sent (always prompts for phone number on click) */}
          <button
            type="button"
            onClick={handleOpenListQuickSend}
            className="px-3.5 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
            title="Send active period Invoice List Report via WhatsApp (always asks for recipient phone number)"
          >
            <MessageCircle className="w-3.5 h-3.5 fill-current" />
            <span>Quick Sent</span>
          </button>
        </div>
      </div>

      {/* Custom Date Pickers (Shown when Custom Date is selected) */}
      {dateFilter === 'custom' && (
        <div className="bg-blue-50/60 p-3.5 rounded-xl border border-blue-200 flex flex-wrap items-center gap-3 text-xs animate-in fade-in">
          <span className="font-bold text-blue-900 flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-blue-700" />
            Select Custom Date Range:
          </span>
          <div className="flex items-center gap-2">
            <label className="text-slate-600 font-medium">From:</label>
            <input
              type="date"
              value={customStartDate}
              onChange={(e) => setCustomStartDate(e.target.value)}
              className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-medium text-slate-800 focus:outline-blue-500"
            />
          </div>
          <div className="flex items-center gap-2">
            <label className="text-slate-600 font-medium">To:</label>
            <input
              type="date"
              value={customEndDate}
              onChange={(e) => setCustomEndDate(e.target.value)}
              className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-medium text-slate-800 focus:outline-blue-500"
            />
          </div>
          {(customStartDate || customEndDate) && (
            <button
              type="button"
              onClick={() => {
                setCustomStartDate('');
                setCustomEndDate('');
              }}
              className="text-xs text-blue-700 underline font-semibold hover:text-blue-900"
            >
              Clear
            </button>
          )}
        </div>
      )}

      {/* Financial Summary Section (Requirement 5) */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <span className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-emerald-600" />
            {dateFilter === 'today' ? "Today's Financial Summary" : `${periodLabel} Summary`}
          </span>
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-[11px] text-slate-500">
              {summaryMetrics.totalInvoices} invoice(s) recorded in this period
            </span>
            <button
              type="button"
              onClick={() => setDetailedPdfModalOpen(true)}
              className="px-2.5 py-1 text-xs font-bold text-blue-700 hover:text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-lg border border-blue-200 transition-colors flex items-center gap-1 cursor-pointer"
              title="Export Detailed A4 PDF Report"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Detailed PDF</span>
            </button>
            <button
              type="button"
              onClick={handleOpenListQuickSend}
              className="px-2.5 py-1 text-xs font-bold text-emerald-700 hover:text-emerald-900 bg-emerald-50 hover:bg-emerald-100 rounded-lg border border-emerald-200 transition-colors flex items-center gap-1 cursor-pointer"
              title="Send active period Invoice List Report via WhatsApp (prompts for phone number)"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Quick Sent</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {/* 1. Total Invoices */}
          <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs">
            <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Total Invoices
            </div>
            <div className="text-lg font-black text-slate-900 font-mono mt-1">
              {summaryMetrics.totalInvoices}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5">Orders generated</div>
          </div>

          {/* 2. Total / Net Sales */}
          <div className="bg-white p-3.5 rounded-xl border border-blue-200 bg-blue-50/20 shadow-xs">
            <div className="text-[11px] font-semibold text-blue-700 uppercase tracking-wider">
              {summaryMetrics.creditNotesAmount > 0 ? 'Net Sales' : 'Total Sales'}
            </div>
            <div className="text-lg font-black text-blue-900 font-mono mt-1">
              {formatBHD(summaryMetrics.totalSales)}
            </div>
            <div className={`text-[10px] mt-0.5 ${summaryMetrics.creditNotesAmount > 0 ? 'text-rose-700 font-semibold font-mono' : 'text-blue-600'}`}>
              {summaryMetrics.creditNotesAmount > 0
                ? `Gross ${formatBHD(summaryMetrics.grossSalesBeforeCredits)} • CN -${formatBHD(summaryMetrics.creditNotesAmount)}`
                : 'Revenue before costs'}
            </div>
          </div>

          {canViewProfitAndCost && (
            <>
              {/* 3. Total Cost / COGS */}
              <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs">
                <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  Total Cost/COGS
                </div>
                <div className="text-lg font-black text-slate-800 font-mono mt-1">
                  {formatBHD(summaryMetrics.totalCost)}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">Cost of goods sold</div>
              </div>

              {/* 4. Gross Profit */}
              <div className="bg-white p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/30 shadow-xs">
                <div className="text-[11px] font-semibold text-emerald-800 uppercase tracking-wider">
                  Gross Profit
                </div>
                <div className={`text-lg font-black font-mono mt-1 ${
                  summaryMetrics.grossProfit >= 0 ? 'text-emerald-900' : 'text-rose-900'
                }`}>
                  {formatBHD(summaryMetrics.grossProfit)}
                </div>
                <div className="text-[10px] text-emerald-700 mt-0.5">Sales minus product cost</div>
              </div>
            </>
          )}

          {/* 5. Total Paid */}
          <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs">
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Total Paid
            </div>
            <div className="text-lg font-black text-emerald-700 font-mono mt-1">
              {formatBHD(summaryMetrics.totalPaid)}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5">Amount settled</div>
          </div>

          {/* 6. Total Due */}
          <div className="bg-white p-3.5 rounded-xl border border-amber-200 bg-amber-50/30 shadow-xs">
            <div className="text-[11px] font-semibold text-amber-800 uppercase tracking-wider">
              Total Due
            </div>
            <div className="text-lg font-black text-amber-900 font-mono mt-1">
              {formatBHD(summaryMetrics.totalDue)}
            </div>
            <div className="text-[10px] text-amber-700 mt-0.5">Outstanding balance</div>
          </div>
        </div>
      </div>

      {/* Invoice List & Filters (Requirements 6 & 7) */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search invoice #, customer name, phone, or cashier..."
              className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white text-slate-700 font-semibold focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="completed">Completed (Paid)</option>
              <option value="partial_due">Partial / Due</option>
              <option value="refunded">Refunded</option>
            </select>

            <select
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white text-slate-700 font-semibold focus:outline-none"
            >
              <option value="all">All Payment Methods</option>
              <option value="benefit_pay">BenefitPay</option>
              <option value="cash">Cash</option>
              <option value="card">Card</option>
              <option value="customer_credit">Credit / Due</option>
              <option value="partial">Partial Payment</option>
            </select>
          </div>
        </div>

        {/* Invoices Table: Columns = Invoice No, Date & Time, Customer, Total, Paid, Due, Cost, Profit (Requirement 6) */}
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                <th className="p-3">Invoice No</th>
                <th className="p-3">Date &amp; Time</th>
                <th className="p-3">Customer</th>
                <th className="p-3 text-right">Total</th>
                <th className="p-3 text-right">Paid</th>
                <th className="p-3 text-right">Due</th>
                {canViewProfitAndCost && <th className="p-3 text-right">Cost</th>}
                {canViewProfitAndCost && <th className="p-3 text-right">Profit</th>}
                <th className="p-3 text-center">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredSales.map((sale) => {
                const cost = getSaleCost(sale);
                const profit = getSaleProfit(sale);

                return (
                  <tr
                    key={sale.id}
                    onClick={() => onPrintInvoice(sale)}
                    className="hover:bg-blue-50/40 transition-colors cursor-pointer group"
                    title="Click invoice to open details / reprint / PDF view"
                  >
                    {/* Invoice No */}
                    <td className="p-3 font-mono font-bold text-blue-700 group-hover:underline">
                      <div>{sale.invoiceNumber}</div>
                      {sale.invoiceType === 'repair' && (
                        <div className="mt-1 flex items-center gap-1 flex-wrap">
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider bg-purple-100 text-purple-800 border border-purple-300">
                            REPAIR
                          </span>
                          {sale.repairTicketNumber && (
                            <span className="text-[10px] font-mono font-semibold text-purple-700">
                              {sale.repairTicketNumber}
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Date & Time */}
                    <td className="p-3 text-slate-500 font-mono text-[11px] whitespace-nowrap">
                      <div>{formatDateTime12h(sale.date || sale.createdAt || '')}</div>
                      {sale.paymentMethod === 'card' && sale.settlementDate && (
                        <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 mt-0.5" title={`Reported under Settlement Date: ${sale.settlementDate}`}>
                          <span>Settled: {sale.settlementDate}</span>
                        </div>
                      )}
                    </td>

                    {/* Customer */}
                    <td className="p-3">
                      <div className="font-bold text-slate-900">{sale.customerName}</div>
                      {sale.customerPhone && (
                        <div className="font-mono text-slate-500 text-[10px]">
                          {sale.customerPhone}
                        </div>
                      )}
                      {(() => {
                        const staffLabel = resolveInvoiceStaffName(sale, state.salesmen);
                        return (
                          <div
                            className={`inline-flex items-center gap-1 text-[10px] font-semibold mt-0.5 px-1.5 py-0.5 rounded border ${
                              staffLabel === 'Not Assigned'
                                ? 'text-slate-500 bg-slate-50 border-slate-200'
                                : 'text-indigo-700 bg-indigo-50 border-indigo-100'
                            }`}
                          >
                            <span>Staff / Salesman: {staffLabel}</span>
                          </div>
                        );
                      })()}
                    </td>

                    {/* Total */}
                    <td className="p-3 text-right font-mono font-bold text-slate-900">
                      {formatBHD(sale.grandTotal)}
                    </td>

                    {/* Paid */}
                    <td className="p-3 text-right font-mono font-semibold text-emerald-700">
                      {formatBHD(sale.paidAmount)}
                    </td>

                    {/* Due */}
                    <td className="p-3 text-right font-mono font-bold">
                      {sale.dueAmount > 0 ? (
                        <span className="text-amber-800 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                          {formatBHD(sale.dueAmount)}
                        </span>
                      ) : (
                        <span className="text-slate-400">0.000 BD</span>
                      )}
                    </td>

                    {/* Cost */}
                    {canViewProfitAndCost && (
                      <td className="p-3 text-right font-mono text-slate-600 font-medium">
                        {formatBHD(cost)}
                      </td>
                    )}

                    {/* Profit */}
                    {canViewProfitAndCost && (
                      <td className="p-3 text-right font-mono font-bold">
                        <span className={profit >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                          {formatBHD(profit)}
                        </span>
                      </td>
                    )}

                    {/* Status */}
                    <td className="p-3 text-center">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                          sale.status === 'completed'
                            ? 'bg-emerald-100 text-emerald-800'
                            : sale.status === 'partial_due'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {sale.status === 'partial_due' ? 'Partial Due' : sale.status}
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="p-3 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                        {/* Outstanding Due Quick Button */}
                        {sale.dueAmount > 0 && sale.status !== 'refunded' && (
                          <button
                            type="button"
                            onClick={() => handleOpenCollectDue(sale)}
                            className="px-2.5 py-1 bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-lg text-[11px] shadow-xs cursor-pointer inline-flex items-center gap-1 transition-colors"
                            title={`Collect outstanding due of ${formatBHD(sale.dueAmount)}`}
                          >
                            <Banknote className="w-3.5 h-3.5" />
                            <span>Collect Due</span>
                          </button>
                        )}

                        {/* Separate, clearly visible 1-Click Print Button */}
                        <button
                          type="button"
                          onClick={() => onPrintInvoice(sale)}
                          className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-semibold rounded-lg text-[11px] shadow-xs cursor-pointer inline-flex items-center gap-1.5 transition-all active:scale-95 shrink-0"
                          title={`Print invoice ${sale.invoiceNumber} directly (Thermal / A4)`}
                        >
                          <Printer className="w-3.5 h-3.5 shrink-0" />
                          <span>Print</span>
                        </button>

                        {/* Dedicated Backend Quick Sent Button outside 3-dot menu */}
                        {storage.hasFeatureAccess('special.auto_backend_whatsapp', sale.shopId || state.activeShopId || 'branch_1') && (
                          <button
                            type="button"
                            onClick={() => void handleQuickSentWhatsApp(sale)}
                            disabled={quickSendingSaleId === sale.id}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:opacity-60 text-white font-semibold rounded-lg text-[11px] shadow-xs cursor-pointer inline-flex items-center gap-1.5 transition-all active:scale-95 shrink-0"
                            title={
                              sale.customerPhone
                                ? `Send Invoice ${sale.invoiceNumber} via WhatsApp in background to ${sale.customerPhone}`
                                : `Send Invoice ${sale.invoiceNumber} via WhatsApp in background`
                            }
                          >
                            <MessageCircle className="w-3.5 h-3.5 fill-current shrink-0" />
                            <span>{quickSendingSaleId === sale.id ? 'Sending...' : 'Quick Sent'}</span>
                          </button>
                        )}

                        {/* Three-Dot Portal Menu (never clipped inside table scroll box) */}
                        <PortalActionMenu
                          buttonTitle="Invoice Actions (Edit, Return, Refund, PDF, Delete)"
                          header={{
                            title: sale.invoiceNumber,
                            badge: sale.status === 'partial_due' ? 'Partial Due' : sale.status,
                            badgeClassName:
                              sale.status === 'refunded'
                                ? 'bg-rose-100 text-rose-700'
                                : sale.status === 'partial_due'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-800',
                          }}
                          items={[
                            {
                              id: 'view',
                              label: 'View Invoice',
                              sublabel: 'Open full popup, print & share',
                              icon: <Eye className="w-3.5 h-3.5" />,
                              tone: 'indigo',
                              onClick: () => onPrintInvoice(sale),
                            },
                            {
                              id: 'edit',
                              label: 'Edit Invoice',
                              sublabel: 'Modify items, qty, totals',
                              icon: <Edit3 className="w-3.5 h-3.5" />,
                              tone: 'amber',
                              hidden: !(storage.hasFeatureAccess('action.invoice_edit_refund', sale.shopId) && canEditInvoice),
                              disabled: sale.status === 'refunded' || sale.invoiceType === 'repair',
                              onClick: () => handleOpenEditInvoice(sale),
                            },
                            {
                              id: 'assign_staff',
                              label: 'Assign / Change Staff',
                              sublabel: 'Reassign salesman & commission',
                              icon: <UserCheck className="w-3.5 h-3.5" />,
                              tone: 'indigo',
                              hidden: !canAssignStaff,
                              disabled: sale.status === 'refunded',
                              onClick: () => {
                                setSelectedInvoice(sale);
                                setIsInvoiceEditMode(false);
                                setIsStaffReassignOpen(true);
                              },
                            },
                            {
                              id: 'open_pdf',
                              label: 'Open / Download PDF',
                              sublabel: 'View, print or save A4 / Thermal',
                              icon: <FileText className="w-3.5 h-3.5" />,
                              tone: 'blue',
                              onClick: () => handleOpenDownloadPdf(sale),
                            },
                            {
                              id: 'send_email',
                              label: 'Send Email (PDF)',
                              sublabel: 'Send A4 PDF via Shop Email',
                              icon: <Mail className="w-3.5 h-3.5" />,
                              tone: 'blue',
                              hidden: !storage.hasFeatureAccess('special.email_message_pdf', sale.shopId || state.activeShopId || 'branch_1'),
                              onClick: () => setEmailInvoice(sale),
                            },
                            {
                              id: 'direct_a4_pdf',
                              label: 'Direct Download A4 PDF',
                              icon: <Download className="w-3 h-3 text-slate-400" />,
                              tone: 'default',
                              compact: true,
                              onClick: (e) => handleDirectDownloadPdf(sale, e),
                            },
                            {
                              id: 'vat_pdf',
                              label: 'Download Sales VAT Invoice PDF',
                              icon: <Download className="w-3 h-3 text-emerald-600" />,
                              tone: 'emerald',
                              compact: true,
                              onClick: (e) => handleDownloadSalesVatPdf([sale], sale.invoiceNumber, e),
                            },
                            {
                              id: 'return_items',
                              label: 'Return Items',
                              sublabel: 'Return items to stock',
                              icon: <RotateCcw className="w-3.5 h-3.5" />,
                              tone: 'indigo',
                              dividerBefore: true,
                              hidden: !(storage.hasFeatureAccess('action.invoice_edit_refund', sale.shopId) && canEditInvoice),
                              disabled: sale.status === 'refunded',
                              onClick: () => handleOpenReturnModal(sale),
                            },
                            {
                              id: 'refund_invoice',
                              label: 'Refund Invoice',
                              sublabel: sale.status === 'refunded' ? 'Already refunded' : 'Full refund & restock items',
                              icon: <DollarSign className="w-3.5 h-3.5" />,
                              tone: 'rose',
                              hidden: !(storage.hasFeatureAccess('action.invoice_edit_refund', sale.shopId) && canEditInvoice),
                              disabled: sale.status === 'refunded',
                              onClick: () => handleOpenRefundModal(sale),
                            },
                            {
                              id: 'delete_invoice',
                              label: 'Delete Invoice',
                              sublabel: 'Authorized void & reversal',
                              icon: <Trash2 className="w-3.5 h-3.5" />,
                              tone: 'rose',
                              dividerBefore: true,
                              hidden: !canDeleteInvoice,
                              onClick: (e) => handleOpenDelete(sale, e),
                            },
                          ]}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {filteredSales.length === 0 && (
            <div className="text-center py-12 text-slate-400 text-xs">
              No sales invoices found for {periodLabel}.
              {dateFilter !== 'all' && (
                <div className="mt-2">
                  <button
                    type="button"
                    onClick={() => setDateFilter('all')}
                    className="text-blue-600 underline font-semibold hover:text-blue-800"
                  >
                    View All Invoices Ledger
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bottom Credit Notes Table + Invoice Total Deduction Summary (always shown at very bottom of Invoice List) */}
        {(filteredCreditNotes.length > 0 || filteredSales.length > 0) && (
          <div className="space-y-3 pt-2">
            {filteredCreditNotes.length > 0 && (
              <div className="rounded-xl border border-rose-200 overflow-hidden bg-rose-50/25">
                <div className="bg-rose-50 px-3.5 py-2 border-b border-rose-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-extrabold text-rose-800 uppercase tracking-wider">
                    Credit Notes ({filteredCreditNotes.length}) — Deducted for {periodLabel}
                  </span>
                  <span className="font-mono font-black text-rose-700">
                    Total Credit Deducted: -{formatBHD(filteredTableTotals.creditTotal)}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-rose-100/60 border-b border-rose-200 text-[10.5px] font-bold text-rose-900 uppercase tracking-wider">
                        <th className="p-2.5">Credit Note #</th>
                        <th className="p-2.5">Entry Date</th>
                        <th className="p-2.5">Customer</th>
                        <th className="p-2.5">Ref Invoice</th>
                        <th className="p-2.5">Reason / Notes</th>
                        <th className="p-2.5 text-right">Amount (-)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-rose-100 bg-white">
                      {filteredCreditNotes.map((cn) => {
                        const cnDate = String(cn.date || cn.createdAt || '')
                          .trim()
                          .split('T')[0]
                          .split(' ')[0]
                          .slice(0, 10);
                        return (
                          <tr key={cn.id} className="hover:bg-rose-50/40">
                            <td className="p-2.5 font-mono font-bold text-rose-700 whitespace-nowrap">
                              {cn.creditNoteNumber}
                            </td>
                            <td className="p-2.5 font-mono text-slate-600 whitespace-nowrap">
                              {cnDate}
                            </td>
                            <td className="p-2.5 font-semibold text-slate-900">
                              {cn.customerName || 'Walk-in / Shop Credit'}
                              {cn.customerPhone && (
                                <span className="block font-mono text-[10px] font-normal text-slate-500">
                                  {cn.customerPhone}
                                </span>
                              )}
                            </td>
                            <td className="p-2.5 font-mono text-slate-600 whitespace-nowrap">
                              {cn.invoiceNumber || '—'}
                            </td>
                            <td className="p-2.5 text-slate-700">
                              {cn.reason}
                              {cn.notes ? ` — ${cn.notes}` : ''}
                            </td>
                            <td className="p-2.5 text-right font-mono font-black text-rose-700 whitespace-nowrap">
                              -{formatBHD(Number(cn.amount) || 0)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Net Invoice Total Reconciliation Bar */}
            <div className="rounded-xl bg-slate-900 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
              <div className="flex flex-wrap items-center gap-4">
                <span>
                  Gross Invoices Total:{' '}
                  <strong className="text-blue-200">{formatBHD(filteredTableTotals.grossTotal)}</strong>
                </span>
                {filteredTableTotals.creditTotal > 0 && (
                  <span>
                    Less Credit Notes ({filteredCreditNotes.length}):{' '}
                    <strong className="text-rose-300">
                      -{formatBHD(filteredTableTotals.creditTotal)}
                    </strong>
                  </span>
                )}
              </div>
              <div className="text-sm font-black text-emerald-300">
                Net Invoice Total: {formatBHD(filteredTableTotals.netTotal)}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Invoice Breakdown & Edit Modal */}
      {liveSelectedInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl p-6 max-w-2xl w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 my-4">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-bold text-base text-slate-900 font-mono break-all">
                    {liveSelectedInvoice.invoiceNumber}
                  </h3>
                  {liveSelectedInvoice.invoiceType === 'repair' && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-purple-100 text-purple-900 border border-purple-300">
                      Repair Invoice {liveSelectedInvoice.repairTicketNumber ? `• ${liveSelectedInvoice.repairTicketNumber}` : ''}
                    </span>
                  )}
                  {canEditInvoice && liveSelectedInvoice.status !== 'refunded' && liveSelectedInvoice.invoiceType !== 'repair' && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-300">
                      Edit Invoice Mode (Same Invoice #)
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500 break-words [overflow-wrap:anywhere] mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>
                    Customer: <strong className="text-slate-700">{liveSelectedInvoice.customerName}</strong>
                  </span>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1.5 flex-wrap">
                    <span>Staff / Salesman:</span>
                    <strong className="text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-200">
                      {resolveInvoiceStaffName(liveSelectedInvoice, state.salesmen)}
                    </strong>
                    {canAssignStaff && liveSelectedInvoice.status !== 'refunded' && (
                      <button
                        type="button"
                        id="btn-open-assign-change-staff"
                        onClick={() => {
                          const resolvedStaff = storage.resolveSaleStaffSelection(liveSelectedInvoice, state.salesmen);
                          setSelectedReassignStaffValue(
                            resolvedStaff.selectionValue === '__legacy_named__'
                              ? '__not_assigned__'
                              : resolvedStaff.selectionValue
                          );
                          setStaffReassignError('');
                          setIsStaffReassignOpen((prev) => !prev);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-2xs transition-colors cursor-pointer"
                      >
                        <UserCheck className="w-3 h-3" />
                        <span>{isStaffReassignOpen ? 'Close Staff Editor' : 'Assign / Change Staff'}</span>
                      </button>
                    )}
                  </span>
                </div>
                {canEditInvoice && liveSelectedInvoice.status !== 'refunded' && (
                  <div className="text-[10.5px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1 mt-2 inline-flex items-center gap-1.5 font-medium flex-wrap">
                    <span>Shortcuts:</span>
                    <kbd className="px-1.5 py-0.2 bg-white border border-amber-300 rounded font-mono font-bold">F2</kbd>
                    <span>Edit Item Qty</span>
                    <span>•</span>
                    <kbd className="px-1.5 py-0.2 bg-white border border-amber-300 rounded font-mono font-bold">F4</kbd>
                    <span>Remove Item &amp; Return Stock</span>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedInvoice(null);
                  setIsInvoiceEditMode(false);
                  setIsStaffReassignOpen(false);
                  setAddItemSearch('');
                }}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg shrink-0"
              >
                ✕
              </button>
            </div>

            {modalNotice && (
              <div className="mb-3 p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{modalNotice}</span>
              </div>
            )}

            {/* Post-Sale Assign / Change Staff Panel */}
            {isStaffReassignOpen && canAssignStaff && liveSelectedInvoice.status !== 'refunded' && (
              <div className="mb-3.5 p-3.5 bg-gradient-to-r from-indigo-50/90 via-slate-50 to-white border border-indigo-200 rounded-2xl shadow-2xs space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                      <UserCheck className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="font-extrabold text-indigo-950 text-xs tracking-tight">
                        Assign / Change Staff on Completed Sale
                      </div>
                      <p className="text-[10.5px] text-slate-600 font-medium">
                        Reconciles staff sales history &amp; item-wise commission without altering invoice totals, VAT, payments, customer due, or stock.
                      </p>
                    </div>
                  </div>
                </div>

                {staffReassignError && (
                  <div className="p-2 bg-rose-50 border border-rose-200 rounded-lg text-[11px] text-rose-700 font-semibold flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{staffReassignError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                  <div className="sm:col-span-5">
                    <label className="block text-[10.5px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                      Assigned Agent / Salesman / Staff
                    </label>
                    <select
                      id="select-invoice-staff-reassign"
                      value={selectedReassignStaffValue}
                      onChange={(e) => setSelectedReassignStaffValue(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-indigo-300 rounded-lg text-xs font-bold text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                    >
                      <option value="__not_assigned__">No Assigned Staff (Not Assigned)</option>
                      <option value="__owner_admin__">Owner / Admin (Shop Counter)</option>
                      {invoiceShopStaffOptions.length > 0 && (
                        <optgroup label="Shop Staff Members (Main Cash Drawer — No Hand Cash)">
                          {invoiceShopStaffOptions.map((u) => (
                            <option key={`staff:${u.id}`} value={`staff:${u.id}`}>
                              {u.name} • {u.customRoleName || u.role}
                              {u.active === false ? ' [Inactive]' : ''}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {invoiceStaffOptions.length > 0 && (
                        <optgroup label="Registered Field Agents / Salesmen (Hand Cash)">
                          {invoiceStaffOptions.map((sm) => (
                            <option key={sm.id} value={sm.id}>
                              {sm.name}
                              {sm.dualRoleDisabled || sm.active === false ? ' [Inactive / Historical]' : ''}
                              {sm.commissionType === 'percentage' && sm.commissionRate
                                ? ` (${sm.commissionRate}% profit comm.)`
                                : sm.commissionType === 'fixed_block' && sm.profitBlockSize
                                ? ` (${sm.commissionPerBlock} BD / ${sm.profitBlockSize} BD)`
                                : ''}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </div>

                  <div className="sm:col-span-4">
                    <label className="block text-[10.5px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                      Reason / Audit Note (Optional)
                    </label>
                    <input
                      type="text"
                      id="input-staff-reassign-reason"
                      value={staffReassignReason}
                      onChange={(e) => setStaffReassignReason(e.target.value)}
                      placeholder="e.g. Wrong staff selected at checkout"
                      maxLength={140}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-3 flex items-center gap-1.5">
                    <button
                      type="button"
                      id="btn-save-staff-reassign"
                      disabled={isSavingStaffReassign}
                      onClick={handleSaveStaffReassignment}
                      className="flex-1 py-1.5 px-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold shadow-xs transition-colors flex items-center justify-center gap-1 disabled:opacity-50 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{isSavingStaffReassign ? 'Saving...' : 'Save Staff'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsStaffReassignOpen(false);
                        setStaffReassignError('');
                      }}
                      className="py-1.5 px-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Customizable Invoice Date & Accounting Attribution (Past / Future) */}
            {canEditInvoice && liveSelectedInvoice.status !== 'refunded' && (
              <div className="mb-3.5 p-3.5 bg-gradient-to-r from-blue-50/90 via-indigo-50/70 to-slate-50 border border-blue-200 rounded-2xl shadow-2xs space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                      <Calendar className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-blue-950 text-xs tracking-tight">
                          Invoice Date & Accounting Attribution
                        </span>
                        <span className="px-2 py-0.2 rounded-full bg-blue-100 text-blue-800 text-[10px] font-bold">
                          Past / Future Allowed
                        </span>
                      </div>
                      <p className="text-[10.5px] text-slate-500 font-medium">
                        Assign this sale to any past or future day's reports, P&L, and Cash/Bank accounting.
                      </p>
                    </div>
                  </div>

                  {(liveSelectedInvoice.originalDate || liveSelectedInvoice.createdAt) && (
                    <span
                      className="text-[10px] font-mono font-medium px-2.5 py-1 rounded-lg bg-white border border-blue-200 text-slate-600 self-start sm:self-auto shrink-0 shadow-2xs"
                      title="Permanent original transaction creation timestamp"
                    >
                      Original Sale Date: <strong className="text-slate-800">{formatDateTime12h(liveSelectedInvoice.originalDate || liveSelectedInvoice.createdAt)}</strong>
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end pt-1">
                  {/* Date Input */}
                  <div className="sm:col-span-4">
                    <label className="block text-[10.5px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                      Sale Date (Past / Future)
                    </label>
                    <input
                      type="date"
                      value={editInvoiceDate}
                      onChange={(e) => setEditInvoiceDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-900 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  {/* Time Input */}
                  <div className="sm:col-span-3">
                    <label className="block text-[10.5px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                      Time (24h)
                    </label>
                    <div className="relative">
                      <Clock className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="time"
                        value={editInvoiceTime}
                        onChange={(e) => setEditInvoiceTime(e.target.value)}
                        className="w-full pl-8 pr-2 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-900 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Card Settlement Date (if card) */}
                  {liveSelectedInvoice.paymentMethod === 'card' && (
                    <div className="sm:col-span-3">
                      <label className="block text-[10.5px] font-bold text-purple-700 uppercase tracking-wider mb-1">
                        Settlement Date
                      </label>
                      <input
                        type="date"
                        value={editSettlementDate}
                        onChange={(e) => setEditSettlementDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-white border border-purple-300 rounded-lg text-xs font-mono font-bold text-purple-900 focus:ring-2 focus:ring-purple-500 focus:outline-none"
                      />
                    </div>
                  )}

                  {/* Save Button */}
                  <div className={liveSelectedInvoice.paymentMethod === 'card' ? 'sm:col-span-2' : 'sm:col-span-5'}>
                    <button
                      type="button"
                      disabled={isSavingInvoiceDate || !editInvoiceDate}
                      onClick={handleSaveInvoiceDateTime}
                      className="w-full py-1.5 px-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold shadow-xs transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      {isSavingInvoiceDate ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      <span>Update Date</span>
                    </button>
                  </div>
                </div>

                {/* Quick Presets & Attribution info */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-blue-200/60 text-[11px]">
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-500 font-bold">Quick Dates:</span>
                    <button
                      type="button"
                      onClick={() => {
                        const todayStr = new Date().toISOString().slice(0, 10);
                        setEditInvoiceDate(todayStr);
                      }}
                      className="px-2 py-0.5 rounded-md bg-white border border-blue-200 text-blue-700 hover:bg-blue-50 font-semibold cursor-pointer"
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const yest = new Date();
                        yest.setDate(yest.getDate() - 1);
                        setEditInvoiceDate(yest.toISOString().slice(0, 10));
                      }}
                      className="px-2 py-0.5 rounded-md bg-white border border-blue-200 text-blue-700 hover:bg-blue-50 font-semibold cursor-pointer"
                    >
                      Yesterday
                    </button>
                    {(liveSelectedInvoice.originalDate || liveSelectedInvoice.createdAt) && (
                      <button
                        type="button"
                        onClick={() => {
                          const { date: origDate } = splitDateTime12h(liveSelectedInvoice.originalDate || liveSelectedInvoice.createdAt || '');
                          if (origDate) setEditInvoiceDate(origDate);
                        }}
                        className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer"
                      >
                        Reset Original
                      </button>
                    )}
                  </div>

                  <span className="text-[10.5px] text-slate-500 font-mono">
                    Currently Attributed: <strong className="text-slate-800">{liveSelectedInvoice.date}</strong>
                  </span>
                </div>
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div className="border border-slate-200 rounded-xl overflow-hidden shadow-xs">
                <table className="w-full table-fixed border-collapse text-left">
                  <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200 text-[11px]">
                    <tr>
                      <th className="p-2 w-[42%] text-left">Item Description</th>
                      <th className="p-2 w-[20%] text-center">Qty (F2)</th>
                      <th className="p-2 w-[16%] text-right">Unit Price</th>
                      <th className="p-2 w-[15%] text-right">Total</th>
                      <th className="p-2 w-[7%] text-center">✕</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {liveSelectedInvoice.items.map((item, idx) => (
                      <tr
                        key={`${item.productId}-${idx}`}
                        onClick={() => setSelectedItemIndex(idx)}
                        className={`cursor-pointer transition-colors ${
                          selectedItemIndex === idx
                            ? 'bg-blue-50/80 ring-1 ring-inset ring-blue-300'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="p-2 align-top break-words [overflow-wrap:anywhere] min-w-0">
                          <div className="font-bold text-slate-900 leading-snug">{item.productName}</div>
                          {item.imeiNumbers && item.imeiNumbers.length > 0 && (
                            <div className="font-mono text-purple-700 text-[10px] break-all [overflow-wrap:anywhere] mt-0.5">
                              IMEI: {item.imeiNumbers.join(', ')}
                            </div>
                          )}
                          {item.warranty && (
                            <div className="text-[10px] text-slate-400 break-words mt-0.5">
                              Warranty: {item.warranty}
                            </div>
                          )}
                          {item.sourceLocationName && item.stockType !== 'consignment' && (
                            <div className="text-[10px] text-indigo-700 font-medium break-words mt-0.5">
                              Stock Source: {item.sourceLocationName}
                            </div>
                          )}
                        </td>
                        <td className="p-2 text-center font-mono align-top">
                          {canEditInvoice && liveSelectedInvoice.status !== 'refunded' ? (
                            <input
                              ref={(el) => {
                                qtyInputRefs.current[idx] = el;
                              }}
                              type="number"
                              min="1"
                              value={item.quantity}
                              onFocus={() => setSelectedItemIndex(idx)}
                              onChange={(e) => {
                                const val = parseInt(e.target.value, 10);
                                if (!isNaN(val) && val >= 1) {
                                  handleUpdateInvoiceItemQty(idx, val);
                                }
                              }}
                              title="Edit quantity (F2)"
                              className="w-14 py-0.5 text-center font-mono font-bold text-xs bg-white border border-slate-300 rounded focus:border-blue-500 focus:ring-2 focus:ring-blue-400 focus:outline-hidden"
                            />
                          ) : (
                            item.quantity
                          )}
                        </td>
                        <td className="p-2 text-right font-mono align-top text-slate-600">{formatBHD(item.unitPrice)}</td>
                        <td className="p-2 text-right font-mono font-bold text-slate-900 align-top">
                          {formatBHD(item.total)}
                        </td>
                        <td className="p-2 text-center align-top">
                          {canEditInvoice && liveSelectedInvoice.status !== 'refunded' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedItemIndex(idx);
                                handleRemoveInvoiceItem(idx);
                              }}
                              title="Remove item & return quantity to Inventory (F4)"
                              className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {liveSelectedInvoice.items.length === 0 && (
                      <tr>
                        <td colSpan={5} className="p-4 text-center text-amber-800 bg-amber-50/50 font-semibold text-xs">
                          All previous items removed and returned to Inventory. Add replacement item(s) below to update {liveSelectedInvoice.invoiceNumber}.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Add Item to Edited Invoice */}
              {canEditInvoice && liveSelectedInvoice.status !== 'refunded' && (
                <div className="p-3 bg-blue-50/50 border border-blue-200 rounded-xl space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-blue-950 text-[11px] uppercase tracking-wider flex items-center gap-1.5">
                      <Plus className="w-3.5 h-3.5 text-blue-600" />
                      <span>Add Item to Invoice (Deducts from Inventory)</span>
                    </span>
                  </div>

                  {/* Quick Selector Dropdown + Qty + Add Button */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <select
                      value={selectedAddProductId}
                      onChange={(e) => setSelectedAddProductId(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    >
                      <option value="">-- Select Inventory Product to Add --</option>
                      {availableProductsForEdit.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} (Stock: {p.stock} | {formatBHD(p.sellingPrice)})
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-slate-600">Qty:</span>
                      <input
                        type="number"
                        min="1"
                        value={addItemQty}
                        onChange={(e) => setAddItemQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
                        className="w-16 px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-center font-mono font-bold text-xs"
                      />
                      <button
                        type="button"
                        disabled={!selectedAddProductId}
                        onClick={() => {
                          const prod = state.products.find((p) => p.id === selectedAddProductId);
                          if (prod) {
                            handleAddProductToInvoice(prod, addItemQty);
                          }
                        }}
                        className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white font-bold rounded-lg text-xs flex items-center gap-1 cursor-pointer shadow-xs"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Item</span>
                      </button>
                    </div>
                  </div>

                  {/* Quick Search Input + 1-Click Add Suggestions */}
                  <div className="space-y-1.5">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={addItemSearch}
                        onChange={(e) => setAddItemSearch(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && filteredAddProducts.length > 0) {
                            e.preventDefault();
                            handleAddProductToInvoice(filteredAddProducts[0], addItemQty);
                          }
                        }}
                        placeholder="Or search item name / barcode (e.g. Adapter, Cable) and press Enter or click + Add..."
                        className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                      />
                    </div>
                    {addItemSearch.trim().length > 0 && (
                      <div className="max-h-32 overflow-y-auto divide-y divide-slate-100 bg-white border border-slate-200 rounded-lg">
                        {filteredAddProducts.map((p) => (
                          <div
                            key={p.id}
                            className="p-2 flex items-center justify-between hover:bg-blue-50/50 text-xs"
                          >
                            <div>
                              <span className="font-bold text-slate-900">{p.name}</span>
                              <span className="ml-2 text-[10px] font-mono text-slate-500">
                                Stock: {p.stock} pcs • {formatBHD(p.sellingPrice)}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleAddProductToInvoice(p, addItemQty)}
                              className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-md text-[11px] cursor-pointer"
                            >
                              + Add (Qty {addItemQty})
                            </button>
                          </div>
                        ))}
                        {filteredAddProducts.length === 0 && (
                          <div className="p-2 text-center text-slate-400 text-[11px]">
                            No matching inventory items found.
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="p-3 bg-slate-50 rounded-xl space-y-1">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal:</span>
                  <span className="font-mono font-semibold">{formatBHD(liveSelectedInvoice.subtotal)}</span>
                </div>
                {liveSelectedInvoice.discount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Discount:</span>
                    <span className="font-mono">-{formatBHD(liveSelectedInvoice.discount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-slate-500">
                  <span>
                    {(() => {
                      const detailVat = resolveSaleVatPresentation(
                        liveSelectedInvoice,
                        storage.getShopSettings(liveSelectedInvoice.shopId)
                      );
                      return detailVat.isVatApplied
                        ? `VAT (${detailVat.taxRatePercent || normalizeVatRatePercent(liveSelectedInvoice.taxRate) || 10}%):`
                        : 'VAT (0% Exempt):';
                    })()}
                  </span>
                  <span className="font-mono">{formatBHD(liveSelectedInvoice.taxAmount)}</span>
                </div>
                <div className="flex justify-between text-sm font-bold text-slate-900 pt-1 border-t border-slate-200">
                  <span>Grand Total:</span>
                  <span className="font-mono text-blue-700">{formatBHD(liveSelectedInvoice.grandTotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600 text-[11px] pt-0.5">
                  <span>COGS (Cost) / Gross Profit:</span>
                  <span className="font-mono">
                    Cost: <strong>{formatBHD(getSaleCost(liveSelectedInvoice))}</strong> • Profit:{' '}
                    <strong className="text-emerald-700">{formatBHD(getSaleProfit(liveSelectedInvoice))}</strong>
                  </span>
                </div>
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>Paid ({liveSelectedInvoice.paymentMethod.replace('_', ' ')}):</span>
                  <span className="font-mono">{formatBHD(liveSelectedInvoice.paidAmount)}</span>
                </div>
                {liveSelectedInvoice.dueAmount > 0 && (
                  <div className="flex justify-between text-amber-700 font-bold">
                    <span>Balance Due:</span>
                    <span className="font-mono">{formatBHD(liveSelectedInvoice.dueAmount)}</span>
                  </div>
                )}
              </div>

              {(() => {
                const invReplacements = storage.getWarrantyReplacementsForSale(
                  liveSelectedInvoice.id,
                  liveSelectedInvoice.invoiceNumber
                );
                const remarkGroups = buildOriginalInvoiceWarrantyRemarks(
                  liveSelectedInvoice,
                  invReplacements,
                  state.products
                );
                if (remarkGroups.length === 0) return null;
                return (
                  <div className="p-3 bg-violet-50/80 border border-violet-200 rounded-xl space-y-2 text-xs">
                    {remarkGroups.map((g) => (
                      <div key={g.saleItemIndex} className="space-y-1 border-b last:border-b-0 border-violet-200 pb-2 last:pb-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-black text-violet-950 uppercase tracking-wide text-[11px]">
                            WARRANTY REPLACEMENT HISTORY
                          </span>
                          <span className="px-2 py-0.5 rounded bg-violet-100 text-violet-900 font-bold text-[10px] border border-violet-200">
                            Replacement Count: {g.replacementCount} {g.replacementCount === 1 ? 'Time' : 'Times'}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] text-slate-700">
                          <div>Original Sale Date: <strong>{g.originalSaleDateDisplay}</strong></div>
                          <div>Original Invoice: <strong className="font-mono">{g.originalInvoiceNumber}</strong></div>
                          <div>Product: <strong>{g.productName}</strong></div>
                          <div>Warranty: <strong>{g.warrantyDuration}</strong></div>
                          <div className="col-span-2">Original Warranty Expiry: <strong className="text-violet-900">{g.originalWarrantyExpiryDateDisplay}</strong></div>
                        </div>
                        <div className="pt-1 space-y-0.5 text-[11px] text-slate-800">
                          <div className="font-bold text-slate-700 text-[10.5px]">Replacement History:</div>
                          {g.entries.map((entry) => (
                            <div key={entry.replacementDocumentNumber} className="pl-2">
                              • <strong>{entry.ordinalLabel} Replacement:</strong> {entry.replacementDateDisplay}{' '}
                              <span className="font-mono text-[10px] text-violet-800">[{entry.replacementDocumentNumber}]</span>
                              {(entry.oldSerialImei || entry.newSerialImei) && (
                                <span className="font-mono text-[10px] text-slate-500">
                                  {' '}• {entry.oldSerialImei || '-'} → {entry.newSerialImei || '-'}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}

              {/* Permanent Staff Assignment Change History */}
              {liveInvoiceStaffHistory.length > 0 && (
                <div className="p-3 bg-indigo-50/60 border border-indigo-200 rounded-xl space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-black text-indigo-950 uppercase tracking-wide text-[11px] flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Staff Assignment History</span>
                    </span>
                    <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-900 font-bold text-[10px] border border-indigo-200">
                      {liveInvoiceStaffHistory.length} {liveInvoiceStaffHistory.length === 1 ? 'Change' : 'Changes'}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {liveInvoiceStaffHistory.map((log) => (
                      <div
                        key={log.id}
                        className="p-2 bg-white rounded-lg border border-indigo-100 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px]"
                      >
                        <div>
                          <span className="text-slate-500">{log.previousStaffName}</span>
                          <span className="mx-1.5 text-indigo-600 font-bold">→</span>
                          <strong className="text-indigo-900">{log.newStaffName}</strong>
                          {log.reason && (
                            <span className="text-slate-500 italic ml-1.5">({log.reason})</span>
                          )}
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 shrink-0">
                          {log.changedAtDisplay} • by <strong className="text-slate-700">{log.changedByUserName}</strong>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-4 mt-3 border-t border-slate-200">
              {liveSelectedInvoice.status !== 'refunded' ? (
                <button
                  type="button"
                  onClick={() => handleProcessRefund(liveSelectedInvoice)}
                  className="px-3 py-1.5 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold flex items-center gap-1.5 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Process Return / Refund</span>
                </button>
              ) : (
                <span className="text-rose-600 font-bold text-xs">Invoice is already Refunded</span>
              )}

              <div className="flex items-center gap-2">
                {liveSelectedInvoice.dueAmount > 0 && liveSelectedInvoice.status !== 'refunded' && (
                  <button
                    type="button"
                    onClick={() => {
                      const inv = liveSelectedInvoice;
                      setSelectedInvoice(null);
                      handleOpenCollectDue(inv);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                  >
                    <Banknote className="w-3.5 h-3.5" />
                    <span>Collect Due</span>
                  </button>
                )}
                {canDeleteInvoice && (
                  <button
                    type="button"
                    onClick={() => {
                      const inv = liveSelectedInvoice;
                      setSelectedInvoice(null);
                      handleOpenDelete(inv);
                    }}
                    className="px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer border-rose-200 text-rose-600 hover:bg-rose-50"
                    title="Delete / Void Invoice"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete / Void</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onPrintInvoice(liveSelectedInvoice, { autoSendWhatsApp: true });
                    setSelectedInvoice(null);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                  title={
                    liveSelectedInvoice.customerPhone
                      ? `One-click send Invoice on WhatsApp to ${liveSelectedInvoice.customerPhone}`
                      : 'Send Invoice on WhatsApp'
                  }
                >
                  <MessageCircle className="w-3.5 h-3.5 fill-current" />
                  <span>Send on WhatsApp</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onPrintInvoice(liveSelectedInvoice);
                    setSelectedInvoice(null);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Receipt</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Admin Delete / Void Confirmation Modal (Requirement 1 - 9) */}
      {deleteModalOpen && invoiceToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 relative my-4">
            <button
              onClick={() => {
                setDeleteModalOpen(false);
                setInvoiceToDelete(null);
              }}
              className="absolute right-4 top-4 text-slate-400 hover:text-slate-600 p-1 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Modal Header */}
            <div className="flex items-start gap-3.5 mb-4">
              <div className="p-3 bg-rose-100 text-rose-700 rounded-xl border border-rose-200 shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Admin Void / Delete Invoice</h3>
                <p className="text-xs text-slate-500 mt-0.5 font-mono">
                  {invoiceToDelete.invoiceNumber} • {formatDateTime12h(invoiceToDelete.date || invoiceToDelete.createdAt)}
                </p>
              </div>
            </div>

            {deleteError && (
              <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{deleteError}</span>
              </div>
            )}

            {/* Requirement 2: Mandatory Exact Confirmation Prompt */}
            <div className="p-4 bg-amber-50 border-2 border-amber-300 rounded-2xl mb-4 text-center shadow-xs">
              <p className="text-xs font-black text-amber-950 tracking-tight leading-relaxed">
                “This will reverse the Invoice, Payment, Due, Sales, COGS, Profit, Cash/Bank and Stock effects. Continue?”
              </p>
            </div>

            {/* Financial Ledger Reversal Breakdown */}
            <div className="bg-slate-50 rounded-xl p-4 mb-4 border border-slate-200 space-y-2 text-xs">
              <div className="flex justify-between items-center pb-2 border-b border-slate-200 font-semibold">
                <span className="text-slate-600">Customer:</span>
                <span className="text-slate-900 font-bold">{invoiceToDelete.customerName}</span>
              </div>

              <div className="grid grid-cols-2 gap-2 py-1">
                <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                  <span className="text-[11px] text-slate-500 block">Total Sales Effect</span>
                  <span className="font-mono font-bold text-rose-600 text-sm">
                    -{formatBHD(invoiceToDelete.grandTotal)}
                  </span>
                </div>
                {canViewProfitAndCost && (
                  <>
                    <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                      <span className="text-[11px] text-slate-500 block">COGS Reversal</span>
                      <span className="font-mono font-bold text-rose-600 text-sm">
                        -{formatBHD(getSaleCost(invoiceToDelete))}
                      </span>
                    </div>
                    <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                      <span className="text-[11px] text-slate-500 block">Gross Profit Reversal</span>
                      <span className="font-mono font-bold text-rose-600 text-sm">
                        -{formatBHD(getSaleProfit(invoiceToDelete))}
                      </span>
                    </div>
                  </>
                )}
                <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                  <span className="text-[11px] text-slate-500 block">
                    {invoiceToDelete.paymentMethod === 'cash' ? 'Cash Reversal' : 'Bank Reversal'}
                  </span>
                  <span className="font-mono font-bold text-rose-600 text-sm">
                    -{formatBHD(invoiceToDelete.paidAmount)}
                  </span>
                </div>
              </div>

              {invoiceToDelete.dueAmount > 0 && (
                <div className="flex justify-between items-center pt-2 border-t border-slate-200">
                  <span className="text-slate-600 font-semibold">Customer Due Removed:</span>
                  <span className="font-mono font-bold text-amber-700">
                    -{formatBHD(invoiceToDelete.dueAmount)}
                  </span>
                </div>
              )}

              {invoiceToDelete.salesmanName && (
                <div className="flex justify-between items-center pt-2 border-t border-slate-200">
                  <span className="text-slate-600 font-semibold">Salesman Credited:</span>
                  <span className="text-indigo-700 font-bold">
                    {invoiceToDelete.salesmanName} (Stats & Hand Cash reversed)
                  </span>
                </div>
              )}
            </div>

            {/* Inventory Stock Restoration Preview */}
            <div className="mb-5 bg-slate-50 rounded-xl p-3 border border-slate-200 text-xs">
              <span className="font-bold text-slate-700 flex items-center gap-1.5 mb-2">
                <Package className="w-3.5 h-3.5 text-blue-600" />
                <span>
                  {invoiceToDelete.status === 'refunded'
                    ? 'Stock Status (Already Restocked on Refund)'
                    : 'Inventory Quantities to Restore to Stock:'}
                </span>
              </span>
              {invoiceToDelete.status === 'refunded' ? (
                <p className="text-[11px] text-slate-500">
                  This invoice was already marked refunded previously. Stock was already replenished; only the financial record is being permanently purged.
                </p>
              ) : (
                <ul className="divide-y divide-slate-200/80">
                  {invoiceToDelete.items.map((it, idx) => (
                    <li key={idx} className="py-1.5 flex justify-between items-center text-[11px]">
                      <span className="text-slate-800 font-medium truncate max-w-[280px]">
                        {it.productName}
                      </span>
                      <span className="font-mono font-bold text-emerald-700">
                        +{it.quantity} pcs restored
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setDeleteModalOpen(false);
                  setInvoiceToDelete(null);
                }}
                disabled={isDeleting}
                className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-xl transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting || !canDeleteInvoice}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-xs transition cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
              >
                <Trash2 className="w-4 h-4" />
                <span>{isDeleting ? 'Reversing...' : 'Confirm & Reverse Invoice'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1. Full Invoice Refund Confirmation Modal */}
      {refundModalOpen && invoiceToRefund && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 relative my-4">
            <button
              onClick={() => {
                setRefundModalOpen(false);
                setInvoiceToRefund(null);
              }}
              className="absolute right-4 top-4 text-slate-400 hover:text-slate-600 p-1 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Header */}
            <div className="flex items-start gap-3.5 mb-4">
              <div className="p-3 bg-rose-100 text-rose-700 rounded-xl border border-rose-200 shrink-0">
                <DollarSign className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Process Invoice Refund</h3>
                <p className="text-xs text-slate-500 mt-0.5 font-mono">
                  {invoiceToRefund.invoiceNumber} • {formatDateTime12h(invoiceToRefund.date || invoiceToRefund.createdAt)}
                </p>
              </div>
            </div>

            {refundError && (
              <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{refundError}</span>
              </div>
            )}

            {invoiceToRefund.status === 'refunded' ? (
              <div className="mb-4 p-3.5 bg-amber-50 border border-amber-300 rounded-xl text-xs text-amber-900 font-medium">
                <strong>Notice:</strong> This invoice is already marked as refunded. Duplicate refunds are prevented to maintain financial integrity.
              </div>
            ) : (
              <>
                {/* Financial Summary */}
                <div className="grid grid-cols-2 gap-3 mb-4">
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">Total Sale Amount</span>
                    <span className="text-lg font-mono font-bold text-slate-900">{formatBHD(invoiceToRefund.grandTotal)}</span>
                  </div>
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl">
                    <span className="text-[10px] uppercase font-bold text-rose-700 block">Cash/Bank to Return</span>
                    <span className="text-lg font-mono font-bold text-rose-700">{formatBHD(invoiceToRefund.paidAmount)}</span>
                    {invoiceToRefund.dueAmount > 0 && (
                      <span className="text-[10px] text-amber-700 block mt-0.5 font-semibold">
                        Due cancelled: {formatBHD(invoiceToRefund.dueAmount)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Stock Restoring Details */}
                <div className="mb-4 p-3 bg-blue-50/60 border border-blue-200 rounded-xl text-xs">
                  <div className="font-bold text-blue-900 mb-1 flex items-center gap-1.5">
                    <Package className="w-3.5 h-3.5 text-blue-700" />
                    <span>Inventory Restock Preview (+{(invoiceToRefund.items || []).reduce((s, it) => s + (it.quantity || 1), 0)} pcs)</span>
                  </div>
                  <div className="max-h-28 overflow-y-auto divide-y divide-blue-100 mt-1">
                    {(invoiceToRefund.items || []).map((it, idx) => (
                      <div key={idx} className="py-1 flex items-center justify-between text-[11px] text-slate-700">
                        <span className="font-medium truncate max-w-[240px]">{it.productName}</span>
                        <span className="font-mono font-bold text-blue-800">+{it.quantity} pcs to stock</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Customer Details */}
                <div className="mb-4 text-xs text-slate-600 space-y-1">
                  <div><strong>Customer:</strong> {invoiceToRefund.customerName} {invoiceToRefund.customerPhone ? `(${invoiceToRefund.customerPhone})` : ''}</div>
                  <div><strong>Original Payment:</strong> <span className="uppercase font-mono">{invoiceToRefund.paymentMethod?.replace('_', ' ')}</span></div>
                </div>

                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl mb-4 text-xs text-amber-900">
                  <p className="font-medium">
                    Confirming this refund will return all items to stock, adjust customer dues, generate a refund payment record, and mark this invoice as refunded.
                  </p>
                </div>
              </>
            )}

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setRefundModalOpen(false);
                  setInvoiceToRefund(null);
                }}
                disabled={isProcessingRefund}
                className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-xl transition cursor-pointer"
              >
                Cancel
              </button>
              {invoiceToRefund.status !== 'refunded' && (
                <button
                  type="button"
                  onClick={handleConfirmRefund}
                  disabled={isProcessingRefund || !canEditInvoice}
                  className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-xs transition cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                >
                  <DollarSign className="w-4 h-4" />
                  <span>{isProcessingRefund ? 'Processing...' : 'Confirm & Process Refund'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. Return Items Modal */}
      {returnModalOpen && invoiceToReturn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 relative my-4">
            <button
              onClick={() => {
                setReturnModalOpen(false);
                setInvoiceToReturn(null);
              }}
              className="absolute right-4 top-4 text-slate-400 hover:text-slate-600 p-1 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Header */}
            <div className="flex items-start gap-3.5 mb-4">
              <div className="p-3 bg-indigo-100 text-indigo-700 rounded-xl border border-indigo-200 shrink-0">
                <RotateCcw className="w-6 h-6" />
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-slate-900">Return Items to Inventory</h3>
                  <button
                    type="button"
                    onClick={handleReturnAllItems}
                    className="text-xs font-bold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1 rounded-lg border border-indigo-200 transition-colors cursor-pointer"
                  >
                    Return All Items
                  </button>
                </div>
                <p className="text-xs text-slate-500 mt-0.5 font-mono">
                  {invoiceToReturn.invoiceNumber} • {invoiceToReturn.customerName}
                </p>
              </div>
            </div>

            {returnError && (
              <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{returnError}</span>
              </div>
            )}

            {/* Items Table */}
            <div className="border border-slate-200 rounded-xl overflow-hidden mb-4">
              <div className="bg-slate-50 px-3 py-2 text-[11px] font-bold text-slate-500 uppercase tracking-wider grid grid-cols-12 gap-2 border-b border-slate-200">
                <span className="col-span-6">Product / Item</span>
                <span className="col-span-2 text-right">Price</span>
                <span className="col-span-4 text-center">Return Qty</span>
              </div>
              <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                {(invoiceToReturn.items || []).map((item, idx) => {
                  const currentReturnQty = returnQuantities[idx] || 0;
                  const maxQty = item.quantity || 1;
                  return (
                    <div key={idx} className="p-3 grid grid-cols-12 gap-2 items-center text-xs">
                      <div className="col-span-6 pr-2">
                        <div className="font-bold text-slate-800 truncate">{item.productName}</div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          Invoiced: {item.quantity} pcs
                          {item.sourceLocationName && item.stockType !== 'consignment' && ` • Stock: ${item.sourceLocationName}`}
                          {item.imeiNumbers && item.imeiNumbers.length > 0 && ` • IMEI: ${item.imeiNumbers[0]}`}
                        </div>
                      </div>
                      <div className="col-span-2 text-right font-mono text-slate-700 font-medium">
                        {formatBHD(item.unitPrice || 0)}
                      </div>
                      <div className="col-span-4 flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setReturnQuantities((prev) => ({
                              ...prev,
                              [idx]: Math.max(0, (prev[idx] || 0) - 1),
                            }));
                          }}
                          className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold flex items-center justify-center cursor-pointer"
                        >
                          -
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={maxQty}
                          value={currentReturnQty}
                          onChange={(e) => {
                            const val = Math.min(maxQty, Math.max(0, parseInt(e.target.value, 10) || 0));
                            setReturnQuantities((prev) => ({ ...prev, [idx]: val }));
                          }}
                          className="w-12 text-center font-mono font-bold border border-slate-300 rounded-lg py-1 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setReturnQuantities((prev) => ({
                              ...prev,
                              [idx]: Math.min(maxQty, (prev[idx] || 0) + 1),
                            }));
                          }}
                          className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold flex items-center justify-center cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Return Calculation Summary */}
            {(() => {
              const totalReturnQty = Object.values(returnQuantities).reduce<number>((sum, q) => sum + (Number(q) || 0), 0);
              const totalReturnedValue = (invoiceToReturn.items || []).reduce((sum, it, idx) => {
                const q = returnQuantities[idx] || 0;
                return sum + q * (it.unitPrice || 0);
              }, 0);

              return (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl mb-4 flex items-center justify-between text-xs">
                  <div>
                    <span className="text-slate-500 block">Total Items to Return</span>
                    <span className="font-bold text-slate-900 text-sm font-mono">{totalReturnQty} pcs</span>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-500 block">Return Value</span>
                    <span className="font-bold text-indigo-700 text-sm font-mono">{formatBHD(totalReturnedValue)}</span>
                  </div>
                </div>
              );
            })()}

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setReturnModalOpen(false);
                  setInvoiceToReturn(null);
                }}
                disabled={isProcessingReturn}
                className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-xl transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReturn}
                disabled={isProcessingReturn || !canEditInvoice}
                className="px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-xs transition cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{isProcessingReturn ? 'Processing...' : 'Confirm Return'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Collect Due Modal for Unpaid Invoices (Requirement 11, 12, 13) */}
      {dueCollectCustomer && (
        <CollectDueModal
          customer={dueCollectCustomer}
          initialInvoiceNumber={dueCollectInvoiceNumber}
          onClose={() => {
            setDueCollectCustomer(null);
            setDueCollectInvoiceNumber(undefined);
          }}
        />
      )}

      {/* Detailed A4 PDF Report Modal (Requirements 1 - 11) */}
      {detailedPdfModalOpen && (
        <DetailedInvoiceReportModal
          isOpen={detailedPdfModalOpen}
          onClose={() => setDetailedPdfModalOpen(false)}
          periodLabel={periodLabel}
          dateFilter={dateFilter}
          customStartDate={customStartDate}
          customEndDate={customEndDate}
          sales={periodSales}
          creditNotes={periodCreditNotes}
        />
      )}

      {/* Invoice List Download Section Quick Sent Phone Modal (prompts fresh on every click) */}
      {listQuickSendModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/65 backdrop-blur-xs">
          <form
            onSubmit={handleConfirmListQuickSend}
            className="bg-white rounded-2xl p-5 max-w-md w-full shadow-2xl border border-slate-200 space-y-4 animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center">
                  <MessageCircle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900">Quick Sent Invoice List Report</h3>
                  <p className="text-[11px] text-slate-500">
                    Period: <strong className="text-slate-700">{periodLabel}</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setListQuickSendModalOpen(false);
                  setListQuickSendPhone('');
                  setListQuickSendError('');
                }}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1 font-mono">
              <div className="flex justify-between">
                <span className="text-slate-500 font-sans">Invoices Included:</span>
                <strong className="text-slate-900">{filteredSales.length}</strong>
              </div>
              {filteredTableTotals.creditTotal > 0 && (
                <>
                  <div className="flex justify-between">
                    <span className="text-slate-500 font-sans">Gross Invoices Total:</span>
                    <strong className="text-slate-800">{formatBHD(filteredTableTotals.grossTotal)}</strong>
                  </div>
                  <div className="flex justify-between text-rose-700">
                    <span className="font-sans">
                      Credit Notes ({filteredCreditNotes.length}):
                    </span>
                    <strong>-{formatBHD(filteredTableTotals.creditTotal)}</strong>
                  </div>
                </>
              )}
              <div className="flex justify-between pt-1 border-t border-slate-200 text-emerald-800">
                <span className="font-sans font-bold">Net Invoice Total:</span>
                <strong>{formatBHD(filteredTableTotals.netTotal)}</strong>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Enter Recipient WhatsApp Number *
              </label>
              <input
                type="tel"
                value={listQuickSendPhone}
                onChange={(e) => {
                  setListQuickSendPhone(e.target.value);
                  if (listQuickSendError) setListQuickSendError('');
                }}
                placeholder="e.g. +973 3456 7890 or 34567890"
                autoFocus
                required
                className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-mono focus:ring-2 focus:ring-teal-500 focus:border-teal-500 focus:outline-none"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Asks for a phone number every click; saved customer invoice numbers stay unchanged.
              </p>
            </div>

            {listQuickSendError && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-center gap-2 font-medium">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{listQuickSendError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setListQuickSendModalOpen(false);
                  setListQuickSendPhone('');
                  setListQuickSendError('');
                }}
                disabled={isListQuickSending}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isListQuickSending}
                className="px-4 py-2 bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-bold rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer"
              >
                {isListQuickSending ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Sending...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>Send Report Now</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Send Email (PDF Attachment) Modal opened from 3-Dot Action Menu */}
      {emailInvoice && (() => {
        const emailShopId = emailInvoice.shopId || state.activeShopId || 'branch_1';
        const emailSettings = storage.getShopSettings(emailShopId);
        const linkedCustomer =
          state.customers.find(
            (c) =>
              (emailInvoice.customerId && c.id === emailInvoice.customerId) ||
              (emailInvoice.customerPhone && c.phone === emailInvoice.customerPhone)
          ) || null;
        const splitDt = splitDateTime12h(emailInvoice.date || emailInvoice.createdAt || '');
        const payLabel = (emailInvoice.paymentMethod || 'cash').replace(/_/g, ' ').toUpperCase();
        const emailShopName = emailSettings.shopName || emailSettings.storeName || 'QUICK BILL';
        const isVat = resolveSaleVatPresentation(emailInvoice, emailSettings).isVatApplied;
        return (
          <SendEmailModal
            isOpen={Boolean(emailInvoice)}
            onClose={() => setEmailInvoice(null)}
            shopId={emailShopId}
            shopName={emailShopName}
            shopEmail={emailSettings.email || ''}
            defaultToEmail={linkedCustomer?.email || ''}
            recipientLabel="Customer"
            subject={`${isVat ? 'Tax Invoice' : 'Sales Invoice'} ${emailInvoice.invoiceNumber} — ${emailShopName}`}
            bodyText={`Dear ${emailInvoice.customerName},\n\nPlease find attached your Invoice (${emailInvoice.invoiceNumber}).\n\nThank you for your business!\nRegards,\n${emailShopName}`}
            pdfFilename={`Invoice_${emailInvoice.invoiceNumber}_A4.pdf`.replace(/[\s/\\:]+/g, '_')}
            generatePdf={() =>
              generateInvoicePdfBlob({
                sale: emailInvoice,
                settings: emailSettings,
                customerInfo: linkedCustomer,
                customers: state.customers,
                sales: state.sales,
                salesmen: state.salesmen,
                format: 'a4',
                thermalRollWidth: emailSettings.thermalWidth === '58mm' ? '58mm' : '80mm',
                invoiceDateTime: {
                  date: splitDt.date || '',
                  time: splitDt.time || '',
                  full: formatDateTime12h(emailInvoice.date || emailInvoice.createdAt),
                },
                paymentInfo: { label: payLabel, short: payLabel, arabic: '' },
              })
            }
            onSentSuccess={(toEmail) => {
              setActionSuccessNotice(`Invoice PDF sent silently to ${toEmail}!`);
              setTimeout(() => setActionSuccessNotice(''), 5000);
            }}
          />
        );
      })()}
    </div>
  );
};
