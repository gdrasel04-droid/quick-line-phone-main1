import {
  Godown,
  Product,
  PurchaseOrder,
  Sale,
  StockMovement,
  StockTransferRecord,
} from '../types';
import {
  MAIN_SHOWROOM_ID,
  MAIN_SHOWROOM_NAME,
  getLocationAvailableQty,
  getProductLocationStocks,
  getShopLocationOptions,
  isMainShowroomId,
  resolveLocationName,
  roundLocationQty,
} from './godownStockHelpers';

export interface GodownItemStockRow {
  productId: string;
  productName: string;
  sku: string;
  category: string;
  unit: string;
  locationId: string;
  locationName: string;
  currentQty: number;
  totalCatalogQty: number;
  unitCost: number;
  sellingPrice: number;
  stockCostValue: number;
  stockRetailValue: number;
  transfersInQty: number;
  transfersOutQty: number;
  salesOutQty: number;
  salesRevenue: number;
  purchasesInQty: number;
}

export type GodownTransactionKind =
  | 'transfer_in'
  | 'transfer_out'
  | 'sale_out'
  | 'purchase_in'
  | 'return_in'
  | 'adjustment_in'
  | 'adjustment_out';

export interface GodownTransactionRow {
  id: string;
  date: string;
  sortKey: string;
  referenceNumber: string;
  kind: GodownTransactionKind;
  kindLabel: string;
  locationId: string;
  locationName: string;
  counterpartyOrRoute: string;
  productId: string;
  productName: string;
  sku: string;
  qtyDelta: number; // + for in, - for out
  absQty: number;
  unit: string;
  unitCost: number;
  totalValue: number;
  performedBy: string;
  remarks: string;
}

export interface GodownLocationReport {
  locationId: string;
  locationName: string;
  isMainShowroom: boolean;
  status: 'active' | 'inactive';
  code?: string;
  address?: string;
  contactDetails?: string;
  skuCount: number;
  totalUnitsOnHand: number;
  totalCostValue: number;
  totalRetailValue: number;
  transfersInQty: number;
  transfersInCount: number;
  transfersInValue: number;
  transfersOutQty: number;
  transfersOutCount: number;
  transfersOutValue: number;
  salesOutQty: number;
  salesInvoiceCount: number;
  salesRevenue: number;
  purchasesInQty: number;
  purchasesOrderCount: number;
  purchasesCostValue: number;
  items: GodownItemStockRow[];
  transactions: GodownTransactionRow[];
}

export interface GodownReportsDataset {
  shopId: string;
  periodLabel: string;
  startDate: string;
  endDate: string;
  locations: GodownLocationReport[];
  allTransactions: GodownTransactionRow[];
  summary: {
    totalLocations: number;
    activeGodownsCount: number;
    totalUnitsOnHand: number;
    totalCostValue: number;
    totalRetailValue: number;
    totalTransfersCompleted: number;
    totalTransferUnits: number;
    totalSalesOutQty: number;
    totalSalesRevenue: number;
    totalPurchasesInQty: number;
  };
}

function roundBHD(val: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Number(n.toFixed(3));
}

function extractDateOnly(raw?: string): string {
  if (!raw) return '';
  return String(raw).trim().split('T')[0].split(' ')[0].slice(0, 10);
}

function inDateRange(rawDate: string | undefined, startDate: string, endDate: string): boolean {
  if (!startDate && !endDate) return true;
  const d = extractDateOnly(rawDate);
  if (!d) return false;
  if (startDate && d < startDate) return false;
  if (endDate && d > endDate) return false;
  return true;
}

export function computeGodownReports(params: {
  products: Product[];
  godowns: Godown[];
  stockTransfers: StockTransferRecord[];
  stockMovements: StockMovement[];
  sales: Sale[];
  purchases: PurchaseOrder[];
  shopId: string;
  startDate?: string;
  endDate?: string;
  periodLabel?: string;
}): GodownReportsDataset {
  const {
    products = [],
    godowns = [],
    stockTransfers = [],
    stockMovements = [],
    sales = [],
    purchases = [],
    shopId,
    startDate = '',
    endDate = '',
    periodLabel = 'All Time',
  } = params;

  const belongsToShop = (recShopId?: string) => !shopId || shopId === 'all' || !recShopId || recShopId === shopId;

  const shopProducts = products.filter(
    (p) => belongsToShop(p.shopId) && p.category !== 'services'
  );
  const shopGodowns = godowns.filter((g) => belongsToShop(g.shopId));
  const shopTransfers = stockTransfers.filter(
    (t) => belongsToShop(t.shopId) && t.status !== 'cancelled' && inDateRange(t.date || t.createdAt, startDate, endDate)
  );
  const shopSales = sales.filter(
    (s) => belongsToShop(s.shopId) && s.status !== 'refunded' && inDateRange(s.date || s.createdAt, startDate, endDate)
  );
  const shopPurchases = purchases.filter(
    (p) => belongsToShop(p.shopId) && inDateRange(p.date || p.createdAt, startDate, endDate)
  );
  const shopMovements = stockMovements.filter(
    (m) => belongsToShop(m.shopId) && inDateRange(m.createdAt, startDate, endDate)
  );

  // Build canonical location registry: Main Showroom + Shop Godowns + any historical location IDs
  const baseOptions = getShopLocationOptions(shopGodowns, { activeOnly: false, shopId });
  const locMap = new Map<string, GodownLocationReport>();

  const ensureLocation = (locIdRaw?: string, fallbackName?: string): GodownLocationReport => {
    const locId = isMainShowroomId(locIdRaw) ? MAIN_SHOWROOM_ID : String(locIdRaw);
    const existing = locMap.get(locId);
    if (existing) return existing;

    const gObj = shopGodowns.find((g) => g.id === locId);
    const optObj = baseOptions.find((o) => o.id === locId);
    const report: GodownLocationReport = {
      locationId: locId,
      locationName:
        locId === MAIN_SHOWROOM_ID
          ? MAIN_SHOWROOM_NAME
          : gObj?.name || optObj?.name || resolveLocationName(locId, shopGodowns, fallbackName),
      isMainShowroom: locId === MAIN_SHOWROOM_ID,
      status: locId === MAIN_SHOWROOM_ID ? 'active' : gObj?.status === 'inactive' ? 'inactive' : 'active',
      code: gObj?.code,
      address: gObj?.address,
      contactDetails: gObj?.contactDetails,
      skuCount: 0,
      totalUnitsOnHand: 0,
      totalCostValue: 0,
      totalRetailValue: 0,
      transfersInQty: 0,
      transfersInCount: 0,
      transfersInValue: 0,
      transfersOutQty: 0,
      transfersOutCount: 0,
      transfersOutValue: 0,
      salesOutQty: 0,
      salesInvoiceCount: 0,
      salesRevenue: 0,
      purchasesInQty: 0,
      purchasesOrderCount: 0,
      purchasesCostValue: 0,
      items: [],
      transactions: [],
    };
    locMap.set(locId, report);
    return report;
  };

  baseOptions.forEach((opt) => ensureLocation(opt.id, opt.name));
  shopProducts.forEach((prod) => {
    const stockByLoc = getProductLocationStocks(prod);
    Object.entries(stockByLoc).forEach(([locId, qty]) => {
      if (qty > 0) ensureLocation(locId);
    });
  });

  // Track per-(locationId, productId) activity metrics
  interface ItemActivity {
    transfersInQty: number;
    transfersOutQty: number;
    salesOutQty: number;
    salesRevenue: number;
    purchasesInQty: number;
  }
  const activityByLocProd = new Map<string, ItemActivity>();
  const getAct = (locId: string, prodId: string): ItemActivity => {
    const k = `${locId}::${prodId}`;
    let cur = activityByLocProd.get(k);
    if (!cur) {
      cur = {
        transfersInQty: 0,
        transfersOutQty: 0,
        salesOutQty: 0,
        salesRevenue: 0,
        purchasesInQty: 0,
      };
      activityByLocProd.set(k, cur);
    }
    return cur;
  };

  const allTransactions: GodownTransactionRow[] = [];

  // 1. Transfers (Out from source, In to destination)
  shopTransfers.forEach((trf) => {
    const fromLoc = ensureLocation(trf.fromLocationId, trf.fromLocationName);
    const toLoc = ensureLocation(trf.toLocationId, trf.toLocationName);
    const qty = roundLocationQty(trf.quantity);
    const prod = shopProducts.find((p) => p.id === trf.productId);
    const unitCost = trf.unitCost ?? prod?.costPrice ?? prod?.purchasePrice ?? 0;
    const val = roundBHD(trf.totalValue ?? unitCost * qty);
    const txDate = trf.createdAt || trf.date || '';

    fromLoc.transfersOutQty = roundLocationQty(fromLoc.transfersOutQty + qty);
    fromLoc.transfersOutCount += 1;
    fromLoc.transfersOutValue = roundBHD(fromLoc.transfersOutValue + val);

    toLoc.transfersInQty = roundLocationQty(toLoc.transfersInQty + qty);
    toLoc.transfersInCount += 1;
    toLoc.transfersInValue = roundBHD(toLoc.transfersInValue + val);

    const fromAct = getAct(fromLoc.locationId, trf.productId);
    fromAct.transfersOutQty = roundLocationQty(fromAct.transfersOutQty + qty);

    const toAct = getAct(toLoc.locationId, trf.productId);
    toAct.transfersInQty = roundLocationQty(toAct.transfersInQty + qty);

    const outRow: GodownTransactionRow = {
      id: `${trf.id}_out`,
      date: txDate,
      sortKey: txDate,
      referenceNumber: trf.transferNumber,
      kind: 'transfer_out',
      kindLabel: 'Transfer Out',
      locationId: fromLoc.locationId,
      locationName: fromLoc.locationName,
      counterpartyOrRoute: `${fromLoc.locationName} → ${toLoc.locationName}`,
      productId: trf.productId,
      productName: trf.productName,
      sku: trf.sku || prod?.sku || prod?.code || '-',
      qtyDelta: -qty,
      absQty: qty,
      unit: trf.unit || prod?.unit || 'pcs',
      unitCost,
      totalValue: val,
      performedBy: trf.performedByName || 'Admin',
      remarks: trf.remarks || `Transferred to ${toLoc.locationName}`,
    };

    const inRow: GodownTransactionRow = {
      id: `${trf.id}_in`,
      date: txDate,
      sortKey: txDate,
      referenceNumber: trf.transferNumber,
      kind: 'transfer_in',
      kindLabel: 'Transfer In',
      locationId: toLoc.locationId,
      locationName: toLoc.locationName,
      counterpartyOrRoute: `${fromLoc.locationName} → ${toLoc.locationName}`,
      productId: trf.productId,
      productName: trf.productName,
      sku: trf.sku || prod?.sku || prod?.code || '-',
      qtyDelta: qty,
      absQty: qty,
      unit: trf.unit || prod?.unit || 'pcs',
      unitCost,
      totalValue: val,
      performedBy: trf.performedByName || 'Admin',
      remarks: trf.remarks || `Received from ${fromLoc.locationName}`,
    };

    fromLoc.transactions.push(outRow);
    toLoc.transactions.push(inRow);
    allTransactions.push(outRow, inRow);
  });

  // 2. Sales from each Godown / Main Showroom
  const salesSeenByLoc = new Map<string, Set<string>>();
  shopSales.forEach((sale) => {
    const txDate = sale.date || sale.createdAt || '';
    (sale.items || []).forEach((item, idx) => {
      if (item.stockType === 'consignment' || item.consignmentStockId) return;
      if (item.category === 'services') return;
      const loc = ensureLocation(item.sourceLocationId, item.sourceLocationName);
      const qty = roundLocationQty(item.quantity);
      const rev = roundBHD(Number(item.totalInclVat ?? item.total ?? (item.unitPrice || 0) * qty));
      const unitCost = Number(item.unitCost || 0);

      loc.salesOutQty = roundLocationQty(loc.salesOutQty + qty);
      loc.salesRevenue = roundBHD(loc.salesRevenue + rev);
      if (!salesSeenByLoc.has(loc.locationId)) {
        salesSeenByLoc.set(loc.locationId, new Set());
      }
      salesSeenByLoc.get(loc.locationId)!.add(sale.id);

      const act = getAct(loc.locationId, item.productId || item.productName);
      act.salesOutQty = roundLocationQty(act.salesOutQty + qty);
      act.salesRevenue = roundBHD(act.salesRevenue + rev);

      const prod = shopProducts.find((p) => p.id === item.productId);
      const txRow: GodownTransactionRow = {
        id: `sale_${sale.id}_${idx}`,
        date: txDate,
        sortKey: txDate,
        referenceNumber: sale.invoiceNumber,
        kind: 'sale_out',
        kindLabel: 'Sale Out',
        locationId: loc.locationId,
        locationName: loc.locationName,
        counterpartyOrRoute: `Customer: ${sale.customerName || 'Walk-in'}`,
        productId: item.productId,
        productName: item.productName,
        sku: item.sku || prod?.sku || prod?.code || '-',
        qtyDelta: -qty,
        absQty: qty,
        unit: prod?.unit || 'pcs',
        unitCost,
        totalValue: rev,
        performedBy: sale.cashierName || sale.salesmanName || 'Staff',
        remarks: `Sold from ${loc.locationName}`,
      };
      loc.transactions.push(txRow);
      allTransactions.push(txRow);
    });
  });
  salesSeenByLoc.forEach((idSet, locId) => {
    const loc = locMap.get(locId);
    if (loc) loc.salesInvoiceCount = idSet.size;
  });

  // 3. Purchases received into each Godown / Main Showroom
  const purchasesSeenByLoc = new Map<string, Set<string>>();
  shopPurchases.forEach((po) => {
    const txDate = po.date || po.createdAt || '';
    const loc = ensureLocation(po.targetLocationId, po.targetLocationName);
    if (!purchasesSeenByLoc.has(loc.locationId)) {
      purchasesSeenByLoc.set(loc.locationId, new Set());
    }
    purchasesSeenByLoc.get(loc.locationId)!.add(po.id);

    (po.items || []).forEach((item, idx) => {
      if ((item as any).isConsignment) return;
      const qty = roundLocationQty(item.quantity || 0);
      const itemUnitCost = Number(item.costPrice ?? item.purchasePrice ?? item.unitPrice ?? 0);
      const costTotal = roundBHD(Number(item.total || itemUnitCost * qty));
      const itemTitle = item.productName || item.name || 'Item';

      loc.purchasesInQty = roundLocationQty(loc.purchasesInQty + qty);
      loc.purchasesCostValue = roundBHD(loc.purchasesCostValue + costTotal);

      const act = getAct(loc.locationId, item.productId || itemTitle);
      act.purchasesInQty = roundLocationQty(act.purchasesInQty + qty);

      const prod = shopProducts.find((p) => p.id === item.productId);
      const txRow: GodownTransactionRow = {
        id: `po_${po.id}_${idx}`,
        date: txDate,
        sortKey: txDate,
        referenceNumber: po.purchaseNumber || po.supplierInvoiceNo || po.id,
        kind: 'purchase_in',
        kindLabel: 'Purchase In',
        locationId: loc.locationId,
        locationName: loc.locationName,
        counterpartyOrRoute: `Supplier: ${po.supplierName || po.supplier || 'Supplier'}`,
        productId: item.productId,
        productName: itemTitle,
        sku: prod?.sku || prod?.code || '-',
        qtyDelta: qty,
        absQty: qty,
        unit: prod?.unit || 'pcs',
        unitCost: itemUnitCost,
        totalValue: costTotal,
        performedBy: 'Admin',
        remarks: `Received into ${loc.locationName}`,
      };
      loc.transactions.push(txRow);
      allTransactions.push(txRow);
    });
  });
  purchasesSeenByLoc.forEach((idSet, locId) => {
    const loc = locMap.get(locId);
    if (loc) loc.purchasesOrderCount = idSet.size;
  });

  // 4. Other Stock Movements (Adjustments, Returns, Manual edits — skip transfer & sale_out & purchase_in already sourced cleanly)
  shopMovements.forEach((mv) => {
    if (mv.movementType === 'transfer' || (mv.referenceType as string) === 'godown_transfer') return;
    if (mv.movementType === 'sale_out' || mv.referenceType === 'sale') return;
    if (mv.movementType === 'purchase_in' || mv.referenceType === 'purchase' || mv.referenceType === 'purchase_order') {
      return;
    }

    const loc = ensureLocation(mv.locationId, mv.locationName);
    const delta = Number(mv.quantity || 0);
    const absQty = roundLocationQty(Math.abs(delta));
    if (absQty <= 0) return;

    const isReturn = mv.movementType === 'return_in' || mv.referenceType === 'refund';
    const kind: GodownTransactionKind = isReturn
      ? 'return_in'
      : delta >= 0
      ? 'adjustment_in'
      : 'adjustment_out';
    const kindLabel = isReturn
      ? 'Return Restock'
      : delta >= 0
      ? 'Stock Increase'
      : 'Stock Reduction';

    const txRow: GodownTransactionRow = {
      id: `mv_${mv.id}`,
      date: mv.createdAt || '',
      sortKey: mv.createdAt || '',
      referenceNumber: mv.referenceNumber || mv.movementType,
      kind,
      kindLabel,
      locationId: loc.locationId,
      locationName: loc.locationName,
      counterpartyOrRoute: mv.notes || kindLabel,
      productId: mv.productId,
      productName: mv.productName,
      sku: mv.sku || '-',
      qtyDelta: delta >= 0 ? absQty : -absQty,
      absQty,
      unit: 'pcs',
      unitCost: Number(mv.unitCost || 0),
      totalValue: roundBHD(mv.totalValue ?? Number(mv.unitCost || 0) * absQty),
      performedBy: mv.performedByName || mv.performedBy || 'Staff',
      remarks: mv.notes || '',
    };
    loc.transactions.push(txRow);
    allTransactions.push(txRow);
  });

  // 5. Build Item-wise stock & valuation rows for every location
  locMap.forEach((loc) => {
    const rows: GodownItemStockRow[] = [];
    shopProducts.forEach((prod) => {
      const currentQty = getLocationAvailableQty(prod, loc.locationId);
      const act = activityByLocProd.get(`${loc.locationId}::${prod.id}`);
      const hasActivity =
        act &&
        (act.transfersInQty > 0 ||
          act.transfersOutQty > 0 ||
          act.salesOutQty > 0 ||
          act.purchasesInQty > 0);
      if (currentQty <= 0 && !hasActivity) return;

      const unitCost = Number(prod.costPrice ?? prod.purchasePrice ?? 0);
      const sellingPrice = Number(prod.sellingPrice ?? 0);
      const stockCostValue = roundBHD(currentQty * unitCost);
      const stockRetailValue = roundBHD(currentQty * sellingPrice);

      if (currentQty > 0) {
        loc.skuCount += 1;
        loc.totalUnitsOnHand = roundLocationQty(loc.totalUnitsOnHand + currentQty);
        loc.totalCostValue = roundBHD(loc.totalCostValue + stockCostValue);
        loc.totalRetailValue = roundBHD(loc.totalRetailValue + stockRetailValue);
      }

      rows.push({
        productId: prod.id,
        productName: prod.brand && !prod.name.toLowerCase().startsWith(prod.brand.toLowerCase())
          ? `${prod.brand} ${prod.name}`
          : prod.name,
        sku: prod.sku || prod.code || prod.barcode || '-',
        category: prod.category || 'general',
        unit: prod.unit || 'pcs',
        locationId: loc.locationId,
        locationName: loc.locationName,
        currentQty,
        totalCatalogQty: roundLocationQty(prod.stock ?? prod.quantity ?? 0),
        unitCost,
        sellingPrice,
        stockCostValue,
        stockRetailValue,
        transfersInQty: act?.transfersInQty || 0,
        transfersOutQty: act?.transfersOutQty || 0,
        salesOutQty: act?.salesOutQty || 0,
        salesRevenue: act?.salesRevenue || 0,
        purchasesInQty: act?.purchasesInQty || 0,
      });
    });

    loc.items = rows.sort((a, b) => b.stockCostValue - a.stockCostValue || b.currentQty - a.currentQty);
    loc.transactions.sort((a, b) => b.sortKey.localeCompare(a.sortKey));
  });

  allTransactions.sort((a, b) => b.sortKey.localeCompare(a.sortKey));

  const locations = Array.from(locMap.values()).sort((a, b) => {
    if (a.isMainShowroom) return -1;
    if (b.isMainShowroom) return 1;
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
    return a.locationName.localeCompare(b.locationName);
  });

  const summary = {
    totalLocations: locations.length,
    activeGodownsCount: locations.filter((l) => !l.isMainShowroom && l.status === 'active').length,
    totalUnitsOnHand: roundLocationQty(locations.reduce((s, l) => s + l.totalUnitsOnHand, 0)),
    totalCostValue: roundBHD(locations.reduce((s, l) => s + l.totalCostValue, 0)),
    totalRetailValue: roundBHD(locations.reduce((s, l) => s + l.totalRetailValue, 0)),
    totalTransfersCompleted: shopTransfers.length,
    totalTransferUnits: roundLocationQty(shopTransfers.reduce((s, t) => s + (Number(t.quantity) || 0), 0)),
    totalSalesOutQty: roundLocationQty(locations.reduce((s, l) => s + l.salesOutQty, 0)),
    totalSalesRevenue: roundBHD(locations.reduce((s, l) => s + l.salesRevenue, 0)),
    totalPurchasesInQty: roundLocationQty(locations.reduce((s, l) => s + l.purchasesInQty, 0)),
  };

  return {
    shopId,
    periodLabel,
    startDate,
    endDate,
    locations,
    allTransactions,
    summary,
  };
}
