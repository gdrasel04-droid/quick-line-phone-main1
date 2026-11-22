import {
  ConsignmentBatch,
  ConsignmentSaleLink,
  ConsignmentStockItem,
  ConsignmentStockLog,
  Product,
  PurchaseOrder,
  Sale,
  StockBatch,
  StockBatchAllocation,
  StockMovement,
} from '../../../types';
import { formatBahrainDateTime, parseBahrainTimestampMs } from '../../../utils/dateUtils';
import {
  computeSaleLineVat,
  normalizeVatRatePercent,
  roundBHD,
} from '../../../utils/consignmentVat';

export interface ItemTransactionHistoryEntry {
  id: string;
  dateTime: string;
  transactionType:
    | 'purchase'
    | 'pos_sale'
    | 'stock_adjustment_in'
    | 'stock_adjustment_out'
    | 'return_in'
    | 'purchase_return'
    | 'transfer'
    | 'repair_usage'
    | 'damaged_out'
    | 'other';
  transactionTypeLabel: string;
  referenceNumber: string;
  party: string;
  partyType: 'supplier' | 'customer' | 'staff' | 'internal' | 'other';
  quantity: number;
  costPrice?: number;
  salePrice?: number;
  totalCost?: number;
  totalRevenue?: number;
  profit?: number;
  isRefunded?: boolean;
  stockChange: number; // positive (+) for additions, negative (-) for deductions
  stockBefore?: number;
  stockAfter?: number;
  productId: string;
  productName: string;
  sku?: string;
  barcode?: string;
  operator?: string;
  notes?: string;
  imeis?: string[];
  batchAllocations?: StockBatchAllocation[];
  shopId?: string;
  sourceRecordId?: string;
  sourceType?: 'purchase' | 'sale' | 'stock_movement' | 'repair' | 'consignment' | 'consignment_log';
  ownershipType?: 'shop_owned' | 'consignment';
  vatApplicable?: boolean;
  vatRate?: number;
  vatAmount?: number;
  totalInclVat?: number;
  batchId?: string;
}

export interface ItemHistorySummary {
  totalSalesQty: number; // Net sold qty after returns/refunds
  grossSalesQty: number; // Gross sold qty before returns/refunds
  totalSalesCount: number;
  totalSalesAmount: number; // Net sales revenue after refunds
  grossSalesAmount: number; // Gross sales revenue before refunds
  totalCogs: number;
  totalProfit: number; // Actual realized FIFO profit after returns/refunds
  profitPerPiece: number; // Actual realized profit per net sold piece
  currentUnitCost: number | null; // Configured purchase/cost price or latest available cost batch
  currentSellingPrice: number | null; // Configured selling price per piece
  expectedProfitPerPiece: number | null; // Selling price - current unit cost (pre-sale expected profit)
  expectedProfitMargin: number | null; // ((Selling price - current unit cost) / selling price) * 100
  totalPurchasesQty: number;
  totalPurchasesCount: number;
  totalPurchasesAmount: number;
  totalPurchaseExclVat: number;
  totalPurchaseVat: number;
  totalPurchaseInclVat: number;
  salesVatTotal: number;
  totalAdjustmentsCount: number;
  totalAdjustmentsInQty: number;
  totalAdjustmentsOutQty: number;
  totalReturnsQty: number;
  totalReturnsAmount: number;
  currentStock: number;
  remainingQty: number;
  shopOwnedRemainingQty: number;
  consignmentRemainingQty: number;
  consignmentReceivedQty: number;
  consignmentSoldQty: number;
  consignmentReturnedQty: number;
  itemOwnership: 'shop_owned' | 'consignment' | 'mixed';
  shopOwnedStockValue: number;
  consignmentStockValue: number;
  currentStockValue: number;
}

const isValidNum = (val: unknown): val is number =>
  typeof val === 'number' && !isNaN(val) && isFinite(val);

/**
 * Builds a unified, traceable transaction history for a given product or across all products,
 * combining purchases, POS sales, stock adjustments, returns, transfers, and repair usages.
 *
 * Guaranteed to:
 * 1. Only use existing records from current shop.
 * 2. Deduplicate between stock_movements and source sales/purchases.
 * 3. Preserve historical prices & batch allocations without ever guessing missing costs.
 */
export function buildItemTransactionHistory({
  product,
  products,
  movements = [],
  sales = [],
  purchases = [],
  consignmentStocks = [],
  consignmentBatches = [],
  consignmentSales = [],
  consignmentLogs = [],
  currentShopId,
  isSuperAdmin = false,
}: {
  product?: Product;
  products?: Product[];
  movements?: StockMovement[];
  sales?: Sale[];
  purchases?: PurchaseOrder[];
  consignmentStocks?: ConsignmentStockItem[];
  consignmentBatches?: ConsignmentBatch[];
  consignmentSales?: ConsignmentSaleLink[];
  consignmentLogs?: ConsignmentStockLog[];
  currentShopId?: string;
  isSuperAdmin?: boolean;
}): ItemTransactionHistoryEntry[] {
  // Shop isolation filter
  const isAccessibleShop = (itemShopId?: string) => {
    if (isSuperAdmin) return true;
    if (!currentShopId || currentShopId === 'all') return true;
    if (!itemShopId) return currentShopId === 'branch_1';
    return itemShopId === currentShopId;
  };

  const matchesProduct = (
    pId?: string,
    pSku?: string,
    pName?: string
  ): boolean => {
    if (!product) return true;
    if (pId && pId === product.id) return true;
    if (pSku && product.sku && pSku.toLowerCase() === product.sku.toLowerCase()) return true;
    if (pName && product.name && pName.toLowerCase().trim() === product.name.toLowerCase().trim()) return true;
    return false;
  };

  const entries: ItemTransactionHistoryEntry[] = [];
  const processedMovementKeys = new Set<string>();
  const processedConsignmentLogIds = new Set<string>();
  const consignmentIdsWithBatches = new Set<string>();

  // 1. Process PURCHASES (Supplier POs)
  for (const po of purchases) {
    if (!isAccessibleShop(po.shopId)) continue;

    for (const item of po.items || []) {
      if (!matchesProduct(item.productId, item.sku, item.productName || (item as any).name)) {
        continue;
      }

      const refNum = po.purchaseNumber || po.supplierInvoiceNo || 'PO';

      const matchingMovement = movements.find(
        (m) =>
          isAccessibleShop(m.shopId) &&
          (m.referenceNumber === po.purchaseNumber ||
            m.referenceId === po.id ||
            m.referenceNumber === po.supplierInvoiceNo) &&
          matchesProduct(m.productId, m.sku, m.productName)
      );

      if (matchingMovement) {
        processedMovementKeys.add(matchingMovement.id);
      }

      const matchedProd =
        product ||
        (products &&
          products.find(
            (p) =>
              p.id === item.productId ||
              (item.sku && p.sku && p.sku.toLowerCase() === item.sku.toLowerCase()) ||
              (item.productName && p.name && p.name.toLowerCase().trim() === item.productName.toLowerCase().trim()) ||
              ((item as any).name && p.name && p.name.toLowerCase().trim() === (item as any).name.toLowerCase().trim())
          ));

      const qty = item.quantity || 1;
      // Preserve historical purchase cost strictly from the PO record or linked movement — never guess from current product cost
      const cost = isValidNum(item.costPrice) && item.costPrice >= 0
        ? item.costPrice
        : isValidNum(item.purchasePrice) && item.purchasePrice >= 0
        ? item.purchasePrice
        : isValidNum(matchingMovement?.unitCost) && matchingMovement!.unitCost >= 0
        ? matchingMovement!.unitCost
        : undefined;

      const sell = isValidNum(item.sellingPrice) && item.sellingPrice > 0
        ? item.sellingPrice
        : isValidNum((item as any).salePrice) && (item as any).salePrice > 0
        ? (item as any).salePrice
        : isValidNum(matchingMovement?.unitPrice) && matchingMovement!.unitPrice > 0
        ? matchingMovement!.unitPrice
        : isValidNum(item.unitPrice) && item.unitPrice > 0 && item.unitPrice !== cost
        ? item.unitPrice
        : undefined;

      entries.push({
        id: `po_item_${po.id}_${item.id || item.productId || Math.random()}`,
        dateTime: formatBahrainDateTime(po.date || po.createdAt || matchingMovement?.createdAt || ''),
        transactionType: 'purchase',
        transactionTypeLabel: 'Purchase In (PO)',
        referenceNumber: refNum,
        party: po.supplierName || po.supplier || (matchedProd?.supplier || matchedProd?.supplierName) || 'Wholesale Supplier',
        partyType: 'supplier',
        quantity: qty,
        costPrice: cost,
        salePrice: sell,
        totalCost: cost !== undefined ? Number((cost * qty).toFixed(3)) : undefined,
        stockChange: qty,
        stockBefore: matchingMovement?.previousStock,
        stockAfter: matchingMovement?.newStock,
        productId: item.productId || product?.id || '',
        productName: item.productName || (item as any).name || product?.name || 'Item',
        sku: item.sku || product?.sku,
        barcode: item.barcode || matchedProd?.barcode || product?.barcode,
        operator: matchingMovement?.performedByName || 'Purchasing Staff',
        notes: po.notes || (po.supplierInvoiceNo ? `Supplier Inv: ${po.supplierInvoiceNo}` : undefined),
        imeis: item.imeis || matchingMovement?.imeis,
        batchAllocations: matchingMovement?.batchAllocations,
        shopId: po.shopId,
        sourceRecordId: po.id,
        sourceType: 'purchase',
      });
    }
  }

  // 2. Process POS SALES (Customer Sales & Invoices)
  for (const sale of sales) {
    if (!isAccessibleShop(sale.shopId)) continue;

    for (const item of sale.items || []) {
      if (!matchesProduct(item.productId, item.sku, item.productName)) {
        continue;
      }

      const invoiceNum = sale.invoiceNumber || 'INV';
      const isRefunded = sale.status === 'refunded';

      const matchingSaleMov = movements.find(
        (m) =>
          isAccessibleShop(m.shopId) &&
          (m.referenceNumber === invoiceNum || m.referenceId === sale.id) &&
          m.movementType === 'sale_out' &&
          matchesProduct(m.productId, m.sku, m.productName)
      );

      if (matchingSaleMov) {
        processedMovementKeys.add(matchingSaleMov.id);
      }

      const matchingConsSale = consignmentSales.find(
        (cs) =>
          isAccessibleShop(cs.shopId) &&
          (cs.saleId === sale.id || cs.invoiceNumber === invoiceNum) &&
          matchesProduct(cs.productId, cs.sku, cs.productName)
      );

      const isConsignmentSale =
        item.stockType === 'consignment' ||
        Boolean(item.consignmentStockId) ||
        Boolean(matchingConsSale);

      const matchingConsSaleLog = isConsignmentSale
        ? consignmentLogs.find(
            (l) =>
              isAccessibleShop(l.shopId) &&
              l.type === 'sold' &&
              (l.referenceNo === invoiceNum || (l.notes || '').includes(invoiceNum)) &&
              matchesProduct(l.productId, l.sku, l.productName)
          )
        : undefined;
      if (matchingConsSaleLog) {
        processedConsignmentLogIds.add(matchingConsSaleLog.id);
      }

      const qty = item.quantity || 1;
      // Preserve historical sale cost strictly from the sale item, consignment link, or movement — never guess from current product cost
      const rawUnitCost = isValidNum(item.unitCost) && item.unitCost >= 0
        ? item.unitCost
        : isValidNum(matchingConsSale?.supplierCost) && matchingConsSale!.supplierCost >= 0
        ? matchingConsSale!.supplierCost
        : isValidNum((item as any).costPrice) && (item as any).costPrice >= 0
        ? (item as any).costPrice
        : isValidNum(item.purchasePrice) && item.purchasePrice >= 0
        ? item.purchasePrice
        : isValidNum(matchingSaleMov?.unitCost) && matchingSaleMov!.unitCost >= 0
        ? matchingSaleMov!.unitCost
        : undefined;

      const sell = isValidNum(item.unitPrice) && item.unitPrice >= 0
        ? item.unitPrice
        : isValidNum(item.sellingPrice) && item.sellingPrice >= 0
        ? item.sellingPrice
        : isValidNum(matchingConsSale?.sellingPrice) && matchingConsSale!.sellingPrice >= 0
        ? matchingConsSale!.sellingPrice
        : isValidNum(matchingSaleMov?.unitPrice) && matchingSaleMov!.unitPrice >= 0
        ? matchingSaleMov!.unitPrice
        : undefined;

      const lineTotalCost =
        isValidNum(item.totalCost) && item.totalCost >= 0
          ? Number(item.totalCost.toFixed(3))
          : isValidNum(matchingConsSale?.soldCostTotal) && matchingConsSale!.soldCostTotal >= 0
          ? Number(matchingConsSale!.soldCostTotal.toFixed(3))
          : rawUnitCost !== undefined
          ? Number((rawUnitCost * qty).toFixed(3))
          : isValidNum(matchingSaleMov?.totalValue) && matchingSaleMov!.totalValue >= 0
          ? Number(matchingSaleMov!.totalValue.toFixed(3))
          : undefined;

      const effectiveUnitCost =
        rawUnitCost !== undefined
          ? rawUnitCost
          : lineTotalCost !== undefined && qty > 0
          ? Number((lineTotalCost / qty).toFixed(6))
          : undefined;

      const lineTotalRevenue =
        isValidNum(item.total) && item.total >= 0
          ? Number(item.total.toFixed(3))
          : sell !== undefined
          ? Number((sell * qty).toFixed(3))
          : undefined;

      let lineProfit: number | undefined;
      if (isValidNum(item.profit)) {
        lineProfit = Number(item.profit.toFixed(3));
      } else if (lineTotalRevenue !== undefined && lineTotalCost !== undefined) {
        lineProfit = Number((lineTotalRevenue - lineTotalCost).toFixed(3));
      }

      // Compute line VAT honoring per-item tax exemption and sale-level VAT
      const saleTaxAmount = Number(sale.taxAmount) || 0;
      const saleRawRate = normalizeVatRatePercent(sale.taxRate ?? (saleTaxAmount > 0 ? 10 : 0));
      const itemNormRate = normalizeVatRatePercent(item.taxRate);
      const itemVatApplicable =
        item.vatApplicable === false || item.taxRate === 0
          ? false
          : saleTaxAmount > 0 || item.vatApplicable === true || itemNormRate > 0;
      const itemVatRate = itemVatApplicable
        ? itemNormRate > 0
          ? itemNormRate
          : saleRawRate > 0
          ? saleRawRate
          : 10
        : 0;
      const lineTaxableBase =
        typeof (item as any).taxableAmount === 'number' && !isNaN((item as any).taxableAmount)
          ? roundBHD((item as any).taxableAmount)
          : (lineTotalRevenue ?? 0);
      const lineVatAmount =
        typeof (item as any).taxAmount === 'number'
          ? roundBHD((item as any).taxAmount)
          : saleTaxAmount > 0 && itemVatApplicable
          ? computeSaleLineVat({
              netLineTotal: lineTaxableBase,
              vatApplicable: itemVatApplicable,
              taxRate: itemVatRate,
            }).taxAmount
          : matchingConsSale && typeof matchingConsSale.salesVatAmount === 'number'
          ? roundBHD(matchingConsSale.salesVatAmount)
          : 0;

      const resolvedBatchAllocations = item.batchAllocations || matchingConsSale?.batchAllocations || matchingSaleMov?.batchAllocations;

      entries.push({
        id: `sale_item_${sale.id}_${item.productId || 'p'}_${isConsignmentSale ? 'cons' : 'shop'}_${entries.length}`,
        dateTime: formatBahrainDateTime(sale.date || sale.createdAt || matchingSaleMov?.createdAt || ''),
        transactionType: 'pos_sale',
        transactionTypeLabel: isConsignmentSale ? 'Consignment Sale (POS)' : 'Sale Out (POS)',
        referenceNumber: invoiceNum,
        party: sale.customerName || 'Walk-in Customer',
        partyType: 'customer',
        quantity: qty,
        costPrice: effectiveUnitCost,
        salePrice: sell,
        totalCost: lineTotalCost,
        totalRevenue: lineTotalRevenue,
        profit: lineProfit,
        isRefunded,
        stockChange: -qty,
        stockBefore: matchingSaleMov?.previousStock,
        stockAfter: matchingSaleMov?.newStock,
        productId: item.productId || product?.id || '',
        productName: item.productName || product?.name || 'Item',
        sku: item.sku || product?.sku,
        barcode: item.barcode || product?.barcode,
        operator: sale.cashierName || sale.salesmanName || matchingSaleMov?.performedByName || 'POS Cashier',
        notes: sale.notes || `Sold via POS (${sale.paymentMethod?.replace('_', ' ') || 'Cash'})${isConsignmentSale ? ' • Consignment' : ''}`,
        imeis: item.imeiNumbers || (item.imei ? [item.imei] : undefined),
        batchAllocations: resolvedBatchAllocations,
        shopId: sale.shopId,
        sourceRecordId: sale.id,
        sourceType: 'sale',
        ownershipType: isConsignmentSale ? 'consignment' : 'shop_owned',
        vatApplicable: itemVatApplicable,
        vatRate: itemVatRate,
        vatAmount: lineVatAmount,
        totalInclVat: lineTotalRevenue !== undefined ? roundBHD(lineTotalRevenue + lineVatAmount) : undefined,
      });

      if (isRefunded) {
        const candidateReturnMovs = movements.filter(
          (m) =>
            !processedMovementKeys.has(m.id) &&
            isAccessibleShop(m.shopId) &&
            (m.referenceNumber === invoiceNum || m.referenceId === sale.id) &&
            (m.movementType === 'return_in' || m.movementType === 'sale_refund') &&
            matchesProduct(m.productId, m.sku, m.productName)
        );
        const matchingReturnMov =
          candidateReturnMovs.find(
            (m) =>
              Math.abs(m.quantity) === qty ||
              (m.notes || '').toLowerCase().includes('refunded sale')
          ) || candidateReturnMovs[0];

        if (matchingReturnMov) {
          processedMovementKeys.add(matchingReturnMov.id);
        }

        const matchingConsReturnLog = isConsignmentSale
          ? consignmentLogs.find(
              (l) =>
                !processedConsignmentLogIds.has(l.id) &&
                isAccessibleShop(l.shopId) &&
                l.type === 'sale_reversed' &&
                (l.referenceNo === invoiceNum || (l.notes || '').includes(invoiceNum)) &&
                matchesProduct(l.productId, l.sku, l.productName)
            )
          : undefined;
        if (matchingConsReturnLog) {
          processedConsignmentLogIds.add(matchingConsReturnLog.id);
        }

        entries.push({
          id: `refund_item_${sale.id}_${item.productId || 'p'}_${isConsignmentSale ? 'cons' : 'shop'}_${entries.length}`,
          dateTime: formatBahrainDateTime(
            matchingConsReturnLog?.createdAt ||
              matchingReturnMov?.createdAt ||
              sale.updatedAt ||
              sale.date ||
              sale.createdAt ||
              ''
          ),
          transactionType: 'return_in',
          transactionTypeLabel: isConsignmentSale ? 'Consignment Return' : 'Customer Return',
          referenceNumber: `${invoiceNum}-RET`,
          party: sale.customerName || 'Customer',
          partyType: 'customer',
          quantity: qty,
          costPrice: effectiveUnitCost,
          salePrice: sell,
          totalCost: lineTotalCost,
          totalRevenue: lineTotalRevenue,
          isRefunded: true,
          stockChange: qty,
          stockBefore: matchingReturnMov?.previousStock,
          stockAfter: matchingReturnMov?.newStock,
          productId: item.productId || product?.id || '',
          productName: item.productName || product?.name || 'Item',
          sku: item.sku || product?.sku,
          barcode: item.barcode || product?.barcode,
          operator: matchingReturnMov?.performedByName || 'POS Supervisor',
          notes: isConsignmentSale
            ? `Invoice refunded / Restocked into consignment batch`
            : `Invoice refunded / Restocked into inventory`,
          imeis: item.imeiNumbers || (item.imei ? [item.imei] : undefined),
          batchAllocations: matchingReturnMov?.batchAllocations || resolvedBatchAllocations,
          shopId: sale.shopId,
          sourceRecordId: sale.id,
          sourceType: 'sale',
          ownershipType: isConsignmentSale ? 'consignment' : 'shop_owned',
          vatApplicable: itemVatApplicable,
          vatRate: itemVatRate,
          vatAmount: lineVatAmount,
          totalInclVat: lineTotalRevenue !== undefined ? roundBHD(lineTotalRevenue + lineVatAmount) : undefined,
        });
      }
    }
  }

  // 3. Process remaining STOCK MOVEMENTS (Adjustments, Transfers, Repairs, Credit Note Returns, etc.)
  for (const m of movements) {
    if (!isAccessibleShop(m.shopId)) continue;
    if (processedMovementKeys.has(m.id)) continue;
    if (!matchesProduct(m.productId, m.sku, m.productName)) continue;

    let txType: ItemTransactionHistoryEntry['transactionType'] = 'other';
    let txLabel = m.movementType.replace('_', ' ');
    let party = m.performedByName || m.performedBy || 'Inventory Staff';
    let partyType: ItemTransactionHistoryEntry['partyType'] = 'staff';

    switch (m.movementType) {
      case 'adjustment_in':
      case 'inventory_adjustment':
        txType = m.quantity >= 0 ? 'stock_adjustment_in' : 'stock_adjustment_out';
        txLabel = m.quantity >= 0 ? 'Stock Adjustment (+)' : 'Stock Adjustment (-)';
        break;
      case 'adjustment_out':
      case 'damaged_out':
        txType = 'stock_adjustment_out';
        txLabel = m.movementType === 'damaged_out' ? 'Damaged / Write-Off (-)' : 'Stock Adjustment (-)';
        break;
      case 'transfer':
        txType = 'transfer';
        txLabel = 'Internal Transfer';
        partyType = 'internal';
        break;
      case 'repair_out':
      case 'repair_usage':
        txType = 'repair_usage';
        txLabel = 'Repair Used (Work Order)';
        break;
      case 'repair_in':
        txType = 'repair_usage';
        txLabel = 'Repair Restock';
        break;
      case 'return_in':
        txType = 'return_in';
        txLabel = 'Customer Return';
        partyType = 'customer';
        break;
      case 'purchase_return':
        txType = 'purchase_return';
        txLabel = 'Supplier Return Out (-)';
        partyType = 'supplier';
        break;
      case 'purchase_in':
      case 'purchase':
        txType = 'purchase';
        txLabel = 'Purchase In (PO)';
        partyType = 'supplier';
        break;
      case 'sale_out':
      case 'sale':
        txType = 'pos_sale';
        txLabel = 'Sale Out (POS)';
        partyType = 'customer';
        break;
      case 'warranty_replacement_out':
        txType = 'stock_adjustment_out';
        txLabel = 'Warranty Replacement Out (-)';
        partyType = 'customer';
        break;
      case 'warranty_return_defective':
        txType = 'damaged_out';
        txLabel = 'Warranty Defective Quarantine';
        partyType = 'customer';
        break;
      case 'warranty_return_restock':
        txType = 'return_in';
        txLabel = 'Warranty Return Restock (+)';
        partyType = 'customer';
        break;
      default:
        txType = 'other';
        txLabel = m.movementType.replace('_', ' ');
    }

    const matchedProd =
      product ||
      (products &&
        products.find(
          (p) =>
            p.id === m.productId ||
            (m.sku && p.sku && p.sku.toLowerCase() === m.sku.toLowerCase()) ||
            (m.productName && p.name && p.name.toLowerCase().trim() === m.productName.toLowerCase().trim())
        ));

    const qty = Math.abs(m.quantity);
    const normalizedRef = (m.referenceNumber || '').trim().toUpperCase().replace(/_/g, '-');

    // Suppress legacy phantom INITIAL-STOCK / INITIAL_STOCK adjustment created when a new catalog item was auto-created during a Purchase
    if (
      m.movementType === 'adjustment_in' &&
      normalizedRef === 'INITIAL-STOCK' &&
      (m.notes || '').trim() === 'Initial catalog creation stock entry'
    ) {
      const hasOpeningBatch =
        Array.isArray(matchedProd?.stockBatches) &&
        matchedProd!.stockBatches!.some((b) => b.sourceType === 'opening');
      const movMs = parseBahrainTimestampMs(m.createdAt);
      const hasMatchingPurchase = entries.some(
        (e) =>
          e.transactionType === 'purchase' &&
          ((e.productId && m.productId && e.productId === m.productId) ||
            (e.productName &&
              m.productName &&
              e.productName.toLowerCase().trim() === m.productName.toLowerCase().trim())) &&
          Math.abs(e.quantity) === qty &&
          (movMs === 0 ||
            parseBahrainTimestampMs(e.dateTime) === 0 ||
            Math.abs(parseBahrainTimestampMs(e.dateTime) - movMs) <= 24 * 60 * 60 * 1000)
      );
      if (hasMatchingPurchase && !hasOpeningBatch) {
        continue;
      }
    }

    // Label genuine opening stock entries clearly when not suppressed above
    if (
      txType === 'stock_adjustment_in' &&
      (normalizedRef === 'INITIAL-STOCK' || normalizedRef === 'OPENING-STOCK')
    ) {
      txLabel = 'Opening Stock';
    }

    // Preserve historical cost strictly from the movement record — never fabricate from current product cost
    const cost =
      isValidNum(m.unitCost) && m.unitCost >= 0
        ? m.unitCost
        : undefined;
    let sell =
      isValidNum(m.unitPrice) && m.unitPrice >= 0
        ? m.unitPrice
        : undefined;
    if (sell === undefined && txType === 'return_in' && (m.referenceId || m.referenceNumber)) {
      const origSale = sales.find(
        (s) =>
          isAccessibleShop(s.shopId) &&
          ((m.referenceId && s.id === m.referenceId) ||
            (m.referenceNumber &&
              (s.invoiceNumber === m.referenceNumber ||
                s.invoiceNumber === m.referenceNumber.replace(/-RET$/i, ''))))
      );
      const origItem = origSale?.items?.find((it) =>
        matchesProduct(it.productId, it.sku, it.productName)
      );
      if (origItem && isValidNum(origItem.unitPrice) && origItem.unitPrice >= 0) {
        sell = origItem.unitPrice;
      }
    }
    const returnRevenue =
      txType === 'return_in' && sell !== undefined
        ? Number((sell * qty).toFixed(3))
        : undefined;

    entries.push({
      id: m.id,
      dateTime: formatBahrainDateTime(m.createdAt),
      transactionType: txType,
      transactionTypeLabel: txLabel,
      referenceNumber: m.referenceNumber || (m.referenceId ? String(m.referenceId) : 'N/A'),
      party,
      partyType,
      quantity: qty,
      costPrice: cost,
      salePrice: sell,
      totalCost:
        isValidNum(m.totalValue) && m.totalValue >= 0
          ? Number(m.totalValue.toFixed(3))
          : cost !== undefined
          ? Number((cost * qty).toFixed(3))
          : undefined,
      totalRevenue: returnRevenue,
      stockChange: m.quantity,
      stockBefore: m.previousStock,
      stockAfter: m.newStock,
      productId: m.productId || product?.id || '',
      productName: m.productName || product?.name || 'Item',
      sku: m.sku || product?.sku,
      barcode: matchedProd?.barcode || product?.barcode,
      operator: m.performedByName || m.performedBy || 'System Staff',
      notes: m.notes,
      imeis: m.imeis || m.imeiNumbers,
      batchAllocations: m.batchAllocations,
      shopId: m.shopId,
      sourceRecordId: m.id,
      sourceType: 'stock_movement',
    });
  }

  // 4. Process CONSIGNMENT BATCHES (Consignment Receive & Replenish FIFO Batches)
  for (const batch of consignmentBatches) {
    if (!isAccessibleShop(batch.shopId)) continue;
    if (!matchesProduct(batch.productId, batch.sku, batch.productName)) continue;

    if (batch.consignmentStockId) {
      consignmentIdsWithBatches.add(batch.consignmentStockId);
    }

    const matchingLog = consignmentLogs.find(
      (l) =>
        !processedConsignmentLogIds.has(l.id) &&
        isAccessibleShop(l.shopId) &&
        (l.batchId === batch.id ||
          (l.consignmentStockId === batch.consignmentStockId &&
            (l.type === 'received' || l.type === 'replenished') &&
            Math.abs(l.quantity) === batch.initialQuantity))
    );
    if (matchingLog) {
      processedConsignmentLogIds.add(matchingLog.id);
    }

    const qty = Number(batch.initialQuantity) || 0;
    const costExcl = Number(batch.unitCostExclVat) || 0;
    const sellExcl =
      isValidNum(batch.sellingPrice) && batch.sellingPrice > 0
        ? batch.sellingPrice
        : undefined;
    const vatAmt = batch.vatApplicable ? roundBHD(Number(batch.totalPurchaseVat) || 0) : 0;
    const totalCostExcl = roundBHD(
      isValidNum(batch.totalPurchaseExclVat) ? batch.totalPurchaseExclVat : costExcl * qty
    );
    const totalIncl = roundBHD(
      isValidNum(batch.totalPurchaseInclVat) ? batch.totalPurchaseInclVat : totalCostExcl + vatAmt
    );
    const vatLabel = batch.vatApplicable
      ? `Purchase VAT ${batch.vatRate}%: ${vatAmt.toFixed(3)} BHD`
      : 'VAT Exempt (0%)';

    entries.push({
      id: `cons_batch_${batch.id}`,
      dateTime: formatBahrainDateTime(batch.receivedDate || batch.createdAt || matchingLog?.createdAt || ''),
      transactionType: 'purchase',
      transactionTypeLabel:
        matchingLog?.type === 'replenished' ? 'Consignment Replenish' : 'Consignment Received',
      referenceNumber: batch.referenceNo || matchingLog?.referenceNo || batch.id.slice(-8).toUpperCase(),
      party: batch.supplierName || 'Consignment Supplier',
      partyType: 'supplier',
      quantity: qty,
      costPrice: costExcl,
      salePrice: sellExcl,
      totalCost: totalCostExcl,
      stockChange: qty,
      productId: batch.productId || product?.id || '',
      productName: batch.productName || product?.name || 'Consignment Item',
      sku: batch.sku || product?.sku,
      barcode: batch.barcode || product?.barcode,
      operator: 'Consignment Receiving',
      notes: `Consignment FIFO Batch • ${vatLabel}${batch.notes ? ` • ${batch.notes}` : ''}`,
      shopId: batch.shopId,
      sourceRecordId: batch.consignmentStockId || batch.id,
      sourceType: 'consignment',
      ownershipType: 'consignment',
      vatApplicable: batch.vatApplicable,
      vatRate: batch.vatRate,
      vatAmount: vatAmt,
      totalInclVat: totalIncl,
      batchId: batch.id,
    });
  }

  // Fallback for legacy ConsignmentStockItem records without ConsignmentBatch docs
  for (const cs of consignmentStocks) {
    if (!isAccessibleShop(cs.shopId)) continue;
    if (consignmentIdsWithBatches.has(cs.id)) continue;
    if (!matchesProduct(cs.productId, cs.sku, cs.productName)) continue;

    const matchingLog = consignmentLogs.find(
      (l) =>
        !processedConsignmentLogIds.has(l.id) &&
        isAccessibleShop(l.shopId) &&
        l.consignmentStockId === cs.id &&
        (l.type === 'received' || l.type === 'replenished')
    );
    if (matchingLog) {
      processedConsignmentLogIds.add(matchingLog.id);
    }

    const qty = Number(cs.receivedQuantity) || 0;
    const costExcl = Number(cs.unitCostExclVat ?? cs.supplierCost) || 0;
    const sellExcl = isValidNum(cs.sellingPrice) && cs.sellingPrice > 0 ? cs.sellingPrice : undefined;
    const vatAmt = cs.vatApplicable ? roundBHD(Number(cs.totalPurchaseVat) || 0) : 0;
    const totalCostExcl = roundBHD(
      isValidNum(cs.totalPurchaseExclVat) ? cs.totalPurchaseExclVat! : costExcl * qty
    );

    entries.push({
      id: `cons_stock_${cs.id}`,
      dateTime: formatBahrainDateTime(cs.receivedDate || cs.createdAt || ''),
      transactionType: 'purchase',
      transactionTypeLabel: 'Consignment Received',
      referenceNumber: cs.id.slice(-8).toUpperCase(),
      party: cs.supplierName || 'Consignment Supplier',
      partyType: 'supplier',
      quantity: qty,
      costPrice: costExcl,
      salePrice: sellExcl,
      totalCost: totalCostExcl,
      stockChange: qty,
      stockBefore: 0,
      stockAfter: qty,
      productId: cs.productId || product?.id || '',
      productName: cs.productName || product?.name || 'Consignment Item',
      sku: cs.sku || product?.sku,
      barcode: cs.barcode || product?.barcode,
      operator: 'Consignment Receiving',
      notes: cs.vatApplicable
        ? `Consignment Stock • Purchase VAT ${cs.vatRate || 10}%: ${vatAmt.toFixed(3)} BHD`
        : 'Consignment Stock • VAT Exempt',
      shopId: cs.shopId,
      sourceRecordId: cs.id,
      sourceType: 'consignment',
      ownershipType: 'consignment',
      vatApplicable: Boolean(cs.vatApplicable),
      vatRate: cs.vatRate ?? 0,
      vatAmount: vatAmt,
      totalInclVat: roundBHD(totalCostExcl + vatAmt),
    });
  }

  // 5. Process remaining CONSIGNMENT LOGS (Sale Reversals, Adjustments)
  for (const log of consignmentLogs) {
    if (!isAccessibleShop(log.shopId)) continue;
    if (processedConsignmentLogIds.has(log.id)) continue;
    if (!matchesProduct(log.productId, log.sku, log.productName)) continue;

    const absQty = Math.abs(log.quantity || 0);
    if (log.type === 'sale_reversed') {
      const origSale = sales.find(
        (s) =>
          isAccessibleShop(s.shopId) &&
          ((log.referenceNo && s.invoiceNumber === log.referenceNo) ||
            (log.notes && s.invoiceNumber && log.notes.includes(s.invoiceNumber)))
      );
      const origItem = origSale?.items?.find((it) =>
        matchesProduct(it.productId, it.sku, it.productName)
      );
      const unitSale =
        isValidNum(log.sellingPrice) && log.sellingPrice > 0
          ? log.sellingPrice
          : origItem && isValidNum(origItem.unitPrice)
          ? origItem.unitPrice
          : origItem && isValidNum(origItem.sellingPrice)
          ? origItem.sellingPrice
          : undefined;
      const unitCost =
        isValidNum(log.unitCostExclVat)
          ? log.unitCostExclVat
          : isValidNum(log.supplierCost)
          ? log.supplierCost
          : origItem && isValidNum(origItem.unitCost)
          ? origItem.unitCost
          : undefined;
      const refNo = origSale?.invoiceNumber ? `${origSale.invoiceNumber}-RET` : (log.referenceNo ? `${log.referenceNo}-RET` : 'CONS-RET');

      entries.push({
        id: `cons_log_${log.id}`,
        dateTime: formatBahrainDateTime(log.createdAt),
        transactionType: 'return_in',
        transactionTypeLabel: 'Consignment Return',
        referenceNumber: refNo,
        party: origSale?.customerName || 'Customer Return',
        partyType: 'customer',
        quantity: absQty,
        costPrice: unitCost,
        salePrice: unitSale,
        totalCost: unitCost !== undefined ? roundBHD(unitCost * absQty) : undefined,
        totalRevenue: unitSale !== undefined ? roundBHD(unitSale * absQty) : undefined,
        stockChange: absQty,
        productId: log.productId || product?.id || '',
        productName: log.productName || product?.name || 'Item',
        sku: log.sku || product?.sku,
        barcode: product?.barcode,
        operator: 'POS Supervisor',
        notes: log.notes || 'Returned to consignment FIFO batch',
        shopId: log.shopId,
        sourceRecordId: origSale?.id || log.consignmentStockId,
        sourceType: 'consignment_log',
        ownershipType: 'consignment',
        vatApplicable: log.vatApplicable,
        vatRate: log.vatRate,
        vatAmount: log.salesVatAmount ?? log.totalPurchaseVat,
        batchId: log.batchId,
      });
    } else if (log.type === 'adjusted') {
      const isPositive = log.quantity >= 0;
      const adjUnitCost = log.unitCostExclVat ?? log.supplierCost;
      entries.push({
        id: `cons_log_${log.id}`,
        dateTime: formatBahrainDateTime(log.createdAt),
        transactionType: isPositive ? 'stock_adjustment_in' : 'stock_adjustment_out',
        transactionTypeLabel: isPositive ? 'Consignment Adjust (+)' : 'Consignment Adjust (-)',
        referenceNumber: log.referenceNo || 'CONS-ADJ',
        party: 'Inventory Staff',
        partyType: 'staff',
        quantity: absQty,
        costPrice: adjUnitCost,
        totalCost: adjUnitCost !== undefined ? roundBHD(adjUnitCost * absQty) : undefined,
        stockChange: log.quantity,
        productId: log.productId || product?.id || '',
        productName: log.productName || product?.name || 'Item',
        sku: log.sku || product?.sku,
        barcode: product?.barcode,
        operator: 'Inventory Staff',
        notes: log.notes || 'Consignment stock adjustment',
        shopId: log.shopId,
        sourceRecordId: log.consignmentStockId,
        sourceType: 'consignment_log',
        ownershipType: 'consignment',
        vatApplicable: log.vatApplicable,
        vatRate: log.vatRate,
        vatAmount: log.totalPurchaseVat ?? log.salesVatAmount,
        batchId: log.batchId,
      });
    }
  }

  // Sort descending by date/time (newest transactions first) using Bahrain timezone comparison
  return entries.sort((a, b) => {
    const timeA = parseBahrainTimestampMs(a.dateTime);
    const timeB = parseBahrainTimestampMs(b.dateTime);
    return timeB - timeA;
  });
}

/**
 * Computes item-level ledger summary metrics including realized COGS, profit,
 * purchased/sold/adjusted totals, Purchase & Sales VAT, separated Shop-Owned vs
 * Consignment stock counts, and exact active-batch inventory valuation.
 */
export function computeItemHistorySummary({
  product,
  entries,
  activeBatches,
  consignmentStocks = [],
  consignmentBatches = [],
}: {
  product?: Product | null;
  entries: ItemTransactionHistoryEntry[];
  activeBatches?: StockBatch[];
  consignmentStocks?: ConsignmentStockItem[];
  consignmentBatches?: ConsignmentBatch[];
}): ItemHistorySummary {
  let totalSalesQty = 0;
  let totalSalesCount = 0;
  let totalSalesAmount = 0;
  let salesVatTotal = 0;
  let totalCogs = 0;
  let totalProfit = 0;
  let totalPurchasesQty = 0;
  let totalPurchasesCount = 0;
  let totalPurchasesAmount = 0;
  let totalPurchaseExclVat = 0;
  let totalPurchaseVat = 0;
  let totalPurchaseInclVat = 0;
  let totalAdjustmentsCount = 0;
  let totalAdjustmentsInQty = 0;
  let totalAdjustmentsOutQty = 0;
  let totalReturnsQty = 0;
  let totalReturnsAmount = 0;

  let consignmentReceivedQty = 0;
  let consignmentSoldQty = 0;
  let consignmentReturnedQty = 0;
  let hasShopEntries = false;
  let hasConsignmentEntries = false;

  entries.forEach((e) => {
    const qty = Math.abs(e.quantity || 0);
    const isCons =
      e.ownershipType === 'consignment' ||
      e.sourceType === 'consignment' ||
      e.sourceType === 'consignment_log';
    if (isCons) {
      hasConsignmentEntries = true;
    } else {
      hasShopEntries = true;
    }

    if (e.transactionType === 'pos_sale') {
      if (!e.isRefunded) {
        totalSalesQty += qty;
        totalSalesCount += 1;
        if (isCons) consignmentSoldQty += qty;

        const rev = e.totalRevenue ?? (e.salePrice !== undefined ? qty * e.salePrice : 0);
        totalSalesAmount += rev;
        if (isValidNum(e.vatAmount)) {
          salesVatTotal += e.vatAmount;
        }
        if (e.totalCost !== undefined) {
          totalCogs += e.totalCost;
        } else if (e.costPrice !== undefined) {
          totalCogs += qty * e.costPrice;
        }
        if (e.profit !== undefined) {
          totalProfit += e.profit;
        }
      }
    } else if (e.transactionType === 'purchase') {
      totalPurchasesQty += qty;
      totalPurchasesCount += 1;
      if (isCons) consignmentReceivedQty += qty;

      const pAmt = e.totalCost ?? (e.costPrice !== undefined ? qty * e.costPrice : 0);
      const pVat = isValidNum(e.vatAmount) ? e.vatAmount : 0;
      const pIncl = isValidNum(e.totalInclVat) ? e.totalInclVat : pAmt + pVat;
      totalPurchasesAmount += pAmt;
      totalPurchaseExclVat += pAmt;
      totalPurchaseVat += pVat;
      totalPurchaseInclVat += pIncl;
    } else if (
      e.transactionType === 'stock_adjustment_in' ||
      e.transactionType === 'stock_adjustment_out'
    ) {
      totalAdjustmentsCount += 1;
      if (e.stockChange > 0 || e.transactionType === 'stock_adjustment_in') {
        totalAdjustmentsInQty += qty;
      } else {
        totalAdjustmentsOutQty += qty;
      }
    } else if (e.transactionType === 'return_in') {
      totalReturnsQty += qty;
      if (isCons) consignmentReturnedQty += qty;
      const retAmt = e.totalRevenue ?? (e.salePrice !== undefined ? qty * e.salePrice : 0);
      totalReturnsAmount += retAmt;
    }
  });

  // Match consignment stocks & batches for selected product (if provided)
  const matchesSelectedProd = (pId?: string, pSku?: string, pName?: string) => {
    if (!product) return true;
    if (pId && pId === product.id) return true;
    if (pSku && product.sku && pSku.toLowerCase() === product.sku.toLowerCase()) return true;
    if (pName && product.name && pName.toLowerCase().trim() === product.name.toLowerCase().trim()) return true;
    return false;
  };

  const matchedConsStocks = (consignmentStocks || []).filter((cs) =>
    matchesSelectedProd(cs.productId, cs.sku, cs.productName)
  );
  const matchedConsBatches = (consignmentBatches || []).filter((b) =>
    matchesSelectedProd(b.productId, b.sku, b.productName)
  );

  // Strictly separate Shop-Owned Stock vs Consignment Remaining Stock
  const shopOwnedRemainingQty = product?.stock ?? 0;
  const consignmentRemainingQty =
    matchedConsBatches.length > 0
      ? matchedConsBatches.reduce((sum, b) => sum + Math.max(0, Number(b.remainingQuantity) || 0), 0)
      : matchedConsStocks.reduce(
          (sum, cs) =>
            sum +
            Math.max(
              0,
              typeof cs.remainingQuantity === 'number'
                ? cs.remainingQuantity
                : (cs.receivedQuantity || 0) - (cs.soldQuantity || 0)
            ),
          0
        );

  if (consignmentReceivedQty === 0 && matchedConsStocks.length > 0) {
    consignmentReceivedQty = matchedConsStocks.reduce((s, cs) => s + (cs.receivedQuantity || 0), 0);
  }

  const hasConsignmentPresence =
    hasConsignmentEntries || matchedConsStocks.length > 0 || matchedConsBatches.length > 0;
  const hasShopOwnedPresence =
    hasShopEntries ||
    shopOwnedRemainingQty > 0 ||
    (activeBatches || []).length > 0 ||
    (!hasConsignmentPresence && Boolean(product));

  const itemOwnership: 'shop_owned' | 'consignment' | 'mixed' =
    hasConsignmentPresence && hasShopOwnedPresence
      ? 'mixed'
      : hasConsignmentPresence
      ? 'consignment'
      : 'shop_owned';

  // Shop-Owned vs Consignment Stock Valuation (Excl. VAT)
  const openShopBatches = (activeBatches || []).filter((b) => b.remainingQuantity > 0);
  const shopOwnedStockValue =
    openShopBatches.length > 0
      ? roundBHD(openShopBatches.reduce((sum, b) => sum + b.remainingQuantity * b.unitCost, 0))
      : roundBHD(shopOwnedRemainingQty * (product?.purchasePrice ?? product?.costPrice ?? 0));

  const openConsBatches = matchedConsBatches.filter((b) => b.remainingQuantity > 0);
  const consignmentStockValue =
    openConsBatches.length > 0
      ? roundBHD(
          openConsBatches.reduce((sum, b) => sum + b.remainingQuantity * b.unitCostExclVat, 0)
        )
      : roundBHD(
          matchedConsStocks.reduce((sum, cs) => {
            const rem = Math.max(
              0,
              typeof cs.remainingQuantity === 'number'
                ? cs.remainingQuantity
                : (cs.receivedQuantity || 0) - (cs.soldQuantity || 0)
            );
            return sum + rem * (cs.unitCostExclVat ?? cs.supplierCost ?? 0);
          }, 0)
        );

  const currentStock =
    itemOwnership === 'consignment'
      ? consignmentRemainingQty
      : itemOwnership === 'mixed'
      ? shopOwnedRemainingQty + consignmentRemainingQty
      : shopOwnedRemainingQty;

  const currentStockValue = roundBHD(shopOwnedStockValue + consignmentStockValue);

  const profitPerPiece =
    totalSalesQty > 0 ? roundBHD(totalProfit / totalSalesQty) : 0;

  const grossSalesQty = totalSalesQty + totalReturnsQty;
  const grossSalesAmount = roundBHD(totalSalesAmount + totalReturnsAmount);

  // Resolve current unit purchase cost (Excl. VAT) for Expected Profit (pre-sale / pre-FIFO)
  // Priority: product.purchasePrice (>0) -> product.costPrice (>0) -> active/latest shop batch -> latest consignment batch -> consignment item -> latest incoming entry
  let currentUnitCost: number | null = null;
  if (isValidNum(product?.purchasePrice) && product!.purchasePrice > 0) {
    currentUnitCost = roundBHD(product!.purchasePrice);
  } else if (isValidNum(product?.costPrice) && product!.costPrice > 0) {
    currentUnitCost = roundBHD(product!.costPrice);
  } else if (activeBatches && activeBatches.length > 0) {
    const sortedBatches = [...activeBatches]
      .filter((b) => isValidNum(b.unitCost) && b.unitCost > 0)
      .sort((a, b) => parseBahrainTimestampMs(b.receivedAt) - parseBahrainTimestampMs(a.receivedAt));
    if (sortedBatches.length > 0) {
      currentUnitCost = roundBHD(sortedBatches[0].unitCost);
    }
  }
  if (currentUnitCost === null && matchedConsBatches.length > 0) {
    const sortedCons = [...matchedConsBatches]
      .filter((b) => isValidNum(b.unitCostExclVat) && b.unitCostExclVat > 0)
      .sort((a, b) => parseBahrainTimestampMs(b.receivedDate || b.createdAt) - parseBahrainTimestampMs(a.receivedDate || a.createdAt));
    if (sortedCons.length > 0) {
      currentUnitCost = roundBHD(sortedCons[0].unitCostExclVat);
    }
  }
  if (currentUnitCost === null && matchedConsStocks.length > 0) {
    const csCost = matchedConsStocks[0].unitCostExclVat ?? matchedConsStocks[0].supplierCost;
    if (isValidNum(csCost) && csCost > 0) {
      currentUnitCost = roundBHD(csCost);
    }
  }
  if (currentUnitCost === null) {
    const incomingWithCost = entries.find(
      (e) =>
        (e.transactionType === 'purchase' ||
          e.transactionType === 'stock_adjustment_in' ||
          e.transactionType === 'return_in') &&
        isValidNum(e.costPrice) &&
        e.costPrice > 0
    );
    if (incomingWithCost && isValidNum(incomingWithCost.costPrice)) {
      currentUnitCost = roundBHD(incomingWithCost.costPrice);
    }
  }

  let currentSellingPrice: number | null =
    isValidNum(product?.sellingPrice) && product!.sellingPrice > 0
      ? roundBHD(product!.sellingPrice)
      : null;
  if (currentSellingPrice === null && matchedConsStocks.length > 0) {
    const csSell = matchedConsStocks[0].sellingPrice;
    if (isValidNum(csSell) && csSell > 0) {
      currentSellingPrice = roundBHD(csSell);
    }
  }
  if (currentSellingPrice === null && matchedConsBatches.length > 0) {
    const bSell = matchedConsBatches[matchedConsBatches.length - 1].sellingPrice;
    if (isValidNum(bSell) && bSell > 0) {
      currentSellingPrice = roundBHD(bSell);
    }
  }

  const expectedProfitPerPiece: number | null =
    currentUnitCost !== null && currentSellingPrice !== null
      ? roundBHD(currentSellingPrice - currentUnitCost)
      : null;

  const expectedProfitMargin: number | null =
    expectedProfitPerPiece !== null && currentSellingPrice !== null && currentSellingPrice > 0
      ? Number(((expectedProfitPerPiece / currentSellingPrice) * 100).toFixed(2))
      : null;

  return {
    totalSalesQty,
    grossSalesQty,
    totalSalesCount,
    totalSalesAmount: roundBHD(totalSalesAmount),
    grossSalesAmount,
    totalCogs: roundBHD(totalCogs),
    totalProfit: roundBHD(totalProfit),
    profitPerPiece,
    currentUnitCost,
    currentSellingPrice,
    expectedProfitPerPiece,
    expectedProfitMargin,
    totalPurchasesQty,
    totalPurchasesCount,
    totalPurchasesAmount: roundBHD(totalPurchasesAmount),
    totalPurchaseExclVat: roundBHD(totalPurchaseExclVat),
    totalPurchaseVat: roundBHD(totalPurchaseVat),
    totalPurchaseInclVat: roundBHD(totalPurchaseInclVat),
    salesVatTotal: roundBHD(salesVatTotal),
    totalAdjustmentsCount,
    totalAdjustmentsInQty,
    totalAdjustmentsOutQty,
    totalReturnsQty,
    totalReturnsAmount: roundBHD(totalReturnsAmount),
    currentStock,
    remainingQty: currentStock,
    shopOwnedRemainingQty,
    consignmentRemainingQty,
    consignmentReceivedQty,
    consignmentSoldQty,
    consignmentReturnedQty,
    itemOwnership,
    shopOwnedStockValue,
    consignmentStockValue,
    currentStockValue,
  };
}
