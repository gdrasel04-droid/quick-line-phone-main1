import {
  Product,
  PurchaseOrder,
  Sale,
  StockBatch,
  StockBatchAllocation,
  StockMovement,
} from '../../../types';
import { formatBahrainDateTime, parseBahrainTimestampMs } from '../../../utils/dateUtils';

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
  sourceType?: 'purchase' | 'sale' | 'stock_movement' | 'repair';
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
  totalAdjustmentsCount: number;
  totalAdjustmentsInQty: number;
  totalAdjustmentsOutQty: number;
  totalReturnsQty: number;
  totalReturnsAmount: number;
  currentStock: number;
  remainingQty: number;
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
  currentShopId,
  isSuperAdmin = false,
}: {
  product?: Product;
  products?: Product[];
  movements?: StockMovement[];
  sales?: Sale[];
  purchases?: PurchaseOrder[];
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

      const qty = item.quantity || 1;
      // Preserve historical sale cost strictly from the sale item or movement — never guess from current product cost
      const rawUnitCost = isValidNum(item.unitCost) && item.unitCost >= 0
        ? item.unitCost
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
        : isValidNum(matchingSaleMov?.unitPrice) && matchingSaleMov!.unitPrice >= 0
        ? matchingSaleMov!.unitPrice
        : undefined;

      const lineTotalCost =
        isValidNum(item.totalCost) && item.totalCost >= 0
          ? Number(item.totalCost.toFixed(3))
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

      entries.push({
        id: `sale_item_${sale.id}_${item.productId || Math.random()}`,
        dateTime: formatBahrainDateTime(sale.date || sale.createdAt || matchingSaleMov?.createdAt || ''),
        transactionType: 'pos_sale',
        transactionTypeLabel: 'Sale Out (POS)',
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
        notes: sale.notes || `Sold via POS (${sale.paymentMethod?.replace('_', ' ') || 'Cash'})`,
        imeis: item.imeiNumbers || (item.imei ? [item.imei] : undefined),
        batchAllocations: item.batchAllocations || matchingSaleMov?.batchAllocations,
        shopId: sale.shopId,
        sourceRecordId: sale.id,
        sourceType: 'sale',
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

        entries.push({
          id: `refund_item_${sale.id}_${item.productId || Math.random()}`,
          dateTime: formatBahrainDateTime(
            matchingReturnMov?.createdAt || sale.updatedAt || sale.date || sale.createdAt || ''
          ),
          transactionType: 'return_in',
          transactionTypeLabel: 'Customer Return',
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
          notes: `Invoice refunded / Restocked into inventory`,
          imeis: item.imeiNumbers || (item.imei ? [item.imei] : undefined),
          batchAllocations: matchingReturnMov?.batchAllocations || item.batchAllocations,
          shopId: sale.shopId,
          sourceRecordId: sale.id,
          sourceType: 'sale',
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

  // Sort descending by date/time (newest transactions first) using Bahrain timezone comparison
  return entries.sort((a, b) => {
    const timeA = parseBahrainTimestampMs(a.dateTime);
    const timeB = parseBahrainTimestampMs(b.dateTime);
    return timeB - timeA;
  });
}

/**
 * Computes item-level ledger summary metrics including realized COGS, profit,
 * purchased/sold/adjusted totals, and exact active-batch inventory valuation.
 */
export function computeItemHistorySummary({
  product,
  entries,
  activeBatches,
}: {
  product?: Product | null;
  entries: ItemTransactionHistoryEntry[];
  activeBatches?: StockBatch[];
}): ItemHistorySummary {
  let totalSalesQty = 0;
  let totalSalesCount = 0;
  let totalSalesAmount = 0;
  let totalCogs = 0;
  let totalProfit = 0;
  let totalPurchasesQty = 0;
  let totalPurchasesCount = 0;
  let totalPurchasesAmount = 0;
  let totalAdjustmentsCount = 0;
  let totalAdjustmentsInQty = 0;
  let totalAdjustmentsOutQty = 0;
  let totalReturnsQty = 0;
  let totalReturnsAmount = 0;

  entries.forEach((e) => {
    const qty = Math.abs(e.quantity || 0);

    if (e.transactionType === 'pos_sale') {
      if (!e.isRefunded) {
        totalSalesQty += qty;
        totalSalesCount += 1;
        const rev = e.totalRevenue ?? (e.salePrice !== undefined ? qty * e.salePrice : 0);
        totalSalesAmount += rev;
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
      const pAmt = e.totalCost ?? (e.costPrice !== undefined ? qty * e.costPrice : 0);
      totalPurchasesAmount += pAmt;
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
      const retAmt = e.totalRevenue ?? (e.salePrice !== undefined ? qty * e.salePrice : 0);
      totalReturnsAmount += retAmt;
    }
  });

  const currentStock = product?.stock ?? 0;
  const openBatches = (activeBatches || []).filter((b) => b.remainingQuantity > 0);
  const currentStockValue =
    openBatches.length > 0
      ? Number(
          openBatches
            .reduce((sum, b) => sum + b.remainingQuantity * b.unitCost, 0)
            .toFixed(3)
        )
      : Number((currentStock * (product?.purchasePrice ?? product?.costPrice ?? 0)).toFixed(3));

  const profitPerPiece =
    totalSalesQty > 0 ? Number((totalProfit / totalSalesQty).toFixed(3)) : 0;

  const grossSalesQty = totalSalesQty + totalReturnsQty;
  const grossSalesAmount = Number((totalSalesAmount + totalReturnsAmount).toFixed(3));

  // Resolve current unit purchase cost for Expected Profit (pre-sale / pre-FIFO)
  // Priority: product.purchasePrice (> 0) -> product.costPrice (> 0) -> latest batch cost (> 0) -> latest incoming entry cost (> 0)
  let currentUnitCost: number | null = null;
  if (isValidNum(product?.purchasePrice) && product!.purchasePrice > 0) {
    currentUnitCost = Number(product!.purchasePrice.toFixed(3));
  } else if (isValidNum(product?.costPrice) && product!.costPrice > 0) {
    currentUnitCost = Number(product!.costPrice.toFixed(3));
  } else if (activeBatches && activeBatches.length > 0) {
    const sortedBatches = [...activeBatches]
      .filter((b) => isValidNum(b.unitCost) && b.unitCost > 0)
      .sort((a, b) => parseBahrainTimestampMs(b.receivedAt) - parseBahrainTimestampMs(a.receivedAt));
    if (sortedBatches.length > 0) {
      currentUnitCost = Number(sortedBatches[0].unitCost.toFixed(3));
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
      currentUnitCost = Number(incomingWithCost.costPrice.toFixed(3));
    }
  }

  const currentSellingPrice: number | null =
    isValidNum(product?.sellingPrice) && product!.sellingPrice > 0
      ? Number(product!.sellingPrice.toFixed(3))
      : null;

  const expectedProfitPerPiece: number | null =
    currentUnitCost !== null && currentSellingPrice !== null
      ? Number((currentSellingPrice - currentUnitCost).toFixed(3))
      : null;

  const expectedProfitMargin: number | null =
    expectedProfitPerPiece !== null && currentSellingPrice !== null && currentSellingPrice > 0
      ? Number(((expectedProfitPerPiece / currentSellingPrice) * 100).toFixed(2))
      : null;

  return {
    totalSalesQty,
    grossSalesQty,
    totalSalesCount,
    totalSalesAmount: Number(totalSalesAmount.toFixed(3)),
    grossSalesAmount,
    totalCogs: Number(totalCogs.toFixed(3)),
    totalProfit: Number(totalProfit.toFixed(3)),
    profitPerPiece,
    currentUnitCost,
    currentSellingPrice,
    expectedProfitPerPiece,
    expectedProfitMargin,
    totalPurchasesQty,
    totalPurchasesCount,
    totalPurchasesAmount: Number(totalPurchasesAmount.toFixed(3)),
    totalAdjustmentsCount,
    totalAdjustmentsInQty,
    totalAdjustmentsOutQty,
    totalReturnsQty,
    totalReturnsAmount: Number(totalReturnsAmount.toFixed(3)),
    currentStock,
    remainingQty: currentStock,
    currentStockValue,
  };
}
