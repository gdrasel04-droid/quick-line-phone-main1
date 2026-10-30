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
} from 'lucide-react';
import { Product, PurchaseOrder, Sale, StockMovement, SaleItem } from '../../../types';
import { formatBHD, getRolePermissionsForUser } from '../../../services/storage';
import { useStorage } from '../../../hooks/useStorage';
import { PrintInvoiceModal } from '../../../components/common/PrintInvoiceModal';
import {
  generateInvoicePdfBlob,
  downloadPdfBlob,
} from '../../../utils/invoicePdfGenerator';
import {
  buildItemTransactionHistory,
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
  const permissions = getRolePermissionsForUser(activeUser);
  const canManageStock =
    permissions.isAdmin ||
    permissions.canManageStockAndPurchases ||
    activeUser.role === 'admin' ||
    activeUser.role === 'manager' ||
    permissions.isSuperAdmin;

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

  // Filter products for the left column based on subTab and itemSearchTerm
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      // Sub-tab filter
      if (activeSubTab === 'SERVICES') {
        const cat = (p.category || '').toLowerCase();
        if (!cat.includes('service') && !cat.includes('repair')) return false;
      }

      // Text search
      if (!itemSearchTerm.trim()) return true;
      const q = itemSearchTerm.toLowerCase();
      const code = (p.sku || p.barcode || '').toLowerCase();
      const name = (p.name || '').toLowerCase();
      return code.includes(q) || name.includes(q);
    });
  }, [products, activeSubTab, itemSearchTerm]);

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
  const [newItemCategory, setNewItemCategory] = useState('accessories');
  const [newItemCostPrice, setNewItemCostPrice] = useState('');
  const [newItemSellingPrice, setNewItemSellingPrice] = useState('');
  const [newItemStock, setNewItemStock] = useState('0');

  // 4. Product Edit Modal (Triggered from Left Column 3-dots "View/Edit")
  const [isEditProductModalOpen, setIsEditProductModalOpen] = useState(false);
  const [editingProductItem, setEditingProductItem] = useState<Product | null>(null);
  const [editProdName, setEditProdName] = useState('');
  const [editProdSku, setEditProdSku] = useState('');
  const [editProdCategory, setEditProdCategory] = useState('');
  const [editProdCostPrice, setEditProdCostPrice] = useState('');
  const [editProdSellingPrice, setEditProdSellingPrice] = useState('');
  const [editProdMinStock, setEditProdMinStock] = useState('2');
  const [editProdWarranty, setEditProdWarranty] = useState('');

  // 5. Payment History Modal (Triggered from Transactions 3-dots "Payment History")
  const [selectedPaymentHistoryEntry, setSelectedPaymentHistoryEntry] = useState<ItemTransactionHistoryEntry | null>(null);
  const [printModalFormat, setPrintModalFormat] = useState<'thermal' | 'a4'>('a4');
  const [saleToConvertToReturn, setSaleToConvertToReturn] = useState<Sale | null>(null);
  const [returnNotes, setReturnNotes] = useState('');

  // 6. Delete Product Confirmation
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);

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

    // Format current date as YYYY-MM-DD
    const today = new Date().toISOString().slice(0, 10);
    setAdjDate(today);
    setAdjFormError(null);
    setIsAdjustmentModalOpen(true);
  };

  const handleSaveStockAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    const target = adjustmentTargetProduct || selectedProduct;
    if (!target) return;

    if (!canManageStock) {
      setAdjFormError('Access Denied: Only Admin and Manager roles have permission to adjust inventory stock.');
      return;
    }

    const qty = parseFloat(adjTotalQty);
    if (isNaN(qty) || qty <= 0) {
      setAdjFormError('Please enter a valid Total Qty greater than 0.');
      return;
    }

    const currentStock = target.stock;
    let newStock = currentStock;

    if (adjType === 'add') {
      newStock = currentStock + qty;
    } else {
      if (qty > currentStock) {
        newStock = 0;
      } else {
        newStock = currentStock - qty;
      }
    }

    const parsedPrice = parseFloat(adjAtPrice);
    const unitPrice = !isNaN(parsedPrice) && parsedPrice >= 0
      ? parsedPrice
      : (target.purchasePrice ?? target.costPrice ?? 0);

    const parsedSale = parseFloat(adjSalePrice);
    const unitSalePrice = !isNaN(parsedSale) && parsedSale >= 0
      ? parsedSale
      : (target.sellingPrice ?? 0);

    const defaultReason = adjType === 'add' ? 'Stock Added / Restock' : 'Stock Reduction / Audit Discrepancy';
    const finalReason = adjDetails.trim() || defaultReason;

    // Format date with current time
    const currentTimeStr = new Date().toTimeString().slice(0, 5);
    const formattedDateTime = `${adjDate || new Date().toISOString().slice(0, 10)} ${currentTimeStr}`;

    storage.adjustProductStock(target.id, newStock, {
      reason: finalReason,
      costPrice: unitPrice,
      sellingPrice: unitSalePrice,
      dateTime: formattedDateTime,
      performedById: activeUser.id,
      performedByName: activeUser.name,
      shopId: target.shopId || currentShopId,
    });

    const diffSign = adjType === 'add' ? `+${qty}` : `-${qty}`;
    showToast(
      `Stock adjusted for "${target.name}": ${currentStock} → ${newStock} (${diffSign} ${target.unit || 'pcs'}).`
    );

    setAdjFormError(null);
    setIsAdjustmentModalOpen(false);
    setAdjustmentTargetProduct(null);
  };

  const handleSaveQuickAddProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemName.trim()) {
      showToast('Item Name is required.');
      return;
    }

    const cost = parseFloat(newItemCostPrice) || 0;
    const sell = parseFloat(newItemSellingPrice) || 0;
    const stock = parseInt(newItemStock, 10) || 0;

    const newProd = storage.addProduct({
      name: newItemName.trim(),
      sku: newItemSku.trim() || undefined,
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

    showToast(`Item "${newProd.name}" created successfully!`);
    setIsQuickAddModalOpen(false);
    setNewItemName('');
    setNewItemSku('');
    setNewItemCostPrice('');
    setNewItemSellingPrice('');
    setNewItemStock('0');
    setInternalSelectedId(newProd.id);
  };

  // Open Product Edit Modal
  const handleOpenEditProduct = (prod: Product) => {
    setEditingProductItem(prod);
    setEditProdName(prod.name);
    setEditProdSku(prod.sku || prod.code || '');
    setEditProdCategory(String(prod.category || 'accessories'));
    setEditProdCostPrice(String(prod.purchasePrice ?? prod.costPrice ?? 0));
    setEditProdSellingPrice(String(prod.sellingPrice ?? 0));
    setEditProdMinStock(String(prod.minimumStock ?? prod.reorderLevel ?? 2));
    setEditProdWarranty(prod.warranty || '');
    setIsEditProductModalOpen(true);
  };

  const handleSaveProductEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProductItem) return;

    if (!editProdName.trim()) {
      showToast('Item name is required.');
      return;
    }

    const cost = parseFloat(editProdCostPrice) || 0;
    const sell = parseFloat(editProdSellingPrice) || 0;
    const minStock = parseInt(editProdMinStock, 10) || 2;

    storage.updateProduct(editingProductItem.id, {
      name: editProdName.trim(),
      sku: editProdSku.trim() || undefined,
      code: editProdSku.trim() || undefined,
      category: editProdCategory as any,
      costPrice: cost,
      purchasePrice: cost,
      sellingPrice: sell,
      minimumStock: minStock,
      reorderLevel: minStock,
      warranty: editProdWarranty.trim() || undefined,
    });

    showToast(`Product "${editProdName.trim()}" updated successfully!`);
    setIsEditProductModalOpen(false);
    setEditingProductItem(null);
  };

  const handleConfirmDeleteProduct = () => {
    if (!productToDelete) return;
    if (!permissions.isAdmin && activeUser.role !== 'admin' && activeUser.role !== 'manager') {
      showToast('Access Denied: Only Admin and Manager roles can delete items.');
      setProductToDelete(null);
      return;
    }

    const name = productToDelete.name;
    storage.deleteProduct(productToDelete.id);
    showToast(`Item "${name}" deleted.`);
    setProductToDelete(null);

    // Reset selection if deleted product was active
    if (internalSelectedId === productToDelete.id) {
      const remaining = products.filter((p) => p.id !== productToDelete.id);
      setInternalSelectedId(remaining.length > 0 ? remaining[0].id : '');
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
      currentShopId,
      isSuperAdmin,
    });
  }, [
    selectedProduct,
    products,
    effectiveMovements,
    effectiveSales,
    effectivePurchases,
    currentShopId,
    isSuperAdmin,
  ]);

  // Multi-tier purchase pricing analysis across historical purchases and stock additions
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
    if (confirm(`Are you sure you want to cancel Invoice #${sale.invoiceNumber}? This will cancel the invoice, restore sold items back to inventory, and release IMEIs.`)) {
      storage.refundSale(sale.id);
      showToast(`Invoice #${sale.invoiceNumber} has been successfully cancelled and items returned to stock.`);
    }
  };

  const handleDeleteTransaction = (entry: ItemTransactionHistoryEntry) => {
    const isAdminOrManager =
      permissions.isAdmin ||
      activeUser.role === 'admin' ||
      activeUser.role === 'manager' ||
      activeUser.role === 'super_admin';

    if (!isAdminOrManager) {
      showToast('Access Denied: Only Administrator or Manager can delete transaction records.');
      return;
    }

    if (!confirm(`Are you sure you want to permanently delete transaction record ${entry.referenceNumber}? This action cannot be undone.`)) {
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
      showToast(res.message || `Invoice #${sale.invoiceNumber} permanently deleted and inventory restocked.`);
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
      showToast(res.message || `Purchase order #${po.purchaseNumber || po.supplierInvoiceNo} permanently deleted.`);
      return;
    }

    // 3. Delete Stock movement / audit entry
    const targetId = entry.sourceRecordId || entry.id;
    storage.deleteStockMovement(targetId);
    if (entry.referenceNumber) {
      storage.deleteStockMovement(entry.referenceNumber);
    }
    showToast(`Transaction record ${entry.referenceNumber} permanently deleted.`);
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

  // Export to Excel / CSV
  const handleExportCSV = () => {
    if (filteredEntries.length === 0) {
      showToast('No transaction entries to export.');
      return;
    }

    const headers = [
      'Type',
      'Invoice / Ref No',
      'Name / Party',
      'Date & Time',
      'Quantity',
      'Price Per Unit (BHD)',
      'Status',
      'Product Name',
      'SKU / Code',
      'Stock Before',
      'Stock After',
      'Notes',
    ];

    const rows = filteredEntries.map((e) => [
      e.transactionType === 'pos_sale'
        ? 'PoS Sale'
        : e.transactionType === 'stock_adjustment_in' || e.transactionType === 'stock_adjustment_out'
        ? 'Add Adjustment'
        : e.transactionType === 'purchase'
        ? 'Purchase'
        : e.transactionTypeLabel,
      e.referenceNumber || '',
      e.party || 'Cash Sale',
      e.dateTime || '',
      e.quantity || 0,
      formatBHD(e.salePrice ?? e.costPrice ?? 0),
      e.transactionType === 'pos_sale' || e.transactionType === 'purchase' ? 'Paid' : 'Adjusted',
      e.productName || '',
      e.sku || '',
      e.stockBefore ?? '',
      e.stockAfter ?? '',
      `"${(e.notes || '').replace(/"/g, '""')}"`,
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `Transactions_${(selectedProduct?.name || 'All_Items').replace(/\s+/g, '_')}_${new Date()
        .toISOString()
        .slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Transaction ledger exported to CSV/Excel successfully!');
  };

  // Helper for transaction type label to match reference screenshot
  const getDisplayType = (entry: ItemTransactionHistoryEntry): string => {
    if (entry.transactionType === 'pos_sale') return 'PoS Sale';
    if (
      entry.transactionType === 'stock_adjustment_in' ||
      entry.transactionType === 'stock_adjustment_out'
    ) {
      return 'Add Adjustment';
    }
    if (entry.transactionType === 'purchase') return 'Purchase';
    if (entry.transactionType === 'return_in') return 'Customer Return';
    if (entry.transactionType === 'purchase_return') return 'Purchase Return';
    return entry.transactionTypeLabel;
  };

  // Helper for indicator dot color
  const getDotColor = (entry: ItemTransactionHistoryEntry): string => {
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

  // Calculate stock metrics for selected product
  const stockQuantity = selectedProduct ? selectedProduct.stock : 0;
  const purchasePriceVal = selectedProduct
    ? (selectedProduct.purchasePrice ?? selectedProduct.costPrice ?? 0)
    : 0;
  const salePriceVal = selectedProduct ? (selectedProduct.sellingPrice ?? 0) : 0;
  const stockValueVal = stockQuantity * purchasePriceVal;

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
          <button
            type="button"
            onClick={() => setIsQuickAddModalOpen(true)}
            className="w-7 h-7 rounded-full bg-[#e8f0fe] hover:bg-[#d2e3fc] text-[#1967d2] flex items-center justify-center transition-colors cursor-pointer"
            title="Quick Add Item"
          >
            <Plus className="w-4 h-4" />
          </button>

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
            <div className="inline-flex rounded-md shadow-xs">
              <button
                type="button"
                onClick={() => setIsQuickAddModalOpen(true)}
                className="flex items-center gap-1 px-2.5 py-1.5 bg-[#f2994a] hover:bg-[#e08838] text-white text-xs font-bold rounded-l-md transition-colors cursor-pointer"
                title="Add New Item"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Item</span>
              </button>
              <button
                type="button"
                onClick={() => setIsQuickAddModalOpen(true)}
                className="px-1.5 py-1.5 bg-[#e08838] hover:bg-[#c97528] text-white text-xs rounded-r-md transition-colors cursor-pointer border-l border-amber-600/30"
                title="More Item Options"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Three Dots Menu for Header */}
            <button
              type="button"
              onClick={() => setIsQuickAddModalOpen(true)}
              className="p-1 text-slate-400 hover:text-slate-600 rounded-md hover:bg-slate-100 cursor-pointer"
              title="Add Item"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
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
              const isZero = p.stock === 0;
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
                  {/* Item Name (Primary) & SKU/Code (Secondary) */}
                  <div className="flex-1 min-w-0 pr-2">
                    <div className="truncate font-semibold text-slate-900" title={p.name}>
                      {p.name}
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

                  {/* Quantity & 3-Dots Menu (Matches Image 1) */}
                  <div className="flex items-center gap-3 shrink-0" data-dropdown-container>
                    <span
                      className={`font-mono font-bold text-xs ${
                        isZero ? 'text-red-400' : 'text-emerald-600'
                      }`}
                    >
                      {p.stock}
                    </span>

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
              <div className="p-4 bg-white border-b border-slate-200">
                {/* Top Row: Item Name (Primary), SKU Badges & ADJUST ITEM Button */}
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="text-lg font-bold text-slate-900 tracking-tight" title={selectedProduct.name}>
                      {selectedProduct.name}
                    </h2>
                    {selectedProduct.sku && (
                      <span className="text-xs font-mono font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                        SKU: {selectedProduct.sku}
                      </span>
                    )}
                    {selectedProduct.barcode && selectedProduct.barcode !== selectedProduct.sku && (
                      <span className="text-xs font-mono font-medium px-2 py-0.5 rounded bg-slate-50 text-slate-500 border border-slate-200">
                        BAR: {selectedProduct.barcode}
                      </span>
                    )}
                    <span
                      onClick={() => handleOpenEditProduct(selectedProduct)}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer p-0.5 hover:bg-slate-100 rounded transition-colors"
                      title="View / Edit Item Details"
                    >
                      <ArrowUpRight className="w-4 h-4" />
                    </span>
                  </div>

                  {/* ADJUST ITEM Vibrant Blue Button (Always targets the selected product with Reduce Stock OFF by default) */}
                  <button
                    type="button"
                    onClick={() => openAdjustmentModal(selectedProduct, 'add')}
                    className="flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-[#1976d2] hover:bg-[#1565c0] text-white text-xs font-bold uppercase tracking-wider transition-colors shadow-xs cursor-pointer shrink-0"
                  >
                    <Sliders className="w-3.5 h-3.5" />
                    <span>ADJUST ITEM</span>
                  </button>
                </div>

                {/* Second Row: Pricing & Valuation Grid (Preserves & displays multi-tier purchase costs) */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
                  {/* Left: Sale & Purchase Price */}
                  <div className="space-y-1">
                    <div className="text-slate-700 font-medium">
                      SALE PRICE:{' '}
                      <span className="text-[#00897b] font-mono font-bold">
                        {formatBHD(salePriceVal)}
                      </span>{' '}
                      <span className="text-slate-400 font-normal">(excl)</span>
                    </div>
                    <div className="text-slate-700 font-medium flex items-center gap-2 flex-wrap">
                      <span>
                        PURCHASE PRICE:{' '}
                        <span className="text-[#00897b] font-mono font-bold">
                          {formatBHD(purchasePriceVal)}
                        </span>{' '}
                        <span className="text-slate-400 font-normal">(excl)</span>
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
                              title={`Batch cost: ${formatBHD(c)} (Preserved for transaction history & batch profit)`}
                            >
                              {formatBHD(c)}
                            </span>
                          ))}
                          <span
                            className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200"
                            title="Historical purchase batches retain their exact original purchase costs for profit calculations."
                          >
                            ✓ Batch Costs Preserved
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right: Stock Quantity & Stock Value */}
                  <div className="space-y-1 sm:text-right">
                    <div className="text-slate-700 font-bold">
                      STOCK QUANTITY:{' '}
                      <span className="font-mono">{stockQuantity}</span>
                    </div>
                    <div className="text-slate-700 font-bold">
                      STOCK VALUE:{' '}
                      <span className="text-[#00897b] font-mono font-bold">
                        {formatBHD(stockValueVal)}
                      </span>
                    </div>
                  </div>
                </div>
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

                    {/* Green Excel Export Button */}
                    <button
                      type="button"
                      onClick={handleExportCSV}
                      className="p-1.5 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-md border border-emerald-200 transition-colors cursor-pointer"
                      title="Export Transactions to Excel / CSV"
                    >
                      <FileSpreadsheet className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Transactions Table Container with Responsive Horizontal Overflow Protection */}
                <div className="w-full flex-1 overflow-x-auto min-h-[350px]">
                  <table className="w-full min-w-[780px] text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                        <th className="py-2.5 pl-3 pr-1 w-6 text-center whitespace-nowrap"></th>
                        <th className="py-2.5 px-3 whitespace-nowrap min-w-[130px]">
                          <span className="flex items-center gap-1">
                            TYPE
                            <Filter className="w-3 h-3 text-slate-400" />
                          </span>
                        </th>
                        <th className="py-2.5 px-3 whitespace-nowrap min-w-[130px]">
                          <span className="flex items-center gap-1">
                            INVOICE/REF. NO
                            <Filter className="w-3 h-3 text-slate-400" />
                          </span>
                        </th>
                        <th className="py-2.5 px-3 whitespace-nowrap min-w-[130px]">
                          <span className="flex items-center gap-1">
                            NAME
                            <Filter className="w-3 h-3 text-slate-400" />
                          </span>
                        </th>
                        <th className="py-2.5 px-3 whitespace-nowrap min-w-[110px]">
                          <span className="flex items-center gap-1">
                            DATE <ArrowDown className="w-3 h-3 text-slate-600" />
                            <Filter className="w-3 h-3 text-slate-400" />
                          </span>
                        </th>
                        <th className="py-2.5 px-3 text-center whitespace-nowrap min-w-[170px]">
                          <span className="inline-flex items-center gap-1">
                            QUANTITY
                            <Filter className="w-3 h-3 text-slate-400" />
                          </span>
                        </th>
                        <th className="py-2.5 px-3 text-right whitespace-nowrap min-w-[120px]">
                          <span className="inline-flex items-center gap-1">
                            PRICE/ UNIT
                            <Filter className="w-3 h-3 text-slate-400" />
                          </span>
                        </th>
                        <th className="py-2.5 px-3 text-center whitespace-nowrap min-w-[90px]">
                          <span className="inline-flex items-center gap-1">
                            STATUS
                            <Filter className="w-3 h-3 text-slate-400" />
                          </span>
                        </th>
                        <th className="py-2.5 px-2 w-10 text-center whitespace-nowrap"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredEntries.map((entry) => {
                        const dotColor = getDotColor(entry);
                        const displayType = getDisplayType(entry);
                        const statusLabel = getStatusLabel(entry);
                        const unitPrice =
                          entry.salePrice !== undefined && entry.salePrice > 0
                            ? entry.salePrice
                            : entry.costPrice ?? 0;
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
                              {displayType}
                            </td>

                            {/* INVOICE/REF. NO */}
                            <td className="py-3 px-3 font-mono text-slate-700 whitespace-nowrap">
                              {entry.referenceNumber || '—'}
                            </td>

                            {/* NAME */}
                            <td className="py-3 px-3 text-slate-700 max-w-[180px]">
                              <div className="truncate" title={entry.party || entry.notes}>
                                {entry.party ||
                                  (entry.transactionType === 'pos_sale'
                                    ? 'Cash Sale'
                                    : entry.notes || '—')}
                              </div>
                            </td>

                            {/* DATE */}
                            <td className="py-3 px-3 font-mono text-slate-600 whitespace-nowrap">
                              {entry.dateTime}
                            </td>

                            {/* QUANTITY */}
                            <td className="py-3 px-3 text-center font-mono font-bold text-slate-800 whitespace-nowrap">
                              <div className="flex flex-col items-center justify-center">
                                <span className="text-sm font-bold">{entry.quantity}</span>
                                {(entry.transactionType === 'stock_adjustment_in' ||
                                  entry.transactionType === 'stock_adjustment_out' ||
                                  entry.sourceType === 'stock_movement') && (
                                  <span
                                    className="inline-block text-[10px] font-mono font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 px-2 py-0.5 rounded border border-slate-200 mt-1 whitespace-nowrap shadow-2xs"
                                    title={`Adjustment Record: Quantity ${entry.quantity} | Unit Cost: ${formatBHD(entry.costPrice ?? 0)} | Unit Sale: ${formatBHD(entry.salePrice ?? 0)}`}
                                  >
                                    Qty: {entry.quantity} | Cost: {formatBHD(entry.costPrice ?? 0)} | Sale: {formatBHD(entry.salePrice ?? 0)}
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* PRICE/ UNIT (Exact historical unit price for this specific transaction) */}
                            <td className="py-3 px-3 text-right font-mono font-medium text-slate-800 whitespace-nowrap">
                              {(entry.transactionType === 'stock_adjustment_in' ||
                                entry.transactionType === 'stock_adjustment_out' ||
                                entry.sourceType === 'stock_movement') ? (
                                <div className="text-right space-y-0.5 whitespace-nowrap">
                                  <div className="text-emerald-700 font-bold text-xs" title="Historical Unit Cost (Purchase Price)">
                                    <span className="text-[10px] text-slate-400 font-sans mr-1">Cost:</span>
                                    {formatBHD(entry.costPrice ?? 0)}
                                  </div>
                                  <div className="text-blue-700 text-[11px] font-semibold" title="Historical Unit Sale Price">
                                    <span className="text-[10px] text-slate-400 font-sans mr-1">Sale:</span>
                                    {formatBHD(entry.salePrice ?? 0)}
                                  </div>
                                </div>
                              ) : (
                                <span className="whitespace-nowrap">{formatBHD(unitPrice)}</span>
                              )}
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
                                      <span>View/Edit</span>
                                    </button>

                                    {(entry.transactionType === 'pos_sale' ||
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
                          <td colSpan={9} className="py-12 text-center text-slate-400 text-xs">
                            No transactions recorded for this item yet. Use "+ Add Sale", "+ Add Purchase", or "ADJUST ITEM" to generate records.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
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

                  {/* 2. Unit Cost (Purchase Price) */}
                  <div>
                    <input
                      type="number"
                      min="0"
                      step="0.001"
                      value={adjAtPrice}
                      onChange={(e) => setAdjAtPrice(e.target.value)}
                      placeholder="Unit Cost (Purchase)"
                      className="w-full px-3 py-2 border border-slate-300 rounded-md text-xs font-mono font-medium placeholder-slate-400 text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                    <div className="text-[10px] text-slate-500 mt-1">
                      Purchase price • History preserved
                    </div>
                  </div>

                  {/* 3. Unit Sale Price */}
                  <div>
                    <input
                      type="number"
                      min="0"
                      step="0.001"
                      value={adjSalePrice}
                      onChange={(e) => setAdjSalePrice(e.target.value)}
                      placeholder="Unit Sale Price"
                      className="w-full px-3 py-2 border border-slate-300 rounded-md text-xs font-mono font-medium placeholder-slate-400 text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                    <div className="text-[10px] text-slate-500 mt-1">
                      Selling price valuation (BHD)
                    </div>
                  </div>

                  {/* 4. Details */}
                  <div>
                    <input
                      type="text"
                      value={adjDetails}
                      onChange={(e) => setAdjDetails(e.target.value)}
                      placeholder="Details"
                      className="w-full px-3 py-2 border border-slate-300 rounded-md text-xs font-medium placeholder-slate-400 text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                    <div className="text-[10px] text-slate-400 mt-1">
                      Reason, audit note or reference
                    </div>
                  </div>
                </div>

                {/* Row 3: Bottom Right Vibrant Blue Save Button (Matching Image 3) */}
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="submit"
                    disabled={!canManageStock}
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
                      <th className="p-2.5 text-right">Unit Cost Price</th>
                      <th className="p-2.5 text-right">Line Total</th>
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
                        <td className="p-2.5 text-right font-mono text-slate-800">{formatBHD(it.costPrice)}</td>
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

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  SKU / Item Code / Barcode:
                </label>
                <input
                  type="text"
                  value={editProdSku}
                  onChange={(e) => setEditProdSku(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-medium focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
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
          MODAL 5: DELETE PRODUCT CONFIRMATION MODAL
          ========================================================================= */}
      {productToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-sm w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 text-center">
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-3">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-base text-slate-900">Delete Item?</h3>
            <p className="text-xs text-slate-500 mt-1">
              Are you sure you want to delete <strong>&quot;{productToDelete.name}&quot;</strong>? This item will be removed from active inventory.
            </p>
            <div className="flex items-center justify-center gap-3 mt-5">
              <button
                type="button"
                onClick={() => setProductToDelete(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteProduct}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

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

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  SKU / Item Code / Barcode:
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

              <div className="grid grid-cols-2 gap-3">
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
                      Qty: {adjQty} | Cost: {formatBHD(adjCost)} | Sale: {formatBHD(adjSale)}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="p-2.5 bg-white rounded-lg border border-blue-100">
                      <div className="text-[10px] text-slate-400 font-medium uppercase">Quantity</div>
                      <div className="font-mono font-bold text-slate-900 text-sm mt-0.5">
                        {adjQty}
                      </div>
                      <div className="text-[9px] text-slate-400 mt-0.5">Units Adjusted</div>
                    </div>

                    <div className="p-2.5 bg-white rounded-lg border border-blue-100">
                      <div className="text-[10px] text-slate-400 font-medium uppercase">Unit Cost (Purchase)</div>
                      <div className="font-mono font-bold text-emerald-700 text-sm mt-0.5">
                        {formatBHD(adjCost)}
                      </div>
                      <div className="text-[9px] text-slate-400 mt-0.5">Batch Purchase Cost</div>
                    </div>

                    <div className="p-2.5 bg-white rounded-lg border border-blue-100">
                      <div className="text-[10px] text-slate-400 font-medium uppercase">Unit Sale Price</div>
                      <div className="font-mono font-bold text-blue-700 text-sm mt-0.5">
                        {formatBHD(adjSale)}
                      </div>
                      <div className="text-[9px] text-slate-400 mt-0.5">Target Selling Price</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1 border-t border-blue-100 text-[11px] px-1 text-slate-700">
                    <div>
                      <span className="text-slate-500">Total Batch Cost: </span>
                      <span className="font-mono font-bold text-emerald-800">{formatBHD(totalCostVal)}</span>
                    </div>
                    <div className="text-right">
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
                <span className="font-mono text-slate-800">{selectedAdjustmentForView.entry.dateTime}</span>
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
