import React, { useState, useMemo } from 'react';
import {
  X,
  History,
  Sliders,
  Calendar,
  User,
  Building2,
  ArrowDownLeft,
  ArrowUpRight,
  RotateCcw,
  Boxes,
  Tag,
  Eye,
  Receipt,
  Printer,
  FileText,
  DollarSign,
  TrendingUp,
} from 'lucide-react';
import { Product, PurchaseOrder, Sale, StockMovement } from '../../../types';
import { formatBHD, getRolePermissionsForUser } from '../../../services/storage';
import { useStorage } from '../../../hooks/useStorage';
import { PrintInvoiceModal } from '../../../components/common/PrintInvoiceModal';
import {
  downloadItemTransactionStatementPdf,
} from '../../../utils/statementPdfGenerator';
import { formatBahrainDateTime } from '../../../utils/dateUtils';
import {
  buildItemTransactionHistory,
  computeItemHistorySummary,
  ItemTransactionHistoryEntry,
} from '../utils/itemHistoryHelper';

interface ItemHistoryModalProps {
  isOpen: boolean;
  product: Product | null;
  movements: StockMovement[];
  sales?: Sale[];
  purchases?: PurchaseOrder[];
  onClose: () => void;
  onAdjust: (product: Product) => void;
}

export const ItemHistoryModal: React.FC<ItemHistoryModalProps> = ({
  isOpen,
  product,
  movements,
  sales: propsSales,
  purchases: propsPurchases,
  onClose,
  onAdjust,
}) => {
  const { state, storage } = useStorage();
  const currentShopId = storage.getActiveShopId();
  const isSuperAdmin = storage.isSuperAdmin();

  // Role permissions check for Stock Management
  const activeUser = storage.getActiveUser();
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

  // Modals for Double-Click on History Rows
  const [selectedSaleForView, setSelectedSaleForView] = useState<Sale | null>(null);
  const [selectedPurchaseForView, setSelectedPurchaseForView] = useState<PurchaseOrder | null>(null);
  const [selectedAdjustmentForView, setSelectedAdjustmentForView] = useState<{
    entry: ItemTransactionHistoryEntry;
    movement?: StockMovement;
  } | null>(null);

  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  const historyEntries = useMemo(() => {
    if (!product) return [];
    return buildItemTransactionHistory({
      product,
      products: state.products,
      movements: effectiveMovements,
      sales: effectiveSales,
      purchases: effectivePurchases,
      currentShopId,
      isSuperAdmin,
    });
  }, [
    product,
    state.products,
    effectiveMovements,
    effectiveSales,
    effectivePurchases,
    currentShopId,
    isSuperAdmin,
  ]);

  const productBatches = useMemo(() => {
    if (!product) return [];
    return storage.getProductBatches(product.id);
  }, [product, state.products, storage]);

  const itemSummary = useMemo(() => {
    return computeItemHistorySummary({
      product,
      entries: historyEntries,
      activeBatches: productBatches,
    });
  }, [product, historyEntries, productBatches]);

  const handleDownloadPdf = async () => {
    if (!product) return;
    setIsGeneratingPdf(true);
    try {
      const activeShop = storage.getActiveShop();
      const shopName = state.settings.shopName || state.settings.storeName || activeShop.name || 'QUICK LINE PHONE';
      const shopLocation = state.settings.location || state.settings.address || activeShop.location || 'Sitra Industrial Area, Kingdom of Bahrain';
      const shopPhone = state.settings.phone || activeShop.phone || '+973 3458 6629';
      const shopCr = state.settings.crNumber || activeShop.crNumber || '154823-1';
      const shopVatNumber = state.settings.vatNumber || activeShop.vatNumber || '200014582300002';
      const logoUrl = state.settings.logoUrl || activeShop.logoUrl;

      await downloadItemTransactionStatementPdf({
        shopName,
        shopLocation,
        shopPhone,
        shopCr,
        shopVatNumber,
        logoUrl,
        product: {
          id: product.id,
          name: product.name,
          sku: product.sku || product.code,
          barcode: product.barcode,
          category: String(product.category || 'General'),
          brand: product.brand || 'General',
          unit: product.unit || 'pcs',
          sellingPrice: itemSummary.currentSellingPrice,
          purchasePrice: itemSummary.currentUnitCost,
          stock: product.stock,
          stockValue: itemSummary.currentStockValue,
        },
        batches: productBatches.map((b) => ({
          id: b.id,
          sourceType: b.sourceType,
          referenceNumber: b.referenceNumber,
          receivedAt: formatBahrainDateTime(b.receivedAt),
          unitCost: b.unitCost,
          initialQuantity: b.initialQuantity,
          remainingQuantity: b.remainingQuantity,
          notes: b.notes,
        })),
        entries: historyEntries.map((e) => ({
          dateTime: formatBahrainDateTime(e.dateTime),
          transactionTypeLabel: e.transactionTypeLabel,
          transactionType: e.transactionType,
          referenceNumber: e.referenceNumber,
          party: e.party || 'N/A',
          quantity: e.quantity,
          stockChange: e.stockChange,
          price: e.salePrice ?? e.costPrice,
          costPrice: e.costPrice,
          salePrice: e.salePrice,
          profit: e.profit,
          total:
            e.transactionType === 'pos_sale' && e.totalRevenue !== undefined
              ? e.totalRevenue
              : e.totalCost,
          totalCost: e.totalCost,
          totalRevenue: e.totalRevenue,
          isRefunded: e.isRefunded,
          batchSummary:
            e.batchAllocations && e.batchAllocations.length > 0
              ? e.batchAllocations.map((b) => `${b.quantity}x ${formatBHD(b.unitCost)}`).join(' + ')
              : undefined,
          stockAfter: e.stockAfter,
          notes: e.notes,
          operator: e.operator,
        })),
        summary: itemSummary,
        generatedByName: activeUser.name,
        filterLabel: `Complete Transaction History (${historyEntries.length} entries)`,
      });
    } catch (err) {
      console.error('Failed to generate item history PDF:', err);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // Multi-tier purchase pricing analysis across historical purchases
  const purchaseTierAnalysis = useMemo(() => {
    if (!product) return null;
    const purchasesForItem = historyEntries.filter((e) => e.transactionType === 'purchase');
    if (purchasesForItem.length <= 1) return null;

    const costs = purchasesForItem
      .map((e) => e.costPrice)
      .filter((c): c is number => typeof c === 'number' && c > 0);
    const sales = purchasesForItem
      .map((e) => e.salePrice)
      .filter((s): s is number => typeof s === 'number' && s > 0);

    const minCost = costs.length > 0 ? Math.min(...costs) : undefined;
    const maxCost = costs.length > 0 ? Math.max(...costs) : undefined;
    const minSale = sales.length > 0 ? Math.min(...sales) : undefined;
    const maxSale = sales.length > 0 ? Math.max(...sales) : undefined;

    const hasCostVariation = minCost !== undefined && maxCost !== undefined && Math.abs(maxCost - minCost) > 0.0001;
    const hasSaleVariation = minSale !== undefined && maxSale !== undefined && Math.abs(maxSale - minSale) > 0.0001;

    return {
      totalPurchases: purchasesForItem.length,
      hasCostVariation,
      hasSaleVariation,
      minCost,
      maxCost,
      minSale,
      maxSale,
      latestCost: purchasesForItem[0]?.costPrice,
      latestSale: purchasesForItem[0]?.salePrice,
    };
  }, [product, historyEntries]);

  const handleRowDoubleClick = (entry: ItemTransactionHistoryEntry) => {
    // 1. POS Sale or Customer Return -> Open Original Sale Invoice Screen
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
        setSelectedSaleForView(sale);
        return;
      }
    }

    // 2. Purchase Order -> Open Original Purchase Bill Details Screen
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

  if (!isOpen || !product) return null;

  const movementBadge = (type: ItemTransactionHistoryEntry['transactionType'], label: string) => {
    switch (type) {
      case 'purchase':
        return { label: label || 'Purchase In', cls: 'bg-blue-100 text-blue-800 border-blue-200' };
      case 'pos_sale':
        return { label: label || 'Sale Out', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
      case 'stock_adjustment_in':
        return { label: label || 'Audit In (+)', cls: 'bg-purple-100 text-purple-800 border-purple-200' };
      case 'stock_adjustment_out':
        return { label: label || 'Audit Out (-)', cls: 'bg-rose-100 text-rose-800 border-rose-200' };
      case 'return_in':
        return { label: label || 'Customer Return', cls: 'bg-indigo-100 text-indigo-800 border-indigo-200' };
      case 'purchase_return':
        return { label: label || 'Supplier Return', cls: 'bg-amber-100 text-amber-800 border-amber-200' };
      case 'transfer':
        return { label: label || 'Transfer', cls: 'bg-teal-100 text-teal-800 border-teal-200' };
      case 'repair_usage':
        return { label: label || 'Repair Used', cls: 'bg-amber-100 text-amber-800 border-amber-200' };
      default:
        return { label: label || type.replace('_', ' '), cls: 'bg-slate-100 text-slate-700 border-slate-200' };
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
        <div className="bg-white rounded-2xl p-6 max-w-5xl w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 my-8">
          {/* Header */}
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center">
                <History className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-base text-slate-900">
                  Item History &amp; Adjustment
                </h3>
                <p className="text-xs text-slate-500">
                  Audit trail and complete transaction ledger for <span className="font-semibold text-slate-800">{product.name}</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={isGeneratingPdf}
                className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold shadow-xs transition-colors flex items-center gap-1 cursor-pointer disabled:opacity-50"
                title="Download Item History PDF"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{isGeneratingPdf ? 'Generating...' : 'Download PDF'}</span>
              </button>
              {canManageStock && (
                <button
                  type="button"
                  onClick={() => onAdjust(product)}
                  className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors flex items-center gap-1 cursor-pointer"
                  title="Adjust inventory physical stock"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Adjust Stock</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Product Snapshot */}
          <div className="bg-purple-50/50 p-4 rounded-xl border border-purple-100 mb-3 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            <div>
              <div className="text-slate-400 font-semibold text-[10px] uppercase">Barcode / SKU</div>
              <div className="font-mono font-bold text-indigo-800 mt-0.5">
                {product.barcode || 'N/A'}
              </div>
              <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                SKU: {product.sku || product.code || 'N/A'}
              </div>
            </div>
            <div>
              <div className="text-slate-400 font-semibold text-[10px] uppercase">Current Stock</div>
              <div className="font-mono font-black text-purple-900 text-sm mt-0.5">
                {product.stock} {product.unit || 'pcs'}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">Min Alert: {product.minimumStock ?? 2} pcs</div>
            </div>
            <div>
              <div className="text-slate-400 font-semibold text-[10px] uppercase">Latest Cost / Sell</div>
              <div className="font-mono font-bold text-slate-800 mt-0.5">
                {itemSummary.currentUnitCost !== null ? formatBHD(itemSummary.currentUnitCost) : 'N/A'}
              </div>
              <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                Sell: {itemSummary.currentSellingPrice !== null ? formatBHD(itemSummary.currentSellingPrice) : 'N/A'}
              </div>
            </div>
            <div>
              <div className="text-violet-700 font-semibold text-[10px] uppercase">Expected Profit / Pc</div>
              <div
                className={`font-mono font-bold mt-0.5 ${
                  itemSummary.expectedProfitPerPiece === null
                    ? 'text-slate-500'
                    : itemSummary.expectedProfitPerPiece >= 0
                    ? 'text-violet-800'
                    : 'text-rose-700'
                }`}
              >
                {itemSummary.expectedProfitPerPiece !== null
                  ? `${formatBHD(itemSummary.expectedProfitPerPiece)} / pc`
                  : 'N/A'}
              </div>
              <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                Margin: {itemSummary.expectedProfitMargin !== null ? `${itemSummary.expectedProfitMargin.toFixed(2)}%` : 'N/A'}
              </div>
            </div>
            <div>
              <div className="text-slate-400 font-semibold text-[10px] uppercase">FIFO Batch Valuation</div>
              <div className="font-mono font-bold text-emerald-800 mt-0.5">
                {formatBHD(itemSummary.currentStockValue)}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">Category: {product.category?.replace('_', ' ')}</div>
            </div>
          </div>

          {/* Compact 5-Metric Ledger Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mb-3">
            <div className="px-2.5 py-2 rounded-lg bg-blue-50/70 border border-blue-100">
              <div className="text-[10px] font-bold uppercase text-blue-700">Purchased</div>
              <div className="font-mono font-bold text-slate-900 text-xs">{itemSummary.totalPurchasesQty} {product.unit || 'pcs'}</div>
              <div className="text-[10px] font-mono text-blue-700">{formatBHD(itemSummary.totalPurchasesAmount)}</div>
            </div>
            <div className="px-2.5 py-2 rounded-lg bg-emerald-50/70 border border-emerald-100">
              <div className="text-[10px] font-bold uppercase text-emerald-700">Sold (Net)</div>
              <div className="font-mono font-bold text-slate-900 text-xs">{itemSummary.totalSalesQty} {product.unit || 'pcs'}</div>
              <div className="text-[10px] font-mono text-emerald-700">{formatBHD(itemSummary.totalSalesAmount)}</div>
            </div>
            <div className="px-2.5 py-2 rounded-lg bg-amber-50/70 border border-amber-200">
              <div className="text-[10px] font-bold uppercase text-amber-800">Adjustments</div>
              <div className="font-mono font-bold text-slate-900 text-xs">+{itemSummary.totalAdjustmentsInQty} / -{itemSummary.totalAdjustmentsOutQty}</div>
              <div className="text-[10px] font-mono text-amber-700">{itemSummary.totalAdjustmentsCount} records</div>
            </div>
            <div className="px-2.5 py-2 rounded-lg bg-teal-50/70 border border-teal-200">
              <div className="text-[10px] font-bold uppercase text-teal-800">Remaining</div>
              <div className="font-mono font-bold text-slate-900 text-xs">{itemSummary.remainingQty} {product.unit || 'pcs'}</div>
              <div className="text-[10px] font-mono text-teal-700">{formatBHD(itemSummary.currentStockValue)}</div>
            </div>
            <div className="px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[10px] font-bold uppercase text-slate-600">Realized Profit</div>
              <div className={`font-mono font-bold text-xs ${itemSummary.totalProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                {formatBHD(itemSummary.totalProfit)}
              </div>
              <div className="text-[10px] font-mono text-slate-500">COGS: {formatBHD(itemSummary.totalCogs)}</div>
            </div>
          </div>

          {/* FIFO Cost Batches */}
          {productBatches.length > 0 && (
            <div className="bg-slate-50/80 rounded-xl border border-slate-200 p-2.5 mb-3">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                  Cost Batches (FIFO Allocation Order)
                </span>
                <span className="text-[10px] font-mono text-slate-500">
                  {productBatches.filter((b) => b.remainingQuantity > 0).length} active / {productBatches.length} total
                </span>
              </div>
              <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                {productBatches.map((b, bIdx) => {
                  const isActive = b.remainingQuantity > 0;
                  const srcLabel =
                    b.sourceType === 'purchase'
                      ? 'PO'
                      : b.sourceType === 'adjustment_in'
                      ? 'ADJ+'
                      : b.sourceType === 'return_in'
                      ? 'RET+'
                      : 'OPEN';
                  return (
                    <div
                      key={b.id}
                      className={`shrink-0 px-2.5 py-1.5 rounded-lg border text-[11px] font-mono ${
                        isActive ? 'bg-white border-blue-200 text-slate-800' : 'bg-slate-100/70 border-slate-200 text-slate-400'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span className={`text-[9px] font-bold px-1 rounded ${isActive ? 'bg-blue-100 text-blue-800' : 'bg-slate-200 text-slate-500'}`}>
                          #{bIdx + 1} {srcLabel}
                        </span>
                        <span className="font-bold">{b.remainingQuantity}/{b.initialQuantity} {product.unit || 'pcs'}</span>
                        <span>@</span>
                        <span className={isActive ? 'text-emerald-700 font-bold' : ''}>{formatBHD(b.unitCost)}</span>
                      </div>
                      <div className="text-[9px] text-slate-400 mt-0.5">
                        {(b.receivedAt || '').slice(0, 10)} {b.referenceNumber ? `• ${b.referenceNumber}` : ''}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Multi-tier Purchase Pricing Callout (when item has multiple purchases at varied costs / prices) */}
          {purchaseTierAnalysis && (
            <div className="p-3 bg-blue-50/70 rounded-xl border border-blue-200 text-blue-900 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-4">
              <div className="flex items-start sm:items-center gap-2.5">
                <div className="w-6 h-6 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0 font-bold text-xs shadow-xs">
                  {purchaseTierAnalysis.totalPurchases}
                </div>
                <div>
                  <div className="font-bold text-blue-950 flex items-center gap-2">
                    <span>
                      {purchaseTierAnalysis.hasCostVariation || purchaseTierAnalysis.hasSaleVariation
                        ? 'Multi-Tier Purchase History Active'
                        : 'Multiple Historical Purchases Recorded'}
                    </span>
                    <span className="px-1.5 py-0.2 rounded text-[10px] bg-blue-100 text-blue-800 font-semibold">
                      Preserved per batch
                    </span>
                  </div>
                  <div className="text-[11px] text-blue-800 mt-0.5">
                    {purchaseTierAnalysis.totalPurchases} historical purchases tracked. Historical costs (
                    {purchaseTierAnalysis.minCost !== undefined && purchaseTierAnalysis.maxCost !== undefined
                      ? `${formatBHD(purchaseTierAnalysis.minCost)} – ${formatBHD(purchaseTierAnalysis.maxCost)}`
                      : 'N/A'}
                    ) and sale prices (
                    {purchaseTierAnalysis.minSale !== undefined && purchaseTierAnalysis.maxSale !== undefined
                      ? `${formatBHD(purchaseTierAnalysis.minSale)} – ${formatBHD(purchaseTierAnalysis.maxSale)}`
                      : 'N/A'}
                    ) maintain their original supplier invoices and are never overwritten by the latest cost.
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 text-[10px] font-mono text-blue-900 bg-white px-2.5 py-1.5 rounded-lg border border-blue-200">
                <span>Latest PO Cost: <strong>{purchaseTierAnalysis.latestCost !== undefined ? formatBHD(purchaseTierAnalysis.latestCost) : 'N/A'}</strong></span>
                <span>•</span>
                <span>Sale: <strong>{purchaseTierAnalysis.latestSale !== undefined ? formatBHD(purchaseTierAnalysis.latestSale) : 'N/A'}</strong></span>
              </div>
            </div>
          )}

          {/* Transaction History Table */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-600 font-bold px-1">
              <span>Transaction &amp; Movement History ({historyEntries.length} Records)</span>
              <span className="text-[11px] font-normal text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
                💡 Double-click any row to view original bill / breakdown
              </span>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-hidden max-h-96 overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase tracking-wider z-10">
                  <tr>
                    <th className="p-2.5">Date / Time</th>
                    <th className="p-2.5">Type</th>
                    <th className="p-2.5">Ref / Invoice #</th>
                    <th className="p-2.5">Party</th>
                    <th className="p-2.5 text-center">Qty</th>
                    <th className="p-2.5 text-right">Cost</th>
                    <th className="p-2.5 text-right">Sale Price</th>
                    <th className="p-2.5 text-right">Profit</th>
                    <th className="p-2.5 text-center">Stock Change</th>
                    <th className="p-2.5">Notes &amp; Operator</th>
                    <th className="p-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {historyEntries.map((e) => {
                    const badge = movementBadge(e.transactionType, e.transactionTypeLabel);
                    const isPositive = e.stockChange > 0;
                    const isNegative = e.stockChange < 0;

                    return (
                      <tr
                        key={e.id}
                        onDoubleClick={() => handleRowDoubleClick(e)}
                        className="hover:bg-purple-50/70 cursor-pointer transition-colors group select-none"
                        title="Double-click to open original bill / transaction breakdown"
                      >
                        <td className="p-2.5 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                          {e.dateTime || 'N/A'}
                        </td>
                        <td className="p-2.5 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full font-bold text-[10px] uppercase border ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="p-2.5 font-mono text-xs font-semibold text-blue-700 whitespace-nowrap">
                          <span className="bg-blue-50/80 px-1.5 py-0.5 rounded border border-blue-100 group-hover:bg-blue-100">
                            {e.referenceNumber}
                          </span>
                        </td>
                        <td className="p-2.5 max-w-[150px]">
                          <div className="font-semibold text-slate-800 text-[11px] truncate">
                            {e.party}
                          </div>
                          <div className="text-[9px] text-slate-400 capitalize">
                            {e.partyType}
                          </div>
                        </td>
                        <td className="p-2.5 text-center font-mono font-bold text-slate-900 whitespace-nowrap">
                          {e.quantity}
                        </td>
                        <td className="p-2.5 text-right font-mono text-slate-700 whitespace-nowrap">
                          <div>{e.costPrice !== undefined ? formatBHD(e.costPrice) : '-'}</div>
                          {e.batchAllocations && e.batchAllocations.length > 1 && (
                            <div className="text-[9px] text-slate-400">
                              {e.batchAllocations.map((b) => `${b.quantity}×${b.unitCost.toFixed(3)}`).join('+')}
                            </div>
                          )}
                        </td>
                        <td className="p-2.5 text-right font-mono text-slate-700 whitespace-nowrap">
                          {e.salePrice !== undefined ? formatBHD(e.salePrice) : '-'}
                        </td>
                        <td className="p-2.5 text-right font-mono font-bold whitespace-nowrap">
                          {typeof e.profit === 'number' ? (
                            <span className={e.isRefunded ? 'line-through text-slate-400' : e.profit >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                              {formatBHD(e.profit)}
                            </span>
                          ) : (
                            <span className="text-slate-300 font-normal">-</span>
                          )}
                        </td>
                        <td className="p-2.5 text-center whitespace-nowrap">
                          <span
                            className={`font-mono font-bold ${
                              isPositive
                                ? 'text-emerald-700'
                                : isNegative
                                ? 'text-rose-700'
                                : 'text-slate-600'
                            }`}
                          >
                            {e.stockChange > 0 ? `+${e.stockChange}` : `${e.stockChange}`}
                          </span>
                          {e.stockBefore !== undefined && e.stockAfter !== undefined && (
                            <div className="text-[9px] font-mono text-slate-400">
                              {e.stockBefore} &rarr; {e.stockAfter}
                            </div>
                          )}
                        </td>
                        <td className="p-2.5 max-w-xs">
                          <div className="text-slate-800 text-[11px] font-medium leading-tight">
                            {e.notes || 'Routine operation'}
                          </div>
                          {e.operator && (
                            <div className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
                              <User className="w-2.5 h-2.5" />
                              <span>{e.operator}</span>
                            </div>
                          )}
                        </td>
                        <td className="p-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleRowDoubleClick(e)}
                            className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-purple-100 text-slate-700 hover:text-purple-800 text-[11px] font-semibold transition-colors flex items-center gap-1 ml-auto cursor-pointer"
                            title="View original bill / transaction breakdown"
                          >
                            <Eye className="w-3.5 h-3.5 text-purple-600" />
                            <span>View</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {historyEntries.length === 0 && (
                <div className="text-center py-8 text-slate-400 text-xs">
                  No purchases, sales, or movements recorded yet for this item in this shop.
                </div>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="flex justify-end pt-4 border-t border-slate-100 mt-4">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>

      {/* =========================================================================
          MODAL 1: ORIGINAL POS SALE INVOICE SCREEN (PrintInvoiceModal)
          ========================================================================= */}
      {selectedSaleForView && (
        <PrintInvoiceModal
          sale={selectedSaleForView}
          onClose={() => setSelectedSaleForView(null)}
        />
      )}

      {/* =========================================================================
          MODAL 2: ORIGINAL PURCHASE BILL / DETAILS SCREEN
          ========================================================================= */}
      {selectedPurchaseForView && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl p-6 max-w-2xl w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 my-8">
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
                  <Receipt className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-base text-slate-900 font-mono">
                      {selectedPurchaseForView.purchaseNumber}
                    </h3>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                        selectedPurchaseForView.paymentStatus === 'paid'
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                          : selectedPurchaseForView.paymentStatus === 'partial'
                          ? 'bg-amber-100 text-amber-800 border-amber-200'
                          : 'bg-rose-100 text-rose-800 border-rose-200'
                      }`}
                    >
                      {selectedPurchaseForView.paymentStatus}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Original Supplier Purchase Bill • Inv #{selectedPurchaseForView.supplierInvoiceNo || 'N/A'} • {selectedPurchaseForView.date || selectedPurchaseForView.createdAt}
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

            {/* Supplier & Bill Information */}
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 mb-4 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Supplier</span>
                <span className="font-bold text-slate-900">{selectedPurchaseForView.supplierName}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Supplier Invoice #</span>
                <span className="font-mono text-slate-800">{selectedPurchaseForView.supplierInvoiceNo || 'None'}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Payment Method</span>
                <span className="capitalize text-slate-800">
                  {selectedPurchaseForView.paymentMethod?.replace('_', ' ') || 'Bank Transfer'}
                </span>
              </div>
            </div>

            {/* Items Table */}
            <div className="space-y-2 mb-4">
              <div className="text-xs font-bold text-slate-700">
                Purchased Items ({selectedPurchaseForView.items?.length || 0})
              </div>
              <div className="border border-slate-200 rounded-xl overflow-hidden max-h-60 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] font-bold text-slate-500 uppercase border-b border-slate-200 sticky top-0">
                    <tr>
                      <th className="p-2.5">Item</th>
                      <th className="p-2.5 text-center">Qty</th>
                      <th className="p-2.5 text-right">Cost (BHD)</th>
                      <th className="p-2.5 text-right">Total (BHD)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedPurchaseForView.items?.map((it, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/50">
                        <td className="p-2.5">
                          <div className="font-bold text-slate-900">{it.name || it.productName}</div>
                          <div className="text-[10px] text-slate-500 font-mono">
                            Category: {it.category}
                          </div>
                          {it.imeis && it.imeis.length > 0 && (
                            <div className="text-[9px] font-mono text-purple-700 mt-0.5 flex flex-wrap gap-1">
                              {it.imeis.map((im) => (
                                <span key={im} className="px-1 py-0.2 bg-purple-50 border border-purple-200 rounded">
                                  {im}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="p-2.5 text-center font-mono font-bold">{it.quantity}</td>
                        <td className="p-2.5 text-right font-mono">{formatBHD(it.costPrice)}</td>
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
              <div className="flex justify-between text-emerald-700 font-semibold">
                <span>Amount Paid:</span>
                <span className="font-mono">{formatBHD(selectedPurchaseForView.paidAmount)}</span>
              </div>
              <div className="flex justify-between text-amber-700 font-bold">
                <span>Balance Due:</span>
                <span className="font-mono">{formatBHD(selectedPurchaseForView.dueAmount)}</span>
              </div>
            </div>

            {selectedPurchaseForView.notes && (
              <div className="p-2.5 bg-slate-50 rounded-xl text-slate-600 text-xs mb-4">
                <strong>Notes:</strong> {selectedPurchaseForView.notes}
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
          MODAL 3: STOCK ADJUSTMENT DETAILS SCREEN
          ========================================================================= */}
      {selectedAdjustmentForView && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 my-8">
            {/* Header */}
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

            {/* Stock Reconciliation Metric */}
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

            {/* Pricing & Financial Breakdown */}
            <div className="grid grid-cols-2 gap-3 mb-4 text-xs">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
                <span className="text-[10px] text-slate-400 uppercase font-bold block">Unit Valuation</span>
                <div>
                  <span className="text-slate-500">Cost Price: </span>
                  <span className="font-mono font-bold text-slate-800">
                    {selectedAdjustmentForView.entry.costPrice ? formatBHD(selectedAdjustmentForView.entry.costPrice) : 'N/A'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Sale Price: </span>
                  <span className="font-mono font-bold text-slate-800">
                    {selectedAdjustmentForView.entry.salePrice ? formatBHD(selectedAdjustmentForView.entry.salePrice) : 'N/A'}
                  </span>
                </div>
              </div>

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
                <span className="text-[10px] text-slate-400 uppercase font-bold block">Financial Variance</span>
                <div className="text-slate-500">Asset Impact:</div>
                <div className="font-mono font-bold text-sm text-purple-900">
                  {formatBHD(Math.abs(selectedAdjustmentForView.entry.quantity) * (selectedAdjustmentForView.entry.costPrice || 0))}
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
              <div className="flex justify-between">
                <span className="text-slate-500">Shop ID / Branch:</span>
                <span className="font-mono text-slate-800">
                  {selectedAdjustmentForView.entry.shopId || currentShopId}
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
    </>
  );
};
