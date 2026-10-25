import { Product, PurchaseOrder, Sale, StockMovement } from '../../../types';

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
  stockChange: number; // positive (+) for additions, negative (-) for deductions
  stockBefore?: number;
  stockAfter?: number;
  productId: string;
  productName: string;
  sku?: string;
  operator?: string;
  notes?: string;
  imeis?: string[];
  shopId?: string;
  sourceRecordId?: string;
  sourceType?: 'purchase' | 'sale' | 'stock_movement' | 'repair';
}

/**
 * Builds a unified, traceable transaction history for a given product or across all products,
 * combining purchases, POS sales, stock adjustments, returns, transfers, and repair usages.
 *
 * Guaranteed to:
 * 1. Only use existing records from current shop.
 * 2. Deduplicate between stock_movements and source sales/purchases.
 * 3. Preserve accurate parties (supplier, customer, staff), prices (cost & sale), and stock changes.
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
    if (!product) return true; // If no product specified, match all
    if (pId && pId === product.id) return true;
    if (pSku && product.sku && pSku.toLowerCase() === product.sku.toLowerCase()) return true;
    if (pName && product.name && pName.toLowerCase().trim() === product.name.toLowerCase().trim()) return true;
    return false;
  };

  const entries: ItemTransactionHistoryEntry[] = [];
  // Set to track linked references already captured to avoid double counting with raw stock movements
  const processedMovementKeys = new Set<string>();

  // 1. Process PURCHASES (Supplier POs)
  for (const po of purchases) {
    if (!isAccessibleShop(po.shopId)) continue;

    for (const item of po.items || []) {
      if (!matchesProduct(item.productId, item.sku, item.productName || (item as any).name)) {
        continue;
      }

      const refNum = po.purchaseNumber || po.supplierInvoiceNo || 'PO';
      const key = `purchase_${refNum}_${item.productId || item.name}`;

      // Check if there is an existing stock_movement for this PO item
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
      // Preserve the historical purchase cost: never overwrite with current/latest product cost
      const cost =
        typeof item.costPrice === 'number' && item.costPrice >= 0
          ? item.costPrice
          : typeof item.purchasePrice === 'number' && item.purchasePrice >= 0
          ? item.purchasePrice
          : typeof matchingMovement?.unitCost === 'number' && matchingMovement.unitCost >= 0
          ? matchingMovement.unitCost
          : (matchedProd?.purchasePrice ?? matchedProd?.costPrice);

      // Preserve the historical sale price for this purchase batch
      const sell =
        typeof item.sellingPrice === 'number' && item.sellingPrice > 0
          ? item.sellingPrice
          : typeof (item as any).salePrice === 'number' && (item as any).salePrice > 0
          ? (item as any).salePrice
          : typeof matchingMovement?.unitPrice === 'number' && matchingMovement.unitPrice > 0
          ? matchingMovement.unitPrice
          : (typeof item.unitPrice === 'number' && item.unitPrice > 0 && item.unitPrice !== cost)
          ? item.unitPrice
          : (matchedProd?.sellingPrice);

      entries.push({
        id: `po_item_${po.id}_${item.id || item.productId || Math.random()}`,
        dateTime: po.date || po.createdAt || matchingMovement?.createdAt || '',
        transactionType: 'purchase',
        transactionTypeLabel: 'Purchase In (PO)',
        referenceNumber: refNum,
        party: po.supplierName || po.supplier || (matchedProd?.supplier || matchedProd?.supplierName) || 'Wholesale Supplier',
        partyType: 'supplier',
        quantity: qty,
        costPrice: typeof cost === 'number' && cost > 0 ? cost : undefined,
        salePrice: typeof sell === 'number' && sell > 0 ? sell : undefined,
        stockChange: qty, // Positive inflow
        stockBefore: matchingMovement?.previousStock,
        stockAfter: matchingMovement?.newStock,
        productId: item.productId || product?.id || '',
        productName: item.productName || (item as any).name || product?.name || 'Item',
        sku: item.sku || product?.sku,
        operator: matchingMovement?.performedByName || 'Purchasing Staff',
        notes: po.notes || (po.supplierInvoiceNo ? `Supplier Inv: ${po.supplierInvoiceNo}` : undefined),
        imeis: item.imeis || matchingMovement?.imeis,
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

      // Check matching stock movement for sale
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
      const cost = item.unitCost ?? (item as any).costPrice ?? item.purchasePrice ?? (product?.purchasePrice ?? product?.costPrice);
      const sell = item.unitPrice ?? item.sellingPrice ?? (product?.sellingPrice);

      // Add Sale Out entry
      entries.push({
        id: `sale_item_${sale.id}_${item.productId || Math.random()}`,
        dateTime: sale.date || sale.createdAt || matchingSaleMov?.createdAt || '',
        transactionType: 'pos_sale',
        transactionTypeLabel: 'Sale Out (POS)',
        referenceNumber: invoiceNum,
        party: sale.customerName || 'Walk-in Customer',
        partyType: 'customer',
        quantity: qty,
        costPrice: typeof cost === 'number' && cost > 0 ? cost : undefined,
        salePrice: typeof sell === 'number' && sell > 0 ? sell : undefined,
        stockChange: -qty, // Negative outflow
        stockBefore: matchingSaleMov?.previousStock,
        stockAfter: matchingSaleMov?.newStock,
        productId: item.productId || product?.id || '',
        productName: item.productName || product?.name || 'Item',
        sku: item.sku || product?.sku,
        operator: sale.cashierName || sale.salesmanName || matchingSaleMov?.performedByName || 'POS Cashier',
        notes: sale.notes || `Sold via POS (${sale.paymentMethod?.replace('_', ' ') || 'Cash'})`,
        imeis: item.imeiNumbers || (item.imei ? [item.imei] : undefined),
        shopId: sale.shopId,
        sourceRecordId: sale.id,
        sourceType: 'sale',
      });

      // If refunded, add Customer Return entry
      if (isRefunded) {
        const matchingReturnMov = movements.find(
          (m) =>
            isAccessibleShop(m.shopId) &&
            (m.referenceNumber === invoiceNum || m.referenceId === sale.id) &&
            (m.movementType === 'return_in' || m.movementType === 'sale_refund') &&
            matchesProduct(m.productId, m.sku, m.productName)
        );

        if (matchingReturnMov) {
          processedMovementKeys.add(matchingReturnMov.id);
        }

        entries.push({
          id: `refund_item_${sale.id}_${item.productId || Math.random()}`,
          dateTime: sale.updatedAt || matchingReturnMov?.createdAt || sale.date || sale.createdAt || '',
          transactionType: 'return_in',
          transactionTypeLabel: 'Customer Return',
          referenceNumber: `${invoiceNum}-RET`,
          party: sale.customerName || 'Customer',
          partyType: 'customer',
          quantity: qty,
          costPrice: typeof cost === 'number' && cost > 0 ? cost : undefined,
          salePrice: typeof sell === 'number' && sell > 0 ? sell : undefined,
          stockChange: qty, // Positive return
          stockBefore: matchingReturnMov?.previousStock,
          stockAfter: matchingReturnMov?.newStock,
          productId: item.productId || product?.id || '',
          productName: item.productName || product?.name || 'Item',
          sku: item.sku || product?.sku,
          operator: matchingReturnMov?.performedByName || 'POS Supervisor',
          notes: `Invoice refunded / Restocked into inventory`,
          imeis: item.imeiNumbers || (item.imei ? [item.imei] : undefined),
          shopId: sale.shopId,
          sourceRecordId: sale.id,
          sourceType: 'sale',
        });
      }
    }
  }

  // 3. Process remaining STOCK MOVEMENTS (Audits, Adjustments, Transfers, Repairs, etc.)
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
        txType = 'stock_adjustment_in';
        txLabel = 'Audit Adjustment In (+)';
        break;
      case 'adjustment_out':
      case 'damaged_out':
        txType = 'stock_adjustment_out';
        txLabel = m.movementType === 'damaged_out' ? 'Damaged / Write-Off (-)' : 'Audit Adjustment Out (-)';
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
    const cost =
      typeof m.unitCost === 'number' && m.unitCost >= 0
        ? m.unitCost
        : (matchedProd?.purchasePrice ?? matchedProd?.costPrice ?? 0);
    const sell =
      typeof m.unitPrice === 'number' && m.unitPrice >= 0
        ? m.unitPrice
        : (matchedProd?.sellingPrice ?? 0);

    entries.push({
      id: m.id,
      dateTime: m.createdAt,
      transactionType: txType,
      transactionTypeLabel: txLabel,
      referenceNumber: m.referenceNumber || (m.referenceId ? String(m.referenceId) : 'N/A'),
      party,
      partyType,
      quantity: qty,
      costPrice: typeof cost === 'number' ? cost : undefined,
      salePrice: typeof sell === 'number' ? sell : undefined,
      stockChange: m.quantity,
      stockBefore: m.previousStock,
      stockAfter: m.newStock,
      productId: m.productId || product?.id || '',
      productName: m.productName || product?.name || 'Item',
      sku: m.sku || product?.sku,
      operator: m.performedByName || m.performedBy || 'System Staff',
      notes: m.notes,
      imeis: m.imeis || m.imeiNumbers,
      shopId: m.shopId,
      sourceRecordId: m.id,
      sourceType: 'stock_movement',
    });
  }

  // Sort descending by date/time (newest transactions first)
  return entries.sort((a, b) => {
    const timeA = new Date(a.dateTime).getTime() || 0;
    const timeB = new Date(b.dateTime).getTime() || 0;
    return timeB - timeA;
  });
}
