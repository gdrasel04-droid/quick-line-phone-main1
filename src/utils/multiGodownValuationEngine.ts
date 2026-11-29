import {
  ConsignmentBatch,
  ConsignmentSaleLink,
  Product,
  PurchaseOrder,
  Sale,
  ShopBranch,
  StockMovement,
  StoreSettings,
} from '../types';
import { roundBHD } from './consignmentVat';
import { formatBHD } from '../services/storage';
import { downloadReportPdf, exportReportToExcel } from './universalReportExporter';

export type MovementVelocityStatus = 'fast_moving' | 'slow_moving' | 'dead_stock';

export interface MultiGodownItemRow {
  productId: string;
  productName: string;
  sku: string;
  barcode: string;
  brand: string;
  category: string;
  shopId: string;
  branchName: string;
  godownKey: string;
  godownName: string;
  unit: string;
  currentStock: number;
  unitCost: number;
  stockValue: number;
  sellingPrice: number;
  retailValue: number;
  potentialProfit: number;
  lastPurchaseDate: string | null;
  lastSaleDate: string | null;
  lastMovementDate: string | null;
  daysSinceLastSale: number | null;
  daysSinceLastPurchase: number | null;
  daysInCatalog: number;
  purchasesInQty: number;
  salesOutQty: number;
  returnsNetQty: number;
  adjustmentsNetQty: number;
  transfersCount: number;
  outwardTxCount: number;
  movementCountInPeriod: number;
  totalMovedUnits: number;
  turnoverRatioPct: number;
  status: MovementVelocityStatus;
  statusLabel: 'Fast Moving' | 'Slow Moving' | 'Dead Stock';
  statusReason: string;
}

export interface GodownSummaryRow {
  godownKey: string;
  godownName: string;
  branchName: string;
  totalSkus: number;
  totalStockUnits: number;
  totalStockValue: number;
  totalRetailValue: number;
  fastCount: number;
  fastUnits: number;
  fastValue: number;
  slowCount: number;
  slowUnits: number;
  slowValue: number;
  deadCount: number;
  deadUnits: number;
  deadValue: number;
}

export interface MultiGodownValuationReportResult {
  periodLabel: string;
  startDate: string;
  endDate: string;
  referenceDate: string;
  deadStockThresholdDays: number;
  godowns: Array<{ key: string; name: string; branchName: string }>;
  godownSummaries: GodownSummaryRow[];
  items: MultiGodownItemRow[];
  totals: {
    totalSkus: number;
    totalUnits: number;
    totalStockValue: number;
    totalRetailValue: number;
    fastCount: number;
    fastUnits: number;
    fastValue: number;
    slowCount: number;
    slowUnits: number;
    slowValue: number;
    deadCount: number;
    deadUnits: number;
    deadValue: number;
    totalPurchasesIn: number;
    totalSalesOut: number;
  };
}

function extractDateOnly(raw?: string): string {
  if (!raw) return '';
  const trimmed = String(raw).trim();
  const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return '';
}

function belongsToShopScope(recordShopId: string | undefined, activeShopId?: string): boolean {
  if (!activeShopId || activeShopId === 'all') return true;
  if (!recordShopId) return activeShopId === 'branch_1';
  return recordShopId === activeShopId;
}

function daysBetweenDates(earlierDateStr: string, laterDateStr: string): number {
  const e = new Date(`${earlierDateStr}T00:00:00Z`).getTime();
  const l = new Date(`${laterDateStr}T00:00:00Z`).getTime();
  if (Number.isNaN(e) || Number.isNaN(l)) return 0;
  return Math.max(0, Math.round((l - e) / 86400000));
}

function isWithinRange(dateStr: string, startDate: string, endDate: string): boolean {
  if (!dateStr) return false;
  if (startDate && dateStr < startDate) return false;
  if (endDate && dateStr > endDate) return false;
  return true;
}

function normMatchKey(val?: string): string {
  return (val || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function resolveProductGodownInfo(
  product: Product,
  branchNameMap: Map<string, string>,
  isMultiBranchView: boolean
): { godownKey: string; godownName: string; branchName: string; shopId: string } {
  const shopId = product.shopId || 'branch_1';
  const branchName = branchNameMap.get(shopId) || (shopId === 'branch_1' ? 'Main Shop' : shopId);
  const rawLoc = (product.location || '').trim();
  const locName = rawLoc || 'Main Store (Default Godown)';
  if (isMultiBranchView) {
    return {
      shopId,
      branchName,
      godownKey: `${shopId}::${locName.toLowerCase()}`,
      godownName: `${branchName} — ${locName}`,
    };
  }
  return {
    shopId,
    branchName,
    godownKey: locName.toLowerCase(),
    godownName: locName,
  };
}

export function computeMultiGodownValuationReport(params: {
  products: Product[];
  sales: Sale[];
  purchases: PurchaseOrder[];
  stockMovements: StockMovement[];
  branches?: ShopBranch[];
  consignmentBatches?: ConsignmentBatch[];
  consignmentSales?: ConsignmentSaleLink[];
  shopId?: string;
  startDate: string;
  endDate: string;
  periodLabel: string;
  deadStockThresholdDays?: number;
  fastMovingMinQty?: number;
  todayStr?: string;
}): MultiGodownValuationReportResult {
  const {
    products = [],
    sales = [],
    purchases = [],
    stockMovements = [],
    branches = [],
    shopId = 'branch_1',
    startDate,
    endDate,
    periodLabel,
    deadStockThresholdDays = 90,
    fastMovingMinQty = 5,
  } = params;

  const today = params.todayStr || new Date().toISOString().slice(0, 10);
  const referenceDate = endDate && endDate < today ? endDate : today;
  const isHistoricalCutoff = Boolean(endDate && endDate < today);
  const isMultiBranchView = shopId === 'all' && branches.length > 1;

  const branchNameMap = new Map<string, string>();
  branches.forEach((b) => {
    branchNameMap.set(b.id, b.name || b.id);
  });

  const scopedProducts = products.filter((p) => belongsToShopScope(p.shopId, shopId));
  const scopedMovements = stockMovements.filter((m) => belongsToShopScope(m.shopId, shopId));
  const scopedSales = sales.filter((s) => s.status !== 'refunded' && belongsToShopScope(s.shopId, shopId));
  const scopedPurchases = purchases.filter((po) => belongsToShopScope(po.shopId, shopId));

  // Build product lookup indexes for fallback name/SKU matching on older records
  const productById = new Map<string, Product>();
  const productIdBySku = new Map<string, string>();
  const productIdByName = new Map<string, string>();
  scopedProducts.forEach((p) => {
    productById.set(p.id, p);
    const skuKey = normMatchKey(p.sku || p.code);
    if (skuKey && !productIdBySku.has(skuKey)) productIdBySku.set(skuKey, p.id);
    const nameKey = normMatchKey(p.name);
    if (nameKey && !productIdByName.has(nameKey)) productIdByName.set(nameKey, p.id);
  });

  const resolveProdId = (pid?: string, sku?: string, name?: string): string | null => {
    if (pid && productById.has(pid)) return pid;
    const skuK = normMatchKey(sku);
    if (skuK && productIdBySku.has(skuK)) return productIdBySku.get(skuK)!;
    const nameK = normMatchKey(name);
    if (nameK && productIdByName.has(nameK)) return productIdByName.get(nameK)!;
    return pid || null;
  };

  // Track movements by product (all movements up to referenceDate + future movements after referenceDate)
  const movementsByProduct = new Map<string, StockMovement[]>();
  const futureMovementsByProduct = new Map<string, StockMovement[]>();
  const recordedPurchaseRefSet = new Set<string>();
  const recordedSaleRefSet = new Set<string>();

  scopedMovements.forEach((m) => {
    const pid = resolveProdId(m.productId, m.sku, m.productName);
    if (!pid) return;
    const mDate = extractDateOnly(m.createdAt);
    if (isHistoricalCutoff && mDate && mDate > referenceDate) {
      const fl = futureMovementsByProduct.get(pid) || [];
      fl.push(m);
      futureMovementsByProduct.set(pid, fl);
      return;
    }
    const list = movementsByProduct.get(pid) || [];
    list.push(m);
    movementsByProduct.set(pid, list);

    if (m.movementType === 'purchase' || m.movementType === 'purchase_in') {
      if (m.referenceNumber) recordedPurchaseRefSet.add(`${pid}::${m.referenceNumber}`);
      if (m.referenceId) recordedPurchaseRefSet.add(`${pid}::${m.referenceId}`);
    }
    if (m.movementType === 'sale' || m.movementType === 'sale_out') {
      if (m.referenceNumber) recordedSaleRefSet.add(`${pid}::${m.referenceNumber}`);
      if (m.referenceId) recordedSaleRefSet.add(`${pid}::${m.referenceId}`);
    }
  });

  // Collect actual sales lines (deduplicated against stock_movements) up to referenceDate
  const extraSalesByProduct = new Map<string, Array<{ date: string; qty: number; ref: string }>>();
  const lastSaleDateByProduct = new Map<string, string>();
  const lastPurchaseDateByProduct = new Map<string, string>();

  scopedSales.forEach((sale) => {
    const sDate = extractDateOnly(sale.date || sale.createdAt);
    if (!sDate || sDate > referenceDate) return;
    (sale.items || []).forEach((it) => {
      if (it.isRefunded || it.isReturned || it.returnStatus) return;
      if (it.stockType === 'consignment' || it.consignmentStockId) return;
      const pid = resolveProdId(it.productId, it.sku || it.barcode, it.productName);
      if (!pid) return;

      const prevLast = lastSaleDateByProduct.get(pid);
      if (!prevLast || sDate > prevLast) lastSaleDateByProduct.set(pid, sDate);

      const alreadyInMov =
        recordedSaleRefSet.has(`${pid}::${sale.invoiceNumber}`) ||
        recordedSaleRefSet.has(`${pid}::${sale.id}`);
      if (!alreadyInMov) {
        const list = extraSalesByProduct.get(pid) || [];
        list.push({ date: sDate, qty: Math.abs(Number(it.quantity || 0)), ref: sale.invoiceNumber });
        extraSalesByProduct.set(pid, list);
      }
    });
  });

  // Collect actual purchase lines (deduplicated against stock_movements) up to referenceDate
  const extraPurchasesByProduct = new Map<string, Array<{ date: string; qty: number; ref: string }>>();
  scopedPurchases.forEach((po) => {
    const pDate = extractDateOnly(po.date || po.createdAt);
    if (!pDate || pDate > referenceDate) return;
    (po.items || []).forEach((it) => {
      const pid = resolveProdId(it.productId, it.sku || it.barcode, it.productName || it.name);
      if (!pid) return;

      const prevLast = lastPurchaseDateByProduct.get(pid);
      if (!prevLast || pDate > prevLast) lastPurchaseDateByProduct.set(pid, pDate);

      const alreadyInMov =
        recordedPurchaseRefSet.has(`${pid}::${po.purchaseNumber}`) ||
        recordedPurchaseRefSet.has(`${pid}::${po.id}`);
      if (!alreadyInMov) {
        const list = extraPurchasesByProduct.get(pid) || [];
        list.push({ date: pDate, qty: Math.abs(Number(it.quantity || 0)), ref: po.purchaseNumber });
        extraPurchasesByProduct.set(pid, list);
      }
    });
  });

  const itemRows: MultiGodownItemRow[] = [];
  const godownIndex = new Map<string, { key: string; name: string; branchName: string }>();

  scopedProducts.forEach((p) => {
    const godownInfo = resolveProductGodownInfo(p, branchNameMap, isMultiBranchView);
    if (!godownIndex.has(godownInfo.godownKey)) {
      godownIndex.set(godownInfo.godownKey, {
        key: godownInfo.godownKey,
        name: godownInfo.godownName,
        branchName: godownInfo.branchName,
      });
    }

    // Reconstruct stock & FIFO valuation as of referenceDate
    let workingBatches =
      Array.isArray(p.stockBatches) && p.stockBatches.length > 0
        ? p.stockBatches.map((b) => ({
            id: b.id,
            sourceType: b.sourceType,
            receivedAt: extractDateOnly(b.receivedAt || p.createdAt) || referenceDate,
            remainingQty: Number(b.remainingQuantity ?? 0),
            unitCost: Number(b.unitCost ?? p.costPrice ?? p.purchasePrice ?? 0),
          }))
        : (p.stock ?? p.quantity ?? 0) > 0
        ? [
            {
              id: `legacy_${p.id}`,
              sourceType: 'opening' as const,
              receivedAt: extractDateOnly(p.createdAt) || referenceDate,
              remainingQty: Number(p.stock ?? p.quantity ?? 0),
              unitCost: Number(p.costPrice ?? p.purchasePrice ?? 0),
            },
          ]
        : [];

    let qtyAsOfDate = Number(p.stock ?? p.quantity ?? 0);
    if (isHistoricalCutoff) {
      const futureMovs = (futureMovementsByProduct.get(p.id) || []).sort((a, b) =>
        (b.createdAt || '').localeCompare(a.createdAt || '')
      );
      futureMovs.forEach((m) => {
        const delta = Number(m.quantity) || 0;
        qtyAsOfDate -= delta;
        if (delta < 0) {
          const qtyToRestore = Math.abs(delta);
          if (Array.isArray(m.batchAllocations) && m.batchAllocations.length > 0) {
            m.batchAllocations.forEach((alloc) => {
              const match = workingBatches.find((b) => b.id === alloc.batchId);
              if (match) {
                match.remainingQty += Number(alloc.quantity) || 0;
              } else {
                workingBatches.push({
                  id: alloc.batchId || `restored_${m.id}`,
                  sourceType: 'purchase',
                  receivedAt: extractDateOnly(m.createdAt) || referenceDate,
                  remainingQty: Number(alloc.quantity) || 0,
                  unitCost: Number(alloc.unitCost ?? m.unitCost ?? p.costPrice ?? 0),
                });
              }
            });
          } else {
            workingBatches.unshift({
              id: `restored_${m.id}`,
              sourceType: 'purchase',
              receivedAt: extractDateOnly(m.createdAt) || referenceDate,
              remainingQty: qtyToRestore,
              unitCost: Number(m.unitCost ?? p.costPrice ?? 0),
            });
          }
        } else if (delta > 0) {
          let remainingToRemove = delta;
          for (let i = workingBatches.length - 1; i >= 0 && remainingToRemove > 0; i--) {
            const take = Math.min(workingBatches[i].remainingQty, remainingToRemove);
            workingBatches[i].remainingQty -= take;
            remainingToRemove -= take;
          }
        }
      });
    }

    const currentStock = Math.max(0, Number(qtyAsOfDate.toFixed(3)));
    const activeLayers = workingBatches.filter(
      (b) => b.remainingQty > 0.0001 && (!isHistoricalCutoff || b.receivedAt <= referenceDate)
    );
    const layerQtySum = activeLayers.reduce((s, l) => s + l.remainingQty, 0);
    const fallbackUnitCost = roundBHD(p.costPrice ?? p.purchasePrice ?? 0);
    const fifoLayerValue = roundBHD(
      activeLayers.reduce((s, l) => s + l.remainingQty * l.unitCost, 0)
    );

    const stockValue =
      layerQtySum > 0 && Math.abs(layerQtySum - currentStock) <= 0.001
        ? fifoLayerValue
        : roundBHD(currentStock * (layerQtySum > 0 ? fifoLayerValue / layerQtySum : fallbackUnitCost));
    const unitCost = currentStock > 0 ? roundBHD(stockValue / currentStock) : fallbackUnitCost;
    const sellingPrice = roundBHD(p.sellingPrice ?? 0);
    const retailValue = roundBHD(currentStock * sellingPrice);
    const potentialProfit = roundBHD(retailValue - stockValue);

    // Aggregate actual movements & dates
    const prodMovs = movementsByProduct.get(p.id) || [];
    let lastPurchaseDate: string | null = lastPurchaseDateByProduct.get(p.id) || null;
    let lastSaleDate: string | null = lastSaleDateByProduct.get(p.id) || null;
    let lastMovementDate: string | null = null;

    // Also inspect purchase-sourced batches if PO link is missing
    if (Array.isArray(p.stockBatches)) {
      p.stockBatches.forEach((b) => {
        if (b.sourceType === 'purchase') {
          const bDate = extractDateOnly(b.receivedAt);
          if (bDate && bDate <= referenceDate && (!lastPurchaseDate || bDate > lastPurchaseDate)) {
            lastPurchaseDate = bDate;
          }
        }
      });
    }

    let purchasesInQty = 0;
    let salesOutQty = 0;
    let returnsNetQty = 0;
    let adjustmentsNetQty = 0;
    let transfersCount = 0;
    let outwardTxCount = 0;
    let movementCountInPeriod = 0;

    prodMovs.forEach((m) => {
      const mDate = extractDateOnly(m.createdAt);
      if (mDate && (!lastMovementDate || mDate > lastMovementDate)) {
        lastMovementDate = mDate;
      }

      if (m.movementType === 'purchase' || m.movementType === 'purchase_in') {
        if (mDate && (!lastPurchaseDate || mDate > lastPurchaseDate)) {
          lastPurchaseDate = mDate;
        }
      } else if (m.movementType === 'sale' || m.movementType === 'sale_out') {
        if (mDate && (!lastSaleDate || mDate > lastSaleDate)) {
          lastSaleDate = mDate;
        }
      }

      if (!isWithinRange(mDate, startDate, endDate)) return;

      movementCountInPeriod += 1;
      const qty = Number(m.quantity) || 0;

      if (m.movementType === 'purchase' || m.movementType === 'purchase_in') {
        purchasesInQty += Math.abs(qty);
      } else if (m.movementType === 'sale' || m.movementType === 'sale_out') {
        salesOutQty += Math.abs(qty);
        outwardTxCount += 1;
      } else if (m.movementType === 'repair_usage' || m.movementType === 'repair_out') {
        salesOutQty += Math.abs(qty);
        outwardTxCount += 1;
      } else if (
        m.movementType === 'sale_refund' ||
        m.movementType === 'return_in' ||
        m.movementType === 'warranty_return_restock'
      ) {
        returnsNetQty += Math.abs(qty);
      } else if (m.movementType === 'purchase_return') {
        returnsNetQty -= Math.abs(qty);
      } else if (m.movementType === 'transfer') {
        transfersCount += 1;
      } else if (
        m.movementType === 'adjustment_in' ||
        (m.movementType === 'inventory_adjustment' && qty > 0) ||
        m.movementType === 'repair_in'
      ) {
        adjustmentsNetQty += Math.abs(qty);
      } else if (
        m.movementType === 'adjustment_out' ||
        m.movementType === 'damaged_out' ||
        m.movementType === 'warranty_replacement_out' ||
        m.movementType === 'warranty_return_defective' ||
        (m.movementType === 'inventory_adjustment' && qty < 0)
      ) {
        adjustmentsNetQty -= Math.abs(qty);
      }
    });

    (extraSalesByProduct.get(p.id) || []).forEach((ex) => {
      if (!lastMovementDate || ex.date > lastMovementDate) lastMovementDate = ex.date;
      if (!isWithinRange(ex.date, startDate, endDate)) return;
      salesOutQty += ex.qty;
      outwardTxCount += 1;
      movementCountInPeriod += 1;
    });

    (extraPurchasesByProduct.get(p.id) || []).forEach((ex) => {
      if (!lastMovementDate || ex.date > lastMovementDate) lastMovementDate = ex.date;
      if (!isWithinRange(ex.date, startDate, endDate)) return;
      purchasesInQty += ex.qty;
      movementCountInPeriod += 1;
    });

    const totalMovedUnits = Number(
      (purchasesInQty + salesOutQty + Math.abs(returnsNetQty) + Math.abs(adjustmentsNetQty)).toFixed(3)
    );
    const availablePool = currentStock + salesOutQty;
    const turnoverRatioPct = availablePool > 0 ? Number(((salesOutQty / availablePool) * 100).toFixed(1)) : 0;

    const catalogCreatedDate = extractDateOnly(p.createdAt) || referenceDate;
    const daysInCatalog = daysBetweenDates(catalogCreatedDate, referenceDate);
    const daysSinceLastSale = lastSaleDate ? daysBetweenDates(lastSaleDate, referenceDate) : null;
    const daysSinceLastPurchase = lastPurchaseDate
      ? daysBetweenDates(lastPurchaseDate, referenceDate)
      : null;

    // Deterministic Movement Classification strictly from actual movement & transaction history
    let status: MovementVelocityStatus;
    let statusLabel: MultiGodownItemRow['statusLabel'];
    let statusReason: string;

    const recentFastCutoff = Math.min(45, deadStockThresholdDays > 0 ? deadStockThresholdDays : 45);
    const isRecentlySold = daysSinceLastSale !== null && daysSinceLastSale <= recentFastCutoff;

    if (
      salesOutQty > 0 &&
      (salesOutQty >= fastMovingMinQty || (outwardTxCount >= 2 && turnoverRatioPct >= 25)) &&
      (!startDate ? isRecentlySold || daysSinceLastSale === null : true)
    ) {
      status = 'fast_moving';
      statusLabel = 'Fast Moving';
      statusReason = `${salesOutQty} sold across ${outwardTxCount} txn(s) (${turnoverRatioPct}% turnover)`;
    } else if (
      salesOutQty === 0 &&
      (deadStockThresholdDays === 0 ||
        (daysSinceLastSale !== null && daysSinceLastSale >= deadStockThresholdDays) ||
        (daysSinceLastSale === null &&
          (daysInCatalog >= 30 || !lastPurchaseDate || (daysSinceLastPurchase ?? 0) >= 30)))
    ) {
      status = 'dead_stock';
      statusLabel = 'Dead Stock';
      if (daysSinceLastSale !== null) {
        statusReason = `No sales in period • Last sold ${daysSinceLastSale}d ago`;
      } else if (!lastPurchaseDate) {
        statusReason = `Never sold (${daysInCatalog}d in catalog)`;
      } else {
        statusReason = `Never sold since purchase ${daysSinceLastPurchase}d ago`;
      }
    } else {
      status = 'slow_moving';
      statusLabel = 'Slow Moving';
      if (salesOutQty > 0) {
        statusReason = `${salesOutQty} sold in period (${outwardTxCount} txn${outwardTxCount === 1 ? '' : 's'}) — Low velocity`;
      } else if (daysSinceLastSale !== null) {
        statusReason = `0 sold in period • Last sold ${daysSinceLastSale}d ago`;
      } else {
        statusReason = `New stock (${daysSinceLastPurchase ?? daysInCatalog}d) — awaiting first sale`;
      }
    }

    itemRows.push({
      productId: p.id,
      productName: p.name,
      sku: p.sku || p.code || '-',
      barcode: p.barcode || '',
      brand: p.brand || '-',
      category: String(p.category || 'General'),
      shopId: godownInfo.shopId,
      branchName: godownInfo.branchName,
      godownKey: godownInfo.godownKey,
      godownName: godownInfo.godownName,
      unit: p.unit || 'pcs',
      currentStock,
      unitCost,
      stockValue,
      sellingPrice,
      retailValue,
      potentialProfit,
      lastPurchaseDate,
      lastSaleDate,
      lastMovementDate,
      daysSinceLastSale,
      daysSinceLastPurchase,
      daysInCatalog,
      purchasesInQty: Number(purchasesInQty.toFixed(3)),
      salesOutQty: Number(salesOutQty.toFixed(3)),
      returnsNetQty: Number(returnsNetQty.toFixed(3)),
      adjustmentsNetQty: Number(adjustmentsNetQty.toFixed(3)),
      transfersCount,
      outwardTxCount,
      movementCountInPeriod,
      totalMovedUnits,
      turnoverRatioPct,
      status,
      statusLabel,
      statusReason,
    });
  });

  // Roll up Godown summaries
  const godownMap = new Map<string, GodownSummaryRow>();
  itemRows.forEach((row) => {
    const cur = godownMap.get(row.godownKey) || {
      godownKey: row.godownKey,
      godownName: row.godownName,
      branchName: row.branchName,
      totalSkus: 0,
      totalStockUnits: 0,
      totalStockValue: 0,
      totalRetailValue: 0,
      fastCount: 0,
      fastUnits: 0,
      fastValue: 0,
      slowCount: 0,
      slowUnits: 0,
      slowValue: 0,
      deadCount: 0,
      deadUnits: 0,
      deadValue: 0,
    };
    cur.totalSkus += 1;
    cur.totalStockUnits = Number((cur.totalStockUnits + row.currentStock).toFixed(3));
    cur.totalStockValue = roundBHD(cur.totalStockValue + row.stockValue);
    cur.totalRetailValue = roundBHD(cur.totalRetailValue + row.retailValue);

    if (row.status === 'fast_moving') {
      cur.fastCount += 1;
      cur.fastUnits = Number((cur.fastUnits + row.currentStock).toFixed(3));
      cur.fastValue = roundBHD(cur.fastValue + row.stockValue);
    } else if (row.status === 'slow_moving') {
      cur.slowCount += 1;
      cur.slowUnits = Number((cur.slowUnits + row.currentStock).toFixed(3));
      cur.slowValue = roundBHD(cur.slowValue + row.stockValue);
    } else {
      cur.deadCount += 1;
      cur.deadUnits = Number((cur.deadUnits + row.currentStock).toFixed(3));
      cur.deadValue = roundBHD(cur.deadValue + row.stockValue);
    }
    godownMap.set(row.godownKey, cur);
  });

  const godownSummaries = Array.from(godownMap.values()).sort(
    (a, b) => b.totalStockValue - a.totalStockValue
  );
  const godowns = Array.from(godownIndex.values()).sort((a, b) => a.name.localeCompare(b.name));

  // Totals across all items
  const totals = itemRows.reduce(
    (acc, r) => {
      acc.totalSkus += 1;
      acc.totalUnits = Number((acc.totalUnits + r.currentStock).toFixed(3));
      acc.totalStockValue = roundBHD(acc.totalStockValue + r.stockValue);
      acc.totalRetailValue = roundBHD(acc.totalRetailValue + r.retailValue);
      acc.totalPurchasesIn = Number((acc.totalPurchasesIn + r.purchasesInQty).toFixed(3));
      acc.totalSalesOut = Number((acc.totalSalesOut + r.salesOutQty).toFixed(3));
      if (r.status === 'fast_moving') {
        acc.fastCount += 1;
        acc.fastUnits = Number((acc.fastUnits + r.currentStock).toFixed(3));
        acc.fastValue = roundBHD(acc.fastValue + r.stockValue);
      } else if (r.status === 'slow_moving') {
        acc.slowCount += 1;
        acc.slowUnits = Number((acc.slowUnits + r.currentStock).toFixed(3));
        acc.slowValue = roundBHD(acc.slowValue + r.stockValue);
      } else {
        acc.deadCount += 1;
        acc.deadUnits = Number((acc.deadUnits + r.currentStock).toFixed(3));
        acc.deadValue = roundBHD(acc.deadValue + r.stockValue);
      }
      return acc;
    },
    {
      totalSkus: 0,
      totalUnits: 0,
      totalStockValue: 0,
      totalRetailValue: 0,
      fastCount: 0,
      fastUnits: 0,
      fastValue: 0,
      slowCount: 0,
      slowUnits: 0,
      slowValue: 0,
      deadCount: 0,
      deadUnits: 0,
      deadValue: 0,
      totalPurchasesIn: 0,
      totalSalesOut: 0,
    }
  );

  // Sort: Dead Stock & highest locked stock value first or highest stock value
  const sortedItems = [...itemRows].sort((a, b) => {
    const rank = { dead_stock: 0, slow_moving: 1, fast_moving: 2 };
    if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
    return b.stockValue - a.stockValue || a.productName.localeCompare(b.productName);
  });

  return {
    periodLabel,
    startDate,
    endDate,
    referenceDate,
    deadStockThresholdDays,
    godowns,
    godownSummaries,
    items: sortedItems,
    totals,
  };
}

export async function downloadMultiGodownValuationPdf(params: {
  report: MultiGodownValuationReportResult;
  filteredItems: MultiGodownItemRow[];
  selectedGodownLabel: string;
  selectedStatusLabel: string;
  canViewProfitAndCost: boolean;
  settings?: Partial<StoreSettings>;
  shopName?: string;
}): Promise<void> {
  const {
    report,
    filteredItems,
    selectedGodownLabel,
    selectedStatusLabel,
    canViewProfitAndCost,
    settings,
    shopName,
  } = params;

  const filteredStockUnits = filteredItems.reduce((s, r) => s + r.currentStock, 0);
  const filteredStockValue = roundBHD(filteredItems.reduce((s, r) => s + r.stockValue, 0));
  const filteredRetailValue = roundBHD(filteredItems.reduce((s, r) => s + r.retailValue, 0));
  const fastCount = filteredItems.filter((i) => i.status === 'fast_moving').length;
  const slowCount = filteredItems.filter((i) => i.status === 'slow_moving').length;
  const deadItems = filteredItems.filter((i) => i.status === 'dead_stock');
  const deadValue = roundBHD(deadItems.reduce((s, r) => s + r.stockValue, 0));

  await downloadReportPdf({
    fileName: `Multi_Godown_Inventory_Valuation_Dead_Stock_${report.referenceDate}.pdf`,
    title: 'MULTI-GODOWN INVENTORY VALUATION & DEAD STOCK REPORT',
    subtitle: `Godown: ${selectedGodownLabel} • Status: ${selectedStatusLabel} • Cutoff: ${
      report.deadStockThresholdDays === 0 ? 'Zero Sales in Period' : `${report.deadStockThresholdDays}+ Days No Sale`
    }`,
    periodLabel: report.periodLabel,
    settings,
    shopName,
    orientation: 'landscape',
    infoBanner:
      'Color Classification — GREEN: Fast Moving  |  YELLOW/AMBER: Slow Moving  |  RED: Dead Stock. Derived strictly from actual purchase, sales, and stock movement records.',
    summaryCards: [
      { label: 'Listed SKUs / Units', value: `${filteredItems.length} (${filteredStockUnits} pcs)`, tone: 'blue' },
      ...(canViewProfitAndCost
        ? [{ label: 'Total Stock Cost Value', value: formatBHD(filteredStockValue), tone: 'slate' as const }]
        : [{ label: 'Total Retail Value', value: formatBHD(filteredRetailValue), tone: 'slate' as const }]),
      { label: 'Fast / Slow Moving', value: `${fastCount} Fast • ${slowCount} Slow`, tone: 'emerald' },
      {
        label: 'Dead Stock (Capital Locked)',
        value: `${deadItems.length} (${canViewProfitAndCost ? formatBHD(deadValue) : `${deadItems.reduce((s, i) => s + i.currentStock, 0)} pcs`})`,
        tone: deadItems.length > 0 ? 'rose' : 'slate',
      },
    ],
    sections: [
      {
        title: `Godown Valuation Summary (${report.godownSummaries.length} Godown${report.godownSummaries.length === 1 ? '' : 's'})`,
        columns: [
          { key: 'godown', label: 'Godown / Location', widthRatio: 1.8, bold: true },
          { key: 'skus', label: 'SKUs', align: 'right', widthRatio: 0.6 },
          { key: 'units', label: 'Total Qty', align: 'right', widthRatio: 0.75, bold: true },
          ...(canViewProfitAndCost
            ? [{ key: 'costVal', label: 'Cost Value', align: 'right' as const, widthRatio: 1.0, bold: true }]
            : []),
          { key: 'retailVal', label: 'Retail Value', align: 'right', widthRatio: 1.0 },
          { key: 'fast', label: 'Fast (Green)', align: 'right', widthRatio: 0.9 },
          { key: 'slow', label: 'Slow (Yellow)', align: 'right', widthRatio: 0.9 },
          { key: 'dead', label: 'Dead (Red)', align: 'right', widthRatio: 1.0, bold: true },
        ],
        rows: [
          ...report.godownSummaries.map((g) => ({
            godown: g.godownName,
            skus: String(g.totalSkus),
            units: String(g.totalStockUnits),
            costVal: g.totalStockValue.toFixed(3),
            retailVal: g.totalRetailValue.toFixed(3),
            fast: `${g.fastCount} (${g.fastUnits})`,
            slow: `${g.slowCount} (${g.slowUnits})`,
            dead: `${g.deadCount} (${canViewProfitAndCost ? g.deadValue.toFixed(3) : g.deadUnits})`,
            _highlight: g.deadCount > 0 ? ('amber' as const) : undefined,
          })),
        ],
      },
      {
        title: `Item-Wise Valuation, Last Purchase/Sale & Dead Stock Analysis (${filteredItems.length} Items)`,
        columns: [
          { key: 'item', label: 'Item / SKU', widthRatio: 1.9, bold: true },
          { key: 'godown', label: 'Godown / Location', widthRatio: 1.2 },
          { key: 'stock', label: 'Curr. Stock', align: 'right', widthRatio: 0.75, bold: true },
          ...(canViewProfitAndCost
            ? [{ key: 'val', label: 'Stock Value', align: 'right' as const, widthRatio: 0.9, bold: true }]
            : [{ key: 'val', label: 'Retail Value', align: 'right' as const, widthRatio: 0.9, bold: true }]),
          { key: 'lpurch', label: 'Last Purchase', widthRatio: 0.85 },
          { key: 'lsale', label: 'Last Sale', widthRatio: 0.85 },
          { key: 'mov', label: 'Stock Movement (Period)', widthRatio: 1.35 },
          { key: 'status', label: 'Status', widthRatio: 1.25, bold: true },
        ],
        rows: filteredItems.map((it) => ({
          item: `${it.productName}${it.sku && it.sku !== '-' ? ` [${it.sku}]` : ''}`,
          godown: it.godownName,
          stock: `${it.currentStock} ${it.unit}`,
          val: canViewProfitAndCost ? it.stockValue.toFixed(3) : it.retailValue.toFixed(3),
          lpurch: it.lastPurchaseDate || 'No Purchase',
          lsale: it.lastSaleDate || 'Never Sold',
          mov: `In:${it.purchasesInQty} Out:${it.salesOutQty} Adj:${it.adjustmentsNetQty} Trf:${it.transfersCount}`,
          status: `${it.statusLabel.toUpperCase()} (${it.statusReason})`,
          _highlight:
            it.status === 'fast_moving'
              ? ('emerald' as const)
              : it.status === 'slow_moving'
              ? ('amber' as const)
              : ('rose' as const),
        })),
        emptyMessage: 'No inventory items match the selected filters.',
      },
    ],
  });
}

export function exportMultiGodownValuationExcel(params: {
  report: MultiGodownValuationReportResult;
  filteredItems: MultiGodownItemRow[];
  selectedGodownLabel: string;
  selectedStatusLabel: string;
  canViewProfitAndCost: boolean;
  settings?: Partial<StoreSettings>;
  shopName?: string;
}): void {
  const {
    report,
    filteredItems,
    selectedGodownLabel,
    selectedStatusLabel,
    canViewProfitAndCost,
    settings,
    shopName,
  } = params;

  const filteredStockUnits = filteredItems.reduce((s, r) => s + r.currentStock, 0);
  const filteredStockValue = roundBHD(filteredItems.reduce((s, r) => s + r.stockValue, 0));
  const filteredRetailValue = roundBHD(filteredItems.reduce((s, r) => s + r.retailValue, 0));
  const deadItems = filteredItems.filter((i) => i.status === 'dead_stock');
  const fastItems = filteredItems.filter((i) => i.status === 'fast_moving');
  const slowItems = filteredItems.filter((i) => i.status === 'slow_moving');

  exportReportToExcel({
    fileName: `Multi_Godown_Inventory_Valuation_Dead_Stock_${report.referenceDate}.xlsx`,
    reportTitle: 'MULTI-GODOWN INVENTORY VALUATION & DEAD STOCK REPORT',
    shopName: shopName || settings?.shopName || settings?.storeName || 'QUICK BILL',
    shopAddress: settings?.address || settings?.location,
    shopPhone: settings?.phone,
    shopCr: settings?.crNumber,
    shopVat: settings?.vatNumber,
    periodLabel: `${report.periodLabel} | Godown: ${selectedGodownLabel} | Status: ${selectedStatusLabel}`,
    summaryRows: [
      { label: 'Godown Filter', value: selectedGodownLabel },
      { label: 'Status Filter', value: selectedStatusLabel },
      {
        label: 'Dead Stock Cutoff Rule',
        value:
          report.deadStockThresholdDays === 0
            ? 'Zero Sales in Selected Period'
            : `${report.deadStockThresholdDays}+ Days Without Sale`,
      },
      { label: 'Total Filtered SKUs', value: filteredItems.length },
      { label: 'Total Stock Quantity', value: filteredStockUnits },
      ...(canViewProfitAndCost
        ? [{ label: 'Total Stock Cost Value (BHD)', value: filteredStockValue }]
        : []),
      { label: 'Total Retail Value (BHD)', value: filteredRetailValue },
      { label: 'Fast Moving SKUs (Green)', value: fastItems.length },
      { label: 'Slow Moving SKUs (Yellow)', value: slowItems.length },
      { label: 'Dead Stock SKUs (Red)', value: deadItems.length },
      ...(canViewProfitAndCost
        ? [
            {
              label: 'Dead Stock Locked Value (BHD)',
              value: roundBHD(deadItems.reduce((s, r) => s + r.stockValue, 0)),
            },
          ]
        : []),
    ],
    sheets: [
      {
        sheetName: 'Item Valuation & Dead Stock',
        title: `Complete Item-Wise Multi-Godown Valuation & Dead Stock (${filteredItems.length} Items)`,
        headers: canViewProfitAndCost
          ? [
              'Product Name',
              'SKU',
              'Barcode',
              'Category',
              'Godown / Location',
              'Branch',
              'Current Stock',
              'Unit',
              'Unit Cost (BHD)',
              'Stock Value (BHD)',
              'Retail Price (BHD)',
              'Retail Value (BHD)',
              'Last Purchase Date',
              'Last Sale Date',
              'Days Since Last Sale',
              'Purchases In (Period)',
              'Sales Out (Period)',
              'Returns Net (Period)',
              'Adjustments Net (Period)',
              'Transfers Count',
              'Total Moved Units',
              'Turnover %',
              'Movement Status',
              'Color Indicator',
              'Classification Basis',
            ]
          : [
              'Product Name',
              'SKU',
              'Barcode',
              'Category',
              'Godown / Location',
              'Branch',
              'Current Stock',
              'Unit',
              'Retail Price (BHD)',
              'Retail Value (BHD)',
              'Last Purchase Date',
              'Last Sale Date',
              'Days Since Last Sale',
              'Purchases In (Period)',
              'Sales Out (Period)',
              'Returns Net (Period)',
              'Adjustments Net (Period)',
              'Transfers Count',
              'Total Moved Units',
              'Turnover %',
              'Movement Status',
              'Color Indicator',
              'Classification Basis',
            ],
        rows: filteredItems.map((it) => {
          const colorIndicator =
            it.status === 'fast_moving' ? 'Green' : it.status === 'slow_moving' ? 'Yellow' : 'Red';
          return canViewProfitAndCost
            ? [
                it.productName,
                it.sku,
                it.barcode,
                it.category,
                it.godownName,
                it.branchName,
                it.currentStock,
                it.unit,
                it.unitCost,
                it.stockValue,
                it.sellingPrice,
                it.retailValue,
                it.lastPurchaseDate || 'No Purchase',
                it.lastSaleDate || 'Never Sold',
                it.daysSinceLastSale ?? '',
                it.purchasesInQty,
                it.salesOutQty,
                it.returnsNetQty,
                it.adjustmentsNetQty,
                it.transfersCount,
                it.totalMovedUnits,
                it.turnoverRatioPct,
                it.statusLabel,
                colorIndicator,
                it.statusReason,
              ]
            : [
                it.productName,
                it.sku,
                it.barcode,
                it.category,
                it.godownName,
                it.branchName,
                it.currentStock,
                it.unit,
                it.sellingPrice,
                it.retailValue,
                it.lastPurchaseDate || 'No Purchase',
                it.lastSaleDate || 'Never Sold',
                it.daysSinceLastSale ?? '',
                it.purchasesInQty,
                it.salesOutQty,
                it.returnsNetQty,
                it.adjustmentsNetQty,
                it.transfersCount,
                it.totalMovedUnits,
                it.turnoverRatioPct,
                it.statusLabel,
                colorIndicator,
                it.statusReason,
              ];
        }),
      },
      {
        sheetName: 'Godown Summary',
        title: `Godown-Wise Stock Valuation & Velocity Breakdown (${report.godownSummaries.length})`,
        headers: canViewProfitAndCost
          ? [
              'Godown / Location',
              'Branch',
              'Total SKUs',
              'Total Stock Units',
              'Stock Cost Value (BHD)',
              'Retail Value (BHD)',
              'Fast Moving SKUs (Green)',
              'Fast Moving Qty',
              'Fast Moving Value (BHD)',
              'Slow Moving SKUs (Yellow)',
              'Slow Moving Qty',
              'Slow Moving Value (BHD)',
              'Dead Stock SKUs (Red)',
              'Dead Stock Qty',
              'Dead Stock Value (BHD)',
            ]
          : [
              'Godown / Location',
              'Branch',
              'Total SKUs',
              'Total Stock Units',
              'Retail Value (BHD)',
              'Fast Moving SKUs (Green)',
              'Fast Moving Qty',
              'Slow Moving SKUs (Yellow)',
              'Slow Moving Qty',
              'Dead Stock SKUs (Red)',
              'Dead Stock Qty',
            ],
        rows: report.godownSummaries.map((g) =>
          canViewProfitAndCost
            ? [
                g.godownName,
                g.branchName,
                g.totalSkus,
                g.totalStockUnits,
                g.totalStockValue,
                g.totalRetailValue,
                g.fastCount,
                g.fastUnits,
                g.fastValue,
                g.slowCount,
                g.slowUnits,
                g.slowValue,
                g.deadCount,
                g.deadUnits,
                g.deadValue,
              ]
            : [
                g.godownName,
                g.branchName,
                g.totalSkus,
                g.totalStockUnits,
                g.totalRetailValue,
                g.fastCount,
                g.fastUnits,
                g.slowCount,
                g.slowUnits,
                g.deadCount,
                g.deadUnits,
              ]
        ),
      },
      {
        sheetName: 'Dead Stock Items',
        title: `Dead Stock (Red) Focus List (${deadItems.length} Items)`,
        headers: canViewProfitAndCost
          ? [
              'Product Name',
              'SKU',
              'Godown / Location',
              'Current Stock',
              'Stock Value (BHD)',
              'Retail Value (BHD)',
              'Last Purchase Date',
              'Last Sale Date',
              'Days Since Last Sale',
              'Reason',
            ]
          : [
              'Product Name',
              'SKU',
              'Godown / Location',
              'Current Stock',
              'Retail Value (BHD)',
              'Last Purchase Date',
              'Last Sale Date',
              'Days Since Last Sale',
              'Reason',
            ],
        rows: deadItems.map((it) =>
          canViewProfitAndCost
            ? [
                it.productName,
                it.sku,
                it.godownName,
                it.currentStock,
                it.stockValue,
                it.retailValue,
                it.lastPurchaseDate || 'No Purchase',
                it.lastSaleDate || 'Never Sold',
                it.daysSinceLastSale ?? 'Never Sold',
                it.statusReason,
              ]
            : [
                it.productName,
                it.sku,
                it.godownName,
                it.currentStock,
                it.retailValue,
                it.lastPurchaseDate || 'No Purchase',
                it.lastSaleDate || 'Never Sold',
                it.daysSinceLastSale ?? 'Never Sold',
                it.statusReason,
              ]
        ),
      },
    ],
  });
}
