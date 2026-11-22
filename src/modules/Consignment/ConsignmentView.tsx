import React, { useState, useMemo, useEffect } from 'react';
import {
  Handshake,
  Plus,
  Search,
  Building2,
  Package,
  Calendar,
  CheckCircle2,
  AlertCircle,
  DollarSign,
  TrendingUp,
  ArrowRight,
  Trash2,
  Edit3,
  FileText,
  Printer,
  Filter,
  RefreshCw,
  Layers,
  Check,
  X,
  History,
  UserPlus,
  ShieldCheck,
  Download,
  PackagePlus,
  Barcode,
  Sparkles,
  Hash,
} from 'lucide-react';
import { useStorage } from '../../hooks/useStorage';
import { formatBHD } from '../../services/storage';
import {
  generateConsignmentPdfBlob,
  buildConsignmentReportFileName,
  triggerBlobDownload,
} from '../../utils/invoicePdfGenerator';
import {
  ConsignmentStockItem,
  ConsignmentSettlement,
  ConsignmentVatModeType,
  Product,
} from '../../types';
import {
  computeConsignmentPurchaseVat,
  computeConsignmentSellingVat,
} from '../../utils/consignmentVat';
import {
  BarcodePrintModal,
  BarcodePrintItem,
} from '../Purchases/components/BarcodePrintModal';
import { ConfirmDeleteModal } from '../../components/common/ConfirmDeleteModal';

interface DeliveryRowDraft {
  rowId: string;
  mode: 'existing' | 'new';
  productId: string;
  itemSearch: string;
  newItemName: string;
  newItemSku: string;
  newItemBarcode: string;
  newItemCategory: Product['category'];
  newItemBrand: string;
  newItemModel: string;
  warranty: string;
  quantity: string;
  supplierCost: string;
  purchaseVatMode: ConsignmentVatModeType;
  purchaseVatRate: string;
  sellingPrice: string;
  sellingVatMode: ConsignmentVatModeType;
  sellingVatRate: string;
  notes: string;
}

export const ConsignmentView: React.FC = () => {
  const { state, storage } = useStorage();

  const canViewCostAndProfit = storage.hasSpecialPermission('viewProfitAndCost');
  const allowedConsignmentTabs = useMemo(() => {
    const allTabs: Array<'tracking' | 'receive' | 'statement' | 'settlements' | 'logs'> = [
      'tracking',
      'receive',
      'statement',
      'settlements',
      'logs',
    ];
    const filtered = allTabs.filter((t) => storage.isTabAllowed('consignment', t));
    return filtered.length > 0 ? filtered : (['tracking'] as Array<'tracking' | 'receive' | 'statement' | 'settlements' | 'logs'>);
  }, [storage, state.users, state.custom_roles]);

  // Active sub-tab in Consignment Module
  const [activeTab, setActiveTab] = useState<
    'tracking' | 'receive' | 'statement' | 'settlements' | 'logs'
  >(allowedConsignmentTabs[0] || 'tracking');

  useEffect(() => {
    if (!allowedConsignmentTabs.includes(activeTab)) {
      setActiveTab(allowedConsignmentTabs[0]);
    }
  }, [allowedConsignmentTabs, activeTab]);

  // Notification banner
  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const showBanner = (type: 'success' | 'error', message: string) => {
    setBanner({ type, message });
    setTimeout(() => {
      setBanner((prev) => (prev?.message === message ? null : prev));
    }, 6000);
  };

  // ==========================================
  // FILTERS (Supplier, Item, Date, Month, Custom Date Range)
  // ==========================================
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>('all');
  const [selectedProductId, setSelectedProductId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [dateFilterMode, setDateFilterMode] = useState<
    'all' | 'date' | 'month' | 'custom'
  >('all');
  const [specificDate, setSpecificDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  );
  const [selectedMonth, setSelectedMonth] = useState<string>(
    new Date().toISOString().slice(0, 7)
  );
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');

  // ==========================================
  // RECEIVE / REPLENISH CONSIGNMENT STOCK FORM
  // ==========================================
  const [formSupplierId, setFormSupplierId] = useState<string>('');
  const [formDate, setFormDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  );
  const [formNotes, setFormNotes] = useState<string>('');
  const [globalInventorySearch, setGlobalInventorySearch] = useState<string>('');
  const shopVatEnabled =
    state.settings?.vatEnabled !== false && state.settings?.enableVat !== false;
  const shopDefaultVatRate = Number(state.settings?.taxRate ?? 10) || 10;

  const [formRows, setFormRows] = useState<DeliveryRowDraft[]>([
    {
      rowId: `row_${Date.now()}_0`,
      mode: 'existing',
      productId: '',
      itemSearch: '',
      newItemName: '',
      newItemSku: '',
      newItemBarcode: '',
      newItemCategory: 'accessories',
      newItemBrand: '',
      newItemModel: '',
      warranty: '',
      quantity: '',
      supplierCost: '',
      purchaseVatMode: 'exempt',
      purchaseVatRate: String(shopDefaultVatRate),
      sellingPrice: '',
      sellingVatMode: shopVatEnabled ? 'exclusive' : 'exempt',
      sellingVatRate: shopVatEnabled ? String(shopDefaultVatRate) : '0',
      notes: '',
    },
  ]);

  // Dedicated "New Consignment Item" Modal (Full Item Details + Warranty + Barcode Support)
  const [showNewConsignmentItemModal, setShowNewConsignmentItemModal] = useState(false);
  const [targetRowIdForNewItem, setTargetRowIdForNewItem] = useState<string | null>(null);
  const [modalItemName, setModalItemName] = useState('');
  const [modalItemSku, setModalItemSku] = useState('');
  const [modalItemBarcode, setModalItemBarcode] = useState('');
  const [modalItemCategory, setModalItemCategory] = useState<Product['category']>('accessories');
  const [modalItemBrand, setModalItemBrand] = useState('');
  const [modalItemModel, setModalItemModel] = useState('');
  const [modalItemWarranty, setModalItemWarranty] = useState('');
  const [modalItemUnit, setModalItemUnit] = useState('pcs');
  const [modalItemMinStock, setModalItemMinStock] = useState('0');
  const [modalItemSupplierCost, setModalItemSupplierCost] = useState('');
  const [modalItemPurchaseVatMode, setModalItemPurchaseVatMode] =
    useState<ConsignmentVatModeType>('exempt');
  const [modalItemPurchaseVatRate, setModalItemPurchaseVatRate] = useState(
    String(shopDefaultVatRate)
  );
  const [modalItemSellingPrice, setModalItemSellingPrice] = useState('');
  const [modalItemSellingVatMode, setModalItemSellingVatMode] =
    useState<ConsignmentVatModeType>(shopVatEnabled ? 'exclusive' : 'exempt');
  const [modalItemSellingVatRate, setModalItemSellingVatRate] = useState(
    shopVatEnabled ? String(shopDefaultVatRate) : '0'
  );
  const [modalItemInitialQty, setModalItemInitialQty] = useState('');
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  // Barcode Label Generator / Print Modal State (uses exact same New Purchase Barcode layout)
  const [barcodeModalOpen, setBarcodeModalOpen] = useState(false);
  const [barcodeModalItems, setBarcodeModalItems] = useState<BarcodePrintItem[]>([]);
  const [barcodeModalSupplierName, setBarcodeModalSupplierName] = useState<string | undefined>(undefined);

  // Quick Add Supplier Modal
  const [showNewSupplierModal, setShowNewSupplierModal] = useState(false);
  const [newSupplierName, setNewSupplierName] = useState('');
  const [newSupplierContact, setNewSupplierContact] = useState('');
  const [newSupplierPhone, setNewSupplierPhone] = useState('');

  // Edit Consignment Stock Item Modal
  const [editingItem, setEditingItem] = useState<ConsignmentStockItem | null>(
    null
  );
  const [editReceivedQty, setEditReceivedQty] = useState<string>('');
  const [editSupplierCost, setEditSupplierCost] = useState<string>('');
  const [editPurchaseVatMode, setEditPurchaseVatMode] =
    useState<ConsignmentVatModeType>('exempt');
  const [editPurchaseVatRate, setEditPurchaseVatRate] = useState<string>(
    String(shopDefaultVatRate)
  );
  const [editSellingPrice, setEditSellingPrice] = useState<string>('');
  const [editSellingVatMode, setEditSellingVatMode] =
    useState<ConsignmentVatModeType>(shopVatEnabled ? 'exclusive' : 'exempt');
  const [editSellingVatRate, setEditSellingVatRate] = useState<string>(
    shopVatEnabled ? String(shopDefaultVatRate) : '0'
  );
  const [editReceivedDate, setEditReceivedDate] = useState<string>('');
  const [editWarranty, setEditWarranty] = useState<string>('');
  const [editSku, setEditSku] = useState<string>('');
  const [editBarcode, setEditBarcode] = useState<string>('');
  const [editNotes, setEditNotes] = useState<string>('');
  const [editModalError, setEditModalError] = useState<string | null>(null);
  const [consignmentItemToDelete, setConsignmentItemToDelete] =
    useState<ConsignmentStockItem | null>(null);
  const [isDeletingConsignment, setIsDeletingConsignment] = useState(false);
  const deletingConsignmentRef = React.useRef(false);

  // Settlement Modal
  const [settlementModalOpen, setSettlementModalOpen] = useState(false);
  const [settleSupplierId, setSettleSupplierId] = useState<string>('');
  const [settleStockIdFilter, setSettleStockIdFilter] = useState<string>('all');
  const [settleAmount, setSettleAmount] = useState<string>('');
  const [settleMethod, setSettleMethod] = useState<
    'cash' | 'benefit_pay' | 'bank_transfer' | 'card'
  >('cash');
  const [settleDate, setSettleDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  );
  const [settlePeriodMonth, setSettlePeriodMonth] = useState<string>(
    new Date().toISOString().slice(0, 7)
  );
  const [settleRefNo, setSettleRefNo] = useState<string>('');
  const [settleNotes, setSettleNotes] = useState<string>('');

  const suppliers = state.suppliers || [];
  const products = state.products || [];
  const consignmentStocks = state.consignment_stocks || [];
  const consignmentBatches = state.consignment_batches || [];
  const consignmentSales = state.consignment_sales || [];
  const consignmentSettlements = state.consignment_settlements || [];
  const consignmentLogs = state.consignment_logs || [];

  // Map product ID -> Shop-Owned quantity for clear side-by-side comparison
  const shopOwnedStockMap = useMemo(() => {
    const map = new Map<string, number>();
    products.forEach((p) => {
      map.set(p.id, Number(p.stock) || 0);
    });
    return map;
  }, [products]);

  // Date matcher helper
  const matchesDateFilter = (dateStr: string, periodMonth?: string) => {
    if (dateFilterMode === 'all') return true;
    const cleanDate = (dateStr || '').split('T')[0].split(' ')[0];
    if (dateFilterMode === 'date') {
      return !specificDate || cleanDate === specificDate;
    }
    if (dateFilterMode === 'month') {
      if (!selectedMonth) return true;
      const m = periodMonth || cleanDate.slice(0, 7);
      return m === selectedMonth;
    }
    if (dateFilterMode === 'custom') {
      if (customStartDate && cleanDate < customStartDate) return false;
      if (customEndDate && cleanDate > customEndDate) return false;
      return true;
    }
    return true;
  };

  // Filtered Consignment Stock Items
  // Note: When a date/month/range filter is active, include consignment items delivered in that period
  // OR items that had consignment sales/settlements during that period so monthly statements remain accurate.
  const filteredConsignmentStocks = useMemo(() => {
    const stockIdsWithPeriodActivity =
      dateFilterMode === 'all'
        ? null
        : new Set<string>([
            ...consignmentSales
              .filter((sale) => matchesDateFilter(sale.date, sale.periodMonth))
              .map((sale) => sale.consignmentStockId),
            ...consignmentSettlements
              .filter((st) => matchesDateFilter(st.date, st.periodMonth))
              .flatMap((st) => (st.items || []).map((it) => it.consignmentStockId)),
          ]);

    return consignmentStocks.filter((cs) => {
      if (selectedSupplierId !== 'all' && cs.supplierId !== selectedSupplierId)
        return false;
      if (selectedProductId !== 'all' && cs.productId !== selectedProductId)
        return false;
      if (
        dateFilterMode !== 'all' &&
        !matchesDateFilter(cs.receivedDate, cs.periodMonth) &&
        !stockIdsWithPeriodActivity?.has(cs.id)
      ) {
        return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchName = cs.productName.toLowerCase().includes(q);
        const matchSku = (cs.sku || '').toLowerCase().includes(q);
        const matchSupplier = cs.supplierName.toLowerCase().includes(q);
        const matchBarcode = (cs.barcode || '').toLowerCase().includes(q);
        if (!matchName && !matchSku && !matchSupplier && !matchBarcode)
          return false;
      }
      return true;
    });
  }, [
    consignmentStocks,
    consignmentSales,
    consignmentSettlements,
    selectedSupplierId,
    selectedProductId,
    dateFilterMode,
    specificDate,
    selectedMonth,
    customStartDate,
    customEndDate,
    searchQuery,
  ]);

  // Filtered Consignment Sale Links (for period-accurate sales/profit filtering)
  const filteredConsignmentSales = useMemo(() => {
    return consignmentSales.filter((sale) => {
      if (
        selectedSupplierId !== 'all' &&
        sale.supplierId !== selectedSupplierId
      )
        return false;
      if (selectedProductId !== 'all' && sale.productId !== selectedProductId)
        return false;
      if (!matchesDateFilter(sale.date, sale.periodMonth)) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchName = sale.productName.toLowerCase().includes(q);
        const matchInv = sale.invoiceNumber.toLowerCase().includes(q);
        const matchSup = sale.supplierName.toLowerCase().includes(q);
        if (!matchName && !matchInv && !matchSup) return false;
      }
      return true;
    });
  }, [
    consignmentSales,
    selectedSupplierId,
    selectedProductId,
    dateFilterMode,
    specificDate,
    selectedMonth,
    customStartDate,
    customEndDate,
    searchQuery,
  ]);

  // Filtered Settlements
  const filteredSettlements = useMemo(() => {
    return consignmentSettlements.filter((st) => {
      if (selectedSupplierId !== 'all' && st.supplierId !== selectedSupplierId)
        return false;
      if (
        selectedProductId !== 'all' &&
        !st.items.some((i) => i.productId === selectedProductId)
      )
        return false;
      if (!matchesDateFilter(st.date, st.periodMonth)) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchNo = st.settlementNumber.toLowerCase().includes(q);
        const matchSup = st.supplierName.toLowerCase().includes(q);
        if (!matchNo && !matchSup) return false;
      }
      return true;
    });
  }, [
    consignmentSettlements,
    selectedSupplierId,
    selectedProductId,
    dateFilterMode,
    specificDate,
    selectedMonth,
    customStartDate,
    customEndDate,
    searchQuery,
  ]);

  // Filtered Consignment Movement Logs
  const filteredConsignmentLogs = useMemo(() => {
    return consignmentLogs.filter((log) => {
      if (selectedSupplierId !== 'all' && log.supplierId !== selectedSupplierId)
        return false;
      if (selectedProductId !== 'all' && log.productId !== selectedProductId)
        return false;
      if (!matchesDateFilter(log.date, log.periodMonth)) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchName = (log.productName || '').toLowerCase().includes(q);
        const matchSup = (log.supplierName || '').toLowerCase().includes(q);
        const matchSku = (log.sku || '').toLowerCase().includes(q);
        const matchRef = (log.referenceNo || '').toLowerCase().includes(q);
        const matchNotes = (log.notes || '').toLowerCase().includes(q);
        if (!matchName && !matchSup && !matchSku && !matchRef && !matchNotes)
          return false;
      }
      return true;
    });
  }, [
    consignmentLogs,
    selectedSupplierId,
    selectedProductId,
    dateFilterMode,
    specificDate,
    selectedMonth,
    customStartDate,
    customEndDate,
    searchQuery,
  ]);

  // Aggregate KPI Metrics for currently filtered Consignment Stock
  const summaryTotals = useMemo(() => {
    const totalItemsCount = filteredConsignmentStocks.length;
    const totalReceivedQty = filteredConsignmentStocks.reduce(
      (s, c) => s + c.receivedQuantity,
      0
    );
    const totalRemainingQty = filteredConsignmentStocks.reduce(
      (s, c) => s + c.remainingQuantity,
      0
    );
    const isPeriodFiltered = dateFilterMode !== 'all';
    const totalSoldQty = isPeriodFiltered
      ? filteredConsignmentSales.reduce((s, c) => s + c.quantity, 0)
      : filteredConsignmentStocks.reduce((s, c) => s + c.soldQuantity, 0);
    const totalSoldCost = Number(
      (isPeriodFiltered
        ? filteredConsignmentSales.reduce((s, c) => s + c.soldCostTotal, 0)
        : filteredConsignmentStocks.reduce((s, c) => s + c.soldCostTotal, 0)
      ).toFixed(3)
    );
    const totalSales = Number(
      (isPeriodFiltered
        ? filteredConsignmentSales.reduce((s, c) => s + c.salesTotal, 0)
        : filteredConsignmentStocks.reduce((s, c) => s + c.salesTotal, 0)
      ).toFixed(3)
    );
    const totalProfit = Number(
      (isPeriodFiltered
        ? filteredConsignmentSales.reduce((s, c) => s + c.consignmentProfit, 0)
        : filteredConsignmentStocks.reduce((s, c) => s + c.consignmentProfit, 0)
      ).toFixed(3)
    );
    const totalPayable = Number(
      filteredConsignmentStocks
        .reduce((s, c) => s + c.supplierPayable, 0)
        .toFixed(3)
    );
    const totalSettledAmount = Number(
      (isPeriodFiltered
        ? filteredSettlements.reduce((s, st) => s + (st.paidAmount || 0), 0)
        : filteredConsignmentStocks.reduce((s, c) => s + c.settledAmountTotal, 0)
      ).toFixed(3)
    );
    const totalPurchaseVat = Number(
      filteredConsignmentStocks
        .reduce((s, c) => s + (Number(c.totalPurchaseVat) || 0), 0)
        .toFixed(3)
    );
    const totalPurchaseExclVat = Number(
      filteredConsignmentStocks
        .reduce(
          (s, c) =>
            s +
            (typeof c.totalPurchaseExclVat === 'number'
              ? c.totalPurchaseExclVat
              : (Number(c.supplierCost) || 0) * (Number(c.receivedQuantity) || 0)),
          0
        )
        .toFixed(3)
    );
    const totalSalesVat = Number(
      (isPeriodFiltered
        ? filteredConsignmentSales.reduce((s, c) => s + (Number(c.salesVatTotal) || 0), 0)
        : filteredConsignmentStocks.reduce((s, c) => s + (Number(c.salesVatTotal) || 0), 0)
      ).toFixed(3)
    );
    return {
      totalItemsCount,
      totalReceivedQty,
      totalSoldQty,
      totalRemainingQty,
      totalSoldCost,
      totalSales,
      totalProfit,
      totalPayable,
      totalSettledAmount,
      totalPurchaseVat,
      totalPurchaseExclVat,
      totalSalesVat,
    };
  }, [
    filteredConsignmentStocks,
    filteredConsignmentSales,
    filteredSettlements,
    dateFilterMode,
  ]);

  // Supplier Statements Summary (grouped by Supplier)
  const supplierStatements = useMemo(() => {
    const isPeriodFiltered = dateFilterMode !== 'all';
    const map = new Map<
      string,
      {
        supplierId: string;
        supplierName: string;
        itemsCount: number;
        receivedQty: number;
        soldQty: number;
        remainingQty: number;
        soldCostTotal: number;
        salesTotal: number;
        consignmentProfit: number;
        settledAmountTotal: number;
        payableAmount: number;
        stocks: ConsignmentStockItem[];
        settlements: ConsignmentSettlement[];
      }
    >();

    filteredConsignmentStocks.forEach((cs) => {
      const existing = map.get(cs.supplierId) || {
        supplierId: cs.supplierId,
        supplierName: cs.supplierName,
        itemsCount: 0,
        receivedQty: 0,
        soldQty: 0,
        remainingQty: 0,
        soldCostTotal: 0,
        salesTotal: 0,
        consignmentProfit: 0,
        settledAmountTotal: 0,
        payableAmount: 0,
        stocks: [],
        settlements: [],
      };
      existing.itemsCount += 1;
      existing.receivedQty += cs.receivedQuantity;
      existing.remainingQty += cs.remainingQuantity;
      existing.payableAmount = Number(
        (existing.payableAmount + cs.supplierPayable).toFixed(3)
      );
      if (!isPeriodFiltered) {
        existing.soldQty += cs.soldQuantity;
        existing.soldCostTotal = Number(
          (existing.soldCostTotal + cs.soldCostTotal).toFixed(3)
        );
        existing.salesTotal = Number(
          (existing.salesTotal + cs.salesTotal).toFixed(3)
        );
        existing.consignmentProfit = Number(
          (existing.consignmentProfit + cs.consignmentProfit).toFixed(3)
        );
        existing.settledAmountTotal = Number(
          (existing.settledAmountTotal + cs.settledAmountTotal).toFixed(3)
        );
      }
      existing.stocks.push(cs);
      map.set(cs.supplierId, existing);
    });

    if (isPeriodFiltered) {
      filteredConsignmentSales.forEach((sale) => {
        const existing = map.get(sale.supplierId);
        if (existing) {
          existing.soldQty += sale.quantity;
          existing.soldCostTotal = Number(
            (existing.soldCostTotal + sale.soldCostTotal).toFixed(3)
          );
          existing.salesTotal = Number(
            (existing.salesTotal + sale.salesTotal).toFixed(3)
          );
          existing.consignmentProfit = Number(
            (existing.consignmentProfit + sale.consignmentProfit).toFixed(3)
          );
        }
      });
    }

    filteredSettlements.forEach((st) => {
      const existing = map.get(st.supplierId);
      if (existing) {
        existing.settlements.push(st);
        if (isPeriodFiltered) {
          existing.settledAmountTotal = Number(
            (existing.settledAmountTotal + (st.paidAmount || 0)).toFixed(3)
          );
        }
      }
    });

    return Array.from(map.values());
  }, [
    filteredConsignmentStocks,
    filteredConsignmentSales,
    filteredSettlements,
    dateFilterMode,
  ]);

  // ==========================================
  // HANDLERS FOR RECEIVE / REPLENISH FORM
  // ==========================================
  const openNewConsignmentItemModal = (targetRowId: string | null = null) => {
    setTargetRowIdForNewItem(targetRowId);
    setModalItemName('');
    setModalItemSku(`SKU-${Date.now().toString().slice(-6)}`);
    setModalItemBarcode(storage.generateUniqueBarcode());
    setModalItemCategory('accessories');
    setModalItemBrand('');
    setModalItemModel('');
    setModalItemWarranty('');
    setModalItemUnit('pcs');
    setModalItemMinStock('');
    setModalItemSupplierCost('');
    setModalItemPurchaseVatMode('exempt');
    setModalItemPurchaseVatRate(String(shopDefaultVatRate));
    setModalItemSellingPrice('');
    setModalItemSellingVatMode(shopVatEnabled ? 'exclusive' : 'exempt');
    setModalItemSellingVatRate(shopVatEnabled ? String(shopDefaultVatRate) : '0');
    setModalItemInitialQty('');
    setShowNewConsignmentItemModal(true);
  };

  const handleAutoGenerateModalSku = () => {
    const prefix =
      modalItemCategory === 'phones'
        ? 'PH'
        : modalItemCategory === 'accessories'
        ? 'ACC'
        : modalItemCategory === 'spare_parts'
        ? 'PRT'
        : 'SRV';
    setModalItemSku(`${prefix}-${Date.now().toString().slice(-6)}`);
  };

  const handleAutoGenerateModalBarcode = () => {
    const excluded = modalItemBarcode.trim() ? [modalItemBarcode.trim()] : [];
    const code = storage.generateUniqueBarcode('200', excluded);
    setModalItemBarcode(code);
  };

  const duplicateModalBarcodeWarning = useMemo(() => {
    const clean = modalItemBarcode.trim();
    if (!clean) return null;
    const cleanName = modalItemName.trim().toLowerCase();
    const sameNameProd = cleanName
      ? products.find((p) => p.name.trim().toLowerCase() === cleanName)
      : undefined;
    const excludeIds = sameNameProd ? [sameNameProd.id] : undefined;
    if (!storage.isBarcodeUnique(clean, excludeIds)) {
      return 'This barcode already exists. Please enter a different barcode.';
    }
    return null;
  }, [modalItemBarcode, modalItemName, products, storage]);

  const handleAddRow = (initialMode: 'existing' | 'new' = 'existing') => {
    setFormRows((prev) => {
      const usedBarcodes = prev
        .map((r) => r.newItemBarcode.trim())
        .filter(Boolean);
      return [
        ...prev,
        {
          rowId: `row_${Date.now()}_${prev.length}`,
          mode: initialMode,
          productId: '',
          itemSearch: '',
          newItemName: '',
          newItemSku: initialMode === 'new' ? `SKU-${Date.now().toString().slice(-6)}` : '',
          newItemBarcode:
            initialMode === 'new' ? storage.generateUniqueBarcode('200', usedBarcodes) : '',
          newItemCategory: 'accessories',
          newItemBrand: '',
          newItemModel: '',
          warranty: '',
          quantity: '',
          supplierCost: '',
          purchaseVatMode: 'exempt',
          purchaseVatRate: String(shopDefaultVatRate),
          sellingPrice: '',
          sellingVatMode: shopVatEnabled ? 'exclusive' : 'exempt',
          sellingVatRate: shopVatEnabled ? String(shopDefaultVatRate) : '0',
          notes: '',
        },
      ];
    });
  };

  const handleRemoveRow = (rowId: string) => {
    if (formRows.length <= 1) return;
    setFormRows((prev) => prev.filter((r) => r.rowId !== rowId));
  };

  const handleRowProductChange = (rowId: string, productId: string) => {
    if (productId === '__create_new_consignment_item__') {
      openNewConsignmentItemModal(rowId);
      return;
    }

    const prod = products.find((p) => p.id === productId);
    // Also check if this supplier + product already has a consignment record to prefill cost/selling price/warranty/VAT
    const existingCons = consignmentStocks.find(
      (cs) => cs.supplierId === formSupplierId && cs.productId === productId
    );
    const resolvedPurchMode: ConsignmentVatModeType = existingCons
      ? existingCons.vatMode || (existingCons.vatApplicable ? 'exclusive' : 'exempt')
      : 'exempt';
    const resolvedPurchRate =
      resolvedPurchMode === 'exempt'
        ? '0'
        : String(existingCons?.vatRate ?? shopDefaultVatRate);
    const resolvedSellMode: ConsignmentVatModeType = existingCons
      ? existingCons.sellingVatMode ||
        (existingCons.sellingVatApplicable === false
          ? 'exempt'
          : shopVatEnabled
          ? 'exclusive'
          : 'exempt')
      : shopVatEnabled
      ? 'exclusive'
      : 'exempt';
    const resolvedSellRate =
      resolvedSellMode === 'exempt' || !shopVatEnabled
        ? '0'
        : String(existingCons?.sellingVatRate ?? shopDefaultVatRate);

    setFormRows((prev) =>
      prev.map((r) => {
        if (r.rowId !== rowId) return r;
        return {
          ...r,
          mode: 'existing',
          productId,
          warranty:
            existingCons?.warranty !== undefined
              ? existingCons.warranty
              : prod?.warranty || r.warranty || '',
          supplierCost: existingCons
            ? String(
                resolvedPurchMode === 'inclusive'
                  ? existingCons.unitCostInclVat ?? existingCons.supplierCost
                  : existingCons.unitCostExclVat ?? existingCons.supplierCost
              )
            : prod
            ? String(prod.costPrice || prod.purchasePrice || 0)
            : r.supplierCost,
          purchaseVatMode: resolvedPurchMode,
          purchaseVatRate: resolvedPurchRate,
          sellingPrice: existingCons
            ? String(
                resolvedSellMode === 'inclusive'
                  ? existingCons.sellingPriceInclVat ?? existingCons.sellingPrice
                  : existingCons.sellingPrice
              )
            : prod
            ? String(prod.sellingPrice || 0)
            : r.sellingPrice,
          sellingVatMode: resolvedSellMode,
          sellingVatRate: resolvedSellRate,
        };
      })
    );
  };

  // Create or Reuse Consignment Item from Modal (prevents duplicate item records & keeps Shop-Owned stock = 0)
  const submitNewConsignmentItemFromModal = (andOpenBarcodeModal: boolean = false) => {
    const cleanName = modalItemName.trim();
    if (!cleanName) {
      showBanner('error', 'Please enter the Consignment Item Name.');
      return;
    }
    if (duplicateModalBarcodeWarning) {
      showBanner('error', duplicateModalBarcodeWarning);
      return;
    }

    const sup = suppliers.find((s) => s.id === formSupplierId);
    const cleanWarranty = modalItemWarranty.trim();
    const modalPurchVat = computeConsignmentPurchaseVat({
      quantity: Math.max(1, Number(modalItemInitialQty) || 1),
      enteredUnitCost: Number(modalItemSupplierCost || 0),
      vatApplicable: modalItemPurchaseVatMode !== 'exempt',
      vatMode: modalItemPurchaseVatMode,
      vatRate: Number(modalItemPurchaseVatRate || shopDefaultVatRate),
    });
    const modalSellVat = computeConsignmentSellingVat({
      enteredSellingPrice: Number(modalItemSellingPrice || 0),
      sellingVatApplicable: modalItemSellingVatMode !== 'exempt' && shopVatEnabled,
      sellingVatMode: modalItemSellingVatMode,
      vatRate: Number(modalItemSellingVatRate || shopDefaultVatRate),
      shopVatEnabled,
    });
    let result: { product: Product; isExisting: boolean };
    try {
      result = storage.createOrFindConsignmentProduct({
        name: cleanName,
        sku: modalItemSku.trim() || undefined,
        barcode: modalItemBarcode.trim() || undefined,
        category: modalItemCategory || 'accessories',
        brand: modalItemBrand.trim() || 'General',
        model: modalItemModel.trim() || undefined,
        description: modalItemModel.trim() || undefined,
        warranty: cleanWarranty,
        unit: modalItemUnit || 'pcs',
        minimumStock: Number(modalItemMinStock || 0),
        supplierCost: modalPurchVat.unitCostExclVat,
        sellingPrice: modalSellVat.sellingPriceExclVat,
        supplierId: sup?.id,
        supplierName: sup?.companyName,
      });
    } catch (err) {
      showBanner(
        'error',
        err instanceof Error ? err.message : 'This barcode already exists. Please enter a different barcode.'
      );
      return;
    }
    const { product, isExisting } = result;

    const costStr =
      modalItemSupplierCost.trim() !== ''
        ? modalItemSupplierCost.trim()
        : String(product.costPrice || product.purchasePrice || 0);
    const priceStr =
      modalItemSellingPrice.trim() !== ''
        ? modalItemSellingPrice.trim()
        : String(product.sellingPrice || 0);
    const qtyStr =
      modalItemInitialQty.trim() !== '' && Number(modalItemInitialQty) > 0
        ? modalItemInitialQty.trim()
        : '';
    const resolvedRowWarranty = cleanWarranty || product.warranty || '';

    setFormRows((prev) => {
      // If a target row was specified or the first row is empty, populate it; otherwise append a row
      const targetId =
        targetRowIdForNewItem ||
        prev.find((r) => !r.productId && !r.newItemName.trim())?.rowId;
      if (targetId) {
        return prev.map((r) =>
          r.rowId === targetId
            ? {
                ...r,
                mode: 'existing',
                productId: product.id,
                warranty: resolvedRowWarranty,
                quantity: qtyStr,
                supplierCost: costStr,
                purchaseVatMode: modalItemPurchaseVatMode,
                purchaseVatRate: modalItemPurchaseVatRate,
                sellingPrice: priceStr,
                sellingVatMode: modalItemSellingVatMode,
                sellingVatRate: modalItemSellingVatRate,
              }
            : r
        );
      }
      return [
        ...prev,
        {
          rowId: `row_${Date.now()}_${prev.length}`,
          mode: 'existing',
          productId: product.id,
          itemSearch: '',
          newItemName: '',
          newItemSku: '',
          newItemBarcode: '',
          newItemCategory: 'accessories',
          newItemBrand: '',
          newItemModel: '',
          warranty: resolvedRowWarranty,
          quantity: qtyStr,
          supplierCost: costStr,
          purchaseVatMode: modalItemPurchaseVatMode,
          purchaseVatRate: modalItemPurchaseVatRate,
          sellingPrice: priceStr,
          sellingVatMode: modalItemSellingVatMode,
          sellingVatRate: modalItemSellingVatRate,
          notes: '',
        },
      ];
    });

    setShowNewConsignmentItemModal(false);
    setTargetRowIdForNewItem(null);

    if (andOpenBarcodeModal) {
      const qtyNum = Math.max(1, Number(qtyStr) || 1);
      setBarcodeModalSupplierName(sup?.companyName);
      setBarcodeModalItems([
        {
          productId: product.id,
          name: product.name,
          sku: product.sku || product.code || '',
          barcode: product.barcode || '',
          sellingPrice: Number(priceStr) || product.sellingPrice || 0,
          purchaseQuantity: qtyNum,
          labelQuantity: qtyNum,
          brand: product.brand,
          category: product.category,
        },
      ]);
      setBarcodeModalOpen(true);
    }

    showBanner(
      'success',
      isExisting
        ? `Matched existing Inventory item "${product.name}" (Barcode: ${product.barcode || 'N/A'}) and selected for Consignment.`
        : `Created new Consignment item "${product.name}" (SKU: ${product.sku}, Barcode: ${product.barcode}${resolvedRowWarranty ? `, Warranty: ${resolvedRowWarranty}` : ''}) with Shop-Owned stock = 0 pcs.`
    );
  };

  const handleCreateNewConsignmentItemFromModal = (e: React.FormEvent) => {
    e.preventDefault();
    submitNewConsignmentItemFromModal(false);
  };

  const handleOpenConsignmentBarcodeModal = (item: ConsignmentStockItem) => {
    const linkedProd = products.find((p) => p.id === item.productId);
    const qty = Math.max(1, item.remainingQuantity || item.receivedQuantity || 1);
    setBarcodeModalSupplierName(item.supplierName);
    setBarcodeModalItems([
      {
        productId: item.productId,
        name: item.productName || linkedProd?.name || '',
        sku: item.sku || linkedProd?.sku || linkedProd?.code || '',
        barcode: item.barcode || linkedProd?.barcode || '',
        sellingPrice: item.sellingPrice || linkedProd?.sellingPrice || 0,
        purchaseQuantity: qty,
        labelQuantity: qty,
        brand: linkedProd?.brand,
        category: linkedProd?.category,
      },
    ]);
    setBarcodeModalOpen(true);
  };

  const handleSaveConsignmentStock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formSupplierId) {
      showBanner('error', 'Please select a Supplier first.');
      return;
    }

    const sup = suppliers.find((s) => s.id === formSupplierId);
    const preparedItems: Array<{
      productId: string;
      quantity: number;
      supplierCost: number;
      sellingPrice: number;
      vatApplicable?: boolean;
      vatMode?: ConsignmentVatModeType;
      vatRate?: number;
      sellingVatApplicable?: boolean;
      sellingVatMode?: ConsignmentVatModeType;
      sellingVatRate?: number;
      warranty?: string;
      sku?: string;
      barcode?: string;
      brand?: string;
      model?: string;
      description?: string;
      notes?: string;
    }> = [];

    const seenRowBarcodes = new Set<string>();
    for (const r of formRows) {
      const rowPurchVat = computeConsignmentPurchaseVat({
        quantity: Math.max(1, Number(r.quantity) || 1),
        enteredUnitCost: Number(r.supplierCost || 0),
        vatApplicable: r.purchaseVatMode !== 'exempt',
        vatMode: r.purchaseVatMode,
        vatRate: Number(r.purchaseVatRate || shopDefaultVatRate),
      });
      const rowSellVat = computeConsignmentSellingVat({
        enteredSellingPrice: Number(r.sellingPrice || 0),
        sellingVatApplicable: r.sellingVatMode !== 'exempt' && shopVatEnabled,
        sellingVatMode: r.sellingVatMode,
        vatRate: Number(r.sellingVatRate || shopDefaultVatRate),
        shopVatEnabled,
      });

      let resolvedProductId = r.productId;
      if (r.mode === 'new' && r.newItemName.trim()) {
        // Check for duplicate barcode conflict before creating
        const cleanRowBarcode = r.newItemBarcode.trim();
        if (cleanRowBarcode) {
          const lowerRowBarcode = cleanRowBarcode.toLowerCase();
          const sameNameProd = products.find(
            (p) => p.name.trim().toLowerCase() === r.newItemName.trim().toLowerCase()
          );
          if (
            seenRowBarcodes.has(lowerRowBarcode) ||
            !storage.isBarcodeUnique(cleanRowBarcode, sameNameProd ? [sameNameProd.id] : undefined)
          ) {
            showBanner('error', 'This barcode already exists. Please enter a different barcode.');
            return;
          }
          seenRowBarcodes.add(lowerRowBarcode);
        }
        try {
          const { product } = storage.createOrFindConsignmentProduct({
            name: r.newItemName.trim(),
            sku: r.newItemSku.trim() || undefined,
            barcode: r.newItemBarcode.trim() || undefined,
            category: r.newItemCategory || 'accessories',
            brand: r.newItemBrand.trim() || 'General',
            model: r.newItemModel.trim() || undefined,
            description: r.newItemModel.trim() || undefined,
            warranty: r.warranty.trim(),
            supplierCost: rowPurchVat.unitCostExclVat,
            sellingPrice: rowSellVat.sellingPriceExclVat,
            supplierId: sup?.id,
            supplierName: sup?.companyName,
          });
          resolvedProductId = product.id;
        } catch (err) {
          showBanner(
            'error',
            err instanceof Error ? err.message : 'This barcode already exists. Please enter a different barcode.'
          );
          return;
        }
      }

      if (resolvedProductId && Number(r.quantity) > 0) {
        preparedItems.push({
          productId: resolvedProductId,
          quantity: Number(r.quantity),
          supplierCost: Number(r.supplierCost || 0),
          sellingPrice: Number(r.sellingPrice || 0),
          vatApplicable: r.purchaseVatMode !== 'exempt',
          vatMode: r.purchaseVatMode,
          vatRate: r.purchaseVatMode === 'exempt' ? 0 : Number(r.purchaseVatRate || shopDefaultVatRate),
          sellingVatApplicable: shopVatEnabled && r.sellingVatMode !== 'exempt',
          sellingVatMode: shopVatEnabled ? r.sellingVatMode : 'exempt',
          sellingVatRate:
            !shopVatEnabled || r.sellingVatMode === 'exempt'
              ? 0
              : Number(r.sellingVatRate || shopDefaultVatRate),
          warranty: r.warranty.trim(),
          sku: r.mode === 'new' ? r.newItemSku.trim() || undefined : undefined,
          barcode: r.mode === 'new' ? r.newItemBarcode.trim() || undefined : undefined,
          brand: r.mode === 'new' ? r.newItemBrand.trim() || undefined : undefined,
          model: r.mode === 'new' ? r.newItemModel.trim() || undefined : undefined,
          description: r.mode === 'new' ? r.newItemModel.trim() || undefined : undefined,
          notes: r.notes,
        });
      }
    }

    if (preparedItems.length === 0) {
      showBanner(
        'error',
        'Please select an existing Inventory Item (or enter a New Consignment Item name) and a valid Quantity > 0.'
      );
      return;
    }

    const submissionKey = `${formSupplierId}_${formDate}_${JSON.stringify(
      preparedItems
    )}`;

    const res = storage.addOrReplenishConsignmentStock({
      supplierId: formSupplierId,
      date: formDate,
      notes: formNotes,
      submissionKey,
      items: preparedItems,
    });

    if (res.success) {
      showBanner('success', res.message);
      setFormRows([
        {
          rowId: `row_${Date.now()}_0`,
          mode: 'existing',
          productId: '',
          itemSearch: '',
          newItemName: '',
          newItemSku: '',
          newItemBarcode: '',
          newItemCategory: 'accessories',
          newItemBrand: '',
          newItemModel: '',
          warranty: '',
          quantity: '',
          supplierCost: '',
          purchaseVatMode: 'exempt',
          purchaseVatRate: String(shopDefaultVatRate),
          sellingPrice: '',
          sellingVatMode: shopVatEnabled ? 'exclusive' : 'exempt',
          sellingVatRate: shopVatEnabled ? String(shopDefaultVatRate) : '0',
          notes: '',
        },
      ]);
      setFormNotes('');
      setActiveTab('tracking');
    } else {
      showBanner('error', res.message);
    }
  };

  // Quick Add Supplier (prevents duplicates by checking existing name)
  const handleQuickCreateSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newSupplierName.trim();
    if (!trimmed) return;

    const existing = suppliers.find(
      (s) => s.companyName.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (existing) {
      setFormSupplierId(existing.id);
      setShowNewSupplierModal(false);
      showBanner(
        'success',
        `Selected existing supplier "${existing.companyName}" (duplicate avoided).`
      );
      return;
    }

    const newSup = storage.addSupplier({
      companyName: trimmed,
      contactPerson: newSupplierContact.trim() || trimmed,
      phone: newSupplierPhone.trim() || '',
      email: '',
      address: '',
      crNumber: '',
      balanceDue: 0,
      suppliedCategories: ['Consignment'],
      paymentTerms: 'Month-End Consignment Settlement',
    });

    setFormSupplierId(newSup.id);
    setNewSupplierName('');
    setNewSupplierContact('');
    setNewSupplierPhone('');
    setShowNewSupplierModal(false);
    showBanner('success', `Supplier "${newSup.companyName}" added and selected.`);
  };

  // Open Edit Modal
  const openEditModal = (item: ConsignmentStockItem) => {
    const linkedProd = products.find((p) => p.id === item.productId);
    const pMode: ConsignmentVatModeType =
      item.vatMode || (item.vatApplicable ? 'exclusive' : 'exempt');
    const sMode: ConsignmentVatModeType =
      item.sellingVatMode ||
      (item.sellingVatApplicable === false
        ? 'exempt'
        : shopVatEnabled
        ? 'exclusive'
        : 'exempt');
    setEditingItem(item);
    setEditReceivedQty(String(item.receivedQuantity));
    setEditPurchaseVatMode(pMode);
    setEditPurchaseVatRate(
      pMode === 'exempt' ? '0' : String(item.vatRate ?? shopDefaultVatRate)
    );
    setEditSupplierCost(
      String(
        pMode === 'inclusive'
          ? item.unitCostInclVat ?? item.supplierCost
          : item.unitCostExclVat ?? item.supplierCost
      )
    );
    setEditSellingVatMode(sMode);
    setEditSellingVatRate(
      sMode === 'exempt' || !shopVatEnabled
        ? '0'
        : String(item.sellingVatRate ?? shopDefaultVatRate)
    );
    setEditSellingPrice(
      String(
        sMode === 'inclusive'
          ? item.sellingPriceInclVat ?? item.sellingPrice
          : item.sellingPrice
      )
    );
    setEditReceivedDate(item.receivedDate);
    setEditWarranty(item.warranty ?? linkedProd?.warranty ?? '');
    setEditSku(item.sku || linkedProd?.sku || linkedProd?.code || '');
    setEditBarcode(item.barcode || linkedProd?.barcode || '');
    setEditNotes(item.notes || '');
    setEditModalError(null);
  };

  const handleSaveEditItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setEditModalError(null);

    const cleanBarcode = editBarcode.trim();
    if (
      cleanBarcode &&
      !storage.isBarcodeUnique(
        cleanBarcode,
        [editingItem.id, editingItem.productId].filter(Boolean),
        editingItem.shopId
      )
    ) {
      setEditModalError('This barcode already exists. Please enter a different barcode.');
      return;
    }

    const res = storage.updateConsignmentStockItem(editingItem.id, {
      receivedQuantity: Number(editReceivedQty),
      supplierCost: Number(editSupplierCost),
      vatApplicable: editPurchaseVatMode !== 'exempt',
      vatMode: editPurchaseVatMode,
      vatRate:
        editPurchaseVatMode === 'exempt'
          ? 0
          : Number(editPurchaseVatRate || shopDefaultVatRate),
      sellingPrice: Number(editSellingPrice),
      sellingVatApplicable: shopVatEnabled && editSellingVatMode !== 'exempt',
      sellingVatMode: shopVatEnabled ? editSellingVatMode : 'exempt',
      sellingVatRate:
        !shopVatEnabled || editSellingVatMode === 'exempt'
          ? 0
          : Number(editSellingVatRate || shopDefaultVatRate),
      receivedDate: editReceivedDate,
      warranty: editWarranty,
      sku: editSku,
      barcode: cleanBarcode,
      notes: editNotes,
    });
    if (res.success) {
      showBanner('success', res.message);
      setEditingItem(null);
      setEditModalError(null);
    } else {
      setEditModalError(res.message);
      showBanner('error', res.message);
    }
  };

  const handleDeleteConsignmentItem = (item: ConsignmentStockItem) => {
    setConsignmentItemToDelete(item);
  };

  const handleConfirmDeleteConsignmentItem = () => {
    if (
      !consignmentItemToDelete ||
      isDeletingConsignment ||
      deletingConsignmentRef.current
    ) {
      return;
    }
    deletingConsignmentRef.current = true;
    setIsDeletingConsignment(true);
    try {
      const res = storage.deleteConsignmentStockItem(consignmentItemToDelete.id);
      if (res.success) {
        showBanner('success', res.message);
        setConsignmentItemToDelete(null);
      } else {
        showBanner('error', res.message);
      }
    } finally {
      deletingConsignmentRef.current = false;
      setIsDeletingConsignment(false);
    }
  };

  // Open Settlement Modal for Supplier (or specific item)
  const openSettlementModal = (supplierId: string, stockId: string = 'all') => {
    const supStocks = consignmentStocks.filter(
      (cs) =>
        cs.supplierId === supplierId &&
        cs.supplierPayable > 0.0001 &&
        (stockId === 'all' || cs.id === stockId)
    );
    const totalPayable = Number(
      supStocks.reduce((s, c) => s + c.supplierPayable, 0).toFixed(3)
    );
    setSettleSupplierId(supplierId);
    setSettleStockIdFilter(stockId);
    setSettleAmount(totalPayable > 0 ? totalPayable.toFixed(3) : '0.000');
    setSettleDate(new Date().toISOString().split('T')[0]);
    setSettlePeriodMonth(new Date().toISOString().slice(0, 7));
    setSettleRefNo('');
    setSettleNotes('');
    setSettlementModalOpen(true);
  };

  const handleConfirmSettlement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleSupplierId) return;

    const res = storage.settleConsignmentSupplier({
      supplierId: settleSupplierId,
      paymentMethod: settleMethod,
      amountToPay: Number(settleAmount),
      consignmentStockIds:
        settleStockIdFilter === 'all' ? undefined : [settleStockIdFilter],
      periodMonth: settlePeriodMonth,
      date: settleDate,
      referenceNo: settleRefNo.trim() || undefined,
      notes: settleNotes.trim() || undefined,
    });

    if (res.success) {
      showBanner('success', res.message);
      setSettlementModalOpen(false);
    } else {
      showBanner('error', res.message);
    }
  };

  // Print Statement / Report helper
  const handlePrintConsignmentStatement = () => {
    window.print();
  };

  // Resolve human-readable period label for PDF reports
  const activePeriodLabel = useMemo(() => {
    if (dateFilterMode === 'month' && selectedMonth) {
      const parts = selectedMonth.split('-');
      if (parts.length === 2) {
        const d = new Date(Number(parts[0]), Number(parts[1]) - 1, 1);
        return d.toLocaleString('en-US', { month: 'long', year: 'numeric' });
      }
      return selectedMonth;
    }
    if (dateFilterMode === 'date' && specificDate) {
      return `Date: ${specificDate}`;
    }
    if (dateFilterMode === 'custom' && (customStartDate || customEndDate)) {
      return `${customStartDate || 'Start'} to ${customEndDate || 'End'}`;
    }
    const now = new Date();
    return `All Periods (${now.toLocaleString('en-US', { month: 'long', year: 'numeric' })})`;
  }, [dateFilterMode, selectedMonth, specificDate, customStartDate, customEndDate]);

  // Download A4 Consignment PDF Report (supports Supplier Consignment Account & Consignment Item Tracking)
  const handleDownloadConsignmentPdf = async (options?: {
    specificSupplierId?: string;
    specificSupplierName?: string;
    reportTitle?: string;
  }) => {
    try {
      setIsDownloadingPdf(true);
      const targetSupId = options?.specificSupplierId || selectedSupplierId;
      const resolvedSupName =
        options?.specificSupplierName ||
        (targetSupId !== 'all'
          ? suppliers.find((s) => s.id === targetSupId)?.companyName || 'Supplier'
          : 'All Suppliers');

      const stocksForPdf =
        targetSupId !== 'all'
          ? filteredConsignmentStocks.filter((cs) => cs.supplierId === targetSupId)
          : filteredConsignmentStocks;

      const settlementsForPdf =
        targetSupId !== 'all'
          ? filteredSettlements.filter((st) => st.supplierId === targetSupId)
          : filteredSettlements;

      const batchesForPdf = consignmentBatches.filter((b) =>
        stocksForPdf.some((s) => s.id === b.consignmentStockId)
      );

      const blob = await generateConsignmentPdfBlob({
        reportTitle:
          options?.reportTitle ||
          (activeTab === 'statement'
            ? 'SUPPLIER CONSIGNMENT STATEMENT'
            : 'CONSIGNMENT ITEM TRACKING REPORT'),
        supplierName: resolvedSupName,
        periodLabel: activePeriodLabel,
        stocks: stocksForPdf,
        batches: batchesForPdf,
        settlements: settlementsForPdf,
        settings: state.settings,
      });

      const filename = buildConsignmentReportFileName({
        supplierName: resolvedSupName,
        dateFilterMode,
        selectedMonth,
        specificDate,
        customStartDate,
        customEndDate,
      });

      triggerBlobDownload(blob, filename);
      showBanner('success', `Downloaded PDF report: ${filename}`);
    } catch (err) {
      console.error('Failed to generate Consignment PDF:', err);
      showBanner('error', 'Failed to generate Consignment PDF report.');
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
            <Handshake className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                Supplier Consignment Stock & Settlement
              </h1>
              <span className="px-2.5 py-0.5 text-xs font-semibold rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300/50">
                Separated from Shop-Owned Inventory
              </span>
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Track supplier-owned consignment items separately from shop-owned
              stock. Pay suppliers at month-end only for sold quantities while
              unsold units remain in consignment stock.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => setActiveTab('receive')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            Receive / Replenish Consignment
          </button>
          <button
            onClick={() => setActiveTab('statement')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-sm font-semibold transition"
          >
            <Building2 className="w-4 h-4" />
            Supplier Statements & Settle
          </button>
          <button
            onClick={() => handleDownloadConsignmentPdf()}
            disabled={isDownloadingPdf}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold shadow-sm transition"
          >
            <Download className="w-4 h-4" />
            {isDownloadingPdf ? 'Generating PDF...' : 'Download PDF'}
          </button>
          <button
            onClick={handlePrintConsignmentStatement}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition"
          >
            <Printer className="w-4 h-4" />
            Print
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`p-4 rounded-xl border flex items-center justify-between gap-3 ${
            banner.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2.5 text-sm font-medium">
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
            )}
            <span>{banner.message}</span>
          </div>
          <button
            onClick={() => setBanner(null)}
            className="text-xs font-semibold underline opacity-75 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top Summary KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3.5">
        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Received Qty
          </div>
          <div className="text-xl font-bold text-slate-900 dark:text-white mt-1">
            {summaryTotals.totalReceivedQty}{' '}
            <span className="text-xs font-normal text-slate-400">pcs</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {summaryTotals.totalItemsCount} consignment line(s)
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Sold Quantity
          </div>
          <div className="text-xl font-bold text-blue-600 dark:text-blue-400 mt-1">
            {summaryTotals.totalSoldQty}{' '}
            <span className="text-xs font-normal text-slate-400">pcs</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Via normal POS invoices
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Remaining Consignment
          </div>
          <div className="text-xl font-bold text-amber-600 dark:text-amber-400 mt-1">
            {summaryTotals.totalRemainingQty}{' '}
            <span className="text-xs font-normal text-slate-400">pcs</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Supplier-owned stock
          </div>
        </div>

        {canViewCostAndProfit && (
          <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Sold Cost Total (Excl VAT)
            </div>
            <div className="text-xl font-bold text-slate-900 dark:text-white mt-1">
              {formatBHD(summaryTotals.totalSoldCost)}
            </div>
            <div className="text-[11px] text-blue-600 dark:text-blue-400 mt-1">
              Input VAT: {formatBHD(summaryTotals.totalPurchaseVat)}
            </div>
          </div>
        )}

        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Consignment Sales (Net)
          </div>
          <div className="text-xl font-bold text-indigo-600 dark:text-indigo-400 mt-1">
            {formatBHD(summaryTotals.totalSales)}
          </div>
          <div className="text-[11px] text-indigo-600/80 dark:text-indigo-400 mt-1">
            Output VAT: {formatBHD(summaryTotals.totalSalesVat)}
          </div>
        </div>

        {canViewCostAndProfit && (
          <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/30 dark:bg-emerald-950/10">
            <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              Consignment Profit
            </div>
            <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
              {formatBHD(summaryTotals.totalProfit)}
            </div>
            <div className="text-[11px] text-emerald-600/80 mt-1">
              FIFO Net Sale − Cost Excl VAT
            </div>
          </div>
        )}

        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/30 dark:bg-rose-950/10">
          <div className="text-xs font-medium text-rose-700 dark:text-rose-400">
            Supplier Payable (Incl VAT)
          </div>
          <div className="text-xl font-bold text-rose-600 dark:text-rose-400 mt-1">
            {formatBHD(summaryTotals.totalPayable)}
          </div>
          <div className="text-[11px] text-rose-600/80 mt-1">
            Settled: {formatBHD(summaryTotals.totalSettledAmount)}
          </div>
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        {allowedConsignmentTabs.includes('tracking') && (
          <button
            onClick={() => setActiveTab('tracking')}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition flex items-center gap-2 ${
              activeTab === 'tracking'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50'
            }`}
          >
            <Layers className="w-4 h-4" />
            Consignment Item Tracking ({filteredConsignmentStocks.length})
          </button>
        )}

        {allowedConsignmentTabs.includes('receive') && (
          <button
            onClick={() => setActiveTab('receive')}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition flex items-center gap-2 ${
              activeTab === 'receive'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50'
            }`}
          >
            <Plus className="w-4 h-4" />
            Add / Replenish Consignment Stock
          </button>
        )}

        {allowedConsignmentTabs.includes('statement') && (
          <button
            onClick={() => setActiveTab('statement')}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition flex items-center gap-2 ${
              activeTab === 'statement'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50'
            }`}
          >
            <Building2 className="w-4 h-4" />
            Supplier Consignment Account ({supplierStatements.length})
          </button>
        )}

        {allowedConsignmentTabs.includes('settlements') && (
          <button
            onClick={() => setActiveTab('settlements')}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition flex items-center gap-2 ${
              activeTab === 'settlements'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            Month-End Settlement History ({filteredSettlements.length})
          </button>
        )}

        {allowedConsignmentTabs.includes('logs') && (
          <button
            onClick={() => setActiveTab('logs')}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition flex items-center gap-2 ${
              activeTab === 'logs'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50'
            }`}
          >
            <History className="w-4 h-4" />
            Consignment Sales & Activity Log
          </button>
        )}
      </div>

      {/* Global Filter Bar (Supplier, Item, Date, Month, Custom Date Range) */}
      {activeTab !== 'receive' && (
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <Filter className="w-3.5 h-3.5" />
            Filter Consignment Records (Supplier • Item • Date • Month • Custom Range)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {/* Search */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search item, SKU, supplier..."
                className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            {/* Filter by Supplier */}
            <div>
              <select
                value={selectedSupplierId}
                onChange={(e) => setSelectedSupplierId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="all">All Suppliers</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.companyName}
                  </option>
                ))}
              </select>
            </div>

            {/* Filter by Item */}
            <div>
              <select
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="all">All Inventory Items</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} {p.sku ? `(${p.sku})` : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* Date Filter Mode */}
            <div>
              <select
                value={dateFilterMode}
                onChange={(e) => setDateFilterMode(e.target.value as any)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="all">All Dates / Periods</option>
                <option value="month">Filter by Month</option>
                <option value="date">Filter by Exact Date</option>
                <option value="custom">Custom Date Range</option>
              </select>
            </div>

            {/* Dynamic Date Input */}
            <div>
              {dateFilterMode === 'month' && (
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              )}
              {dateFilterMode === 'date' && (
                <input
                  type="date"
                  value={specificDate}
                  onChange={(e) => setSpecificDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              )}
              {dateFilterMode === 'custom' && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="date"
                    value={customStartDate}
                    onChange={(e) => setCustomStartDate(e.target.value)}
                    className="w-1/2 px-2 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                  <input
                    type="date"
                    value={customEndDate}
                    onChange={(e) => setCustomEndDate(e.target.value)}
                    className="w-1/2 px-2 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              )}
              {dateFilterMode === 'all' && (
                <button
                  onClick={() => {
                    setSelectedSupplierId('all');
                    setSelectedProductId('all');
                    setSearchQuery('');
                    setDateFilterMode('all');
                  }}
                  className="w-full px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  Reset Filters
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* TAB 1: CONSIGNMENT ITEM TRACKING TABLE     */}
      {/* ========================================== */}
      {activeTab === 'tracking' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Consignment Stock & Financial Tracking
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Every consignment item is tracked with Stock Type = Consignment
                and separated from Shop-Owned stock.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium">
                Shop-Owned Stock is shown for reference only (never merged)
              </span>
              <button
                type="button"
                onClick={() =>
                  handleDownloadConsignmentPdf({
                    reportTitle: 'CONSIGNMENT ITEM TRACKING REPORT',
                  })
                }
                disabled={isDownloadingPdf}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold shadow-xs transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isDownloadingPdf ? 'Generating PDF...' : 'Download PDF'}</span>
              </button>
            </div>
          </div>

          {filteredConsignmentStocks.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 flex items-center justify-center mx-auto">
                <Package className="w-6 h-6" />
              </div>
              <div className="text-base font-semibold text-slate-800 dark:text-slate-200">
                No Consignment Stock Records Found
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Add consignment stock from a supplier to track received
                quantities, POS consignment sales, consignment profit, and
                month-end supplier settlements.
              </p>
              <button
                onClick={() => setActiveTab('receive')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition"
              >
                <Plus className="w-4 h-4" />
                Add Consignment Stock Now
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-3.5 px-4">Supplier</th>
                    <th className="py-3.5 px-4">Item Name & SKU</th>
                    <th className="py-3.5 px-3">Stock Type</th>
                    <th className="py-3.5 px-3 text-center">Received</th>
                    <th className="py-3.5 px-3 text-center">Sold</th>
                    <th className="py-3.5 px-3 text-center">Remaining</th>
                    {canViewCostAndProfit && <th className="py-3.5 px-3 text-right">Supplier Cost</th>}
                    <th className="py-3.5 px-3 text-right">Selling Price</th>
                    {canViewCostAndProfit && <th className="py-3.5 px-3 text-right">Sold Cost Total</th>}
                    <th className="py-3.5 px-3 text-right">Sales Total</th>
                    {canViewCostAndProfit && (
                      <th className="py-3.5 px-3 text-right">
                        Consignment Profit
                      </th>
                    )}
                    <th className="py-3.5 px-3 text-right">Supplier Payable</th>
                    <th className="py-3.5 px-3">Date / Period</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {filteredConsignmentStocks.map((cs) => {
                    const shopOwnedQty = shopOwnedStockMap.get(cs.productId) ?? 0;
                    const itemBatches = consignmentBatches.filter(
                      (b) => b.consignmentStockId === cs.id
                    );
                    return (
                      <tr
                        key={cs.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition"
                      >
                        <td className="py-3.5 px-4 font-semibold text-slate-900 dark:text-white">
                          <div>{cs.supplierName}</div>
                          {cs.settledQuantity > 0 && (
                            <span className="inline-block mt-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                              Settled: {cs.settledQuantity} pcs (
                              {formatBHD(cs.settledAmountTotal)})
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {cs.productName}
                          </div>
                          <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2 mt-0.5">
                            {cs.sku && <span>SKU: {cs.sku}</span>}
                            {cs.barcode && (
                              <span className="font-mono text-[10px] text-slate-400">
                                Barcode: {cs.barcode}
                              </span>
                            )}
                            <span className="text-slate-400">•</span>
                            <span className="text-blue-600 dark:text-blue-400 font-medium">
                              Shop-Owned: {shopOwnedQty} pcs
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            {cs.vatApplicable ? (
                              <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-semibold">
                                Purchase VAT {cs.vatRate || 10}%: {formatBHD(cs.totalPurchaseVat || 0)}
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-medium">
                                Purchase Exempt (0% VAT)
                              </span>
                            )}
                            {itemBatches.length > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200/60 text-[10px] font-medium">
                                {itemBatches.length} FIFO Batch{itemBatches.length > 1 ? 'es' : ''}
                              </span>
                            )}
                          </div>
                          {itemBatches.length > 1 && (
                            <div className="mt-1 space-y-0.5 text-[10px] text-slate-500">
                              {itemBatches.slice(-3).map((b) => (
                                <div key={b.id} className="font-mono">
                                  {b.receivedDate}: {b.remainingQuantity}/{b.initialQuantity} pcs @{' '}
                                  {formatBHD(b.unitCostExclVat)}
                                  {b.vatApplicable ? ` (+${b.vatRate}% VAT)` : ' (Exempt)'}
                                </div>
                              ))}
                            </div>
                          )}
                          {cs.warranty && (
                            <div className="mt-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                              Warranty: {cs.warranty}
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-3">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300/60">
                            Consignment
                          </span>
                        </td>

                        <td className="py-3.5 px-3 text-center font-bold text-slate-800 dark:text-slate-200">
                          {cs.receivedQuantity}
                        </td>

                        <td className="py-3.5 px-3 text-center font-bold text-blue-600 dark:text-blue-400">
                          {cs.soldQuantity}
                        </td>

                        <td className="py-3.5 px-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-md font-bold ${
                              cs.remainingQuantity > 0
                                ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                                : 'bg-rose-50 dark:bg-rose-950/40 text-rose-600'
                            }`}
                          >
                            {cs.remainingQuantity}
                          </span>
                        </td>

                        {canViewCostAndProfit && (
                          <td className="py-3.5 px-3 text-right font-medium text-slate-700 dark:text-slate-300">
                            <div>{formatBHD(cs.unitCostExclVat ?? cs.supplierCost)}</div>
                            {cs.vatApplicable && (
                              <div className="text-[10px] text-blue-600 dark:text-blue-400">
                                +{formatBHD(cs.purchaseVatPerUnit || 0)} VAT ({formatBHD(cs.unitCostInclVat ?? cs.supplierCost)} incl)
                              </div>
                            )}
                          </td>
                        )}

                        <td className="py-3.5 px-3 text-right font-medium text-slate-700 dark:text-slate-300">
                          <div>{formatBHD(cs.sellingPrice)}</div>
                          {cs.sellingVatApplicable && (cs.sellingPriceInclVat || 0) > cs.sellingPrice && (
                            <div className="text-[10px] text-slate-500">
                              Incl: {formatBHD(cs.sellingPriceInclVat || cs.sellingPrice)}
                            </div>
                          )}
                        </td>

                        {canViewCostAndProfit && (
                          <td className="py-3.5 px-3 text-right font-semibold text-slate-800 dark:text-slate-200">
                            {formatBHD(cs.soldCostTotal)}
                          </td>
                        )}

                        <td className="py-3.5 px-3 text-right font-semibold text-indigo-600 dark:text-indigo-400">
                          <div>{formatBHD(cs.salesTotal)}</div>
                          {(cs.salesVatTotal || 0) > 0 && (
                            <div className="text-[10px] text-blue-600 dark:text-blue-400">
                              VAT: {formatBHD(cs.salesVatTotal || 0)}
                            </div>
                          )}
                        </td>

                        {canViewCostAndProfit && (
                          <td className="py-3.5 px-3 text-right font-bold text-emerald-600 dark:text-emerald-400">
                            {formatBHD(cs.consignmentProfit)}
                          </td>
                        )}

                        <td className="py-3.5 px-3 text-right">
                          <span
                            className={`font-bold ${
                              cs.supplierPayable > 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {formatBHD(cs.supplierPayable)}
                          </span>
                          {cs.vatApplicable && (cs.soldPayableTotal || 0) > cs.soldCostTotal && (
                            <div className="text-[10px] text-slate-400">
                              Incl. Purch VAT
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-3 text-slate-500">
                          <div>{cs.receivedDate}</div>
                          <div className="text-[10px] text-slate-400">
                            Period: {cs.periodMonth}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {cs.supplierPayable > 0.0001 && (
                              <button
                                onClick={() =>
                                  openSettlementModal(cs.supplierId, cs.id)
                                }
                                title="Settle Payable for this Item"
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold transition"
                              >
                                Settle
                              </button>
                            )}
                            <button
                              onClick={() => handleOpenConsignmentBarcodeModal(cs)}
                              title="Generate & Print Barcode Labels"
                              className="p-1.5 rounded-lg border border-indigo-200 dark:border-indigo-900/50 text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                            >
                              <Barcode className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => openEditModal(cs)}
                              title="Edit Consignment Item"
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteConsignmentItem(cs)}
                              title="Delete Consignment Record"
                              className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900/50 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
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
            </div>
          )}
        </div>
      )}

      {/* ========================================== */}
      {/* TAB 2: ADD / REPLENISH CONSIGNMENT STOCK   */}
      {/* ========================================== */}
      {activeTab === 'receive' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-5 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Add Consignment Item / Replenish Supplier Consignment Stock
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Search and select an existing Inventory Item, or create a{' '}
                <strong>New Consignment Item</strong> if it does not exist in
                Inventory. Shop-Owned and Consignment stock stay 100% separate.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 self-start">
              <button
                type="button"
                onClick={() => openNewConsignmentItemModal(null)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition cursor-pointer"
              >
                <PackagePlus className="w-4 h-4" />
                + New Consignment Item
              </button>
              <button
                type="button"
                onClick={() => setShowNewSupplierModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs font-semibold hover:bg-amber-100 transition cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                + Add New Supplier
              </button>
            </div>
          </div>

          <form onSubmit={handleSaveConsignmentStock} className="space-y-6 mt-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Select Supplier *
                </label>
                <select
                  required
                  value={formSupplierId}
                  onChange={(e) => setFormSupplierId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="">-- Choose Existing Supplier --</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.companyName}{' '}
                      {s.phone ? `(${s.phone})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Received / Replenished Date *
                </label>
                <input
                  type="date"
                  required
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Delivery / Period Notes
                </label>
                <input
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="e.g., 1st of month consignment batch"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            {/* Search Existing Inventory Items Bar + Quick Actions */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={globalInventorySearch}
                  onChange={(e) => setGlobalInventorySearch(e.target.value)}
                  placeholder={`Search all ${products.length} existing Inventory items by Name, SKU, Barcode, Brand...`}
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleAddRow('existing')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-100 transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  + Add Existing Inventory Item Row
                </button>
                <button
                  type="button"
                  onClick={() => handleAddRow('new')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-bold hover:bg-blue-100 transition cursor-pointer"
                >
                  <PackagePlus className="w-3.5 h-3.5" />
                  + Add New Consignment Item Row
                </button>
              </div>
            </div>

            {/* Multiple Items Table */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Consignment Items to Receive (Stock Type = Consignment)
                </h3>
                <span className="text-[11px] text-slate-500">
                  Showing {products.length} existing Inventory item(s) • Duplicate item creation is automatically prevented
                </span>
              </div>

              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase text-slate-500">
                      <th className="py-3 px-3 min-w-[290px]">
                        Inventory Item (Existing or New Consignment Item)
                      </th>
                      <th className="py-3 px-3">Current Stock Separation</th>
                      <th className="py-3 px-3 w-28">Qty Received</th>
                      <th className="py-3 px-3 w-36">
                        Supplier Cost / Pc (BHD)
                      </th>
                      <th className="py-3 px-3 w-36">
                        Selling Price / Pc (BHD)
                      </th>
                      <th className="py-3 px-3 w-32">Est. Unit Profit</th>
                      <th className="py-3 px-3 w-14 text-center">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                    {formRows.map((row) => {
                      const selectedProd = products.find(
                        (p) => p.id === row.productId
                      );
                      const existingCons = consignmentStocks.find(
                        (cs) =>
                          cs.supplierId === formSupplierId &&
                          cs.productId === row.productId
                      );
                      const rowQty = Math.max(1, Number(row.quantity) || 1);
                      const purchCalc = computeConsignmentPurchaseVat({
                        quantity: rowQty,
                        enteredUnitCost: Number(row.supplierCost || 0),
                        vatApplicable: row.purchaseVatMode !== 'exempt',
                        vatMode: row.purchaseVatMode,
                        vatRate: Number(row.purchaseVatRate || shopDefaultVatRate),
                      });
                      const sellCalc = computeConsignmentSellingVat({
                        enteredSellingPrice: Number(row.sellingPrice || 0),
                        sellingVatApplicable: shopVatEnabled && row.sellingVatMode !== 'exempt',
                        sellingVatMode: row.sellingVatMode,
                        vatRate: Number(row.sellingVatRate || shopDefaultVatRate),
                        shopVatEnabled,
                      });
                      const unitProfit =
                        sellCalc.sellingPriceExclVat - purchCalc.unitCostExclVat;

                      const effectiveQuery = (
                        row.itemSearch || globalInventorySearch
                      )
                        .trim()
                        .toLowerCase();
                      const matchingInventoryProducts = effectiveQuery
                        ? products.filter(
                            (p) =>
                              p.name.toLowerCase().includes(effectiveQuery) ||
                              (p.sku &&
                                p.sku.toLowerCase().includes(effectiveQuery)) ||
                              (p.code &&
                                p.code.toLowerCase().includes(effectiveQuery)) ||
                              (p.barcode &&
                                p.barcode
                                  .toLowerCase()
                                  .includes(effectiveQuery)) ||
                              (p.brand &&
                                p.brand.toLowerCase().includes(effectiveQuery))
                          )
                        : products;

                      return (
                        <tr key={row.rowId} className="align-top">
                          <td className="py-3 px-3 space-y-2">
                            {/* Mode Toggle: Existing Inventory Item vs New Consignment Item */}
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setFormRows((prev) =>
                                    prev.map((r) =>
                                      r.rowId === row.rowId
                                        ? { ...r, mode: 'existing' }
                                        : r
                                    )
                                  )
                                }
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                                  row.mode === 'existing'
                                    ? 'bg-amber-600 text-white'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                                }`}
                              >
                                Existing Inventory Item
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setFormRows((prev) =>
                                    prev.map((r) =>
                                      r.rowId === row.rowId
                                        ? { ...r, mode: 'new', productId: '' }
                                        : r
                                    )
                                  )
                                }
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                                  row.mode === 'new'
                                    ? 'bg-blue-600 text-white'
                                    : 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100'
                                }`}
                              >
                                + New Consignment Item
                              </button>
                            </div>

                            {row.mode === 'existing' ? (
                              <div className="space-y-1.5">
                                <input
                                  type="text"
                                  value={row.itemSearch}
                                  onChange={(e) =>
                                    setFormRows((prev) =>
                                      prev.map((r) =>
                                        r.rowId === row.rowId
                                          ? { ...r, itemSearch: e.target.value }
                                          : r
                                      )
                                    )
                                  }
                                  placeholder="Filter existing items by name, SKU, barcode..."
                                  className="w-full px-2.5 py-1.5 text-[11px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                                />
                                <select
                                  required={row.mode === 'existing'}
                                  value={row.productId}
                                  onChange={(e) =>
                                    handleRowProductChange(
                                      row.rowId,
                                      e.target.value
                                    )
                                  }
                                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                                >
                                  <option value="">
                                    -- Select Existing Inventory Item (
                                    {matchingInventoryProducts.length}) --
                                  </option>
                                  {matchingInventoryProducts.map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.name}{' '}
                                      {p.sku ? `[${p.sku}]` : ''} — Shop Stock:{' '}
                                      {p.stock ?? 0} pcs
                                    </option>
                                  ))}
                                  <option value="__create_new_consignment_item__">
                                    + Create New Consignment Item (Not in Inventory)
                                  </option>
                                </select>
                                {selectedProd && (
                                  <div className="pt-1 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                                    <span>SKU: {selectedProd.sku || selectedProd.code || '—'}</span>
                                    <span>•</span>
                                    <span className="font-mono">
                                      Barcode: {selectedProd.barcode || 'None'}
                                    </span>
                                  </div>
                                )}
                                <div className="pt-1">
                                  <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">
                                    Warranty (Appears on Customer Invoice when sold)
                                  </label>
                                  <input
                                    type="text"
                                    value={row.warranty}
                                    onChange={(e) =>
                                      setFormRows((prev) =>
                                        prev.map((r) =>
                                          r.rowId === row.rowId
                                            ? { ...r, warranty: e.target.value }
                                            : r
                                        )
                                      )
                                    }
                                    placeholder="e.g., 1 Year Official Warranty (Leave blank if none)"
                                    className="w-full px-2.5 py-1.5 text-[11px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                                  />
                                </div>
                              </div>
                            ) : (
                              <div className="p-2.5 rounded-xl bg-blue-50/50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 space-y-2">
                                <div>
                                  <label className="block text-[10px] font-bold uppercase text-blue-800 dark:text-blue-300 mb-0.5">
                                    New Consignment Item Name *
                                  </label>
                                  <input
                                    type="text"
                                    required={row.mode === 'new'}
                                    value={row.newItemName}
                                    onChange={(e) =>
                                      setFormRows((prev) =>
                                        prev.map((r) =>
                                          r.rowId === row.rowId
                                            ? {
                                                ...r,
                                                newItemName: e.target.value,
                                              }
                                            : r
                                        )
                                      )
                                    }
                                    placeholder="e.g., USB-C Braided Cable 2M"
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                                  />
                                </div>

                                <div className="grid grid-cols-2 gap-1.5">
                                  <div>
                                    <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">
                                      Brand
                                    </label>
                                    <input
                                      type="text"
                                      value={row.newItemBrand}
                                      onChange={(e) =>
                                        setFormRows((prev) =>
                                          prev.map((r) =>
                                            r.rowId === row.rowId
                                              ? {
                                                  ...r,
                                                  newItemBrand: e.target.value,
                                                }
                                              : r
                                          )
                                        )
                                      }
                                      placeholder="e.g., Apple / Anker"
                                      className="w-full px-2 py-1 text-[11px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">
                                      Category
                                    </label>
                                    <select
                                      value={row.newItemCategory}
                                      onChange={(e) =>
                                        setFormRows((prev) =>
                                          prev.map((r) =>
                                            r.rowId === row.rowId
                                              ? {
                                                  ...r,
                                                  newItemCategory: e.target
                                                    .value as Product['category'],
                                                }
                                              : r
                                          )
                                        )
                                      }
                                      className="w-full px-2 py-1 text-[11px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                                    >
                                      <option value="accessories">
                                        Accessories
                                      </option>
                                      <option value="spare_parts">
                                        Spare Parts
                                      </option>
                                      <option value="phones">Phones</option>
                                      <option value="services">Services</option>
                                    </select>
                                  </div>
                                </div>

                                <div>
                                  <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">
                                    Model / Description
                                  </label>
                                  <input
                                    type="text"
                                    value={row.newItemModel}
                                    onChange={(e) =>
                                      setFormRows((prev) =>
                                        prev.map((r) =>
                                          r.rowId === row.rowId
                                            ? {
                                                ...r,
                                                newItemModel: e.target.value,
                                              }
                                            : r
                                        )
                                      )
                                    }
                                    placeholder="Model or description (e.g. Model A2347)"
                                    className="w-full px-2 py-1 text-[11px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                                  />
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                  <div>
                                    <div className="flex items-center justify-between mb-0.5">
                                      <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                                        SKU / Item Code
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const prefix =
                                            row.newItemCategory === 'phones'
                                              ? 'PH'
                                              : row.newItemCategory === 'spare_parts'
                                              ? 'PRT'
                                              : 'ACC';
                                          const genSku = `${prefix}-${Date.now().toString().slice(-6)}`;
                                          setFormRows((prev) =>
                                            prev.map((r) =>
                                              r.rowId === row.rowId
                                                ? { ...r, newItemSku: genSku }
                                                : r
                                            )
                                          );
                                        }}
                                        className="text-[10px] text-blue-600 font-bold hover:underline cursor-pointer"
                                      >
                                        generate
                                      </button>
                                    </div>
                                    <input
                                      type="text"
                                      value={row.newItemSku}
                                      onChange={(e) =>
                                        setFormRows((prev) =>
                                          prev.map((r) =>
                                            r.rowId === row.rowId
                                              ? {
                                                  ...r,
                                                  newItemSku: e.target.value,
                                                }
                                              : r
                                          )
                                        )
                                      }
                                      placeholder="SKU / Code"
                                      className="w-full px-2 py-1 text-[11px] font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                                    />
                                  </div>

                                  <div>
                                    <div className="flex items-center justify-between mb-0.5">
                                      <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                                        Barcode
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const excluded = formRows
                                            .map((r) => r.newItemBarcode.trim())
                                            .filter(Boolean);
                                          const genBarcode = storage.generateUniqueBarcode(
                                            '200',
                                            excluded
                                          );
                                          setFormRows((prev) =>
                                            prev.map((r) =>
                                              r.rowId === row.rowId
                                                ? { ...r, newItemBarcode: genBarcode }
                                                : r
                                            )
                                          );
                                        }}
                                        className="text-[10px] text-indigo-600 font-bold hover:underline cursor-pointer"
                                      >
                                        Auto Barcode
                                      </button>
                                    </div>
                                    <input
                                      type="text"
                                      value={row.newItemBarcode}
                                      onChange={(e) =>
                                        setFormRows((prev) =>
                                          prev.map((r) =>
                                            r.rowId === row.rowId
                                              ? {
                                                  ...r,
                                                  newItemBarcode: e.target.value,
                                                }
                                              : r
                                          )
                                        )
                                      }
                                      placeholder="Auto or custom barcode"
                                      className="w-full px-2 py-1 text-[11px] font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                                    />
                                  </div>
                                </div>

                                <div>
                                  <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">
                                    Warranty (Appears on Customer Invoice when sold)
                                  </label>
                                  <input
                                    type="text"
                                    value={row.warranty}
                                    onChange={(e) =>
                                      setFormRows((prev) =>
                                        prev.map((r) =>
                                          r.rowId === row.rowId
                                            ? { ...r, warranty: e.target.value }
                                            : r
                                        )
                                      )
                                    }
                                    placeholder="e.g., 1 Year Official Warranty"
                                    className="w-full px-2 py-1 text-[11px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                                  />
                                </div>
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-3">
                            {row.mode === 'new' ? (
                              <div className="space-y-0.5 text-[11px]">
                                <div className="text-blue-600 dark:text-blue-400 font-semibold">
                                  New Consignment Item
                                </div>
                                <div className="text-slate-500">
                                  Shop Owned: 0 pcs (Kept separate)
                                </div>
                              </div>
                            ) : selectedProd ? (
                              <div className="space-y-0.5 text-[11px]">
                                <div className="text-blue-600 dark:text-blue-400 font-medium">
                                  Shop Owned: {selectedProd.stock} pcs
                                </div>
                                <div className="text-amber-600 dark:text-amber-400 font-medium">
                                  {existingCons
                                    ? `Current Consignment (${existingCons.supplierName}): ${existingCons.remainingQuantity} pcs`
                                    : 'New Consignment line for this supplier'}
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>

                          <td className="py-3 px-3">
                            <input
                              type="number"
                              min="1"
                              step="1"
                              required
                              value={row.quantity}
                              onChange={(e) =>
                                setFormRows((prev) =>
                                  prev.map((r) =>
                                    r.rowId === row.rowId
                                      ? { ...r, quantity: e.target.value }
                                      : r
                                  )
                                )
                              }
                              className="w-full px-3 py-2 text-xs font-bold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                            />
                          </td>

                          <td className="py-3 px-3 space-y-1.5 min-w-[205px]">
                            <input
                              type="number"
                              min="0"
                              step="0.001"
                              required
                              value={row.supplierCost}
                              onChange={(e) =>
                                setFormRows((prev) =>
                                  prev.map((r) =>
                                    r.rowId === row.rowId
                                      ? { ...r, supplierCost: e.target.value }
                                      : r
                                  )
                                )
                              }
                              placeholder="0.000"
                              className="w-full px-2.5 py-1.5 text-xs font-mono font-bold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                            />
                            <div className="flex items-center gap-1">
                              <select
                                value={row.purchaseVatMode}
                                onChange={(e) => {
                                  const nextMode = e.target.value as ConsignmentVatModeType;
                                  setFormRows((prev) =>
                                    prev.map((r) =>
                                      r.rowId === row.rowId
                                        ? {
                                            ...r,
                                            purchaseVatMode: nextMode,
                                            purchaseVatRate:
                                              nextMode === 'exempt'
                                                ? '0'
                                                : r.purchaseVatRate === '0' || !r.purchaseVatRate
                                                ? String(shopDefaultVatRate)
                                                : r.purchaseVatRate,
                                          }
                                        : r
                                    )
                                  );
                                }}
                                className="flex-1 px-1.5 py-1 text-[10px] font-semibold rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200"
                              >
                                <option value="exempt">VAT Exempt (0%)</option>
                                <option value="exclusive">+ Excl. VAT</option>
                                <option value="inclusive">Incl. VAT</option>
                              </select>
                              {row.purchaseVatMode !== 'exempt' && (
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  step="0.5"
                                  value={row.purchaseVatRate}
                                  onChange={(e) =>
                                    setFormRows((prev) =>
                                      prev.map((r) =>
                                        r.rowId === row.rowId
                                          ? { ...r, purchaseVatRate: e.target.value }
                                          : r
                                      )
                                    )
                                  }
                                  className="w-14 px-1.5 py-1 text-[10px] font-mono text-center rounded-md border border-blue-200 bg-blue-50/60 text-blue-800 font-bold"
                                  title="Purchase VAT %"
                                />
                              )}
                            </div>
                            {Number(row.supplierCost || 0) > 0 && (
                              <div className="text-[10px] font-mono text-slate-500 leading-tight">
                                Excl: {formatBHD(purchCalc.unitCostExclVat)}
                                {purchCalc.vatApplicable
                                  ? ` | VAT: +${formatBHD(purchCalc.purchaseVatPerUnit)} | Incl: ${formatBHD(purchCalc.unitCostInclVat)}`
                                  : ' | Exempt (0.000 VAT)'}
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-3 space-y-1.5 min-w-[200px]">
                            <input
                              type="number"
                              min="0"
                              step="0.001"
                              required
                              value={row.sellingPrice}
                              onChange={(e) =>
                                setFormRows((prev) =>
                                  prev.map((r) =>
                                    r.rowId === row.rowId
                                      ? { ...r, sellingPrice: e.target.value }
                                      : r
                                  )
                                )
                              }
                              placeholder="0.000"
                              className="w-full px-2.5 py-1.5 text-xs font-mono font-bold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                            />
                            <div className="flex items-center gap-1">
                              <select
                                value={shopVatEnabled ? row.sellingVatMode : 'exempt'}
                                disabled={!shopVatEnabled}
                                onChange={(e) => {
                                  const nextMode = e.target.value as ConsignmentVatModeType;
                                  setFormRows((prev) =>
                                    prev.map((r) =>
                                      r.rowId === row.rowId
                                        ? {
                                            ...r,
                                            sellingVatMode: nextMode,
                                            sellingVatRate:
                                              nextMode === 'exempt'
                                                ? '0'
                                                : r.sellingVatRate === '0' || !r.sellingVatRate
                                                ? String(shopDefaultVatRate)
                                                : r.sellingVatRate,
                                          }
                                        : r
                                    )
                                  );
                                }}
                                className="flex-1 px-1.5 py-1 text-[10px] font-semibold rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 disabled:opacity-60"
                              >
                                <option value="exclusive">Sale + VAT (Excl)</option>
                                <option value="inclusive">Sale Incl VAT</option>
                                <option value="exempt">Sale Exempt (0%)</option>
                              </select>
                              {shopVatEnabled && row.sellingVatMode !== 'exempt' && (
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  step="0.5"
                                  value={row.sellingVatRate}
                                  onChange={(e) =>
                                    setFormRows((prev) =>
                                      prev.map((r) =>
                                        r.rowId === row.rowId
                                          ? { ...r, sellingVatRate: e.target.value }
                                          : r
                                      )
                                    )
                                  }
                                  className="w-14 px-1.5 py-1 text-[10px] font-mono text-center rounded-md border border-indigo-200 bg-indigo-50/60 text-indigo-800 font-bold"
                                  title="Selling VAT %"
                                />
                              )}
                            </div>
                            {Number(row.sellingPrice || 0) > 0 && (
                              <div className="text-[10px] font-mono text-slate-500 leading-tight">
                                Net: {formatBHD(sellCalc.sellingPriceExclVat)}
                                {sellCalc.vatApplicable
                                  ? ` | Incl ${sellCalc.vatRate}%: ${formatBHD(sellCalc.sellingPriceInclVat)}`
                                  : ' | Exempt'}
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-3 font-semibold">
                            <span
                              className={
                                unitProfit >= 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600'
                              }
                            >
                              {formatBHD(unitProfit)} / pc
                            </span>
                            {Number(row.quantity || 0) > 0 && (
                              <div className="text-[10px] font-mono text-slate-500 mt-1">
                                Total: {formatBHD(purchCalc.totalPurchaseInclVat)}
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-3 text-center">
                            <button
                              type="button"
                              disabled={formRows.length <= 1}
                              onClick={() => handleRemoveRow(row.rowId)}
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-30"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Accounting Safety Notice */}
            <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex items-start gap-3 text-xs text-amber-900 dark:text-amber-200">
              <ShieldCheck className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold">
                  Strict Inventory & Accounting Separation Active:
                </div>
                <div>
                  • Saving this Consignment delivery increases ONLY Consignment
                  Stock for the selected Supplier.
                  <br />• It will NOT be recorded as a normal Purchase, will NOT
                  increase Shop-Owned inventory value, and will NOT create a
                  supplier payable until units are actually sold in POS.
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setActiveTab('tracking')}
                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold shadow-sm transition"
              >
                <Check className="w-4 h-4" />
                Save Consignment Stock
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ========================================== */}
      {/* TAB 3: SUPPLIER CONSIGNMENT ACCOUNT        */}
      {/* ========================================== */}
      {activeTab === 'statement' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Supplier Consignment Account &amp; Statements
              </h2>
              <p className="text-xs text-slate-500">
                Complete supplier consignment statement with received, sold,
                remaining, supplier cost, sales, profit, settled, and payable
                amounts.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                handleDownloadConsignmentPdf({
                  reportTitle: 'SUPPLIER CONSIGNMENT STATEMENT',
                })
              }
              disabled={isDownloadingPdf}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold shadow-sm transition self-start sm:self-auto cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{isDownloadingPdf ? 'Generating PDF...' : 'Download PDF'}</span>
            </button>
          </div>

          {supplierStatements.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-2xl p-10 text-center border border-slate-200 dark:border-slate-800">
              <p className="text-sm text-slate-500">
                No supplier consignment statements match the current filter.
              </p>
            </div>
          ) : (
            supplierStatements.map((st) => (
              <div
                key={st.supplierId}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden"
              >
                {/* Supplier Header */}
                <div className="p-5 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600 font-bold">
                      <Building2 className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        {st.supplierName} — Consignment Statement
                      </h3>
                      <p className="text-xs text-slate-500">
                        Total Consignment Items: {st.itemsCount} • Total
                        Received: {st.receivedQty} pcs • Sold: {st.soldQty} pcs
                        • Remaining Unsold: {st.remainingQty} pcs
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-right">
                      <div className="text-[10px] font-semibold uppercase text-rose-600 dark:text-rose-400">
                        Amount Payable to Supplier
                      </div>
                      <div className="text-base font-bold text-rose-700 dark:text-rose-300">
                        {formatBHD(st.payableAmount)}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isDownloadingPdf}
                      onClick={() =>
                        handleDownloadConsignmentPdf({
                          specificSupplierId: st.supplierId,
                          specificSupplierName: st.supplierName,
                          reportTitle: 'SUPPLIER CONSIGNMENT STATEMENT',
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold transition shadow-sm cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      Download PDF
                    </button>

                    <button
                      disabled={st.payableAmount <= 0.0001}
                      onClick={() => openSettlementModal(st.supplierId, 'all')}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 dark:disabled:bg-slate-800 text-white text-xs font-bold transition shadow-sm"
                    >
                      <DollarSign className="w-4 h-4" />
                      {st.payableAmount > 0.0001
                        ? 'Month-End Settle & Pay Supplier'
                        : 'All Sold Units Settled'}
                    </button>
                  </div>
                </div>

                {/* Supplier Complete Statement Summary Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 p-4 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800 text-xs">
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                    <div className="text-slate-400 text-[11px]">
                      Items Received
                    </div>
                    <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                      {st.itemsCount} items
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                    <div className="text-slate-400 text-[11px]">
                      Total Qty Received
                    </div>
                    <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                      {st.receivedQty} pcs
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                    <div className="text-slate-400 text-[11px]">
                      Total Qty Sold
                    </div>
                    <div className="font-bold text-blue-600 dark:text-blue-400 mt-0.5">
                      {st.soldQty} pcs
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                    <div className="text-slate-400 text-[11px]">
                      Total Qty Remaining
                    </div>
                    <div className="font-bold text-amber-600 dark:text-amber-400 mt-0.5">
                      {st.remainingQty} pcs
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                    <div className="text-slate-400 text-[11px]">
                      Supplier Cost (Sold)
                    </div>
                    <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                      {formatBHD(st.soldCostTotal)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                    <div className="text-slate-400 text-[11px]">
                      Consignment Sales
                    </div>
                    <div className="font-bold text-indigo-600 dark:text-indigo-400 mt-0.5">
                      {formatBHD(st.salesTotal)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/30">
                    <div className="text-emerald-700 dark:text-emerald-400 text-[11px]">
                      Consignment Profit
                    </div>
                    <div className="font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                      {formatBHD(st.consignmentProfit)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-rose-50/60 dark:bg-rose-950/30">
                    <div className="text-rose-700 dark:text-rose-400 text-[11px]">
                      Unpaid Payable
                    </div>
                    <div className="font-bold text-rose-600 dark:text-rose-400 mt-0.5">
                      {formatBHD(st.payableAmount)}
                    </div>
                  </div>
                </div>

                {/* Items Breakdown for this supplier */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-400 bg-slate-50/40 dark:bg-slate-800/20">
                        <th className="py-2.5 px-4">Item</th>
                        <th className="py-2.5 px-3 text-center">Received</th>
                        <th className="py-2.5 px-3 text-center">Sold</th>
                        <th className="py-2.5 px-3 text-center">Settled</th>
                        <th className="py-2.5 px-3 text-center">
                          Remaining Stock
                        </th>
                        <th className="py-2.5 px-3 text-right">Cost/Unit</th>
                        <th className="py-2.5 px-3 text-right">Price/Unit</th>
                        <th className="py-2.5 px-3 text-right">Sold Cost</th>
                        <th className="py-2.5 px-3 text-right">Sales Total</th>
                        <th className="py-2.5 px-3 text-right">Profit</th>
                        <th className="py-2.5 px-4 text-right">
                          Current Payable
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {st.stocks.map((item) => (
                        <tr key={item.id}>
                          <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">
                            {item.productName}{' '}
                            {item.sku && (
                              <span className="text-slate-400 font-normal">
                                ({item.sku})
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            {item.receivedQuantity}
                          </td>
                          <td className="py-2.5 px-3 text-center font-semibold text-blue-600">
                            {item.soldQuantity}
                          </td>
                          <td className="py-2.5 px-3 text-center text-emerald-600">
                            {item.settledQuantity}
                          </td>
                          <td className="py-2.5 px-3 text-center font-bold text-amber-600">
                            {item.remainingQuantity}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {formatBHD(item.supplierCost)}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {formatBHD(item.sellingPrice)}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {formatBHD(item.soldCostTotal)}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {formatBHD(item.salesTotal)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold text-emerald-600">
                            {formatBHD(item.consignmentProfit)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-bold text-rose-600">
                            {formatBHD(item.supplierPayable)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Supplier Settlement History Mini-Section */}
                {st.settlements.length > 0 && (
                  <div className="p-4 bg-emerald-50/20 dark:bg-emerald-950/10 border-t border-slate-200 dark:border-slate-800">
                    <div className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                      Settlement History ({st.settlements.length})
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {st.settlements.map((sItem) => (
                        <div
                          key={sItem.id}
                          className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs"
                        >
                          <div>
                            <div className="font-bold text-slate-900 dark:text-white">
                              {sItem.settlementNumber} • {sItem.date}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Settled {sItem.totalSoldUnitsSettled} sold pcs •
                              Method: {sItem.paymentMethod.toUpperCase()}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="font-bold text-emerald-600">
                              Paid {formatBHD(sItem.paidAmount)}
                            </div>
                            <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-semibold uppercase">
                              {sItem.status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* ========================================== */}
      {/* TAB 4: SETTLEMENT HISTORY                  */}
      {/* ========================================== */}
      {activeTab === 'settlements' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Month-End Supplier Consignment Settlements
            </h2>
            <p className="text-xs text-slate-500">
              Each settlement pays the supplier only for sold units while
              leaving unsold consignment quantities intact.
            </p>
          </div>

          {filteredSettlements.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No settlements recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-[11px] font-bold uppercase text-slate-500">
                    <th className="py-3 px-4">Settlement #</th>
                    <th className="py-3 px-4">Date / Period</th>
                    <th className="py-3 px-4">Supplier</th>
                    <th className="py-3 px-4">Items Settled</th>
                    <th className="py-3 px-3 text-center">Sold Units Paid</th>
                    <th className="py-3 px-3 text-right">Amount Paid</th>
                    <th className="py-3 px-3">Payment Method</th>
                    <th className="py-3 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredSettlements.map((st) => (
                    <tr key={st.id}>
                      <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-white">
                        {st.settlementNumber}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">
                        <div>{st.date}</div>
                        <div className="text-[10px] text-slate-400">
                          Period: {st.periodMonth}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-slate-900 dark:text-white">
                        {st.supplierName}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="space-y-0.5">
                          {st.items.map((it, idx) => (
                            <div key={idx} className="text-[11px]">
                              <span className="font-semibold">
                                {it.productName}
                              </span>
                              : {it.quantitySettled} sold pcs (
                              {formatBHD(it.payableAmount)}) —{' '}
                              <span className="text-amber-600">
                                Remaining unsold: {it.remainingStockAfter} pcs
                              </span>
                            </div>
                          ))}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-center font-bold text-blue-600">
                        {st.totalSoldUnitsSettled} pcs
                      </td>
                      <td className="py-3.5 px-3 text-right font-bold text-emerald-600">
                        {formatBHD(st.paidAmount)}
                      </td>
                      <td className="py-3.5 px-3 uppercase font-medium text-slate-600 dark:text-slate-300">
                        {st.paymentMethod.replace('_', ' ')}
                      </td>
                      <td className="py-3.5 px-3">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                          {st.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ========================================== */}
      {/* TAB 5: CONSIGNMENT SALES & STOCK LOGS      */}
      {/* ========================================== */}
      {activeTab === 'logs' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Consignment Sales via Normal Invoices */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Consignment Sales Linked to Normal Invoices (
                {filteredConsignmentSales.length})
              </h3>
              <p className="text-xs text-slate-500">
                Sold through normal POS invoices without deducting Shop-Owned
                stock.
              </p>
            </div>
            <div className="overflow-x-auto max-h-96">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-[10px] uppercase font-bold text-slate-500">
                    <th className="py-2.5 px-3">Invoice #</th>
                    <th className="py-2.5 px-3">Supplier & Item</th>
                    <th className="py-2.5 px-2 text-center">Qty</th>
                    <th className="py-2.5 px-2 text-right">Cost</th>
                    <th className="py-2.5 px-2 text-right">Sale</th>
                    <th className="py-2.5 px-2 text-right">Profit</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredConsignmentSales.map((link) => (
                    <tr key={link.id}>
                      <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white">
                        <div>{link.invoiceNumber}</div>
                        <div className="text-[10px] text-slate-400">
                          {link.date}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {link.productName}
                        </div>
                        <div className="text-[10px] text-amber-600">
                          {link.supplierName}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-center font-bold">
                        {link.quantity}
                      </td>
                      <td className="py-2.5 px-2 text-right">
                        {formatBHD(link.soldCostTotal)}
                      </td>
                      <td className="py-2.5 px-2 text-right">
                        {formatBHD(link.salesTotal)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-bold text-emerald-600">
                        {formatBHD(link.consignmentProfit)}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            link.isSettled
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {link.isSettled ? 'Settled' : 'Payable'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Consignment Stock Activity Log */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Consignment Stock Movement Log ({filteredConsignmentLogs.length})
              </h3>
              <p className="text-xs text-slate-500">
                Complete audit trail of deliveries, replenishments, POS sales,
                and settlements.
              </p>
            </div>
            <div className="overflow-x-auto max-h-96">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-[10px] uppercase font-bold text-slate-500">
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Supplier / Item</th>
                    <th className="py-2.5 px-3">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredConsignmentLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">
                        {log.date}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {log.type}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {log.productName}
                        </div>
                        <div className="text-[10px] text-amber-600">
                          {log.supplierName}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">
                        {log.notes}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* MODAL: MONTH-END SUPPLIER SETTLEMENT       */}
      {/* ========================================== */}
      {settlementModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-lg w-full p-6 shadow-xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Month-End Consignment Supplier Settlement
                </h3>
                <p className="text-xs text-slate-500">
                  Pay supplier ONLY for sold quantities. Unsold quantities remain
                  in Consignment Stock.
                </p>
              </div>
              <button
                onClick={() => setSettlementModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmSettlement} className="space-y-4">
              {(() => {
                const sup = suppliers.find((s) => s.id === settleSupplierId);
                const payableItems = consignmentStocks.filter(
                  (cs) =>
                    cs.supplierId === settleSupplierId &&
                    cs.supplierPayable > 0.0001 &&
                    (settleStockIdFilter === 'all' ||
                      cs.id === settleStockIdFilter)
                );
                const totalUnsettledUnits = payableItems.reduce(
                  (s, c) => s + Math.max(0, c.soldQuantity - c.settledQuantity),
                  0
                );
                const totalRemainingStock = payableItems.reduce(
                  (s, c) => s + c.remainingQuantity,
                  0
                );
                const maxPayable = Number(
                  payableItems
                    .reduce((s, c) => s + c.supplierPayable, 0)
                    .toFixed(3)
                );

                return (
                  <>
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2 text-xs">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Supplier:</span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {sup?.companyName}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">
                          Unsettled Sold Units to Settle:
                        </span>
                        <span className="font-bold text-blue-600">
                          {totalUnsettledUnits} pcs
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">
                          Remaining Unsold Consignment Stock (Kept):
                        </span>
                        <span className="font-bold text-amber-600">
                          {totalRemainingStock} pcs
                        </span>
                      </div>
                      <div className="flex justify-between border-t border-slate-200 dark:border-slate-700 pt-2">
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          Total Supplier Payable Due:
                        </span>
                        <span className="font-bold text-rose-600 text-sm">
                          {formatBHD(maxPayable)}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Settlement Amount (BHD) *
                        </label>
                        <input
                          type="number"
                          step="0.001"
                          min="0.001"
                          max={maxPayable}
                          required
                          value={settleAmount}
                          onChange={(e) => setSettleAmount(e.target.value)}
                          className="w-full px-3 py-2 text-sm font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Payment Method *
                        </label>
                        <select
                          value={settleMethod}
                          onChange={(e) =>
                            setSettleMethod(e.target.value as any)
                          }
                          className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                        >
                          <option value="cash">Cash</option>
                          <option value="benefit_pay">BenefitPay</option>
                          <option value="bank_transfer">Bank Transfer</option>
                          <option value="card">Card</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Settlement Date
                        </label>
                        <input
                          type="date"
                          value={settleDate}
                          onChange={(e) => setSettleDate(e.target.value)}
                          className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Settlement Period Month
                        </label>
                        <input
                          type="month"
                          value={settlePeriodMonth}
                          onChange={(e) => setSettlePeriodMonth(e.target.value)}
                          className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Notes / Reference
                      </label>
                      <input
                        type="text"
                        value={settleNotes}
                        onChange={(e) => setSettleNotes(e.target.value)}
                        placeholder="Month-end consignment settlement payment"
                        className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      />
                    </div>
                  </>
                );
              })()}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSettlementModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition"
                >
                  Confirm Settlement & Record Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* MODAL: EDIT CONSIGNMENT ITEM               */}
      {/* ========================================== */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Edit Consignment Item — {editingItem.productName}
              </h3>
              <button
                onClick={() => setEditingItem(null)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditItem} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">
                  Received Quantity (Min: {editingItem.soldQuantity} sold)
                </label>
                <input
                  type="number"
                  min={editingItem.soldQuantity}
                  required
                  value={editReceivedQty}
                  onChange={(e) => setEditReceivedQty(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="space-y-1.5">
                  <label className="block font-semibold">
                    Supplier Cost / Pc (BHD)
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    required
                    value={editSupplierCost}
                    onChange={(e) => setEditSupplierCost(e.target.value)}
                    className="w-full px-3 py-2 font-mono font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                  <div className="flex items-center gap-1.5">
                    <select
                      value={editPurchaseVatMode}
                      onChange={(e) => {
                        const mode = e.target.value as ConsignmentVatModeType;
                        setEditPurchaseVatMode(mode);
                        if (mode === 'exempt') setEditPurchaseVatRate('0');
                        else if (editPurchaseVatRate === '0' || !editPurchaseVatRate)
                          setEditPurchaseVatRate(String(shopDefaultVatRate));
                      }}
                      className="flex-1 px-2 py-1.5 text-[11px] font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    >
                      <option value="exempt">Purchase Exempt (0%)</option>
                      <option value="exclusive">Purchase + VAT (Excl)</option>
                      <option value="inclusive">Purchase Incl VAT</option>
                    </select>
                    {editPurchaseVatMode !== 'exempt' && (
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        value={editPurchaseVatRate}
                        onChange={(e) => setEditPurchaseVatRate(e.target.value)}
                        className="w-16 px-2 py-1.5 text-[11px] font-mono font-bold text-center rounded-lg border border-blue-200 bg-blue-50 text-blue-800"
                      />
                    )}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="block font-semibold">
                    Selling Price / Pc (BHD)
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    required
                    value={editSellingPrice}
                    onChange={(e) => setEditSellingPrice(e.target.value)}
                    className="w-full px-3 py-2 font-mono font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                  <div className="flex items-center gap-1.5">
                    <select
                      value={shopVatEnabled ? editSellingVatMode : 'exempt'}
                      disabled={!shopVatEnabled}
                      onChange={(e) => {
                        const mode = e.target.value as ConsignmentVatModeType;
                        setEditSellingVatMode(mode);
                        if (mode === 'exempt') setEditSellingVatRate('0');
                        else if (editSellingVatRate === '0' || !editSellingVatRate)
                          setEditSellingVatRate(String(shopDefaultVatRate));
                      }}
                      className="flex-1 px-2 py-1.5 text-[11px] font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-60"
                    >
                      <option value="exclusive">Sale + VAT (Excl)</option>
                      <option value="inclusive">Sale Incl VAT</option>
                      <option value="exempt">Sale Exempt (0%)</option>
                    </select>
                    {shopVatEnabled && editSellingVatMode !== 'exempt' && (
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        value={editSellingVatRate}
                        onChange={(e) => setEditSellingVatRate(e.target.value)}
                        className="w-16 px-2 py-1.5 text-[11px] font-mono font-bold text-center rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-800"
                      />
                    )}
                  </div>
                </div>
              </div>
              {(() => {
                const pCalc = computeConsignmentPurchaseVat({
                  quantity: Math.max(1, Number(editReceivedQty) || 1),
                  enteredUnitCost: Number(editSupplierCost || 0),
                  vatApplicable: editPurchaseVatMode !== 'exempt',
                  vatMode: editPurchaseVatMode,
                  vatRate: Number(editPurchaseVatRate || shopDefaultVatRate),
                });
                const sCalc = computeConsignmentSellingVat({
                  enteredSellingPrice: Number(editSellingPrice || 0),
                  sellingVatApplicable: shopVatEnabled && editSellingVatMode !== 'exempt',
                  sellingVatMode: editSellingVatMode,
                  vatRate: Number(editSellingVatRate || shopDefaultVatRate),
                  shopVatEnabled,
                });
                return (
                  <div className="p-2.5 rounded-xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 text-[11px] font-mono space-y-0.5 text-slate-700 dark:text-slate-200">
                    <div>
                      Purchase: Excl {formatBHD(pCalc.unitCostExclVat)} + VAT {formatBHD(pCalc.purchaseVatPerUnit)} = Incl {formatBHD(pCalc.unitCostInclVat)}/pc (Total VAT: {formatBHD(pCalc.totalPurchaseVat)})
                    </div>
                    <div>
                      Selling: Net {formatBHD(sCalc.sellingPriceExclVat)} + VAT {formatBHD(sCalc.sellingVatPerUnit)} = Incl {formatBHD(sCalc.sellingPriceInclVat)}/pc
                    </div>
                  </div>
                );
              })()}
              <div>
                <label className="block font-semibold mb-1">Received Date</label>
                <input
                  type="date"
                  value={editReceivedDate}
                  onChange={(e) => setEditReceivedDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">SKU / Item Code</label>
                  <input
                    type="text"
                    value={editSku}
                    onChange={(e) => setEditSku(e.target.value)}
                    placeholder="SKU / Code"
                    className="w-full px-3 py-2 font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-semibold">Barcode</label>
                    <span className="text-[10px] text-slate-400">Manual edit only</span>
                  </div>
                  <input
                    type="text"
                    value={editBarcode}
                    onChange={(e) => {
                      setEditBarcode(e.target.value);
                      if (editModalError) setEditModalError(null);
                    }}
                    placeholder="Barcode"
                    className={`w-full px-3 py-2 font-mono rounded-xl border bg-white dark:bg-slate-800 ${
                      editModalError
                        ? 'border-rose-400 text-rose-800'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  />
                  {editModalError && (
                    <p className="text-[11px] font-semibold text-rose-600 mt-1">
                      {editModalError}
                    </p>
                  )}
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">
                  Warranty (Shown on Customer Invoice when sold)
                </label>
                <input
                  type="text"
                  value={editWarranty}
                  onChange={(e) => setEditWarranty(e.target.value)}
                  placeholder="e.g., 1 Year Official Warranty"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Notes</label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-amber-600 text-white font-bold"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* MODAL: QUICK CREATE SUPPLIER               */}
      {/* ========================================== */}
      {showNewSupplierModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Add Supplier for Consignment
              </h3>
              <button
                onClick={() => setShowNewSupplierModal(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleQuickCreateSupplier} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">
                  Supplier / Company Name *
                </label>
                <input
                  type="text"
                  required
                  value={newSupplierName}
                  onChange={(e) => setNewSupplierName(e.target.value)}
                  placeholder="e.g., Test Supplier"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">
                  Contact Person
                </label>
                <input
                  type="text"
                  value={newSupplierContact}
                  onChange={(e) => setNewSupplierContact(e.target.value)}
                  placeholder="Contact Name"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Phone Number</label>
                <input
                  type="text"
                  value={newSupplierPhone}
                  onChange={(e) => setNewSupplierPhone(e.target.value)}
                  placeholder="+973 ..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewSupplierModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-amber-600 text-white font-bold"
                >
                  Save Supplier
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* MODAL: NEW CONSIGNMENT ITEM                */}
      {/* ========================================== */}
      {showNewConsignmentItemModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-2xl w-full max-h-[94vh] flex flex-col shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 bg-gradient-to-r from-slate-900 to-slate-800 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
                  <PackagePlus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-white tracking-tight">
                    New Consignment Item
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    Item details, SKU, Auto/Custom Barcode, Warranty, Supplier &amp; Consignment Pricing (Shop-Owned stock = 0 pcs)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowNewConsignmentItemModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700/60 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleCreateNewConsignmentItemFromModal}
              className="flex-1 overflow-y-auto p-5 space-y-4 text-xs"
            >
              {/* 1. Item Name & Supplier */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                    Item Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={modalItemName}
                    onChange={(e) => setModalItemName(e.target.value)}
                    placeholder="e.g., Anker 20W Fast Charger Adapter"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 focus:bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                    Supplier
                  </label>
                  <select
                    value={formSupplierId}
                    onChange={(e) => setFormSupplierId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 focus:bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold"
                  >
                    <option value="">-- Select Supplier (Optional) --</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.companyName} {s.phone ? `(${s.phone})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 2. Brand, Model/Description & Category */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                    Brand
                  </label>
                  <input
                    type="text"
                    value={modalItemBrand}
                    onChange={(e) => setModalItemBrand(e.target.value)}
                    placeholder="e.g., Apple / Anker"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 focus:bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                    Model / Description
                  </label>
                  <input
                    type="text"
                    value={modalItemModel}
                    onChange={(e) => setModalItemModel(e.target.value)}
                    placeholder="e.g., Model A2347 / Type-C PD"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 focus:bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                    Category *
                  </label>
                  <select
                    value={modalItemCategory}
                    onChange={(e) =>
                      setModalItemCategory(e.target.value as Product['category'])
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 focus:bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-bold"
                  >
                    <option value="accessories">🎧 Accessories</option>
                    <option value="spare_parts">🔧 Spare Parts</option>
                    <option value="phones">📱 Mobile Phones</option>
                    <option value="services">🛠️ Services</option>
                  </select>
                </div>
              </div>

              {/* 3. SKU / Item Code & Barcode (Same Barcode Generation as New Purchase) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1 flex items-center justify-between">
                    <span>SKU / Item Code</span>
                    <button
                      type="button"
                      onClick={handleAutoGenerateModalSku}
                      className="text-[10px] text-blue-600 hover:text-blue-800 font-bold lowercase cursor-pointer"
                    >
                      generate
                    </button>
                  </label>
                  <div className="relative">
                    <Hash className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={modalItemSku}
                      onChange={(e) => setModalItemSku(e.target.value)}
                      placeholder="e.g. SKU-10293"
                      className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 focus:bg-white dark:bg-slate-800 font-mono font-bold text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1 flex items-center justify-between">
                    <span>Barcode / Assign Code</span>
                    <span className="text-[10px] text-slate-400 font-normal">
                      Auto or Custom
                    </span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <Barcode className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={modalItemBarcode}
                        onChange={(e) => setModalItemBarcode(e.target.value)}
                        placeholder="Scan, enter custom, or click Auto..."
                        className={`w-full pl-9 pr-3 py-2 rounded-xl border font-mono font-bold bg-slate-50 focus:bg-white dark:bg-slate-800 ${
                          duplicateModalBarcodeWarning
                            ? 'border-rose-400 text-rose-800 bg-rose-50/50'
                            : 'border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white'
                        }`}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleAutoGenerateModalBarcode}
                      className="px-2.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0 transition-colors shadow-2xs"
                      title="Generate unique EAN-13 barcode"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Auto</span>
                    </button>
                  </div>
                </div>
              </div>

              {duplicateModalBarcodeWarning && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-[11px] font-bold flex items-center gap-2">
                  <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                  <span>{duplicateModalBarcodeWarning}</span>
                </div>
              )}

              {/* 4. Warranty Information (Automatically appears on Customer Invoice when sold) */}
              <div className="p-3 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/60 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="font-bold text-emerald-900 dark:text-emerald-300 uppercase tracking-wider flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    <span>Warranty Period (Printed on Customer Invoice when sold)</span>
                  </label>
                  <div className="flex flex-wrap items-center gap-1">
                    {[
                      '1 Year Warranty',
                      '6 Months Warranty',
                      '3 Months Warranty',
                      '1 Month Warranty',
                      '',
                    ].map((preset) => (
                      <button
                        key={preset || 'none'}
                        type="button"
                        onClick={() => setModalItemWarranty(preset)}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                          modalItemWarranty === preset
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-emerald-50'
                        }`}
                      >
                        {preset || 'No Warranty'}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="text"
                  value={modalItemWarranty}
                  onChange={(e) => setModalItemWarranty(e.target.value)}
                  placeholder="e.g., 1 Year Official Warranty (Leave blank if no warranty)"
                  className="w-full px-3.5 py-2 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-medium"
                />
              </div>

              {/* 5. Pricing & VAT Configuration: Supplier Cost & Selling Price */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700">
                <div className="space-y-2">
                  <label className="block font-extrabold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                    Supplier Cost (BHD) *
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-slate-500">
                      BD
                    </span>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={modalItemSupplierCost}
                      onChange={(e) => setModalItemSupplierCost(e.target.value)}
                      placeholder="0.000"
                      className="w-full pl-10 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 font-mono font-bold text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={modalItemPurchaseVatMode}
                      onChange={(e) => {
                        const mode = e.target.value as ConsignmentVatModeType;
                        setModalItemPurchaseVatMode(mode);
                        if (mode === 'exempt') setModalItemPurchaseVatRate('0');
                        else if (modalItemPurchaseVatRate === '0' || !modalItemPurchaseVatRate)
                          setModalItemPurchaseVatRate(String(shopDefaultVatRate));
                      }}
                      className="flex-1 px-2 py-1.5 text-[11px] font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                    >
                      <option value="exempt">Purchase VAT Exempt (0%)</option>
                      <option value="exclusive">Purchase + VAT (Exclusive)</option>
                      <option value="inclusive">Purchase Incl. VAT (Inclusive)</option>
                    </select>
                    {modalItemPurchaseVatMode !== 'exempt' && (
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        value={modalItemPurchaseVatRate}
                        onChange={(e) => setModalItemPurchaseVatRate(e.target.value)}
                        className="w-16 px-2 py-1.5 text-[11px] font-mono font-bold text-center rounded-lg border border-blue-200 bg-blue-50 text-blue-800"
                        title="Purchase VAT Rate %"
                      />
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block font-extrabold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center justify-between">
                    <span>Selling Price (BHD) *</span>
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-emerald-600">
                      BD
                    </span>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={modalItemSellingPrice}
                      onChange={(e) => setModalItemSellingPrice(e.target.value)}
                      placeholder="0.000"
                      className="w-full pl-10 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 font-mono font-bold text-emerald-700 dark:text-emerald-400"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={shopVatEnabled ? modalItemSellingVatMode : 'exempt'}
                      disabled={!shopVatEnabled}
                      onChange={(e) => {
                        const mode = e.target.value as ConsignmentVatModeType;
                        setModalItemSellingVatMode(mode);
                        if (mode === 'exempt') setModalItemSellingVatRate('0');
                        else if (modalItemSellingVatRate === '0' || !modalItemSellingVatRate)
                          setModalItemSellingVatRate(String(shopDefaultVatRate));
                      }}
                      className="flex-1 px-2 py-1.5 text-[11px] font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 disabled:opacity-60"
                    >
                      <option value="exclusive">Selling + VAT (Exclusive)</option>
                      <option value="inclusive">Selling Incl. VAT (Inclusive)</option>
                      <option value="exempt">Selling VAT Exempt (0%)</option>
                    </select>
                    {shopVatEnabled && modalItemSellingVatMode !== 'exempt' && (
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        value={modalItemSellingVatRate}
                        onChange={(e) => setModalItemSellingVatRate(e.target.value)}
                        className="w-16 px-2 py-1.5 text-[11px] font-mono font-bold text-center rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-800"
                        title="Selling VAT Rate %"
                      />
                    )}
                  </div>
                </div>
              </div>

              {(() => {
                const mQty = Math.max(1, Number(modalItemInitialQty) || 1);
                const pCalc = computeConsignmentPurchaseVat({
                  quantity: mQty,
                  enteredUnitCost: Number(modalItemSupplierCost || 0),
                  vatApplicable: modalItemPurchaseVatMode !== 'exempt',
                  vatMode: modalItemPurchaseVatMode,
                  vatRate: Number(modalItemPurchaseVatRate || shopDefaultVatRate),
                });
                const sCalc = computeConsignmentSellingVat({
                  enteredSellingPrice: Number(modalItemSellingPrice || 0),
                  sellingVatApplicable: shopVatEnabled && modalItemSellingVatMode !== 'exempt',
                  sellingVatMode: modalItemSellingVatMode,
                  vatRate: Number(modalItemSellingVatRate || shopDefaultVatRate),
                  shopVatEnabled,
                });
                const estProfitPerPc = sCalc.sellingPriceExclVat - pCalc.unitCostExclVat;
                return (
                  <div className="p-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 text-[11px] font-mono space-y-1 text-slate-700 dark:text-slate-200">
                    <div className="flex flex-wrap justify-between gap-2">
                      <span>
                        Purchase ({mQty} pcs): Excl {formatBHD(pCalc.totalPurchaseExclVat)} + VAT {formatBHD(pCalc.totalPurchaseVat)} = Total {formatBHD(pCalc.totalPurchaseInclVat)}
                      </span>
                      <span className="font-bold text-emerald-700 dark:text-emerald-400">
                        Net Profit/pc: {formatBHD(estProfitPerPc)}
                      </span>
                    </div>
                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                      Customer Selling: {formatBHD(sCalc.sellingPriceExclVat)} Excl VAT + {formatBHD(sCalc.sellingVatPerUnit)} VAT = {formatBHD(sCalc.sellingPriceInclVat)} Incl VAT
                    </div>
                  </div>
                );
              })()}

              {/* 6. Quantity, Unit & Min Stock Alert */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                    Consignment Qty *
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={modalItemInitialQty}
                    onChange={(e) => setModalItemInitialQty(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 focus:bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                    Unit
                  </label>
                  <select
                    value={modalItemUnit}
                    onChange={(e) => setModalItemUnit(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold"
                  >
                    <option value="pcs">Pieces (pcs)</option>
                    <option value="box">Box</option>
                    <option value="set">Set</option>
                    <option value="pack">Pack</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                    Min Stock Alert
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={modalItemMinStock}
                    onChange={(e) => setModalItemMinStock(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowNewConsignmentItemModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => submitNewConsignmentItemFromModal(true)}
                  className="px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-extrabold flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Barcode className="w-4 h-4" />
                  <span>Save &amp; Generate Barcode</span>
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Create &amp; Select Consignment Item</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* MODAL: BARCODE GENERATOR & PRINT           */}
      {/* ========================================== */}
      {barcodeModalOpen && (
        <BarcodePrintModal
          isOpen={barcodeModalOpen}
          onClose={() => setBarcodeModalOpen(false)}
          supplierName={barcodeModalSupplierName}
          items={barcodeModalItems}
          onUpdateItemBarcode={(idx, newBarcode, newPrice, newSku) => {
            setBarcodeModalItems((prev) =>
              prev.map((it, i) =>
                i === idx
                  ? {
                      ...it,
                      barcode: newBarcode,
                      ...(newPrice !== undefined ? { sellingPrice: newPrice } : {}),
                      ...(newSku !== undefined ? { sku: newSku } : {}),
                    }
                  : it
              )
            );
          }}
        />
      )}

      <ConfirmDeleteModal
        isOpen={Boolean(consignmentItemToDelete)}
        title="Delete Consignment Record"
        itemName={consignmentItemToDelete?.productName}
        details={
          consignmentItemToDelete
            ? `Supplier: ${consignmentItemToDelete.supplierName} • Remaining Qty: ${consignmentItemToDelete.remainingQuantity} pcs`
            : undefined
        }
        isDeleting={isDeletingConsignment}
        onCancel={() => setConsignmentItemToDelete(null)}
        onConfirm={handleConfirmDeleteConsignmentItem}
      />
    </div>
  );
};
