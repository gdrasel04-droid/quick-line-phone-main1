import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  Filter,
  ArrowUpRight,
  ArrowDown,
  Plus,
  Printer,
  FileSpreadsheet,
  MoreVertical,
  Sliders,
  X,
  Building2,
  AlertTriangle,
  ChevronDown,
  CheckCircle2,
  Calendar as CalendarIcon,
  RotateCcw,
  Receipt,
  FileText,
  DollarSign,
  Copy,
  Trash2,
  Eye,
  CreditCard,
  History as HistoryIcon,
  ShoppingCart,
  User,
  Clock,
  Package,
  Sparkles,
  Barcode,
} from 'lucide-react';
import { Product, PurchaseOrder, Sale, StockMovement, SaleItem } from '../../../types';
import { formatBHD, getRolePermissionsForUser } from '../../../services/storage';
import { useStorage } from '../../../hooks/useStorage';
import { PrintInvoiceModal } from '../../../components/common/PrintInvoiceModal';
import { ConfirmDeleteModal } from '../../../components/common/ConfirmDeleteModal';
import {
  generateInvoicePdfBlob,
  downloadPdfBlob,
} from '../../../utils/invoicePdfGenerator';
import {
  downloadItemTransactionStatementPdf,
} from '../../../utils/statementPdfGenerator';
import {
  formatBahrainDateTime,
  getBahrainNowDate,
  getBahrainNowDateTimeFull,
  getBahrainNowTime,
} from '../../../utils/dateUtils';
import {
  buildItemTransactionHistory,
  computeItemHistorySummary,
  ItemTransactionHistoryEntry,
} from '../utils/itemHistoryHelper';

interface ItemHistoryAdjustmentViewProps {
  products: Product[];
  movements: StockMovement[];
  sales?: Sale[];
  purchases?: PurchaseOrder[];
  selectedProductId?: string;
  onSelectProduct?: (productId: string | undefined) => void;
  onStartAdjustment?: (product: Product) => void;
  onNavigate?: (mod: any, tabOrId?: string) => void;
  onOpenNewSale?: () => void;
  onOpenNewPurchase?: () => void;
}

export const ItemHistoryAdjustmentView: React.FC<ItemHistoryAdjustmentViewProps> = ({
  products,
  movements,
  sales: propsSales,
  purchases: propsPurchases,
  selectedProductId,
  onSelectProduct,
  onStartAdjustment,
  onNavigate,
  onOpenNewSale,
  onOpenNewPurchase,
}) => {
  const { state, storage } = useStorage();
  const activeUser = storage.getActiveUser();
  const currentShopId = storage.getActiveShopId();
  const isSuperAdmin = storage.isSuperAdmin();

  // Role permissions check for Stock Management
  const permissions = storage.getUserPermissions(activeUser);
  const canViewCostAndProfit = permissions.canViewProfitAndCost;
  const canEditPricesAndStock =
    permissions.isSuperAdmin || permissions.isAdmin || permissions.canEditProductPricesAndStock;
  const canEditTx = permissions.isSuperAdmin || permissions.isAdmin || permissions.actions?.edit;
  const canDeleteItemOrTx =
    permissions.isSuperAdmin || permissions.isAdmin || permissions.canDeleteRecords;
  const canCreateItem = storage.hasFeatureAccess('action.inventory_add_edit');
  const canAdjustTab = storage.isTabAllowed('item_history_adjustment', 'stock_adjustment');
  const canHistoryTab = storage.isTabAllowed('item_history_adjustment', 'movement_history');
  const canManageStock = canEditPricesAndStock && canAdjustTab;

  // Combine props and global state for resilient transaction lookup
  const effectiveSales = useMemo(() => {
    const list = [...(propsSales || []), ...(state.sales || [])];
    const map = new Map<string, Sale>();
    list.forEach((s) => map.set(s.id, s));
    return Array.from(map.values());
  }, [propsSales, state.sales]);

  const effectivePurchases = useMemo(() => {
    const list = [...(propsPurchases || []), ...(state.purchases || [])];
    const map = new Map<string, PurchaseOrder>();
    list.forEach((p) => map.set(p.id, p));
    return Array.from(map.values());
  }, [propsPurchases, state.purchases]);

  const effectiveMovements = movements || state.stock_movements || [];
  const effectiveConsignmentStocks = state.consignment_stocks || [];
  const effectiveConsignmentBatches = state.consignment_batches || [];
  const effectiveConsignmentSales = state.consignment_sales || [];
  const effectiveConsignmentLogs = state.consignment_logs || [];

  // Map consignment presence & supplier names per product for list badges and search
  const productConsignmentMeta = useMemo(() => {
    const map = new Map<
      string,
      { hasConsignment: boolean; remainingQty: number; receivedQty: number; suppliers: string[] }
    >();
    const ensure = (pid: string) => {
      let cur = map.get(pid);
      if (!cur) {
        cur = { hasConsignment: false, remainingQty: 0, receivedQty: 0, suppliers: [] };
        map.set(pid, cur);
      }
      return cur;
    };

    effectiveConsignmentStocks.forEach((cs) => {
      if (!cs.productId) return;
      const cur = ensure(cs.productId);
      cur.hasConsignment = true;
      cur.receivedQty += Number(cs.receivedQuantity) || 0;
      const rem =
        typeof cs.remainingQuantity === 'number'
          ? cs.remainingQuantity
          : Math.max(0, (cs.receivedQuantity || 0) - (cs.soldQuantity || 0) + (cs.returnedQuantity || 0));
      cur.remainingQty += Math.max(0, rem);
      if (cs.supplierName && !cur.suppliers.includes(cs.supplierName)) {
        cur.suppliers.push(cs.supplierName);
      }
    });

    effectiveConsignmentBatches.forEach((b) => {
      if (!b.productId) return;
      const cur = ensure(b.productId);
      cur.hasConsignment = true;
      if (b.supplierName && !cur.suppliers.includes(b.supplierName)) {
        cur.suppliers.push(b.supplierName);
      }
    });

    return map;
  }, [effectiveConsignmentStocks, effectiveConsignmentBatches]);

  // Active sub-tab under top bar: PRODUCTS, SERVICES, CATEGORY, UNITS
  const [activeSubTab, setActiveSubTab] = useState<'PRODUCTS' | 'SERVICES' | 'CATEGORY' | 'UNITS'>('PRODUCTS');

  // Search in global top bar ("Search Transactions")
  const [topTxSearch, setTopTxSearch] = useState('');

  // Search in transactions table
  const [tableTxSearch, setTableTxSearch] = useState('');

  // Search in Left Master Items list
  const [itemSearchTerm, setItemSearchTerm] = useState('');

  // Selected item ID: default to first product if none selected
  const [internalSelectedId, setInternalSelectedId] = useState<string>(() => {
    if (selectedProductId) return selectedProductId;
    return products.length > 0 ? products[0].id : '';
  });

  // 3-Dots dropdown state
  const [activeItemMenuId, setActiveItemMenuId] = useState<string | null>(null);
  const [activeTxMenuId, setActiveTxMenuId] = useState<string | null>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  // Close menus on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('[data-dropdown-container]')) {
        setActiveItemMenuId(null);
        setActiveTxMenuId(null);
      }
    };
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  // Sync external prop changes
  useEffect(() => {
    if (selectedProductId) {
      setInternalSelectedId(selectedProductId);
    }
  }, [selectedProductId]);

  // Keep internal selection valid if products change
  useEffect(() => {
    if (!internalSelectedId && products.length > 0) {
      setInternalSelectedId(products[0].id);
    }
  }, [products, internalSelectedId]);

  const handleSelectProduct = (id: string) => {
    setInternalSelectedId(id);
    if (onSelectProduct) {
      onSelectProduct(id);
    }
  };

  const selectedProduct = useMemo(() => {
    return products.find((p) => p.id === internalSelectedId) || products[0];
  }, [products, internalSelectedId]);

  // Filter products for the left column based on subTab and itemSearchTerm (including consignment keywords & suppliers)
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      // Sub-tab filter
      if (activeSubTab === 'SERVICES') {
        const cat = (p.category || '').toLowerCase();
        if (!cat.includes('service') && !cat.includes('repair')) return false;
      }

      // Text search
      if (!itemSearchTerm.trim()) return true;
      const q = itemSearchTerm.toLowerCase().trim();
      const code = (p.sku || p.barcode || '').toLowerCase();
      const name = (p.name || '').toLowerCase();
      const consMeta = productConsignmentMeta.get(p.id);
      const matchesConsignmentTag = consMeta?.hasConsignment && 'consignment'.includes(q);
      const matchesConsignmentSupplier = consMeta?.suppliers.some((s) =>
        s.toLowerCase().includes(q)
      );
      return code.includes(q) || name.includes(q) || Boolean(matchesConsignmentTag) || Boolean(matchesConsignmentSupplier);
    });
  }, [products, activeSubTab, itemSearchTerm, productConsignmentMeta]);

  // Toast notification
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((cur) => (cur === msg ? null : cur));
    }, 4000);
  };

  // --------------------------------------------------------------------------
  // Modals State
  // --------------------------------------------------------------------------
  // 1. Stock Adjustment Modal (Matches Image 3, with Reduce Stock OFF by default!)
  const [isAdjustmentModalOpen, setIsAdjustmentModalOpen] = useState(false);
  const [adjustmentTargetProduct, setAdjustmentTargetProduct] = useState<Product | null>(null);
  const [adjType, setAdjType] = useState<'add' | 'reduce'>('add'); // Defaults to 'add' (Reduce Stock is OFF by default)
  const [adjTotalQty, setAdjTotalQty] = useState<string>('');
  const [adjAtPrice, setAdjAtPrice] = useState<string>('');
  const [adjSalePrice, setAdjSalePrice] = useState<string>('');
  const [adjDetails, setAdjDetails] = useState<string>('');
  const [adjDate, setAdjDate] = useState<string>('');
  const [adjFormError, setAdjFormError] = useState<string | null>(null);

  // 2. Full Document View/Edit Modals (Opens original purchase or sale order modal with all items)
  const [selectedPurchaseForView, setSelectedPurchaseForView] = useState<PurchaseOrder | null>(null);
  const [selectedSaleForViewDetails, setSelectedSaleForViewDetails] = useState<Sale | null>(null);
  const [selectedSaleForViewReceipt, setSelectedSaleForViewReceipt] = useState<Sale | null>(null);
  const [selectedAdjustmentForView, setSelectedAdjustmentForView] = useState<{
    entry: ItemTransactionHistoryEntry;
    movement?: StockMovement;
  } | null>(null);

  // 3. Quick Add Product Modal
  const [isQuickAddModalOpen, setIsQuickAddModalOpen] = useState(false);
  const [newItemName, setNewItemName] = useState('');
  const [newItemSku, setNewItemSku] = useState('');
  const [newItemBarcode, setNewItemBarcode] = useState('');
  const [newItemCategory, setNewItemCategory] = useState('accessories');
  const [newItemCostPrice, setNewItemCostPrice] = useState('');
  const [newItemSellingPrice, setNewItemSellingPrice] = useState('');
  const [newItemStock, setNewItemStock] = useState('');
  const [quickAddError, setQuickAddError] = useState<string | null>(null);

  // 4. Product Edit Modal (Triggered from Left Column 3-dots "View/Edit")
  const [isEditProductModalOpen, setIsEditProductModalOpen] = useState(false);
  const [editingProductItem, setEditingProductItem] = useState<Product | null>(null);
  const [editProdName, setEditProdName] = useState('');
  const [editProdSku, setEditProdSku] = useState('');
  const [editProdBarcode, setEditProdBarcode] = useState('');
  const [editProdCategory, setEditProdCategory] = useState('');
  const [editProdCostPrice, setEditProdCostPrice] = useState('');
  const [editProdSellingPrice, setEditProdSellingPrice] = useState('');
  const [editProdMinStock, setEditProdMinStock] = useState('');
  const [editProdWarranty, setEditProdWarranty] = useState('');
  const [editProdError, setEditProdError] = useState<string | null>(null);

  // 5. Payment History Modal (Triggered from Transactions 3-dots "Payment History")
  const [selectedPaymentHistoryEntry, setSelectedPaymentHistoryEntry] = useState<ItemTransactionHistoryEntry | null>(null);
  const [printModalFormat, setPrintModalFormat] = useState<'thermal' | 'a4'>('a4');
  const [saleToConvertToReturn, setSaleToConvertToReturn] = useState<Sale | null>(null);
  const [returnNotes, setReturnNotes] = useState('');

  // 6. Delete Product & Transaction Confirmations
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);
  const [pendingTxAction, setPendingTxAction] = useState<{
    type: 'cancel_sale' | 'delete_tx';
    entry: ItemTransactionHistoryEntry;
    sale?: Sale;
  } | null>(null);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const deletingGuardRef = React.useRef(false);

  const handleOpenQuickAddModal = () => {
    setNewItemName('');
    setNewItemSku('');
    setNewItemBarcode(storage.generateUniqueBarcode());
    setNewItemCategory('accessories');
    setNewItemCostPrice('');
    setNewItemSellingPrice('');
    setNewItemStock('');
    setQuickAddError(null);
    setIsQuickAddModalOpen(true);
  };

  // Open Stock Adjustment Modal explicitly targeting the passed or selected product
  const openAdjustmentModal = (prod?: Product, initialType: 'add' | 'reduce' = 'add') => {
    const target = prod || selectedProduct;
    if (!target) return;
    setAdjustmentTargetProduct(target);
    setAdjType(initialType); // Always defaults to 'add' (Reduce Stock OFF)
    setAdjTotalQty('');
    const defaultCost = target.purchasePrice ?? target.costPrice ?? 0;
    setAdjAtPrice(defaultCost > 0 ? String(defaultCost) : '');
    const defaultSale = target.sellingPrice ?? 0;
    setAdjSalePrice(defaultSale > 0 ? String(defaultSale) : '');
    setAdjDetails('');

    // Format current date in Bahrain local timezone (UTC+3) as YYYY-MM-DD
    const today = getBahrainNowDate();
    setAdjDate(today);
    setAdjFormError(null);
    setIsAdjustmentModalOpen(true);
  };

  const handleSaveStockAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    const target = adjustmentTargetProduct || selectedProduct;
    if (!target) return;

    if (!canManageStock) {
      setAdjFormError('Access Denied: You do not have permission to adjust inventory stock.');
      return;
    }

    const qty = parseFloat(adjTotalQty);
    if (isNaN(qty) || qty <= 0) {
      setAdjFormError('Please enter a valid Total Qty greater than 0.');
      return;
    }

    const currentStock = target.stock;
    if (adjType === 'reduce' && qty > currentStock) {
      setAdjFormError(
        `Cannot reduce ${qty} ${target.unit || 'pcs'}. Only ${currentStock} ${target.unit || 'pcs'} available in stock (negative stock is not supported).`
      );
      return;
    }

    const newStock = adjType === 'add' ? currentStock + qty : currentStock - qty;

    const parsedPrice = parseFloat(adjAtPrice);
    const parsedSale = parseFloat(adjSalePrice);

    // Only apply unit cost / sale price on stock increase (+) — never alter costs on reduction (-)
    const unitPrice =
      adjType === 'add'
        ? !isNaN(parsedPrice) && parsedPrice >= 0
          ? parsedPrice
          : (target.purchasePrice ?? target.costPrice ?? 0)
        : undefined;

    const unitSalePrice =
      adjType === 'add'
        ? !isNaN(parsedSale) && parsedSale >= 0
          ? parsedSale
          : (target.sellingPrice ?? 0)
        : undefined;

    const defaultReason = adjType === 'add' ? 'Stock Added / Restock' : 'Stock Reduction / Audit Discrepancy';
    const finalReason = adjDetails.trim() || defaultReason;

    // Format date with current Bahrain local time (UTC+3)
    const currentTimeStr = getBahrainNowTime();
    const formattedDateTime = `${adjDate || getBahrainNowDate()} ${currentTimeStr}`;

    const adjResult = storage.adjustProductStock(target.id, newStock, {
      reason: finalReason,
      costPrice: unitPrice,
      sellingPrice: unitSalePrice,
      dateTime: formattedDateTime,
      performedById: activeUser.id,
      performedByName: activeUser.name,
      shopId: target.shopId || currentShopId,
    });

    if (!adjResult.success) {
      setAdjFormError(adjResult.error || 'Failed to save stock adjustment.');
      return;
    }

    const diffSign = adjType === 'add' ? `+${qty}` : `-${qty}`;
    showToast(
      `Stock adjusted for "${target.name}": ${currentStock} → ${adjResult.newStock ?? newStock} (${diffSign} ${target.unit || 'pcs'}).`
    );

    setAdjFormError(null);
    setIsAdjustmentModalOpen(false);
    setAdjustmentTargetProduct(null);
  };

  const handleSaveQuickAddProduct = (e: React.FormEvent) => {
    e.preventDefault();
    setQuickAddError(null);
    if (!newItemName.trim()) {
      setQuickAddError('Item Name is required.');
      return;
    }

    const cleanBarcode = newItemBarcode.trim();
    if (cleanBarcode && !storage.isBarcodeUnique(cleanBarcode, undefined, currentShopId)) {
      setQuickAddError('This barcode already exists. Please enter a different barcode.');
      return;
    }

    const cost = parseFloat(newItemCostPrice) || 0;
    const sell = parseFloat(newItemSellingPrice) || 0;
    const stock = parseInt(newItemStock, 10) || 0;

    let newProd: Product;
    try {
      newProd = storage.addProduct({
        name: newItemName.trim(),
        sku: newItemSku.trim() || undefined,
        barcode: cleanBarcode || undefined,
        category: newItemCategory as any,
        brand: 'General',
        reorderLevel: 2,
        minimumStock: 2,
        costPrice: cost,
        purchasePrice: cost,
        sellingPrice: sell,
        stock: stock,
        quantity: stock,
        shopId: currentShopId,
      });
    } catch (err) {
      setQuickAddError(
        err instanceof Error ? err.message : 'This barcode already exists. Please enter a different barcode.'
      );
      return;
    }

    showToast(`Item "${newProd.name}" created successfully!`);
    setIsQuickAddModalOpen(false);
    setNewItemName('');
    setNewItemSku('');
    setNewItemBarcode('');
    setNewItemCostPrice('');
    setNewItemSellingPrice('');
    setNewItemStock('');
    setQuickAddError(null);
    setInternalSelectedId(newProd.id);
  };

  // Open Product Edit Modal
  const handleOpenEditProduct = (prod: Product) => {
    setEditingProductItem(prod);
    setEditProdName(prod.name);
    setEditProdSku(prod.sku || prod.code || '');
    setEditProdBarcode(prod.barcode || '');
    setEditProdCategory(String(prod.category || 'accessories'));
    setEditProdCostPrice(String(prod.purchasePrice ?? prod.costPrice ?? 0));
    setEditProdSellingPrice(String(prod.sellingPrice ?? 0));
    setEditProdMinStock(String(prod.minimumStock ?? prod.reorderLevel ?? 2));
    setEditProdWarranty(prod.warranty || '');
    setEditProdError(null);
    setIsEditProductModalOpen(true);
  };

  const handleSaveProductEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProductItem) return;
    setEditProdError(null);

    if (!editProdName.trim()) {
      setEditProdError('Item name is required.');
      return;
    }

    const cleanBarcode = editProdBarcode.trim();
    if (
      cleanBarcode &&
      !storage.isBarcodeUnique(
        cleanBarcode,
        editingProductItem.id,
        editingProductItem.shopId || currentShopId
      )
    ) {
      setEditProdError('This barcode already exists. Please enter a different barcode.');
      return;
    }

    const cost = canViewCostAndProfit
      ? parseFloat(editProdCostPrice) || 0
      : (editingProductItem.costPrice ?? editingProductItem.purchasePrice ?? 0);
    const sell = parseFloat(editProdSellingPrice) || 0;
    const minStock = parseInt(editProdMinStock, 10) || 2;

    try {
      storage.updateProduct(editingProductItem.id, {
        name: editProdName.trim(),
        sku: editProdSku.trim() || undefined,
        code: editProdSku.trim() || undefined,
        barcode: cleanBarcode || undefined,
        category: editProdCategory as any,
        costPrice: cost,
        purchasePrice: cost,
        sellingPrice: sell,
        minimumStock: minStock,
        reorderLevel: minStock,
        warranty: editProdWarranty.trim() || undefined,
      });
    } catch (err) {
      setEditProdError(
        err instanceof Error ? err.message : 'This barcode already exists. Please enter a different barcode.'
      );
      return;
    }

    showToast(`Product "${editProdName.trim()}" updated successfully!`);
    setIsEditProductModalOpen(false);
    setEditingProductItem(null);
    setEditProdError(null);
  };

  const handleConfirmDeleteProduct = () => {
    if (!productToDelete || isConfirmingDelete || deletingGuardRef.current) return;
    if (!canDeleteItemOrTx) {
      showToast('Access Denied: You do not have permission to delete items.');
      setProductToDelete(null);
      return;
    }

    deletingGuardRef.current = true;
    setIsConfirmingDelete(true);
    try {
      const targetId = productToDelete.id;
      const name = productToDelete.name;
      storage.deleteProduct(targetId);
      showToast(`Item "${name}" deleted.`);
      setProductToDelete(null);

      // Reset selection if deleted product was active
      if (internalSelectedId === targetId) {
        const remaining = products.filter((p) => p.id !== targetId);
        setInternalSelectedId(remaining.length > 0 ? remaining[0].id : '');
      }
    } finally {
      deletingGuardRef.current = false;
      setIsConfirmingDelete(false);
    }
  };

  // --------------------------------------------------------------------------
  // Transactions Compilation & Multi-Purchase Pricing Preservation
  // --------------------------------------------------------------------------
  const allHistoryEntries = useMemo(() => {
    return buildItemTransactionHistory({
      product: selectedProduct,
      products,
      movements: effectiveMovements,
      sales: effectiveSales,
      purchases: effectivePurchases,
      consignmentStocks: effectiveConsignmentStocks,
      consignmentBatches: effectiveConsignmentBatches,
      consignmentSales: effectiveConsignmentSales,
      consignmentLogs: effectiveConsignmentLogs,
      currentShopId,
      isSuperAdmin,
    });
  }, [
    selectedProduct,
    products,
    effectiveMovements,
    effectiveSales,
    effectivePurchases,
    effectiveConsignmentStocks,
    effectiveConsignmentBatches,
    effectiveConsignmentSales,
    effectiveConsignmentLogs,
    currentShopId,
    isSuperAdmin,
  ]);

  // Multi-tier purchase pricing analysis across historical purchases and stock additions (shop-owned & consignment)
  const purchaseTierInfo = useMemo(() => {
    if (!selectedProduct) return null;
    const incomingEntries = allHistoryEntries.filter(
      (e) =>
        (e.transactionType === 'purchase' || e.transactionType === 'stock_adjustment_in') &&
        typeof e.costPrice === 'number' &&
        e.costPrice > 0
    );

    // Build distinct costs array including product's current purchase price and historical costs
    const allCosts = incomingEntries
      .map((e) => e.costPrice)
      .filter((c): c is number => typeof c === 'number' && c > 0);

    const baseCost = selectedProduct.purchasePrice ?? selectedProduct.costPrice ?? 0;
    if (baseCost > 0) {
      allCosts.push(baseCost);
    }

    const distinctCosts: number[] = Array.from(new Set<number>(allCosts)).sort((a: number, b: number) => a - b);

    return {
      count: incomingEntries.length,
      distinctCosts,
      hasMultipleCosts: distinctCosts.length > 1,
    };
  }, [allHistoryEntries, selectedProduct]);

  // Combined search filter (from top bar search + table search)
  const filteredEntries = useMemo(() => {
    const q1 = topTxSearch.toLowerCase().trim();
    const q2 = tableTxSearch.toLowerCase().trim();

    return allHistoryEntries.filter((entry) => {
      const pName = (entry.productName || '').toLowerCase();
      const pSku = (entry.sku || '').toLowerCase();
      const ref = (entry.referenceNumber || '').toLowerCase();
      const party = (entry.party || '').toLowerCase();
      const notes = (entry.notes || '').toLowerCase();
      const typeLabel = (entry.transactionTypeLabel || '').toLowerCase();

      if (q1) {
        const matchesQ1 =
          pName.includes(q1) ||
          pSku.includes(q1) ||
          ref.includes(q1) ||
          party.includes(q1) ||
          notes.includes(q1) ||
          typeLabel.includes(q1);
        if (!matchesQ1) return false;
      }

      if (q2) {
        const matchesQ2 =
          pName.includes(q2) ||
          pSku.includes(q2) ||
          ref.includes(q2) ||
          party.includes(q2) ||
          notes.includes(q2) ||
          typeLabel.includes(q2);
        if (!matchesQ2) return false;
      }

      return true;
    });
  }, [allHistoryEntries, topTxSearch, tableTxSearch]);

  // Handle "View/Edit" or double-click to open full transaction record (showing all items added on that date)
  const handleOpenTransactionViewEdit = (entry: ItemTransactionHistoryEntry) => {
    // 1. POS Sale or Customer Return -> Open Full Sale Order Popup (with date, customer & all items)
    if (
      entry.sourceType === 'sale' ||
      entry.transactionType === 'pos_sale' ||
      entry.transactionType === 'return_in'
    ) {
      const cleanRef = entry.referenceNumber.trim().toLowerCase();
      const sale = effectiveSales.find(
        (s) =>
          (entry.sourceRecordId && s.id === entry.sourceRecordId) ||
          (s.invoiceNumber && s.invoiceNumber.toLowerCase() === cleanRef) ||
          (s.invoiceNumber && cleanRef.startsWith(s.invoiceNumber.toLowerCase())) ||
          s.id === entry.referenceNumber ||
          (s.id && cleanRef.includes(s.id.toLowerCase()))
      );
      if (sale) {
        setSelectedSaleForViewDetails(sale);
        return;
      }
    }

    // 2. Purchase Order -> Open Full Purchase Order Popup (with date, supplier & all items)
    if (
      entry.sourceType === 'purchase' ||
      entry.transactionType === 'purchase' ||
      entry.transactionType === 'purchase_return'
    ) {
      const cleanRef = entry.referenceNumber.trim().toLowerCase();
      const po = effectivePurchases.find(
        (p) =>
          (entry.sourceRecordId && p.id === entry.sourceRecordId) ||
          (p.purchaseNumber && p.purchaseNumber.toLowerCase() === cleanRef) ||
          (p.supplierInvoiceNo && p.supplierInvoiceNo.toLowerCase() === cleanRef) ||
          (p.purchaseNumber && cleanRef.startsWith(p.purchaseNumber.toLowerCase())) ||
          p.id === entry.referenceNumber
      );
      if (po) {
        setSelectedPurchaseForView(po);
        return;
      }
    }

    // 3. Stock Adjustment or other movement -> Open Stock Adjustment Details
    const mov = effectiveMovements.find(
      (m) =>
        (entry.sourceRecordId && m.id === entry.sourceRecordId) ||
        m.referenceNumber === entry.referenceNumber ||
        m.id === entry.referenceNumber
    );
    setSelectedAdjustmentForView({ entry, movement: mov });
  };

  // Transaction row 3-dots actions (Delete, Open PDF, Cancel Invoice, Convert to Return, Payment History)
  const handleCancelInvoice = (entry: ItemTransactionHistoryEntry) => {
    const sale = effectiveSales.find(
      (s) =>
        (entry.sourceRecordId && s.id === entry.sourceRecordId) ||
        s.invoiceNumber === entry.referenceNumber ||
        s.id === entry.referenceNumber
    );
    if (!sale) {
      showToast(`Sale invoice ${entry.referenceNumber} not found.`);
      return;
    }
    if (sale.status === 'refunded') {
      showToast(`Invoice #${sale.invoiceNumber} is already cancelled / refunded.`);
      return;
    }
    setPendingTxAction({ type: 'cancel_sale', entry, sale });
  };

  const handleDeleteTransaction = (entry: ItemTransactionHistoryEntry) => {
    if (!canDeleteItemOrTx) {
      showToast('Access Denied: You do not have permission to delete transaction records.');
      return;
    }

    setPendingTxAction({ type: 'delete_tx', entry });
  };

  const handleConfirmPendingTxAction = () => {
    if (!pendingTxAction || isConfirmingDelete || deletingGuardRef.current) return;
    deletingGuardRef.current = true;
    setIsConfirmingDelete(true);
    try {
      const { type, entry, sale: pendingSale } = pendingTxAction;
      if (type === 'cancel_sale' && pendingSale) {
        storage.refundSale(pendingSale.id);
        showToast(
          `Invoice #${pendingSale.invoiceNumber} has been successfully cancelled and items returned to stock.`
        );
        setPendingTxAction(null);
        return;
      }

      // 1. Try deleting Sale transaction
      const sale = effectiveSales.find(
        (s) =>
          (entry.sourceRecordId && s.id === entry.sourceRecordId) ||
          s.invoiceNumber === entry.referenceNumber ||
          s.id === entry.referenceNumber
      );
      if (sale) {
        const res = storage.deleteSale(sale.id, { restockItems: true });
        showToast(
          res.message || `Invoice #${sale.invoiceNumber} permanently deleted and inventory restocked.`
        );
        setPendingTxAction(null);
        return;
      }

      // 2. Try deleting Purchase transaction
      const po = effectivePurchases.find(
        (p) =>
          (entry.sourceRecordId && p.id === entry.sourceRecordId) ||
          p.purchaseNumber === entry.referenceNumber ||
          p.supplierInvoiceNo === entry.referenceNumber ||
          p.id === entry.referenceNumber
      );
      if (po) {
        const res = storage.deletePurchaseOrder(po.id);
        showToast(
          res.message ||
            `Purchase order #${po.purchaseNumber || po.supplierInvoiceNo} permanently deleted.`
        );
        setPendingTxAction(null);
        return;
      }

      // 3. Delete Stock movement / audit entry
      const targetId = entry.sourceRecordId || entry.id;
      storage.deleteStockMovement(targetId);
      if (entry.referenceNumber) {
        storage.deleteStockMovement(entry.referenceNumber);
      }
      showToast(`Transaction record ${entry.referenceNumber} permanently deleted.`);
      setPendingTxAction(null);
    } finally {
      deletingGuardRef.current = false;
      setIsConfirmingDelete(false);
    }
  };

  const handleDuplicateSale = (entry: ItemTransactionHistoryEntry) => {
    showToast(`Items from ${entry.referenceNumber} loaded for new transaction.`);
    if (onOpenNewSale) {
      onOpenNewSale();
    }
  };

  const handleOpenPdfA4 = async (entry: ItemTransactionHistoryEntry) => {
    const sale = effectiveSales.find(
      (s) =>
        (entry.sourceRecordId && s.id === entry.sourceRecordId) ||
        s.invoiceNumber === entry.referenceNumber ||
        s.id === entry.referenceNumber
    );

    if (sale) {
      try {
        setPrintModalFormat('a4');
        setSelectedSaleForViewReceipt(sale);

        // Generate and download A4 PDF directly
        const blob = await generateInvoicePdfBlob({
          sale,
          settings: state.settings,
          customers: state.customers,
          sales: state.sales,
          salesmen: state.salesmen,
          format: 'a4',
        });
        const filename = `${sale.invoiceNumber || 'Invoice'}_A4.pdf`;
        downloadPdfBlob(blob, filename);
        showToast(`Opened A4 PDF for Invoice #${sale.invoiceNumber}.`);
      } catch (err) {
        console.error('Failed to generate A4 PDF:', err);
        setPrintModalFormat('a4');
        setSelectedSaleForViewReceipt(sale);
      }
    } else {
      handleOpenTransactionViewEdit(entry);
    }
  };

  const handlePrintTransactionReceipt = (entry: ItemTransactionHistoryEntry) => {
    const sale = effectiveSales.find(
      (s) =>
        (entry.sourceRecordId && s.id === entry.sourceRecordId) ||
        s.invoiceNumber === entry.referenceNumber ||
        s.id === entry.referenceNumber
    );
    if (sale) {
      setPrintModalFormat('thermal');
      setSelectedSaleForViewReceipt(sale);
    } else {
      handleOpenTransactionViewEdit(entry);
    }
  };

  const handleConvertToReturn = (entry: ItemTransactionHistoryEntry) => {
    const sale = effectiveSales.find(
      (s) =>
        (entry.sourceRecordId && s.id === entry.sourceRecordId) ||
        s.invoiceNumber === entry.referenceNumber ||
        s.id === entry.referenceNumber
    );
    if (!sale) {
      showToast(`Sale invoice ${entry.referenceNumber} not found.`);
      return;
    }
    if (sale.status === 'refunded') {
      showToast(`Invoice #${sale.invoiceNumber} is already in Return / Refunded status.`);
      return;
    }
    setSaleToConvertToReturn(sale);
    setReturnNotes('');
  };

  // Helper for transaction type label
  const getDisplayType = (entry: ItemTransactionHistoryEntry): string => {
    if (entry.ownershipType === 'consignment') {
      return entry.transactionTypeLabel || 'Consignment';
    }
    if (entry.transactionType === 'pos_sale') return 'PoS Sale';
    if (entry.transactionType === 'stock_adjustment_in') return 'Add Adjustment (+)';
    if (entry.transactionType === 'stock_adjustment_out') return 'Reduce Adjustment (-)';
    if (entry.transactionType === 'purchase') return 'Purchase';
    if (entry.transactionType === 'return_in') return 'Customer Return';
    if (entry.transactionType === 'purchase_return') return 'Purchase Return';
    return entry.transactionTypeLabel;
  };

  // Active & historical FIFO cost batches for the selected product (Shop-Owned + Consignment separated by ownershipType)
  const productBatches = useMemo(() => {
    if (!selectedProduct) return [];
    return storage.getProductBatches(selectedProduct.id);
  }, [selectedProduct, state.products, storage]);

  const consignmentProductBatches = useMemo(() => {
    if (!selectedProduct) return [];
    return storage.getConsignmentBatchesForProduct(selectedProduct.id, false);
  }, [selectedProduct, state.consignment_batches, storage]);

  const combinedFifoBatches = useMemo(() => {
    const shopList = productBatches.map((b) => ({
      id: b.id,
      ownershipType: 'shop_owned' as const,
      sourceType: b.sourceType,
      supplierName: undefined as string | undefined,
      referenceNumber: b.referenceNumber,
      receivedAt: b.receivedAt,
      unitCost: b.unitCost,
      initialQuantity: b.initialQuantity,
      remainingQuantity: b.remainingQuantity,
      vatApplicable: false,
      vatRate: 0,
      purchaseVatPerUnit: 0,
      totalPurchaseVat: 0,
      notes: b.notes,
    }));

    const consList = consignmentProductBatches.map((b) => ({
      id: b.id,
      ownershipType: 'consignment' as const,
      sourceType: 'consignment',
      supplierName: b.supplierName,
      referenceNumber: b.referenceNo || b.id.slice(-8).toUpperCase(),
      receivedAt: b.receivedDate || b.createdAt,
      unitCost: b.unitCostExclVat,
      initialQuantity: b.initialQuantity,
      remainingQuantity: b.remainingQuantity,
      vatApplicable: b.vatApplicable,
      vatRate: b.vatRate,
      purchaseVatPerUnit: b.purchaseVatPerUnit,
      totalPurchaseVat: b.totalPurchaseVat,
      notes: b.notes,
    }));

    return [...shopList, ...consList].sort(
      (a, b) => new Date(a.receivedAt || 0).getTime() - new Date(b.receivedAt || 0).getTime()
    );
  }, [productBatches, consignmentProductBatches]);

  // Full summary of item's performance (Total Purchased, Sold, Profit, Purchase/Sales VAT, Separated Stock)
  const itemSummary = useMemo(() => {
    return computeItemHistorySummary({
      product: selectedProduct,
      entries: filteredEntries,
      activeBatches: productBatches,
      consignmentStocks: effectiveConsignmentStocks,
      consignmentBatches: consignmentProductBatches,
    });
  }, [filteredEntries, selectedProduct, productBatches, effectiveConsignmentStocks, consignmentProductBatches]);

  // Export Item Statement PDF (A4 Ledger)
  const handleExportPDF = async () => {
    if (!selectedProduct) {
      showToast('Please select an item first.');
      return;
    }

    setIsGeneratingPdf(true);
    try {
      const activeShop = storage.getActiveShop();
      const shopName = state.settings.shopName || state.settings.storeName || activeShop.name || '';
      const shopLocation = state.settings.location || state.settings.address || activeShop.location || '';
      const shopPhone = state.settings.phone || activeShop.phone || '';
      const shopCr = state.settings.crNumber || activeShop.crNumber || '';
      const shopVatNumber = state.settings.vatNumber || activeShop.vatNumber || '';
      const logoUrl = state.settings.logoUrl || activeShop.logoUrl;

      const filterDescription = tableTxSearch.trim() || topTxSearch.trim()
        ? `Filtered: "${tableTxSearch.trim() || topTxSearch.trim()}" (${filteredEntries.length} entries)`
        : `Complete Transaction History (${filteredEntries.length} entries)`;

      const ownershipLabel =
        itemSummary.itemOwnership === 'mixed'
          ? 'Mixed (Shop-Owned + Consignment)'
          : itemSummary.itemOwnership === 'consignment'
          ? 'Consignment'
          : 'Shop-Owned';

      await downloadItemTransactionStatementPdf({
        shopName,
        shopLocation,
        shopPhone,
        shopCr,
        shopVatNumber,
        logoUrl,
        product: {
          id: selectedProduct.id,
          name: selectedProduct.name,
          sku: selectedProduct.sku || selectedProduct.code,
          barcode: selectedProduct.barcode,
          category: String(selectedProduct.category || 'General'),
          brand: selectedProduct.brand || 'General',
          unit: selectedProduct.unit || 'pcs',
          sellingPrice: itemSummary.currentSellingPrice,
          purchasePrice: canViewCostAndProfit ? itemSummary.currentUnitCost : null,
          stock: itemSummary.currentStock,
          stockValue: canViewCostAndProfit ? itemSummary.currentStockValue : 0,
          ownershipLabel,
          shopOwnedStock: itemSummary.shopOwnedRemainingQty,
          consignmentStock: itemSummary.consignmentRemainingQty,
        },
        batches: canViewCostAndProfit
          ? combinedFifoBatches.map((b) => ({
              id: b.id,
              ownershipType: b.ownershipType,
              sourceType: b.sourceType,
              supplierName: b.supplierName,
              referenceNumber: b.referenceNumber,
              receivedAt: formatBahrainDateTime(b.receivedAt),
              unitCost: b.unitCost,
              initialQuantity: b.initialQuantity,
              remainingQuantity: b.remainingQuantity,
              vatApplicable: b.vatApplicable,
              vatRate: b.vatRate,
              purchaseVatPerUnit: b.purchaseVatPerUnit,
              totalPurchaseVat: b.totalPurchaseVat,
              notes: b.notes,
            }))
          : [],
        entries: filteredEntries.map((e) => ({
          dateTime: formatBahrainDateTime(e.dateTime),
          transactionTypeLabel: getDisplayType(e),
          transactionType: e.transactionType,
          referenceNumber: e.referenceNumber,
          party: e.party || (e.transactionType === 'pos_sale' ? 'Walk-in Customer' : 'N/A'),
          quantity: e.quantity,
          stockChange: e.stockChange,
          price: e.salePrice ?? (canViewCostAndProfit ? e.costPrice : undefined),
          costPrice: canViewCostAndProfit ? e.costPrice : undefined,
          salePrice: e.salePrice,
          profit: canViewCostAndProfit ? e.profit : undefined,
          total:
            e.transactionType === 'pos_sale' && e.totalRevenue !== undefined
              ? e.totalRevenue
              : canViewCostAndProfit
              ? e.totalCost
              : undefined,
          totalCost: canViewCostAndProfit ? e.totalCost : undefined,
          totalRevenue: e.totalRevenue,
          isRefunded: e.isRefunded,
          batchSummary:
            canViewCostAndProfit && e.batchAllocations && e.batchAllocations.length > 0
              ? e.batchAllocations.map((b) => `${b.quantity}x ${formatBHD(b.unitCost)}`).join(' + ')
              : undefined,
          stockAfter: e.stockAfter,
          notes: e.notes,
          operator: e.operator,
          ownershipType: e.ownershipType,
          vatApplicable: e.vatApplicable,
          vatRate: e.vatRate,
          vatAmount: e.vatAmount,
        })),
        summary: canViewCostAndProfit
          ? itemSummary
          : {
              ...itemSummary,
              currentUnitCost: null,
              expectedProfitPerPiece: null,
              expectedProfitMargin: null,
              currentStockValue: 0,
              totalPurchaseExclVat: 0,
              totalPurchaseVat: 0,
              totalPurchaseInclVat: 0,
              totalCogs: 0,
              totalProfit: 0,
              profitPerPiece: 0,
            },
        generatedByName: activeUser.name,
        filterLabel: filterDescription,
      });

      showToast('Item transaction statement PDF downloaded successfully!');
    } catch (err: any) {
      console.error('PDF generation error:', err);
      showToast('Failed to generate PDF statement: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // Export to Excel / CSV with Item Details, Ownership, VAT, & Summary Header (English Only)
  const handleExportCSV = () => {
    if (!selectedProduct) {
      showToast('Please select an item first.');
      return;
    }
    if (filteredEntries.length === 0) {
      showToast('No transaction entries to export.');
      return;
    }

    const activeShop = storage.getActiveShop();
    const shopName = state.settings.shopName || state.settings.storeName || activeShop.name || 'QUICK LINE PHONE';
    const costPrice = itemSummary.currentUnitCost;
    const sellPrice = itemSummary.currentSellingPrice;
    const expProfitStr =
      itemSummary.expectedProfitPerPiece !== null
        ? itemSummary.expectedProfitPerPiece.toFixed(3)
        : 'N/A';
    const expMarginStr =
      itemSummary.expectedProfitMargin !== null
        ? `${itemSummary.expectedProfitMargin.toFixed(2)}%`
        : 'N/A';
    const stockVal = itemSummary.currentStockValue;
    const ownershipLabel =
      itemSummary.itemOwnership === 'mixed'
        ? 'Mixed (Shop-Owned + Consignment)'
        : itemSummary.itemOwnership === 'consignment'
        ? 'Consignment'
        : 'Shop-Owned';

    // Section 1: Item Metadata Header Block
    const metaLines = [
      `"QUICK BILL POS - ITEM TRANSACTION & STOCK LEDGER STATEMENT"`,
      `"Shop Name:","${(shopName || '').replace(/"/g, '""')}","Generated Date (UTC+3):","${getBahrainNowDateTimeFull()}","Generated By:","${(activeUser.name || '').replace(/"/g, '""')}"`,
      `"Item Name:","${(selectedProduct.name || '').replace(/"/g, '""')}","Ownership:","${ownershipLabel}","SKU / Code:","${(selectedProduct.sku || selectedProduct.code || 'N/A').replace(/"/g, '""')}","Barcode:","${(selectedProduct.barcode || 'N/A').replace(/"/g, '""')}"`,
      `"Category:","${String(selectedProduct.category || 'General').replace(/"/g, '""')}","Brand:","${(selectedProduct.brand || 'General').replace(/"/g, '""')}","Unit:","${selectedProduct.unit || 'pcs'}"`,
      canViewCostAndProfit
        ? `"Sale Price Excl. VAT (BHD):",${sellPrice !== null ? sellPrice.toFixed(3) : '"N/A"'},"Current Cost Excl. VAT (BHD):",${costPrice !== null ? costPrice.toFixed(3) : '"N/A"'},"Expected Profit / Pc (BHD):",${expProfitStr === 'N/A' ? '"N/A"' : expProfitStr},"Expected Profit Margin:","${expMarginStr}"`
        : `"Sale Price Excl. VAT (BHD):",${sellPrice !== null ? sellPrice.toFixed(3) : '"N/A"'}`,
      canViewCostAndProfit
        ? `"Shop-Owned Stock:",${itemSummary.shopOwnedRemainingQty},"Consignment Stock:",${itemSummary.consignmentRemainingQty},"Combined Remaining:",${itemSummary.remainingQty},"FIFO Batch Stock Value Excl. VAT (BHD):",${stockVal.toFixed(3)}`
        : `"Shop-Owned Stock:",${itemSummary.shopOwnedRemainingQty},"Consignment Stock:",${itemSummary.consignmentRemainingQty},"Combined Remaining:",${itemSummary.remainingQty}`,
      `""`,
      // Section 2: Summary Totals
      `"SUMMARY METRICS"`,
      `"Gross Sold Qty (Pcs):",${itemSummary.grossSalesQty},"Returned Qty (Pcs):",${itemSummary.totalReturnsQty},"Net Sold Quantity (Pcs):",${itemSummary.totalSalesQty},"Gross Sales Excl. VAT (BHD):",${itemSummary.grossSalesAmount.toFixed(3)},"Refund Amount (BHD):",${itemSummary.totalReturnsAmount.toFixed(3)},"Net Sales Excl. VAT (BHD):",${itemSummary.totalSalesAmount.toFixed(3)},"Sales Output VAT (BHD):",${itemSummary.salesVatTotal.toFixed(3)}`,
      ...(canViewCostAndProfit
        ? [
            `"Total COGS (BHD):",${itemSummary.totalCogs.toFixed(3)},"Realized FIFO Profit (BHD):",${itemSummary.totalProfit.toFixed(3)},"Realized Profit Per Sold Piece (BHD):",${itemSummary.profitPerPiece.toFixed(3)}`,
            `"Total Received/Purchased Qty (Pcs):",${itemSummary.totalPurchasesQty},"Total Bills/Receipts:",${itemSummary.totalPurchasesCount},"Purchase Excl. VAT (BHD):",${itemSummary.totalPurchaseExclVat.toFixed(3)},"Purchase Input VAT (BHD):",${itemSummary.totalPurchaseVat.toFixed(3)},"Purchase Incl. VAT (BHD):",${itemSummary.totalPurchaseInclVat.toFixed(3)}`,
          ]
        : [
            `"Total Received/Purchased Qty (Pcs):",${itemSummary.totalPurchasesQty},"Total Bills/Receipts:",${itemSummary.totalPurchasesCount}`,
          ]),
      `"Total Stock Adjustments:",${itemSummary.totalAdjustmentsCount},"Stock Added (+):",${itemSummary.totalAdjustmentsInQty},"Stock Reduced (-):",${itemSummary.totalAdjustmentsOutQty}`,
      canViewCostAndProfit
        ? `"Closing Balance (Pcs):",${itemSummary.currentStock},"Closing Batch Valuation (BHD):",${itemSummary.currentStockValue.toFixed(3)}`
        : `"Closing Balance (Pcs):",${itemSummary.currentStock}`,
      `""`,
      `"TRANSACTION HISTORY LEDGER"`,
    ];

    // Section 3: Ledger Table Headers
    const headers = [
      '#',
      'Date & Time',
      'Ownership',
      'Transaction Type',
      'Invoice / Ref No',
      'Party / Customer / Supplier',
      'Quantity Change',
      ...(canViewCostAndProfit ? ['Unit Cost Excl (BHD)'] : []),
      'Sale Price Excl (BHD)',
      'VAT (BHD)',
      ...(canViewCostAndProfit ? ['Profit (BHD)'] : []),
      'Stock Before',
      'Stock After',
      'Status',
      'Staff / Operator',
      'Notes / Reason',
    ];

    // Section 4: Ledger Table Rows
    const rows = filteredEntries.map((e, idx) => {
      const typeLabel = getDisplayType(e);
      const isPos = e.stockChange > 0;
      const isNeg = e.stockChange < 0;
      const qtyStr = isPos ? `+${e.quantity}` : isNeg ? `-${e.quantity}` : `${e.quantity}`;
      const costStr = typeof e.costPrice === 'number' ? e.costPrice.toFixed(3) : '';
      const saleStr = typeof e.salePrice === 'number' ? e.salePrice.toFixed(3) : '';
      const vatStr = typeof e.vatAmount === 'number' ? e.vatAmount.toFixed(3) : '0.000';
      const profitStr = typeof e.profit === 'number' ? e.profit.toFixed(3) : '';
      const ownStr = e.ownershipType === 'consignment' ? 'Consignment' : 'Shop-Owned';
      const statusStr = e.isRefunded
        ? 'Refunded'
        : e.transactionType === 'pos_sale' || e.transactionType === 'purchase'
        ? 'Completed'
        : 'Adjusted';

      return [
        idx + 1,
        `"${formatBahrainDateTime(e.dateTime) || ''}"`,
        `"${ownStr}"`,
        `"${typeLabel}"`,
        `"${(e.referenceNumber || '').replace(/"/g, '""')}"`,
        `"${(e.party || 'Walk-in Customer').replace(/"/g, '""')}"`,
        `"${qtyStr}"`,
        ...(canViewCostAndProfit ? [costStr] : []),
        saleStr,
        vatStr,
        ...(canViewCostAndProfit ? [profitStr] : []),
        e.stockBefore ?? '',
        e.stockAfter ?? '',
        `"${statusStr}"`,
        `"${(e.operator || '').replace(/"/g, '""')}"`,
        `"${(e.notes || '').replace(/"/g, '""')}"`,
      ].join(',');
    });

    const csvContent =
      'data:text/csv;charset=utf-8,\uFEFF' +
      [...metaLines, headers.join(','), ...rows].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `Item_Statement_${(selectedProduct.name || 'Item').replace(/[\s/\\:]+/g, '_')}_${getBahrainNowDate()}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Transaction ledger exported to Excel/CSV successfully!');
  };

  // Helper for indicator dot color
  const getDotColor = (entry: ItemTransactionHistoryEntry): string => {
    if (entry.ownershipType === 'consignment' && entry.transactionType === 'purchase') {
      return 'bg-[#9333ea]'; // Purple for consignment receipt
    }
    if (entry.transactionType === 'pos_sale') return 'bg-[#22c55e]'; // Green
    if (
      entry.transactionType === 'stock_adjustment_in' ||
      entry.transactionType === 'stock_adjustment_out'
    ) {
      return 'bg-[#78350f]'; // Brown/Amber
    }
    if (entry.transactionType === 'purchase') return 'bg-[#ef4444]'; // Red/Coral
    return 'bg-[#3b82f6]'; // Blue
  };

  // Helper for status column
  const getStatusLabel = (entry: ItemTransactionHistoryEntry): string => {
    if (entry.transactionType === 'pos_sale' || entry.transactionType === 'return_in') {
      const sale = effectiveSales.find(
        (s) =>
          (entry.sourceRecordId && s.id === entry.sourceRecordId) ||
          s.invoiceNumber === entry.referenceNumber ||
          s.id === entry.referenceNumber
      );
      if (sale?.status === 'refunded') return 'Cancelled / Refunded';
      if (sale?.status === 'partial_due') return 'Partial Due';
      return 'Paid';
    }
    if (entry.sourceType === 'consignment' && entry.transactionType === 'purchase') {
      return 'Consignment';
    }
    if (entry.transactionType === 'purchase') {
      const po = effectivePurchases.find(
        (p) =>
          (entry.sourceRecordId && p.id === entry.sourceRecordId) ||
          p.purchaseNumber === entry.referenceNumber ||
          p.supplierInvoiceNo === entry.referenceNumber ||
          p.id === entry.referenceNumber
      );
      if (po?.paymentStatus === 'due') return 'Due';
      if (po?.paymentStatus === 'partial') return 'Partial';
      return 'Paid';
    }
    if (
      entry.transactionType === 'stock_adjustment_in' ||
      entry.transactionType === 'stock_adjustment_out'
    ) {
      return '';
    }
    return 'Paid';
  };

  // Calculate separated stock metrics for selected product
  const shopOwnedStockQty = itemSummary.shopOwnedRemainingQty;
  const consignmentStockQty = itemSummary.consignmentRemainingQty;
  const stockQuantity = itemSummary.currentStock;
  const purchasePriceVal = itemSummary.currentUnitCost ?? 0;
  const stockValueVal = itemSummary.currentStockValue;

  return (
    <div className="space-y-3 pb-8">
      {/* Toast Alert */}
      {toastMessage && (
        <div className="fixed top-16 right-6 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl border border-slate-700 flex items-center gap-2 text-xs font-medium animate-in fade-in slide-in-from-top-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="ml-2 text-slate-400 hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* =========================================================================
          1. TOP BAR: Search Transactions (left) | + Add Sale, + Add Purchase, +, Print (right)
          ========================================================================= */}
      <div className="bg-white rounded-xl border border-slate-200 px-4 py-2.5 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-xs">
        {/* Left: Search Transactions Input */}
        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={topTxSearch}
            onChange={(e) => setTopTxSearch(e.target.value)}
            placeholder="Search Transactions"
            className="w-full pl-8 pr-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>

        {/* Right: Action Buttons */}
        <div className="flex items-center gap-2 w-full sm:w-auto justify-end flex-wrap">
          {/* + Add Sale (light pink pill) */}
          <button
            type="button"
            onClick={() => onOpenNewSale?.()}
            className="flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-[#fce8e6] hover:bg-[#fad2cf] text-[#c5221f] text-xs font-semibold transition-colors cursor-pointer"
            title="Open New Sale"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Sale</span>
          </button>

          {/* + Add Purchase (light blue pill) */}
          <button
            type="button"
            onClick={() => onOpenNewPurchase?.()}
            className="flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-[#e8f0fe] hover:bg-[#d2e3fc] text-[#1967d2] text-xs font-semibold transition-colors cursor-pointer"
            title="Open New Purchase"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Purchase</span>
          </button>

          {/* + Icon Button (Quick Add Item) */}
          {canCreateItem && canEditPricesAndStock && (
            <button
              type="button"
              onClick={handleOpenQuickAddModal}
              className="w-7 h-7 rounded-full bg-[#e8f0fe] hover:bg-[#d2e3fc] text-[#1967d2] flex items-center justify-center transition-colors cursor-pointer"
              title="Quick Add Item"
            >
              <Plus className="w-4 h-4" />
            </button>
          )}

          {/* Print Icon Button */}
          <button
            type="button"
            onClick={() => window.print()}
            className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
            title="Print Transactions Ledger"
          >
            <Printer className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* =========================================================================
          2. SUB-TABS BAR: PRODUCTS, SERVICES, CATEGORY, UNITS
          ========================================================================= */}
      <div className="bg-white border-b border-slate-200 px-2 flex items-center justify-between overflow-x-auto">
        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={() => setActiveSubTab('PRODUCTS')}
            className={`py-2 px-3 text-xs font-bold uppercase tracking-wider transition-all cursor-pointer border-b-2 ${
              activeSubTab === 'PRODUCTS'
                ? 'border-[#1e293b] text-[#1e293b]'
                : 'border-transparent text-slate-400 hover:text-slate-600'
            }`}
          >
            PRODUCTS
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('SERVICES')}
            className={`py-2 px-3 text-xs font-bold uppercase tracking-wider transition-all cursor-pointer border-b-2 ${
              activeSubTab === 'SERVICES'
                ? 'border-[#1e293b] text-[#1e293b]'
                : 'border-transparent text-slate-400 hover:text-slate-600'
            }`}
          >
            SERVICES
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('CATEGORY')}
            className={`py-2 px-3 text-xs font-bold uppercase tracking-wider transition-all cursor-pointer border-b-2 ${
              activeSubTab === 'CATEGORY'
                ? 'border-[#1e293b] text-[#1e293b]'
                : 'border-transparent text-slate-400 hover:text-slate-600'
            }`}
          >
            CATEGORY
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('UNITS')}
            className={`py-2 px-3 text-xs font-bold uppercase tracking-wider transition-all cursor-pointer border-b-2 ${
              activeSubTab === 'UNITS'
                ? 'border-[#1e293b] text-[#1e293b]'
                : 'border-transparent text-slate-400 hover:text-slate-600'
            }`}
          >
            UNITS
          </button>
        </div>

        <div className="text-[11px] text-slate-400 pr-2 hidden md:block">
          {products.length} Items Listed
        </div>
      </div>

      {/* =========================================================================
          3. MASTER-DETAIL TWO-COLUMN VIEW
          ========================================================================= */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs flex flex-col md:flex-row min-h-[600px]">
        {/* ---------------------------------------------------------------------
            LEFT COLUMN: ITEM MASTER LIST (~320px)
            --------------------------------------------------------------------- */}
        <div className="w-full md:w-80 lg:w-96 border-b md:border-b-0 md:border-r border-slate-200 flex flex-col shrink-0 bg-white">
          {/* Left Column Header Bar */}
          <div className="p-2.5 border-b border-slate-100 flex items-center justify-between gap-2 bg-white">
            {/* Search Input on Left */}
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={itemSearchTerm}
                onChange={(e) => setItemSearchTerm(e.target.value)}
                placeholder="Search Item..."
                className="w-full pl-8 pr-2 py-1 text-xs text-slate-700 placeholder-slate-400 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            {/* Amber + Add Item Button with Split Dropdown Arrow */}
            {canCreateItem && canEditPricesAndStock && (
              <>
                <div className="inline-flex rounded-md shadow-xs">
                  <button
                    type="button"
                    onClick={handleOpenQuickAddModal}
                    className="flex items-center gap-1 px-2.5 py-1.5 bg-[#f2994a] hover:bg-[#e08838] text-white text-xs font-bold rounded-l-md transition-colors cursor-pointer"
                    title="Add New Item"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Item</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenQuickAddModal}
                    className="px-1.5 py-1.5 bg-[#e08838] hover:bg-[#c97528] text-white text-xs rounded-r-md transition-colors cursor-pointer border-l border-amber-600/30"
                    title="More Item Options"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Three Dots Menu for Header */}
                <button
                  type="button"
                  onClick={handleOpenQuickAddModal}
                  className="p-1 text-slate-400 hover:text-slate-600 rounded-md hover:bg-slate-100 cursor-pointer"
                  title="Add Item"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
              </>
            )}
          </div>

          {/* Left Column Table Subheader: ITEM (with red filter) | QUANTITY */}
          <div className="px-3.5 py-2 border-b border-slate-100 flex items-center justify-between text-[11px] font-bold text-slate-400 uppercase tracking-wider bg-slate-50/50">
            <span className="flex items-center gap-1">
              ITEM
              <Filter className="w-3 h-3 text-red-500 fill-red-500" />
            </span>
            <span>QUANTITY</span>
          </div>

          {/* Left Column Scrollable Item List */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 max-h-[680px]">
            {filteredProducts.map((p) => {
              const isSelected = selectedProduct?.id === p.id;
              const consMeta = productConsignmentMeta.get(p.id);
              const consRem = consMeta?.remainingQty || 0;
              const hasCons = Boolean(consMeta?.hasConsignment);
              const isMixed = hasCons && (p.stock > 0 || (p.stockBatches && p.stockBatches.length > 0));
              const isZero = p.stock === 0 && consRem === 0;
              const isMenuOpen = activeItemMenuId === p.id;

              return (
                <div
                  key={p.id}
                  onClick={() => handleSelectProduct(p.id)}
                  className={`px-3.5 py-2.5 flex items-center justify-between text-xs transition-colors cursor-pointer relative ${
                    isSelected
                      ? 'bg-[#dceefb] text-slate-900 font-semibold'
                      : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  {/* Item Name (Primary), Ownership Badge & SKU/Code (Secondary) */}
                  <div className="flex-1 min-w-0 pr-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="truncate font-semibold text-slate-900" title={p.name}>
                        {p.name}
                      </span>
                      {hasCons && (
                        <span
                          className={`shrink-0 px-1.5 py-0.2 rounded text-[9px] font-bold uppercase ${
                            isMixed
                              ? 'bg-indigo-100 text-indigo-800 border border-indigo-200'
                              : 'bg-purple-100 text-purple-800 border border-purple-200'
                          }`}
                        >
                          {isMixed ? 'Mixed' : 'Consign'}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-400 truncate">
                      {p.sku ? (
                        <span className="font-mono">SKU: {p.sku}</span>
                      ) : p.barcode ? (
                        <span className="font-mono">BAR: {p.barcode}</span>
                      ) : (
                        <span>General Item</span>
                      )}
                      {p.category && (
                        <span className="text-slate-300">• {p.category}</span>
                      )}
                    </div>
                  </div>

                  {/* Separated Quantity (Shop-Owned vs Consignment) & 3-Dots Menu */}
                  <div className="flex items-center gap-2 shrink-0" data-dropdown-container>
                    <div className="text-right font-mono leading-tight">
                      {hasCons && p.stock === 0 ? (
                        <span
                          className={`font-bold text-xs ${
                            consRem === 0 ? 'text-red-400' : 'text-purple-700'
                          }`}
                          title="Consignment stock (Shop-Owned stock is 0)"
                        >
                          C:{consRem}
                        </span>
                      ) : hasCons ? (
                        <div className="flex flex-col items-end">
                          <span className={`font-bold text-xs ${isZero ? 'text-red-400' : 'text-emerald-600'}`}>
                            S:{p.stock}
                          </span>
                          <span className="text-[10px] font-bold text-purple-700">
                            C:{consRem}
                          </span>
                        </div>
                      ) : (
                        <span
                          className={`font-bold text-xs ${
                            isZero ? 'text-red-400' : 'text-emerald-600'
                          }`}
                        >
                          {p.stock}
                        </span>
                      )}
                    </div>

                    <div className="relative">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectProduct(p.id);
                          setActiveItemMenuId(isMenuOpen ? null : p.id);
                          setActiveTxMenuId(null);
                        }}
                        className="text-slate-400 hover:text-slate-700 p-1 rounded hover:bg-slate-200/50 cursor-pointer"
                        title="Options"
                      >
                        <MoreVertical className="w-3.5 h-3.5" />
                      </button>

                      {/* Dropdown Menu (View/Edit, Delete) matching Image 1 */}
                      {isMenuOpen && (
                        <div className="absolute right-0 top-7 z-40 bg-white rounded-lg shadow-xl border border-slate-200 py-1 w-32 text-xs divide-y divide-slate-100 animate-in fade-in zoom-in-95">
                          {canEditPricesAndStock && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveItemMenuId(null);
                                handleOpenEditProduct(p);
                              }}
                              className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-slate-50 font-medium flex items-center gap-1.5 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5 text-slate-400" />
                              <span>View/Edit</span>
                            </button>
                          )}

                          {canDeleteItemOrTx && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveItemMenuId(null);
                                setProductToDelete(p);
                              }}
                              className="w-full text-left px-3 py-1.5 text-rose-600 hover:bg-rose-50 font-medium flex items-center gap-1.5 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {filteredProducts.length === 0 && (
              <div className="p-8 text-center text-xs text-slate-400">
                No items match your search.
              </div>
            )}
          </div>
        </div>

        {/* ---------------------------------------------------------------------
            RIGHT COLUMN: ITEM DETAILS & TRANSACTIONS TABLE
            --------------------------------------------------------------------- */}
        <div className="flex-1 min-w-0 flex flex-col bg-white overflow-hidden">
          {selectedProduct ? (
            <>
              {/* Top Item Summary Card */}
              <div className="p-4 bg-white border-b border-slate-200 space-y-3">
                {/* Top Row: Item Name (Primary), Barcode/SKU Badges & ADJUST ITEM Button */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-lg font-bold text-slate-900 tracking-tight" title={selectedProduct.name}>
                      {selectedProduct.name}
                    </h2>
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${
                        itemSummary.itemOwnership === 'mixed'
                          ? 'bg-indigo-100 text-indigo-800 border-indigo-200'
                          : itemSummary.itemOwnership === 'consignment'
                          ? 'bg-purple-100 text-purple-800 border-purple-200'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {itemSummary.itemOwnership === 'mixed'
                        ? 'Mixed (Shop-Owned + Consignment)'
                        : itemSummary.itemOwnership === 'consignment'
                        ? 'Consignment'
                        : 'Shop-Owned'}
                    </span>
                    <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200">
                      BARCODE: {selectedProduct.barcode || 'N/A'}
                    </span>
                    {selectedProduct.sku && (
                      <span className="text-xs font-mono font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                        SKU: {selectedProduct.sku}
                      </span>
                    )}
                    {canEditPricesAndStock && (
                      <span
                        onClick={() => handleOpenEditProduct(selectedProduct)}
                        className="text-slate-400 hover:text-slate-700 cursor-pointer p-0.5 hover:bg-slate-100 rounded transition-colors"
                        title="View / Edit Item Details"
                      >
                        <ArrowUpRight className="w-4 h-4" />
                      </span>
                    )}
                  </div>

                  {/* ADJUST ITEM Vibrant Blue Button (Always targets the selected product with Reduce Stock OFF by default) */}
                  {canManageStock && (
                    <button
                      type="button"
                      onClick={() => openAdjustmentModal(selectedProduct, 'add')}
                      className="flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-[#1976d2] hover:bg-[#1565c0] text-white text-xs font-bold uppercase tracking-wider transition-colors shadow-xs cursor-pointer shrink-0"
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      <span>ADJUST ITEM</span>
                    </button>
                  )}
                </div>

                {/* Second Row: Pricing, Expected Profit & Valuation Grid */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
                  {/* Left: Sale & Purchase Price */}
                  <div className="space-y-1">
                    <div className="text-slate-700 font-medium flex items-center gap-3 flex-wrap">
                      <span>
                        SALE PRICE:{' '}
                        <span className="text-[#00897b] font-mono font-bold">
                          {itemSummary.currentSellingPrice !== null ? formatBHD(itemSummary.currentSellingPrice) : 'N/A'}
                        </span>{' '}
                        {itemSummary.currentSellingPrice !== null && (
                          <span className="text-slate-400 font-normal">(excl)</span>
                        )}
                      </span>
                      {canViewCostAndProfit && (
                        <>
                          <span className="text-slate-300">|</span>
                          <span>
                            LATEST PURCHASE COST:{' '}
                            <span className="text-[#00897b] font-mono font-bold">
                              {itemSummary.currentUnitCost !== null ? formatBHD(itemSummary.currentUnitCost) : 'N/A'}
                            </span>{' '}
                            {itemSummary.currentUnitCost !== null && (
                              <span className="text-slate-400 font-normal">(excl)</span>
                            )}
                          </span>
                        </>
                      )}
                    </div>

                    {/* Expected Profit Strip (Visible even before first sale, strictly separate from Realized FIFO Profit) */}
                    {canViewCostAndProfit && (
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-medium ${
                            itemSummary.expectedProfitPerPiece === null
                              ? 'bg-slate-50 border-slate-200 text-slate-600'
                              : itemSummary.expectedProfitPerPiece >= 0
                              ? 'bg-violet-50 border-violet-200 text-violet-900'
                              : 'bg-rose-50 border-rose-200 text-rose-900'
                          }`}
                          title="Pre-sale estimate = Current Selling Price - Current Purchase Cost (separate from actual FIFO realized profit)"
                        >
                          <span className="font-bold uppercase tracking-wide text-[10px]">Expected Profit:</span>
                          <span className="font-mono font-bold">
                            {itemSummary.expectedProfitPerPiece !== null
                              ? `${formatBHD(itemSummary.expectedProfitPerPiece)} / pc`
                              : 'N/A'}
                          </span>
                          <span className="text-slate-400">•</span>
                          <span className="font-mono font-bold">
                            Margin: {itemSummary.expectedProfitMargin !== null ? `${itemSummary.expectedProfitMargin.toFixed(2)}%` : 'N/A'}
                          </span>
                        </span>

                        {/* Display multi-tier purchase cost badge if product has different purchase prices over time */}
                        {purchaseTierInfo && purchaseTierInfo.hasMultipleCosts && (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[11px] text-slate-500 font-medium">Historical Costs:</span>
                            {purchaseTierInfo.distinctCosts.map((c, idx) => (
                              <span
                                key={idx}
                                className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold border ${
                                  c === purchasePriceVal
                                    ? 'bg-blue-50 text-blue-800 border-blue-200'
                                    : 'bg-slate-100 text-slate-700 border-slate-200'
                                }`}
                                title={`Batch cost: ${formatBHD(c)} (Preserved for transaction history & FIFO profit)`}
                              >
                                {formatBHD(c)}
                              </span>
                            ))}
                            <span
                              className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200"
                              title="FIFO batches retain exact original purchase costs for profit calculations."
                            >
                              FIFO Batches Active
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Right: Separated Shop-Owned vs Consignment Stock & FIFO Batch Valuation */}
                  <div className="space-y-1 sm:text-right">
                    {itemSummary.itemOwnership === 'shop_owned' ? (
                      <div className="text-slate-700 font-bold">
                        SHOP-OWNED STOCK:{' '}
                        <span className="font-mono">{shopOwnedStockQty} {selectedProduct.unit || 'pcs'}</span>
                      </div>
                    ) : (
                      <div className="flex items-center sm:justify-end gap-2 flex-wrap font-bold text-xs">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                          Shop-Owned: <span className="font-mono">{shopOwnedStockQty}</span>
                        </span>
                        <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-800 border border-purple-200">
                          Consignment: <span className="font-mono">{consignmentStockQty}</span>
                        </span>
                      </div>
                    )}
                    {canViewCostAndProfit && (
                      <div className="text-slate-700 font-bold">
                        BATCH VALUATION:{' '}
                        <span className="text-[#00897b] font-mono font-bold">
                          {formatBHD(stockValueVal)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Compact 7-Metric Ledger Summary Strip (including Purchase VAT & Sales VAT breakdown) */}
                <div className={`grid grid-cols-2 sm:grid-cols-4 ${canViewCostAndProfit ? 'lg:grid-cols-7' : 'lg:grid-cols-5'} gap-2 pt-1`}>
                  <div className="px-2.5 py-2 rounded-lg bg-blue-50/70 border border-blue-100">
                    <div className="text-[10px] font-bold uppercase text-blue-700">Purchased / Recv</div>
                    <div className="font-mono font-bold text-slate-900 text-xs mt-0.5">
                      {itemSummary.totalPurchasesQty} {selectedProduct.unit || 'pcs'}
                    </div>
                    {canViewCostAndProfit && (
                      <>
                        <div className="text-[10px] font-mono text-blue-700">
                          {formatBHD(itemSummary.totalPurchaseExclVat)} ({itemSummary.totalPurchasesCount})
                        </div>
                        {itemSummary.totalPurchaseVat > 0 && (
                          <div className="text-[9px] font-mono text-blue-800 font-semibold">
                            VAT: +{formatBHD(itemSummary.totalPurchaseVat)}
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  <div className="px-2.5 py-2 rounded-lg bg-emerald-50/70 border border-emerald-100">
                    <div className="text-[10px] font-bold uppercase text-emerald-700">Sold (Net)</div>
                    <div className="font-mono font-bold text-slate-900 text-xs mt-0.5">
                      {itemSummary.totalSalesQty} {selectedProduct.unit || 'pcs'}
                    </div>
                    <div className="text-[10px] font-mono text-emerald-700">
                      Rev: {formatBHD(itemSummary.totalSalesAmount)}
                    </div>
                    {itemSummary.salesVatTotal > 0 && (
                      <div className="text-[9px] font-mono text-emerald-800 font-semibold">
                        VAT: {formatBHD(itemSummary.salesVatTotal)}
                      </div>
                    )}
                  </div>

                  <div className="px-2.5 py-2 rounded-lg bg-amber-50/70 border border-amber-200">
                    <div className="text-[10px] font-bold uppercase text-amber-800">Adjustments</div>
                    <div className="font-mono font-bold text-slate-900 text-xs mt-0.5">
                      +{itemSummary.totalAdjustmentsInQty} / -{itemSummary.totalAdjustmentsOutQty}
                    </div>
                    <div className="text-[10px] font-mono text-amber-700">
                      {itemSummary.totalAdjustmentsCount} records
                    </div>
                  </div>

                  <div className="px-2.5 py-2 rounded-lg bg-teal-50/70 border border-teal-200">
                    <div className="text-[10px] font-bold uppercase text-teal-800">Remaining</div>
                    <div className="font-mono font-bold text-slate-900 text-xs mt-0.5">
                      {itemSummary.remainingQty} {selectedProduct.unit || 'pcs'}
                    </div>
                    {canViewCostAndProfit && (
                      <div className="text-[10px] font-mono text-teal-700">
                        Val: {formatBHD(itemSummary.currentStockValue)}
                      </div>
                    )}
                  </div>

                  {canViewCostAndProfit && (
                    <div className="px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[10px] font-bold uppercase text-slate-600">Realized Profit</div>
                      <div
                        className={`font-mono font-bold text-xs mt-0.5 ${
                          itemSummary.totalProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {formatBHD(itemSummary.totalProfit)}
                      </div>
                      <div className="text-[10px] font-mono text-slate-500">
                        COGS: {formatBHD(itemSummary.totalCogs)}
                      </div>
                    </div>
                  )}

                  {/* Box 6: Profit (Profit/pc + Total Realized FIFO Profit excluding refunds/returns) */}
                  {canViewCostAndProfit && (
                    <div className="px-2.5 py-2 rounded-lg bg-indigo-50/70 border border-indigo-200">
                      <div className="text-[10px] font-bold uppercase text-indigo-800">Profit</div>
                      <div
                        className={`font-mono font-bold text-xs mt-0.5 ${
                          itemSummary.profitPerPiece >= 0 ? 'text-indigo-900' : 'text-rose-700'
                        }`}
                        title="Profit per sold piece (Total realized FIFO profit / Net sold qty)"
                      >
                        {formatBHD(itemSummary.profitPerPiece)} / pc
                      </div>
                      <div className="text-[10px] font-mono text-indigo-700">
                        Total: {formatBHD(itemSummary.totalProfit)}
                      </div>
                    </div>
                  )}

                  {/* Box 7: Return / Refund (Returned qty + Refund amount across partial & full returns) */}
                  <div className="px-2.5 py-2 rounded-lg bg-rose-50/70 border border-rose-200">
                    <div className="text-[10px] font-bold uppercase text-rose-800">Return / Refund</div>
                    <div className="font-mono font-bold text-slate-900 text-xs mt-0.5">
                      {itemSummary.totalReturnsQty} {selectedProduct.unit || 'pcs'}
                    </div>
                    <div className="text-[10px] font-mono text-rose-700">
                      Amt: {formatBHD(itemSummary.totalReturnsAmount)}
                    </div>
                  </div>
                </div>

                {/* FIFO Cost Batches Panel (Shop-Owned & Consignment Batches) */}
                {canViewCostAndProfit && combinedFifoBatches.length > 0 && (
                  <div className="bg-slate-50/80 rounded-lg border border-slate-200 p-2.5">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                        <Package className="w-3.5 h-3.5 text-blue-600" />
                        <span>Cost Batches (FIFO Allocation Order)</span>
                      </span>
                      <span className="text-[10px] font-mono text-slate-500">
                        {combinedFifoBatches.filter((b) => b.remainingQuantity > 0).length} active / {combinedFifoBatches.length} total
                      </span>
                    </div>
                    <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                      {combinedFifoBatches.map((b, bIdx) => {
                        const isActive = b.remainingQuantity > 0;
                        const isCons = b.ownershipType === 'consignment';
                        const srcLabel = isCons
                          ? 'CONSIGN'
                          : b.sourceType === 'purchase'
                          ? 'PO'
                          : b.sourceType === 'adjustment_in'
                          ? 'ADJ+'
                          : b.sourceType === 'return_in'
                          ? 'RET+'
                          : 'OPEN';
                        return (
                          <div
                            key={b.id}
                            className={`shrink-0 px-2.5 py-1.5 rounded-md border text-[11px] font-mono ${
                              isActive
                                ? isCons
                                  ? 'bg-purple-50/60 border-purple-200 text-slate-800 shadow-2xs'
                                  : 'bg-white border-blue-200 text-slate-800 shadow-2xs'
                                : 'bg-slate-100/70 border-slate-200 text-slate-400'
                            }`}
                            title={`${srcLabel} ${b.referenceNumber || ''} • Received: ${b.receivedAt}${b.supplierName ? ` • ${b.supplierName}` : ''}${b.notes ? ` • ${b.notes}` : ''}`}
                          >
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`text-[9px] font-bold px-1 py-0.2 rounded ${
                                  isActive
                                    ? isCons
                                      ? 'bg-purple-100 text-purple-800'
                                      : 'bg-blue-100 text-blue-800'
                                    : 'bg-slate-200 text-slate-500'
                                }`}
                              >
                                #{bIdx + 1} {srcLabel}
                              </span>
                              <span className="font-bold">
                                {b.remainingQuantity}/{b.initialQuantity} {selectedProduct.unit || 'pcs'}
                              </span>
                              <span>@</span>
                              <span className={isActive ? 'text-emerald-700 font-bold' : ''}>
                                {formatBHD(b.unitCost)}
                              </span>
                              {isCons && (
                                <span
                                  className={`text-[9px] px-1 rounded ${
                                    b.vatApplicable
                                      ? 'bg-blue-100 text-blue-800'
                                      : 'bg-slate-200 text-slate-600'
                                  }`}
                                >
                                  {b.vatApplicable ? `+${b.vatRate}% VAT` : 'Exempt'}
                                </span>
                              )}
                            </div>
                            <div className="text-[9px] text-slate-500 mt-0.5 truncate max-w-[210px]">
                              {(b.receivedAt || '').slice(0, 10)}
                              {b.supplierName ? ` • ${b.supplierName}` : b.referenceNumber ? ` • ${b.referenceNumber}` : ''}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* TRANSACTIONS SECTION */}
              <div className="flex-1 min-w-0 flex flex-col">
                {/* Transactions Header Bar */}
                <div className="p-3 border-b border-slate-100 flex items-center justify-between gap-3 bg-white">
                  <div className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                    TRANSACTIONS
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Search inside transactions table */}
                    <div className="relative w-44 sm:w-56">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={tableTxSearch}
                        onChange={(e) => setTableTxSearch(e.target.value)}
                        placeholder="Search..."
                        className="w-full pl-8 pr-2 py-1 text-xs text-slate-700 placeholder-slate-400 bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>

                    {/* PDF Statement Download Button */}
                    <button
                      type="button"
                      onClick={handleExportPDF}
                      disabled={isGeneratingPdf}
                      className="p-1.5 text-rose-600 hover:text-rose-700 hover:bg-rose-50 rounded-md border border-rose-200 transition-colors cursor-pointer flex items-center gap-1 text-xs font-semibold disabled:opacity-50"
                      title="Download Item Statement PDF (A4 Ledger)"
                    >
                      <FileText className="w-4 h-4 text-rose-600" />
                      <span className="hidden sm:inline">{isGeneratingPdf ? 'PDF...' : 'PDF'}</span>
                    </button>

                    {/* Green Excel Export Button */}
                    <button
                      type="button"
                      onClick={handleExportCSV}
                      className="p-1.5 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-md border border-emerald-200 transition-colors cursor-pointer flex items-center gap-1 text-xs font-semibold"
                      title="Export Transactions to Excel / CSV"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                      <span className="hidden sm:inline">Excel</span>
                    </button>
                  </div>
                </div>

                {/* Transactions Table Container with Responsive Horizontal Overflow Protection */}
                {!canHistoryTab ? (
                  <div className="p-10 text-center text-xs text-slate-400">
                    Transaction movement history is restricted for your role.
                  </div>
                ) : (
                <div className="w-full flex-1 overflow-x-auto min-h-[350px]">
                  <table className="w-full min-w-[960px] text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                        <th className="py-2.5 pl-3 pr-1 w-6 text-center whitespace-nowrap"></th>
                        <th className="py-2.5 px-3 whitespace-nowrap min-w-[130px]">
                          <span className="flex items-center gap-1">
                            TYPE
                            <Filter className="w-3 h-3 text-slate-400" />
                          </span>
                        </th>
                        <th className="py-2.5 px-3 whitespace-nowrap min-w-[120px]">
                          <span className="flex items-center gap-1">
                            INVOICE/REF. NO
                          </span>
                        </th>
                        <th className="py-2.5 px-3 whitespace-nowrap min-w-[140px]">
                          <span className="flex items-center gap-1">
                            PARTY / REASON
                          </span>
                        </th>
                        <th className="py-2.5 px-3 whitespace-nowrap min-w-[115px]">
                          <span className="flex items-center gap-1">
                            DATE <ArrowDown className="w-3 h-3 text-slate-600" />
                          </span>
                        </th>
                        <th className="py-2.5 px-3 text-center whitespace-nowrap min-w-[85px]">
                          QTY (+/-)
                        </th>
                        {canViewCostAndProfit && (
                          <th className="py-2.5 px-3 text-right whitespace-nowrap min-w-[95px]">
                            UNIT COST
                          </th>
                        )}
                        <th className="py-2.5 px-3 text-right whitespace-nowrap min-w-[95px]">
                          SALE PRICE
                        </th>
                        {canViewCostAndProfit && (
                          <th className="py-2.5 px-3 text-right whitespace-nowrap min-w-[95px]">
                            PROFIT
                          </th>
                        )}
                        <th className="py-2.5 px-3 text-center whitespace-nowrap min-w-[70px]">
                          BAL
                        </th>
                        <th className="py-2.5 px-3 text-center whitespace-nowrap min-w-[85px]">
                          STATUS
                        </th>
                        <th className="py-2.5 px-2 w-10 text-center whitespace-nowrap"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredEntries.map((entry) => {
                        const dotColor = getDotColor(entry);
                        const displayType = getDisplayType(entry);
                        const statusLabel = getStatusLabel(entry);
                        const isPos = entry.stockChange > 0;
                        const isNeg = entry.stockChange < 0;
                        const qtyLabel = isPos
                          ? `+${entry.quantity}`
                          : isNeg
                          ? `-${entry.quantity}`
                          : `${entry.quantity}`;
                        const isMenuOpen = activeTxMenuId === entry.id;

                        return (
                          <tr
                            key={entry.id}
                            onDoubleClick={() => handleOpenTransactionViewEdit(entry)}
                            className="hover:bg-slate-50/80 transition-colors cursor-pointer select-none"
                            title="Double-click to view order details & added items"
                          >
                            {/* Dot Indicator */}
                            <td className="py-3 pl-3 pr-1 text-center whitespace-nowrap">
                              <span
                                className={`inline-block w-2 h-2 rounded-full ${dotColor}`}
                              ></span>
                            </td>

                            {/* TYPE */}
                            <td className="py-3 px-3 font-medium text-slate-800 whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <span>{displayType}</span>
                                {entry.ownershipType === 'consignment' && (
                                  <span className="px-1 py-0.2 rounded text-[9px] font-bold uppercase bg-purple-100 text-purple-800 border border-purple-200">
                                    Consign
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* INVOICE/REF. NO */}
                            <td className="py-3 px-3 font-mono text-slate-700 whitespace-nowrap">
                              {entry.referenceNumber || '—'}
                            </td>

                            {/* PARTY / REASON */}
                            <td className="py-3 px-3 text-slate-700 max-w-[180px]">
                              <div className="truncate font-medium" title={entry.party || entry.notes}>
                                {(entry.transactionType === 'stock_adjustment_in' ||
                                  entry.transactionType === 'stock_adjustment_out') &&
                                entry.notes
                                  ? entry.notes
                                  : entry.party ||
                                    (entry.transactionType === 'pos_sale'
                                      ? 'Cash Sale'
                                      : entry.notes || '—')}
                              </div>
                              {entry.notes &&
                                entry.transactionType !== 'stock_adjustment_in' &&
                                entry.transactionType !== 'stock_adjustment_out' && (
                                  <div className="text-[10px] text-slate-400 truncate" title={entry.notes}>
                                    {entry.notes}
                                  </div>
                                )}
                            </td>

                            {/* DATE */}
                            <td className="py-3 px-3 font-mono text-slate-600 whitespace-nowrap">
                              {formatBahrainDateTime(entry.dateTime)}
                            </td>

                            {/* QUANTITY (+/-) */}
                            <td className="py-3 px-3 text-center font-mono font-bold whitespace-nowrap">
                              <span
                                className={
                                  isPos
                                    ? 'text-emerald-700'
                                    : isNeg
                                    ? 'text-rose-700'
                                    : 'text-slate-800'
                                }
                              >
                                {qtyLabel}
                              </span>
                            </td>

                            {/* UNIT COST */}
                            {canViewCostAndProfit && (
                              <td className="py-3 px-3 text-right font-mono text-slate-700 whitespace-nowrap">
                                <div>
                                  {typeof entry.costPrice === 'number'
                                    ? formatBHD(entry.costPrice)
                                    : '—'}
                                </div>
                                {entry.transactionType === 'purchase' && entry.ownershipType === 'consignment' && (
                                  <div className={`text-[9px] font-mono ${entry.vatApplicable ? 'text-blue-700' : 'text-slate-400'}`}>
                                    {entry.vatApplicable
                                      ? `VAT ${entry.vatRate ?? 10}%: +${formatBHD(entry.vatAmount ?? 0)}`
                                      : 'VAT Exempt'}
                                  </div>
                                )}
                                {entry.batchAllocations && entry.batchAllocations.length > 1 && (
                                  <div
                                    className="text-[9px] text-slate-400 font-mono truncate max-w-[125px] ml-auto"
                                    title={entry.batchAllocations
                                      .map((b) => `${b.quantity} × ${b.unitCost.toFixed(3)}`)
                                      .join(' + ')}
                                  >
                                    {entry.batchAllocations
                                      .map((b) => `${b.quantity}×${b.unitCost.toFixed(3)}`)
                                      .join('+')}
                                  </div>
                                )}
                              </td>
                            )}

                            {/* SALE PRICE */}
                            <td className="py-3 px-3 text-right font-mono text-slate-800 whitespace-nowrap">
                              <div>
                                {typeof entry.salePrice === 'number'
                                  ? formatBHD(entry.salePrice)
                                  : '—'}
                              </div>
                              {entry.transactionType === 'pos_sale' && typeof entry.vatAmount === 'number' && entry.vatAmount > 0 && (
                                <div className="text-[9px] font-mono text-emerald-700">
                                  VAT {entry.vatRate ?? 10}%: +{formatBHD(entry.vatAmount)}
                                </div>
                              )}
                              {entry.transactionType === 'pos_sale' && entry.vatApplicable === false && (
                                <div className="text-[9px] font-mono text-slate-400">
                                  Exempt
                                </div>
                              )}
                            </td>

                            {/* PROFIT */}
                            {canViewCostAndProfit && (
                              <td className="py-3 px-3 text-right font-mono font-bold whitespace-nowrap">
                                {typeof entry.profit === 'number' ? (
                                  <span
                                    className={
                                      entry.isRefunded
                                        ? 'line-through text-slate-400'
                                        : entry.profit >= 0
                                        ? 'text-emerald-700'
                                        : 'text-rose-700'
                                    }
                                  >
                                    {formatBHD(entry.profit)}
                                  </span>
                                ) : (
                                  <span className="text-slate-300 font-normal">—</span>
                                )}
                              </td>
                            )}

                            {/* BAL (STOCK AFTER) */}
                            <td className="py-3 px-3 text-center font-mono font-semibold text-teal-700 whitespace-nowrap">
                              {entry.stockAfter !== undefined ? entry.stockAfter : '—'}
                            </td>

                            {/* STATUS */}
                            <td className="py-3 px-3 text-center text-slate-700 whitespace-nowrap">
                              {statusLabel}
                            </td>

                            {/* 3-Dots Menu (Matches Image 2) */}
                            <td
                              className="py-3 px-2 text-center text-slate-400 hover:text-slate-600 relative whitespace-nowrap"
                              data-dropdown-container
                            >
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveTxMenuId(isMenuOpen ? null : entry.id);
                                  setActiveItemMenuId(null);
                                }}
                                className="p-1 rounded hover:bg-slate-200/50 cursor-pointer"
                                title="Transaction Options"
                              >
                                <MoreVertical className="w-3.5 h-3.5" />
                              </button>

                              {/* Dropdown Menu (View/Edit, Cancel Invoice, Delete, Duplicate, Open PDF, Preview, Print, Convert To Return, Payment History, View History) */}
                              {isMenuOpen && (
                                <div className="absolute right-2 top-8 z-40 bg-white rounded-lg shadow-2xl border border-slate-200 py-1.5 w-44 text-xs divide-y divide-slate-100 text-slate-700 text-left animate-in fade-in zoom-in-95">
                                  <div className="py-0.5">
                                    {/* View/Edit: Opens full Purchase or Sale Order showing all items added on that date */}
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setActiveTxMenuId(null);
                                        handleOpenTransactionViewEdit(entry);
                                      }}
                                      className="w-full text-left px-3 py-1.5 hover:bg-slate-50 font-medium flex items-center gap-1.5 cursor-pointer text-blue-700"
                                    >
                                      <span>{canEditTx ? 'View/Edit' : 'View Details'}</span>
                                    </button>

                                    {canEditTx && (entry.transactionType === 'pos_sale' ||
                                      entry.sourceType === 'sale' ||
                                      Boolean(
                                        effectiveSales.find(
                                          (s) =>
                                            (entry.sourceRecordId && s.id === entry.sourceRecordId) ||
                                            s.invoiceNumber === entry.referenceNumber ||
                                            s.id === entry.referenceNumber
                                        )
                                      )) && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setActiveTxMenuId(null);
                                          handleCancelInvoice(entry);
                                        }}
                                        className="w-full text-left px-3 py-1.5 hover:bg-slate-50 font-medium text-slate-700 flex items-center gap-1.5 cursor-pointer"
                                      >
                                        <span>Cancel Invoice</span>
                                      </button>
                                    )}

                                    {canDeleteItemOrTx && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setActiveTxMenuId(null);
                                          handleDeleteTransaction(entry);
                                        }}
                                        className="w-full text-left px-3 py-1.5 hover:bg-rose-50 text-rose-600 font-medium flex items-center gap-1.5 cursor-pointer"
                                      >
                                        <span>Delete</span>
                                      </button>
                                    )}
                                  </div>

                                  <div className="py-0.5">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setActiveTxMenuId(null);
                                        handleDuplicateSale(entry);
                                      }}
                                      className="w-full text-left px-3 py-1.5 hover:bg-slate-50 font-medium flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <span>Duplicate</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setActiveTxMenuId(null);
                                        handleOpenPdfA4(entry);
                                      }}
                                      className="w-full text-left px-3 py-1.5 hover:bg-blue-50 text-blue-700 font-medium flex items-center gap-1.5 cursor-pointer"
                                      title="Open directly in A4 size PDF format"
                                    >
                                      <span>Open PDF</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setActiveTxMenuId(null);
                                        handlePrintTransactionReceipt(entry);
                                      }}
                                      className="w-full text-left px-3 py-1.5 hover:bg-slate-50 font-medium flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <span>Preview</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setActiveTxMenuId(null);
                                        handlePrintTransactionReceipt(entry);
                                      }}
                                      className="w-full text-left px-3 py-1.5 hover:bg-slate-50 font-medium flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <span>Print</span>
                                    </button>
                                  </div>

                                  <div className="py-0.5">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setActiveTxMenuId(null);
                                        handleConvertToReturn(entry);
                                      }}
                                      className="w-full text-left px-3 py-1.5 hover:bg-slate-50 font-medium flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <span>Convert To Return</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setActiveTxMenuId(null);
                                        setSelectedPaymentHistoryEntry(entry);
                                      }}
                                      className="w-full text-left px-3 py-1.5 hover:bg-slate-50 font-medium flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <span>Payment History</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setActiveTxMenuId(null);
                                        handleOpenTransactionViewEdit(entry);
                                      }}
                                      className="w-full text-left px-3 py-1.5 hover:bg-slate-50 font-medium flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <span>View History</span>
                                    </button>
                                  </div>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}

                      {filteredEntries.length === 0 && (
                        <tr>
                          <td colSpan={canViewCostAndProfit ? 12 : 10} className="py-12 text-center text-slate-400 text-xs">
                            No transactions recorded for this item yet. Use "+ Add Sale", "+ Add Purchase", or "ADJUST ITEM" to generate records.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                )}
              </div>
            </>
          ) : (
            <div className="p-12 text-center text-slate-400 text-xs">
              Select an item from the left column to view its details and transaction history.
            </div>
          )}
        </div>
      </div>

      {/* =========================================================================
          MODAL 1: STOCK ADJUSTMENT MODAL (Reduce Stock OFF by default!)
          ========================================================================= */}
      {isAdjustmentModalOpen && (adjustmentTargetProduct || selectedProduct) && (() => {
        const target = adjustmentTargetProduct || selectedProduct;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
            <div className="bg-white rounded-xl p-6 max-w-2xl w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 my-8 relative">
              {/* Header: Title on Left, Toggle Switch in center/header, X on Right */}
              <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-6">
                <div className="flex items-center gap-4">
                  <h3 className="font-bold text-base text-slate-900 tracking-tight">
                    Stock Adjustment
                  </h3>

                  {/* Add Stock / Reduce Stock Toggle: Defaults to Add Stock (Reduce Stock OFF!) */}
                  <div className="flex items-center gap-2">
                    <span
                      onClick={() => setAdjType('add')}
                      className={`text-xs font-semibold cursor-pointer transition-colors ${
                        adjType === 'add' ? 'text-blue-600 font-bold' : 'text-slate-400 hover:text-slate-600'
                      }`}
                    >
                      Add Stock
                    </span>

                    {/* Blue Pill Toggle Switch (OFF = Add Stock, ON = Reduce Stock) */}
                    <button
                      type="button"
                      onClick={() => setAdjType(adjType === 'add' ? 'reduce' : 'add')}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors focus:outline-none ${
                        adjType === 'reduce' ? 'bg-blue-600' : 'bg-slate-300'
                      }`}
                      role="switch"
                      aria-checked={adjType === 'reduce'}
                      title={adjType === 'reduce' ? 'Reduce Stock is ON' : 'Reduce Stock is OFF (Add Stock Mode)'}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ease-in-out mt-[3px] ${
                          adjType === 'reduce' ? 'translate-x-4' : 'translate-x-1'
                        }`}
                      />
                    </button>

                    <span
                      onClick={() => setAdjType('reduce')}
                      className={`text-xs font-semibold cursor-pointer transition-colors ${
                        adjType === 'reduce' ? 'text-slate-800 font-bold' : 'text-slate-400 hover:text-slate-600'
                      }`}
                    >
                      Reduce Stock
                    </span>
                  </div>
                </div>

                {/* Close Button X */}
                <button
                  type="button"
                  onClick={() => {
                    setIsAdjustmentModalOpen(false);
                    setAdjustmentTargetProduct(null);
                  }}
                  className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {adjFormError && (
                <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{adjFormError}</span>
                </div>
              )}

              <form onSubmit={handleSaveStockAdjustment} className="space-y-6">
                {/* Row 1: Item Name on Left | Adjustment Date on Right (Matching Image 3) */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  {/* Left: Item Name */}
                  <div>
                    <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">
                      Item Name
                    </div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5">
                      {target.name}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                      Current Stock: {target.stock} {target.unit || 'pcs'}
                    </div>
                  </div>

                  {/* Right: Adjustment Date Floating Border Box (Matching Image 3) */}
                  <div className="relative w-full sm:w-56">
                    <div className="relative border border-slate-300 rounded-md px-3 py-1.5 bg-white focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500">
                      <span className="absolute -top-2 left-2.5 bg-white px-1 text-[10px] font-medium text-slate-500">
                        Adjustment Date
                      </span>
                      <div className="flex items-center justify-between">
                        <input
                          type="date"
                          value={adjDate}
                          onChange={(e) => setAdjDate(e.target.value)}
                          className="w-full text-xs text-slate-800 bg-transparent focus:outline-none"
                          required
                        />
                        <CalendarIcon className="w-3.5 h-3.5 text-slate-400 pointer-events-none shrink-0" />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Row 2: Four Inputs in a Row: Total Qty | Unit Cost | Unit Sale Price | Details */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {/* 1. Total Qty */}
                  <div>
                    <input
                      type="number"
                      min="0.001"
                      step="any"
                      value={adjTotalQty}
                      onChange={(e) => {
                        setAdjTotalQty(e.target.value);
                        setAdjFormError(null);
                      }}
                      placeholder="Total Qty"
                      className="w-full px-3 py-2 border border-slate-300 rounded-md text-xs font-mono font-medium placeholder-slate-400 text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                      required
                    />
                    <div className="text-[10px] text-slate-400 mt-1">
                      {adjType === 'add' ? 'Quantity to add to stock' : 'Quantity to reduce from stock'}
                    </div>
                  </div>

                  {/* 2. Unit Cost (Purchase Price / Batch Cost) */}
                  {canViewCostAndProfit && (
                    <div>
                      <input
                        type="number"
                        min="0"
                        step="0.001"
                        value={adjAtPrice}
                        onChange={(e) => setAdjAtPrice(e.target.value)}
                        disabled={adjType === 'reduce'}
                        placeholder="Unit Cost (New Batch)"
                        className={`w-full px-3 py-2 border border-slate-300 rounded-md text-xs font-mono font-medium placeholder-slate-400 text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500 ${
                          adjType === 'reduce' ? 'bg-slate-100 text-slate-400 cursor-not-allowed' : ''
                        }`}
                      />
                      <div className="text-[10px] text-slate-500 mt-1">
                        {adjType === 'add'
                          ? 'New batch unit cost • Old batches unchanged'
                          : 'FIFO batch cost applied automatically'}
                      </div>
                    </div>
                  )}

                  {/* 3. Unit Sale Price */}
                  <div>
                    <input
                      type="number"
                      min="0"
                      step="0.001"
                      value={adjSalePrice}
                      onChange={(e) => setAdjSalePrice(e.target.value)}
                      disabled={adjType === 'reduce'}
                      placeholder="Unit Sale Price"
                      className={`w-full px-3 py-2 border border-slate-300 rounded-md text-xs font-mono font-medium placeholder-slate-400 text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500 ${
                        adjType === 'reduce' ? 'bg-slate-100 text-slate-400 cursor-not-allowed' : ''
                      }`}
                    />
                    <div className="text-[10px] text-slate-500 mt-1">
                      {adjType === 'add'
                        ? 'Selling price valuation (BHD)'
                        : 'Past sale profits remain untouched'}
                    </div>
                  </div>

                  {/* 4. Details */}
                  <div>
                    <input
                      type="text"
                      value={adjDetails}
                      onChange={(e) => setAdjDetails(e.target.value)}
                      placeholder="Reason / Details"
                      className="w-full px-3 py-2 border border-slate-300 rounded-md text-xs font-medium placeholder-slate-400 text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                    <div className="text-[10px] text-slate-400 mt-1">
                      Reason, audit note or reference
                    </div>
                  </div>
                </div>

                {/* Live Stock Preview & Over-reduction Guardrail */}
                {(() => {
                  const parsedQ = parseFloat(adjTotalQty);
                  if (isNaN(parsedQ) || parsedQ <= 0) return null;
                  const projected =
                    adjType === 'add' ? target.stock + parsedQ : target.stock - parsedQ;
                  const isOver = adjType === 'reduce' && parsedQ > target.stock;
                  return (
                    <div
                      className={`p-2.5 rounded-lg border text-xs flex items-center justify-between ${
                        isOver
                          ? 'bg-rose-50 border-rose-200 text-rose-700 font-semibold'
                          : 'bg-slate-50 border-slate-200 text-slate-700'
                      }`}
                    >
                      <span>
                        {isOver
                          ? `Cannot reduce ${parsedQ} ${target.unit || 'pcs'}: exceeds available stock (${target.stock}).`
                          : adjType === 'add'
                          ? `New FIFO batch (+${parsedQ} ${target.unit || 'pcs'}) will be added.`
                          : `Will deduct ${parsedQ} ${target.unit || 'pcs'} from earliest FIFO batch(es).`}
                      </span>
                      <span className="font-mono font-bold">
                        {target.stock} → {projected}
                      </span>
                    </div>
                  );
                })()}

                {/* Row 3: Bottom Right Vibrant Blue Save Button (Matching Image 3) */}
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="submit"
                    disabled={
                      !canManageStock ||
                      (adjType === 'reduce' &&
                        !isNaN(parseFloat(adjTotalQty)) &&
                        parseFloat(adjTotalQty) > target.stock)
                    }
                    className="px-6 py-2 rounded-md bg-[#1976d2] hover:bg-[#1565c0] disabled:opacity-50 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* =========================================================================
          MODAL 2: FULL PURCHASE ORDER DETAILS POPUP (Shows date & all items added on that day)
          ========================================================================= */}
      {selectedPurchaseForView && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl p-6 max-w-2xl w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 my-8">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-base text-slate-900 font-mono">
                      {selectedPurchaseForView.purchaseNumber || 'PURCHASE ORDER'}
                    </h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200 uppercase">
                      {selectedPurchaseForView.paymentStatus || 'PAID'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Purchase Order Details • All Added Products &amp; Quantities
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPurchaseForView(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Supplier & Bill Metadata */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200 mb-4 text-xs">
              <div>
                <span className="text-[10px] text-slate-400 font-bold uppercase block">Supplier</span>
                <span className="font-bold text-slate-900">{selectedPurchaseForView.supplierName}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 font-bold uppercase block">Supplier Invoice</span>
                <span className="font-mono font-semibold text-slate-800">
                  {selectedPurchaseForView.supplierInvoiceNo || 'N/A'}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 font-bold uppercase block">Purchase Date &amp; Time</span>
                <span className="font-mono text-slate-800 font-semibold">{selectedPurchaseForView.date}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 font-bold uppercase block">Payment Method</span>
                <span className="font-semibold text-slate-800 uppercase">
                  {selectedPurchaseForView.paymentMethod || 'CASH'}
                </span>
              </div>
            </div>

            {/* Line Items Table: Displays all items added in this purchase order */}
            <div className="border border-slate-200 rounded-xl overflow-hidden mb-4">
              <div className="p-2.5 bg-slate-50 border-b border-slate-200 font-bold text-xs text-slate-700 flex items-center justify-between">
                <span>Items Added in this Purchase</span>
                <span className="text-[11px] text-slate-500 font-normal font-mono">
                  {(selectedPurchaseForView.items || []).length} items
                </span>
              </div>
              <div className="overflow-x-auto max-h-60">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100/60 text-[10px] font-bold text-slate-500 uppercase border-b border-slate-200">
                      <th className="p-2.5">Item Description</th>
                      <th className="p-2.5 text-center">Qty Added</th>
                      {canViewCostAndProfit && (
                        <>
                          <th className="p-2.5 text-right">Unit Cost Price</th>
                          <th className="p-2.5 text-right">Line Total</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(selectedPurchaseForView.items || []).map((it, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="p-2.5">
                          <div className="font-semibold text-slate-900">
                            {it.name || (it as any).productName}
                          </div>
                          {(it as any).sku && (
                            <div className="text-[10px] text-slate-400 font-mono">{(it as any).sku}</div>
                          )}
                        </td>
                        <td className="p-2.5 text-center font-mono font-bold">{it.quantity}</td>
                        {canViewCostAndProfit && (
                          <>
                            <td className="p-2.5 text-right font-mono text-slate-800">{formatBHD(it.costPrice)}</td>
                            <td className="p-2.5 text-right font-mono font-bold text-slate-900">
                              {formatBHD(it.total)}
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Totals Summary */}
            {canViewCostAndProfit && (
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5 text-xs mb-4">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal:</span>
                  <span className="font-mono">{formatBHD(selectedPurchaseForView.subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Bahrain VAT (10%):</span>
                  <span className="font-mono">{formatBHD(selectedPurchaseForView.taxAmount)}</span>
                </div>
                <div className="flex justify-between font-bold text-sm text-slate-900 pt-1 border-t border-slate-200">
                  <span>Grand Total:</span>
                  <span className="font-mono text-blue-700">{formatBHD(selectedPurchaseForView.grandTotal)}</span>
                </div>
              </div>
            )}

            {/* Footer Buttons */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 py-1.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Bill</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedPurchaseForView(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 3: FULL SALE ORDER DETAILS POPUP (Shows sale date & all items sold on that day)
          ========================================================================= */}
      {selectedSaleForViewDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl p-6 max-w-2xl w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 my-8">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <ShoppingCart className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-base text-slate-900 font-mono">
                      {selectedSaleForViewDetails.invoiceNumber || 'SALE ORDER'}
                    </h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 uppercase">
                      {selectedSaleForViewDetails.paymentStatus || 'PAID'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Sale Order Details • All Sold Items &amp; Pricing
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSaleForViewDetails(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Customer & Sale Metadata */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200 mb-4 text-xs">
              <div>
                <span className="text-[10px] text-slate-400 font-bold uppercase block">Customer / Party</span>
                <span className="font-bold text-slate-900">{selectedSaleForViewDetails.customerName || 'Cash Customer'}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 font-bold uppercase block">Sale Date &amp; Time</span>
                <span className="font-mono font-semibold text-slate-800">{selectedSaleForViewDetails.date}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 font-bold uppercase block">Payment Method</span>
                <span className="font-semibold text-slate-800 uppercase">
                  {selectedSaleForViewDetails.paymentMethod || 'CASH'}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 font-bold uppercase block">Sales Staff</span>
                <span className="font-semibold text-slate-800">
                  {selectedSaleForViewDetails.salesmanName || selectedSaleForViewDetails.cashierName || 'Staff'}
                </span>
              </div>
            </div>

            {/* Line Items Table: Displays all items sold in this transaction */}
            <div className="border border-slate-200 rounded-xl overflow-hidden mb-4">
              <div className="p-2.5 bg-slate-50 border-b border-slate-200 font-bold text-xs text-slate-700 flex items-center justify-between">
                <span>Items Sold in this Order</span>
                <span className="text-[11px] text-slate-500 font-normal font-mono">
                  {(selectedSaleForViewDetails.items || []).length} items
                </span>
              </div>
              <div className="overflow-x-auto max-h-60">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100/60 text-[10px] font-bold text-slate-500 uppercase border-b border-slate-200">
                      <th className="p-2.5">Item Description</th>
                      <th className="p-2.5 text-center">Qty Sold</th>
                      <th className="p-2.5 text-right">Unit Price</th>
                      <th className="p-2.5 text-right">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(selectedSaleForViewDetails.items || []).map((it, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="p-2.5">
                          <div className="font-semibold text-slate-900">{it.productName}</div>
                          {it.sku && <div className="text-[10px] text-slate-400 font-mono">{it.sku}</div>}
                          {it.imeiNumbers && it.imeiNumbers.length > 0 && (
                            <div className="text-[10px] text-purple-700 font-mono mt-0.5">
                              IMEI: {it.imeiNumbers.join(', ')}
                            </div>
                          )}
                        </td>
                        <td className="p-2.5 text-center font-mono font-bold">{it.quantity}</td>
                        <td className="p-2.5 text-right font-mono text-slate-800">{formatBHD(it.unitPrice)}</td>
                        <td className="p-2.5 text-right font-mono font-bold text-slate-900">
                          {formatBHD(it.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Totals Summary */}
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5 text-xs mb-4">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal:</span>
                <span className="font-mono">{formatBHD(selectedSaleForViewDetails.subtotal)}</span>
              </div>
              {selectedSaleForViewDetails.discount > 0 && (
                <div className="flex justify-between text-rose-600">
                  <span>Discount:</span>
                  <span className="font-mono">-{formatBHD(selectedSaleForViewDetails.discount)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>Bahrain VAT (10%):</span>
                <span className="font-mono">{formatBHD(selectedSaleForViewDetails.tax)}</span>
              </div>
              <div className="flex justify-between font-bold text-sm text-slate-900 pt-1 border-t border-slate-200">
                <span>Grand Total:</span>
                <span className="font-mono text-emerald-700">{formatBHD(selectedSaleForViewDetails.grandTotal)}</span>
              </div>
              <div className="flex justify-between text-emerald-700 font-semibold">
                <span>Amount Paid:</span>
                <span className="font-mono">{formatBHD(selectedSaleForViewDetails.paidAmount)}</span>
              </div>
            </div>

            {/* Footer Buttons */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setSelectedSaleForViewReceipt(selectedSaleForViewDetails);
                  setSelectedSaleForViewDetails(null);
                }}
                className="px-3 py-1.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Thermal Receipt</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedSaleForViewDetails(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 4: PRODUCT EDIT MODAL (Triggered by Left Column 3-dots "View/Edit")
          ========================================================================= */}
      {isEditProductModalOpen && editingProductItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 my-8">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
                  <Sliders className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900">View / Edit Product</h3>
                  <p className="text-xs text-slate-500">Update item details and pricing</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsEditProductModalOpen(false);
                  setEditingProductItem(null);
                }}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProductEdit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Item Name: <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={editProdName}
                  onChange={(e) => setEditProdName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    SKU / Item Code:
                  </label>
                  <input
                    type="text"
                    value={editProdSku}
                    onChange={(e) => setEditProdSku(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-medium focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Barcode (Manual Edit):
                  </label>
                  <input
                    type="text"
                    value={editProdBarcode}
                    onChange={(e) => {
                      setEditProdBarcode(e.target.value);
                      if (editProdError) setEditProdError(null);
                    }}
                    placeholder="Optional barcode"
                    className={`w-full px-3 py-2 border rounded-xl text-xs font-mono font-medium focus:outline-none ${
                      editProdError ? 'border-rose-400 bg-rose-50 text-rose-800' : 'border-slate-300'
                    }`}
                  />
                </div>
              </div>
              {editProdError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs font-semibold">
                  {editProdError}
                </div>
              )}

              <div className={`grid ${canViewCostAndProfit ? 'grid-cols-2' : 'grid-cols-1'} gap-3`}>
                {canViewCostAndProfit && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Cost Price (BHD):
                    </label>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={editProdCostPrice}
                      onChange={(e) => setEditProdCostPrice(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-bold focus:outline-none"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Sale Price (BHD):
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    value={editProdSellingPrice}
                    onChange={(e) => setEditProdSellingPrice(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-bold focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Category:
                  </label>
                  <select
                    value={editProdCategory}
                    onChange={(e) => setEditProdCategory(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white text-slate-800 font-semibold focus:outline-none"
                  >
                    <option value="accessories">Accessories</option>
                    <option value="parts">Spare Parts</option>
                    <option value="devices">Devices</option>
                    <option value="general">General</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Min Stock Alert:
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={editProdMinStock}
                    onChange={(e) => setEditProdMinStock(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-bold focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Warranty:
                </label>
                <input
                  type="text"
                  value={editProdWarranty}
                  onChange={(e) => setEditProdWarranty(e.target.value)}
                  placeholder="e.g. 1 Year Official"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs text-slate-800 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditProductModalOpen(false);
                    setEditingProductItem(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 5: DELETE PRODUCT & TRANSACTION CONFIRMATION MODALS
          ========================================================================= */}
      <ConfirmDeleteModal
        isOpen={Boolean(productToDelete)}
        title="Delete Item?"
        message="Are you sure you want to delete this record?"
        itemName={productToDelete?.name}
        details="This item will be removed from active inventory."
        isDeleting={isConfirmingDelete}
        onCancel={() => setProductToDelete(null)}
        onConfirm={handleConfirmDeleteProduct}
      />

      <ConfirmDeleteModal
        isOpen={Boolean(pendingTxAction)}
        title={
          pendingTxAction?.type === 'cancel_sale'
            ? `Cancel Invoice #${pendingTxAction.sale?.invoiceNumber}?`
            : 'Delete Transaction Record?'
        }
        message={
          pendingTxAction?.type === 'cancel_sale'
            ? `Are you sure you want to cancel Invoice #${pendingTxAction.sale?.invoiceNumber}? This will cancel the invoice, restore sold items back to inventory, and release IMEIs.`
            : 'Are you sure you want to delete this record?'
        }
        itemName={pendingTxAction?.entry.referenceNumber}
        confirmLabel={pendingTxAction?.type === 'cancel_sale' ? 'Confirm Cancel' : 'Confirm Delete'}
        isDeleting={isConfirmingDelete}
        onCancel={() => setPendingTxAction(null)}
        onConfirm={handleConfirmPendingTxAction}
      />

      {/* =========================================================================
          MODAL 6: PAYMENT HISTORY MODAL (Triggered by Transactions 3-dots)
          ========================================================================= */}
      {selectedPaymentHistoryEntry && (() => {
        const linkedSale = effectiveSales.find(
          (s) =>
            (selectedPaymentHistoryEntry.sourceRecordId && s.id === selectedPaymentHistoryEntry.sourceRecordId) ||
            s.invoiceNumber === selectedPaymentHistoryEntry.referenceNumber ||
            s.id === selectedPaymentHistoryEntry.referenceNumber
        );

        const linkedPurchase = !linkedSale
          ? effectivePurchases.find(
              (p) =>
                (selectedPaymentHistoryEntry.sourceRecordId && p.id === selectedPaymentHistoryEntry.sourceRecordId) ||
                p.purchaseNumber === selectedPaymentHistoryEntry.referenceNumber ||
                p.supplierInvoiceNo === selectedPaymentHistoryEntry.referenceNumber ||
                p.id === selectedPaymentHistoryEntry.referenceNumber
            )
          : null;

        const invoiceTotal = linkedSale
          ? linkedSale.grandTotal
          : linkedPurchase
          ? linkedPurchase.grandTotal
          : (selectedPaymentHistoryEntry.salePrice ?? selectedPaymentHistoryEntry.costPrice ?? 0) * (selectedPaymentHistoryEntry.quantity || 1);

        const invoicePaid = linkedSale
          ? linkedSale.paidAmount
          : linkedPurchase
          ? (linkedPurchase.paidAmount ?? (linkedPurchase.paymentStatus === 'paid' ? linkedPurchase.grandTotal : 0))
          : invoiceTotal;

        const invoiceBalance = linkedSale
          ? linkedSale.dueAmount
          : linkedPurchase
          ? (linkedPurchase.dueAmount ?? 0)
          : 0;

        const paymentMethodRaw = linkedSale
          ? linkedSale.paymentMethod
          : linkedPurchase
          ? linkedPurchase.paymentMethod
          : 'cash';

        const paymentMethodDisplay = (paymentMethodRaw || 'cash').replace('_', ' ').toUpperCase();

        const paymentStatusBadge = linkedSale
          ? linkedSale.status === 'refunded'
            ? { text: 'Refunded / Cancelled', bg: 'bg-rose-50 text-rose-700 border-rose-200' }
            : invoiceBalance <= 0.0001
            ? { text: 'Paid in Full', bg: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
            : { text: 'Partial Due', bg: 'bg-amber-50 text-amber-700 border-amber-200' }
          : linkedPurchase
          ? linkedPurchase.paymentStatus === 'paid'
            ? { text: 'Paid in Full', bg: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
            : { text: 'Due / Partial', bg: 'bg-amber-50 text-amber-700 border-amber-200' }
          : { text: 'Paid', bg: 'bg-emerald-50 text-emerald-700 border-emerald-200' };

        const ref = selectedPaymentHistoryEntry.referenceNumber;
        const invNo = linkedSale?.invoiceNumber;
        const poNo = linkedPurchase?.purchaseNumber || linkedPurchase?.supplierInvoiceNo;

        const linkedVouchers = (state.payment_transactions || []).filter((tx) => {
          if (ref && tx.referenceInvoice === ref) return true;
          if (invNo && tx.referenceInvoice === invNo) return true;
          if (poNo && tx.referenceInvoice === poNo) return true;
          return false;
        });

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
            <div className="bg-white rounded-2xl p-6 max-w-xl w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 my-8">
              {/* Header */}
              <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 mb-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                    <CreditCard className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-base text-slate-900">Payment History</h3>
                    <p className="text-xs text-slate-500 font-mono">
                      Ref / Invoice: {selectedPaymentHistoryEntry.referenceNumber || 'N/A'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedPaymentHistoryEntry(null)}
                  className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* 3 Prominent Summary Cards (Invoice Amount, Paid Amount, Due Balance) */}
              <div className="grid grid-cols-3 gap-2.5 mb-4 text-center">
                <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200">
                  <span className="text-[10px] font-bold text-blue-700 uppercase tracking-wider block">
                    Invoice Amount
                  </span>
                  <span className="text-base font-mono font-bold text-blue-950 block mt-0.5">
                    {formatBHD(invoiceTotal)}
                  </span>
                  <span className="text-[9px] text-slate-500 block">Total Billed</span>
                </div>

                <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
                  <span className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider block">
                    Total Paid
                  </span>
                  <span className="text-base font-mono font-bold text-emerald-800 block mt-0.5">
                    {formatBHD(invoicePaid)}
                  </span>
                  <span className="text-[9px] text-emerald-600 font-medium block">Received</span>
                </div>

                <div
                  className={`p-3 rounded-xl border ${
                    invoiceBalance > 0.0001
                      ? 'bg-rose-50/70 border-rose-200 text-rose-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  <span
                    className={`text-[10px] font-bold uppercase tracking-wider block ${
                      invoiceBalance > 0.0001 ? 'text-rose-700' : 'text-slate-500'
                    }`}
                  >
                    Balance Due
                  </span>
                  <span
                    className={`text-base font-mono font-bold block mt-0.5 ${
                      invoiceBalance > 0.0001 ? 'text-rose-700' : 'text-slate-800'
                    }`}
                  >
                    {formatBHD(invoiceBalance)}
                  </span>
                  <span className="text-[9px] text-slate-500 block">
                    {invoiceBalance > 0.0001 ? 'Pending Collection' : 'Settled in Full'}
                  </span>
                </div>
              </div>

              {/* Transaction Metadata Strip */}
              <div className="bg-slate-50 rounded-xl p-3 border border-slate-200 space-y-1.5 text-xs mb-4">
                <div className="flex justify-between">
                  <span className="text-slate-500">Party / Customer:</span>
                  <span className="font-bold text-slate-800">
                    {selectedPaymentHistoryEntry.party || linkedSale?.customerName || linkedPurchase?.supplierName || 'Cash Customer'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Transaction Date:</span>
                  <span className="font-mono text-slate-800">
                    {selectedPaymentHistoryEntry.dateTime || linkedSale?.date || linkedPurchase?.date || '—'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Primary Payment Method:</span>
                  <span className="font-semibold text-slate-800 font-mono">
                    {paymentMethodDisplay}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Payment Status:</span>
                  <span className={`font-semibold text-[11px] px-2 py-0.5 rounded-full border ${paymentStatusBadge.bg}`}>
                    {paymentStatusBadge.text}
                  </span>
                </div>
              </div>

              {/* Split Payment Breakdown if applicable */}
              {linkedSale?.paymentMethod === 'split' && linkedSale.splitPayments && (
                <div className="p-3 bg-purple-50/60 rounded-xl border border-purple-200 text-xs mb-4 space-y-1">
                  <span className="text-[10.5px] font-bold text-purple-900 block">Split Payment Breakdown:</span>
                  <div className="grid grid-cols-3 gap-2 pt-1 font-mono text-[11px]">
                    <div>
                      <span className="text-slate-500 text-[10px] block">Cash:</span>
                      <span className="font-bold text-slate-800">
                        {formatBHD(linkedSale.splitPayments.cashAmount || 0)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 text-[10px] block">Card / POS:</span>
                      <span className="font-bold text-slate-800">
                        {formatBHD(linkedSale.splitPayments.cardAmount || 0)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 text-[10px] block">BenefitPay:</span>
                      <span className="font-bold text-slate-800">
                        {formatBHD(linkedSale.splitPayments.benefitPayAmount || 0)}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Payment Vouchers & Settlement Ledger */}
              <div className="mb-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Receipt className="w-3.5 h-3.5 text-blue-600" />
                    <span>Payment Ledger &amp; Vouchers</span>
                  </span>
                  <span className="text-[10px] text-slate-400 font-mono">
                    {linkedVouchers.length > 0 ? `${linkedVouchers.length} voucher(s)` : 'Direct settlement'}
                  </span>
                </div>

                {linkedVouchers.length > 0 ? (
                  <div className="border border-slate-200 rounded-xl overflow-hidden max-h-40 overflow-y-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-100 text-slate-600 font-semibold border-b border-slate-200">
                        <tr>
                          <th className="py-1.5 px-2.5 font-mono">Voucher</th>
                          <th className="py-1.5 px-2.5">Date</th>
                          <th className="py-1.5 px-2.5">Method</th>
                          <th className="py-1.5 px-2.5 text-right">Amount</th>
                          <th className="py-1.5 px-2.5">Processed By</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {linkedVouchers.map((v) => (
                          <tr key={v.id} className="hover:bg-slate-50">
                            <td className="py-1.5 px-2.5 font-mono font-medium text-blue-700">
                              {v.voucherNo}
                            </td>
                            <td className="py-1.5 px-2.5 font-mono text-slate-600 whitespace-nowrap">
                              {v.date}
                            </td>
                            <td className="py-1.5 px-2.5 uppercase font-medium text-slate-700">
                              {v.paymentMethod?.replace('_', ' ')}
                            </td>
                            <td className="py-1.5 px-2.5 text-right font-mono font-bold text-emerald-700">
                              {formatBHD(v.amount)}
                            </td>
                            <td className="py-1.5 px-2.5 text-slate-600">
                              {v.processedBy || 'System'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="p-3 bg-slate-50 rounded-xl border border-dashed border-slate-200 text-xs text-slate-600 flex items-center justify-between">
                    <div>
                      <span className="font-bold text-slate-800 block">Primary Invoice Settlement</span>
                      <span className="text-[11px] text-slate-500">
                        Settled on {selectedPaymentHistoryEntry.dateTime} via {paymentMethodDisplay}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-emerald-700 text-sm">
                      {formatBHD(invoicePaid)}
                    </span>
                  </div>
                )}
              </div>

              {/* Items Summary in this Invoice */}
              {linkedSale?.items && linkedSale.items.length > 0 && (
                <div className="mb-4">
                  <span className="text-[11px] font-bold text-slate-700 block mb-1.5">
                    Invoice Items ({linkedSale.items.length})
                  </span>
                  <div className="border border-slate-200 rounded-xl overflow-hidden max-h-32 overflow-y-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-50 text-slate-500 font-medium border-b border-slate-200">
                        <tr>
                          <th className="py-1 px-2.5">Item</th>
                          <th className="py-1 px-2 text-center">Qty</th>
                          <th className="py-1 px-2 text-right">Price</th>
                          <th className="py-1 px-2.5 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {linkedSale.items.map((it, idx) => (
                          <tr key={idx} className="hover:bg-slate-50/50">
                            <td className="py-1.5 px-2.5 font-medium text-slate-800 truncate max-w-[200px]">
                              {it.productName}
                            </td>
                            <td className="py-1.5 px-2 text-center font-mono">{it.quantity}</td>
                            <td className="py-1.5 px-2 text-right font-mono text-slate-600">
                              {formatBHD(it.unitPrice)}
                            </td>
                            <td className="py-1.5 px-2.5 text-right font-mono font-bold text-slate-900">
                              {formatBHD(it.total)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Footer Actions */}
              <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                {linkedSale ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPaymentHistoryEntry(null);
                      handleOpenPdfA4(selectedPaymentHistoryEntry);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Open A4 PDF</span>
                  </button>
                ) : (
                  <div></div>
                )}

                <button
                  type="button"
                  onClick={() => setSelectedPaymentHistoryEntry(null)}
                  className="px-5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* =========================================================================
          MODAL 7: QUICK ADD ITEM MODAL (Triggered by + Add Item or +)
          ========================================================================= */}
      {isQuickAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 my-8">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                  <Plus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900">Add New Inventory Item</h3>
                  <p className="text-xs text-slate-500">Quick product registration</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsQuickAddModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveQuickAddProduct} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Item Name / Description: <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={newItemName}
                  onChange={(e) => setNewItemName(e.target.value)}
                  placeholder="e.g. 5D GLASS PRIVECY"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    SKU / Item Code:
                  </label>
                  <input
                    type="text"
                    value={newItemSku}
                    onChange={(e) => setNewItemSku(e.target.value)}
                    placeholder="e.g. 5D-GLASS-01"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-medium focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Barcode:
                  </label>
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <Barcode className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={newItemBarcode}
                        onChange={(e) => {
                          setNewItemBarcode(e.target.value);
                          if (quickAddError) setQuickAddError(null);
                        }}
                        placeholder="Auto or custom"
                        className={`w-full pl-8 pr-2 py-2 border rounded-xl text-xs font-mono font-medium focus:outline-none ${
                          quickAddError ? 'border-rose-400 bg-rose-50 text-rose-800' : 'border-slate-300'
                        }`}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setNewItemBarcode(
                          storage.generateUniqueBarcode(
                            '200',
                            newItemBarcode.trim() ? [newItemBarcode.trim()] : [],
                            currentShopId
                          )
                        );
                        if (quickAddError) setQuickAddError(null);
                      }}
                      className="px-2 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
                      title="Generate fresh unique barcode"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Auto Generate</span>
                    </button>
                  </div>
                </div>
              </div>
              {quickAddError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs font-semibold">
                  {quickAddError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Category:
                </label>
                <select
                  value={newItemCategory}
                  onChange={(e) => setNewItemCategory(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white text-slate-800 font-semibold focus:outline-none"
                >
                  <option value="accessories">Accessories</option>
                  <option value="parts">Spare Parts</option>
                  <option value="devices">Devices</option>
                  <option value="general">General</option>
                </select>
              </div>

              <div className={`grid ${canViewCostAndProfit ? 'grid-cols-2' : 'grid-cols-1'} gap-3`}>
                {canViewCostAndProfit && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Cost Price (BHD):
                    </label>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={newItemCostPrice}
                      onChange={(e) => setNewItemCostPrice(e.target.value)}
                      placeholder="0.400"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-bold focus:outline-none"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Sale Price (BHD):
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    value={newItemSellingPrice}
                    onChange={(e) => setNewItemSellingPrice(e.target.value)}
                    placeholder="1.500"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-bold focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Initial Stock Quantity:
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={newItemStock}
                  onChange={(e) => setNewItemStock(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-bold focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsQuickAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  Add Product
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 8: THERMAL RECEIPT / A4 PDF MODAL (Triggered when user clicks Open PDF / Print / Preview)
          ========================================================================= */}
      {selectedSaleForViewReceipt && (
        <PrintInvoiceModal
          sale={selectedSaleForViewReceipt}
          initialFormat={printModalFormat}
          onClose={() => {
            setSelectedSaleForViewReceipt(null);
            setPrintModalFormat('a4');
          }}
        />
      )}

      {/* =========================================================================
          MODAL 9: DOUBLE-CLICK STOCK ADJUSTMENT DETAILS MODAL
          ========================================================================= */}
      {selectedAdjustmentForView && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 my-8">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center">
                  <Sliders className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-base text-slate-900 font-mono">
                      {selectedAdjustmentForView.entry.referenceNumber}
                    </h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200">
                      {selectedAdjustmentForView.entry.transactionTypeLabel}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Stock Audit &amp; Reconciliation Record
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAdjustmentForView(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Product Details */}
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 mb-4 space-y-1.5 text-xs">
              <div className="flex justify-between items-start">
                <span className="text-slate-500 font-medium">Item Name:</span>
                <span className="font-bold text-slate-900 text-right">{selectedAdjustmentForView.entry.productName}</span>
              </div>
              {selectedAdjustmentForView.entry.sku && (
                <div className="flex justify-between">
                  <span className="text-slate-500">SKU / Code:</span>
                  <span className="font-mono text-slate-800 font-semibold">{selectedAdjustmentForView.entry.sku}</span>
                </div>
              )}
              <div className="flex justify-between pt-1 border-t border-slate-200/80">
                <span className="text-slate-500">Adjustment Type / Reason:</span>
                <span className="font-semibold text-purple-900">{selectedAdjustmentForView.entry.transactionTypeLabel}</span>
              </div>
            </div>

            {/* Unit Purchase Price & Sale Price Card (Clearly displays Qty, Unit Cost, and Sale Price) */}
            {(() => {
              const adjCost =
                selectedAdjustmentForView.entry.costPrice ??
                selectedAdjustmentForView.movement?.unitCost ??
                selectedProduct?.purchasePrice ??
                selectedProduct?.costPrice ??
                0;
              const adjSale =
                selectedAdjustmentForView.entry.salePrice ??
                selectedAdjustmentForView.movement?.unitPrice ??
                selectedProduct?.sellingPrice ??
                0;
              const adjQty = selectedAdjustmentForView.entry.quantity || 1;
              const totalCostVal = adjQty * adjCost;
              const totalSaleVal = adjQty * adjSale;

              return (
                <div className="p-3.5 bg-blue-50/70 rounded-xl border border-blue-200 mb-4 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between pb-1.5 border-b border-blue-100 flex-wrap gap-2">
                    <span className="text-[10px] font-bold text-blue-900 uppercase tracking-wider">
                      Adjustment Pricing &amp; Batch Valuation
                    </span>
                    <span className="text-xs font-mono font-bold text-blue-900 bg-white px-2 py-0.5 rounded border border-blue-200 shadow-2xs">
                      Qty: {adjQty}{canViewCostAndProfit ? ` | Cost: ${formatBHD(adjCost)}` : ''} | Sale: {formatBHD(adjSale)}
                    </span>
                  </div>

                  <div className={`grid ${canViewCostAndProfit ? 'grid-cols-3' : 'grid-cols-2'} gap-2 text-center`}>
                    <div className="p-2.5 bg-white rounded-lg border border-blue-100">
                      <div className="text-[10px] text-slate-400 font-medium uppercase">Quantity</div>
                      <div className="font-mono font-bold text-slate-900 text-sm mt-0.5">
                        {adjQty}
                      </div>
                      <div className="text-[9px] text-slate-400 mt-0.5">Units Adjusted</div>
                    </div>

                    {canViewCostAndProfit && (
                      <div className="p-2.5 bg-white rounded-lg border border-blue-100">
                        <div className="text-[10px] text-slate-400 font-medium uppercase">Unit Cost (Purchase)</div>
                        <div className="font-mono font-bold text-emerald-700 text-sm mt-0.5">
                          {formatBHD(adjCost)}
                        </div>
                        <div className="text-[9px] text-slate-400 mt-0.5">Batch Purchase Cost</div>
                      </div>
                    )}

                    <div className="p-2.5 bg-white rounded-lg border border-blue-100">
                      <div className="text-[10px] text-slate-400 font-medium uppercase">Unit Sale Price</div>
                      <div className="font-mono font-bold text-blue-700 text-sm mt-0.5">
                        {formatBHD(adjSale)}
                      </div>
                      <div className="text-[9px] text-slate-400 mt-0.5">Target Selling Price</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1 border-t border-blue-100 text-[11px] px-1 text-slate-700">
                    {canViewCostAndProfit && (
                      <div>
                        <span className="text-slate-500">Total Batch Cost: </span>
                        <span className="font-mono font-bold text-emerald-800">{formatBHD(totalCostVal)}</span>
                      </div>
                    )}
                    <div className={canViewCostAndProfit ? 'text-right' : ''}>
                      <span className="text-slate-500">Total Sale Value: </span>
                      <span className="font-mono font-bold text-blue-800">{formatBHD(totalSaleVal)}</span>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Reconciliation Impact */}
            <div className="p-3 bg-purple-50/50 rounded-xl border border-purple-200 mb-4 space-y-2 text-xs">
              <div className="text-[10px] font-bold text-purple-800 uppercase tracking-wider">
                Inventory Reconciliation Impact
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2 bg-white rounded-lg border border-purple-100">
                  <div className="text-[10px] text-slate-400 font-medium">Previous Stock</div>
                  <div className="font-mono font-bold text-slate-700 text-sm mt-0.5">
                    {selectedAdjustmentForView.entry.stockBefore ?? (selectedAdjustmentForView.movement?.previousStock ?? 'N/A')}
                  </div>
                </div>
                <div className="p-2 bg-white rounded-lg border border-purple-100">
                  <div className="text-[10px] text-slate-400 font-medium">Quantity Change</div>
                  <div
                    className={`font-mono font-bold text-sm mt-0.5 ${
                      selectedAdjustmentForView.entry.stockChange > 0
                        ? 'text-emerald-700'
                        : selectedAdjustmentForView.entry.stockChange < 0
                        ? 'text-rose-700'
                        : 'text-slate-700'
                    }`}
                  >
                    {selectedAdjustmentForView.entry.stockChange > 0
                      ? `+${selectedAdjustmentForView.entry.stockChange}`
                      : `${selectedAdjustmentForView.entry.stockChange}`}
                  </div>
                </div>
                <div className="p-2 bg-white rounded-lg border border-purple-100">
                  <div className="text-[10px] text-slate-400 font-medium">Resulting Stock</div>
                  <div className="font-mono font-bold text-purple-900 text-sm mt-0.5">
                    {selectedAdjustmentForView.entry.stockAfter ?? (selectedAdjustmentForView.movement?.newStock ?? 'N/A')}
                  </div>
                </div>
              </div>
            </div>

            {/* Audit & Governance Info */}
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 mb-4 space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Timestamp:</span>
                <span className="font-mono text-slate-800">{formatBahrainDateTime(selectedAdjustmentForView.entry.dateTime)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Staff Operator:</span>
                <span className="font-semibold text-slate-800">
                  {selectedAdjustmentForView.entry.operator || 'System Staff'}
                </span>
              </div>
              {selectedAdjustmentForView.entry.notes && (
                <div className="pt-1 border-t border-slate-200 text-slate-600">
                  <strong>Notes:</strong> {selectedAdjustmentForView.entry.notes}
                </div>
              )}
            </div>

            {/* Close */}
            <div className="flex justify-end pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSelectedAdjustmentForView(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 10: CONVERT INVOICE TO RETURN MODAL (Triggered by 3-dots "Convert To Return")
          ========================================================================= */}
      {saleToConvertToReturn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 my-8">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                  <RotateCcw className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900">Convert Invoice to Return</h3>
                  <p className="text-xs text-slate-500 font-mono">
                    Invoice #{saleToConvertToReturn.invoiceNumber}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSaleToConvertToReturn(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Invoice Overview */}
            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 mb-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Customer:</span>
                <span className="font-bold text-slate-800">{saleToConvertToReturn.customerName || 'Walk-in Customer'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Invoice Date:</span>
                <span className="font-mono text-slate-800">{saleToConvertToReturn.date}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Invoice Total:</span>
                <span className="font-mono font-bold text-slate-900">{formatBHD(saleToConvertToReturn.grandTotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Refundable Amount:</span>
                <span className="font-mono font-bold text-emerald-700">{formatBHD(saleToConvertToReturn.paidAmount)}</span>
              </div>
            </div>

            {/* Items to return table */}
            <div className="mb-4">
              <span className="text-xs font-bold text-slate-800 block mb-1.5">
                Items Restocked to Inventory ({saleToConvertToReturn.items.length})
              </span>
              <div className="border border-slate-200 rounded-xl overflow-hidden max-h-44 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-600 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3">Product Name</th>
                      <th className="py-2 px-2 text-center">Qty</th>
                      <th className="py-2 px-3 text-right">Unit Price</th>
                      <th className="py-2 px-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {saleToConvertToReturn.items.map((it, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-medium text-slate-800">
                          <div>{it.productName}</div>
                          {it.imeiNumbers && it.imeiNumbers.length > 0 && (
                            <div className="text-[10px] text-slate-400 font-mono">
                              IMEI: {it.imeiNumbers.join(', ')}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-2 text-center font-mono font-bold text-slate-900">
                          {it.quantity}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-slate-600">
                          {formatBHD(it.unitPrice)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                          {formatBHD(it.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Return Reason input */}
            <div className="mb-4">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Return Reason / Remarks (Optional):
              </label>
              <input
                type="text"
                value={returnNotes}
                onChange={(e) => setReturnNotes(e.target.value)}
                placeholder="e.g. Customer changed mind, defective item exchange, etc."
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs text-slate-800 focus:outline-hidden"
              />
            </div>

            {/* Governance note */}
            <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-[11px] text-amber-800 mb-5 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                Converting this invoice to Return mode will restock all items back into active inventory, release serialized IMEIs to &quot;in_stock&quot;, update customer account balance, and mark this invoice as Refunded.
              </span>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSaleToConvertToReturn(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  storage.refundSale(saleToConvertToReturn.id);
                  showToast(`Invoice #${saleToConvertToReturn.invoiceNumber} successfully converted to return. Items returned to inventory.`);
                  setSaleToConvertToReturn(null);
                }}
                className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-md transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Confirm Return &amp; Restock</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
