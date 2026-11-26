import type {
  AttachedBillMeta,
  Product,
  ProductCategory,
  PurchaseItem,
} from '../../../types';

export interface QuickPurchaseRow {
  rowId: string;
  productId?: string;
  existingProductBarcode?: string;
  existingProductSellingPrice?: number;
  name: string;
  category: ProductCategory;
  barcode: string;
  sku: string;
  serialNo: string;
  warranty: string;
  batchNo: string;
  quantity: number;
  quantityInput?: string;
  unit: string;
  purchaseCostInput: string;
  salePriceInput: string;
  discountInput: string;
  vatRate: '10' | '0';
  extractedLineAmount?: number | null;
  pageNumber?: number | null;
  description?: string;
  imeis?: string[];
  matchStatus?: 'existing_barcode' | 'existing_sku' | 'existing_name' | 'fuzzy_name' | 'new_item' | 'manual';
  matchConfidence?: 'high' | 'medium' | 'low';
  uncertaintyReason?: string | null;
}

export interface CalculatedRowAmounts {
  quantity: number;
  unitCostExclVat: number;
  unitCostRaw: number;
  lineDiscount: number;
  effectiveVatPercent: number;
  netExclVat: number;
  lineVat: number;
  lineTotal: number;
}

export interface QuickPurchaseTotals {
  validRowsCount: number;
  totalQuantity: number;
  itemsNetSubtotal: number;
  itemsVatTotal: number;
  orderDiscount: number;
  shippingFreight: number;
  adjustment: number;
  netSubtotalAfterOrderDiscount: number;
  finalVatTotal: number;
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
  paymentStatus: 'paid' | 'partial' | 'due';
}

export interface ExtractedBillItemInput {
  productName: string;
  description?: string | null;
  barcodeOrSku: string | null;
  quantity: number | null;
  unit: string | null;
  unitCost: number | null;
  lineDiscount: number | null;
  lineVatRate: number | null;
  lineTotal: number | null;
  pageNumber?: number | null;
  warranty?: string | null;
  confidence: 'high' | 'medium' | 'low';
  uncertaintyReason: string | null;
}

export function roundBHD(val: number): number {
  const num = Number(val);
  if (isNaN(num)) return 0;
  return Math.round(num * 1000) / 1000;
}

export function generateBatchCode(index: number): string {
  return `BT-${2601 + Math.max(0, index)}`;
}

export function createEmptyQuickPurchaseRow(index: number, defaultVat: '10' | '0' = '10'): QuickPurchaseRow {
  return {
    rowId: `qpr_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 7)}`,
    name: '',
    category: 'accessories',
    barcode: '',
    sku: '',
    serialNo: '',
    warranty: '',
    batchNo: generateBatchCode(index),
    quantity: 1,
    quantityInput: '1',
    unit: 'PCS',
    purchaseCostInput: '',
    salePriceInput: '',
    discountInput: '',
    vatRate: defaultVat,
    matchStatus: 'manual',
  };
}

export function computeDueDateFromTerms(billDate: string, paymentTerms: string): string {
  const baseStr = /^\d{4}-\d{2}-\d{2}$/.test(billDate)
    ? billDate
    : new Date().toISOString().slice(0, 10);
  const [y, m, d] = baseStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  let offsetDays = 0;
  if (paymentTerms === 'Net 7 Days') offsetDays = 7;
  else if (paymentTerms === 'Net 15 Days') offsetDays = 15;
  else if (paymentTerms === 'Net 30 Days') offsetDays = 30;
  else if (paymentTerms === 'Net 60 Days') offsetDays = 60;
  dt.setUTCDate(dt.getUTCDate() + offsetDays);
  return dt.toISOString().slice(0, 10);
}

export function calculateQuickPurchaseRowAmounts(
  row: Pick<QuickPurchaseRow, 'quantity' | 'purchaseCostInput' | 'discountInput' | 'vatRate'>,
  supplierVatOn: boolean,
  vatPricingMode: 'exclusive' | 'inclusive'
): CalculatedRowAmounts {
  const quantity = Math.max(0, Number(row.quantity) || 0);
  const unitCostRaw = Math.max(0, parseFloat(row.purchaseCostInput) || 0);
  const rawGross = unitCostRaw * quantity;
  const lineDiscount = Math.min(rawGross, Math.max(0, parseFloat(row.discountInput) || 0));
  const afterDiscount = Math.max(0, rawGross - lineDiscount);

  const effectiveVatPercent = supplierVatOn ? (row.vatRate === '10' ? 10 : 0) : 0;

  if (vatPricingMode === 'inclusive') {
    const netExclVat =
      effectiveVatPercent > 0
        ? roundBHD(afterDiscount / (1 + effectiveVatPercent / 100))
        : roundBHD(afterDiscount);
    const lineVat = roundBHD(afterDiscount - netExclVat);
    const unitCostExclVat = quantity > 0 ? roundBHD(netExclVat / quantity) : 0;
    return {
      quantity,
      unitCostExclVat,
      unitCostRaw,
      lineDiscount: roundBHD(lineDiscount),
      effectiveVatPercent,
      netExclVat,
      lineVat,
      lineTotal: roundBHD(afterDiscount),
    };
  }

  // VAT Exclusive mode
  const netExclVat = roundBHD(afterDiscount);
  const lineVat = roundBHD(netExclVat * (effectiveVatPercent / 100));
  const unitCostExclVat = quantity > 0 ? roundBHD(netExclVat / quantity) : unitCostRaw;
  return {
    quantity,
    unitCostExclVat,
    unitCostRaw,
    lineDiscount: roundBHD(lineDiscount),
    effectiveVatPercent,
    netExclVat,
    lineVat,
    lineTotal: roundBHD(netExclVat + lineVat),
  };
}

export function calculateQuickPurchaseTotals(params: {
  rows: QuickPurchaseRow[];
  supplierVatOn: boolean;
  vatPricingMode: 'exclusive' | 'inclusive';
  orderDiscountInput: string | number;
  shippingFreightInput: string | number;
  adjustmentInput: string | number;
  paymentChoice: 'paid' | 'due' | 'partial';
  paidAmountInput: string | number;
}): QuickPurchaseTotals {
  const {
    rows,
    supplierVatOn,
    vatPricingMode,
    orderDiscountInput,
    shippingFreightInput,
    adjustmentInput,
    paymentChoice,
    paidAmountInput,
  } = params;

  const validRows = rows.filter((r) => r.name.trim().length > 0 && r.quantity > 0);
  let totalQuantity = 0;
  let itemsNetSubtotal = 0;
  let itemsVatTotal = 0;

  for (const row of validRows) {
    const calc = calculateQuickPurchaseRowAmounts(row, supplierVatOn, vatPricingMode);
    totalQuantity += calc.quantity;
    itemsNetSubtotal += calc.netExclVat;
    itemsVatTotal += calc.lineVat;
  }

  itemsNetSubtotal = roundBHD(itemsNetSubtotal);
  itemsVatTotal = roundBHD(itemsVatTotal);

  const rawDiscount = Math.max(0, Number(orderDiscountInput) || 0);
  const orderDiscount = roundBHD(Math.min(itemsNetSubtotal, rawDiscount));
  const shippingFreight = roundBHD(Math.max(0, Number(shippingFreightInput) || 0));
  const adjustment = roundBHD(Number(adjustmentInput) || 0);

  const netSubtotalAfterOrderDiscount = roundBHD(Math.max(0, itemsNetSubtotal - orderDiscount));
  const discountRatio =
    itemsNetSubtotal > 0 ? netSubtotalAfterOrderDiscount / itemsNetSubtotal : 1;
  const finalVatTotal = roundBHD(itemsVatTotal * discountRatio);

  const grandTotal = roundBHD(
    Math.max(0, netSubtotalAfterOrderDiscount + finalVatTotal + shippingFreight + adjustment)
  );

  let paidAmount = 0;
  if (paymentChoice === 'paid') {
    paidAmount = grandTotal;
  } else if (paymentChoice === 'partial') {
    const entered = Math.max(0, Number(paidAmountInput) || 0);
    paidAmount = roundBHD(Math.min(grandTotal, entered));
  } else {
    paidAmount = 0;
  }

  const dueAmount = roundBHD(Math.max(0, grandTotal - paidAmount));
  const paymentStatus: 'paid' | 'partial' | 'due' =
    dueAmount <= 0.0005 ? 'paid' : paidAmount > 0 ? 'partial' : 'due';

  return {
    validRowsCount: validRows.length,
    totalQuantity,
    itemsNetSubtotal,
    itemsVatTotal,
    orderDiscount,
    shippingFreight,
    adjustment,
    netSubtotalAfterOrderDiscount,
    finalVatTotal,
    grandTotal,
    paidAmount,
    dueAmount,
    paymentStatus,
  };
}

function normalizeTextForMatch(str: string): string {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function computeTokenSimilarity(a: string, b: string): number {
  const tokensA = new Set(normalizeTextForMatch(a).split(' ').filter(Boolean));
  const tokensB = new Set(normalizeTextForMatch(b).split(' ').filter(Boolean));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection++;
  }
  const union = tokensA.size + tokensB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

export function matchExtractedItemsToCatalog(params: {
  extractedItems: ExtractedBillItemInput[];
  catalogProducts: Product[];
  shopId: string;
  defaultVatRate?: '10' | '0';
  startingIndex?: number;
  mode?: 'ai_bill' | 'quick_paste';
}): QuickPurchaseRow[] {
  const {
    extractedItems,
    catalogProducts,
    shopId,
    defaultVatRate = '10',
    startingIndex = 0,
    mode = 'ai_bill',
  } = params;

  const isAiBill = mode === 'ai_bill';
  const targetShop = (shopId || 'branch_1').trim();
  const shopProducts = catalogProducts.filter(
    (p) => (p.shopId || 'branch_1').trim() === targetShop
  );

  return extractedItems.map((ext, idx) => {
    const cleanCode = (ext.barcodeOrSku || '').trim().toLowerCase();
    const cleanName = ext.productName.trim();
    const cleanNameLower = cleanName.toLowerCase();
    const cleanNormalized = normalizeTextForMatch(cleanName);

    let matched: Product | undefined;
    let matchStatus: QuickPurchaseRow['matchStatus'] = 'new_item';

    // 1. Exact barcode match
    if (cleanCode) {
      matched = shopProducts.find(
        (p) =>
          (p.barcode && p.barcode.trim().toLowerCase() === cleanCode) ||
          (p.code && p.code.trim().toLowerCase() === cleanCode)
      );
      if (matched) matchStatus = 'existing_barcode';
    }

    // 2. Exact SKU match
    if (!matched && cleanCode) {
      matched = shopProducts.find(
        (p) => p.sku && p.sku.trim().toLowerCase() === cleanCode
      );
      if (matched) matchStatus = 'existing_sku';
    }

    // 3. Exact product name match (case-insensitive / normalized)
    if (!matched && cleanNameLower) {
      matched = shopProducts.find(
        (p) =>
          p.name.trim().toLowerCase() === cleanNameLower ||
          normalizeTextForMatch(p.name) === cleanNormalized
      );
      if (matched) matchStatus = 'existing_name';
    }

    // 4. High-similarity fuzzy match (only when >= 0.8 similarity to avoid false merges)
    if (!matched && cleanNormalized.length >= 4) {
      let bestScore = 0;
      let bestProd: Product | undefined;
      for (const p of shopProducts) {
        const score = computeTokenSimilarity(cleanName, p.name);
        if (score > bestScore && score >= 0.8) {
          bestScore = score;
          bestProd = p;
        }
      }
      if (bestProd) {
        matched = bestProd;
        matchStatus = 'fuzzy_name';
      }
    }

    const rowVat: '10' | '0' =
      ext.lineVatRate === 0 ? '0' : ext.lineVatRate === 10 ? '10' : defaultVatRate;

    // Strict non-guessing rule for AI bills: if unitCost is unreadable/null, leave blank & flag for review
    const hasLegibleCost =
      typeof ext.unitCost === 'number' && !isNaN(ext.unitCost) && ext.unitCost >= 0;
    const costStr = hasLegibleCost ? ext.unitCost!.toFixed(3) : '';

    // Strict non-guessing rule for AI bills: if quantity is unreadable/null/<=0, leave blank (0 + '') & flag for review
    const hasLegibleQty =
      typeof ext.quantity === 'number' && !isNaN(ext.quantity) && ext.quantity > 0;
    const resolvedQty = hasLegibleQty
      ? Math.max(1, Math.round(ext.quantity!))
      : isAiBill
      ? 0
      : 1;
    const resolvedQtyInput = hasLegibleQty
      ? String(resolvedQty)
      : isAiBill
      ? ''
      : '1';

    const reasons: string[] = [];
    if (ext.uncertaintyReason) reasons.push(ext.uncertaintyReason);
    if (isAiBill && !hasLegibleQty) reasons.push('Quantity unclear on bill — enter manually');
    if (isAiBill && !hasLegibleCost) reasons.push('Unit cost unclear on bill — enter manually');

    const resolvedConfidence: 'high' | 'medium' | 'low' =
      isAiBill && (!hasLegibleQty || !hasLegibleCost) ? 'low' : ext.confidence;

    // CRITICAL REQUIREMENT FOR AI BILLS:
    // Sale Price / Retail Price and Warranty MUST remain EMPTY for manual entry,
    // and existing catalog product sale prices / warranties are preserved automatically on save when left blank.
    const resolvedSalePrice = isAiBill
      ? ''
      : matched && matched.sellingPrice > 0
      ? matched.sellingPrice.toFixed(3)
      : '';
    const resolvedWarranty = isAiBill ? '' : ext.warranty ? ext.warranty.trim() : '';

    return {
      rowId: `qpr_ext_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      productId: matched?.id,
      existingProductBarcode: matched?.barcode || matched?.code || undefined,
      existingProductSellingPrice: matched?.sellingPrice,
      name: matched ? matched.name : cleanName,
      description: ext.description ? String(ext.description).trim() : matched?.description || '',
      category: (matched?.category as ProductCategory) || 'accessories',
      barcode: matched?.barcode || matched?.code || '',
      sku: matched?.sku || (matchStatus === 'new_item' ? ext.barcodeOrSku || '' : ''),
      serialNo: '',
      warranty: resolvedWarranty,
      batchNo: generateBatchCode(startingIndex + idx),
      quantity: resolvedQty,
      quantityInput: resolvedQtyInput,
      unit: (ext.unit || matched?.unit || 'PCS').toUpperCase(),
      purchaseCostInput: costStr,
      salePriceInput: resolvedSalePrice,
      discountInput:
        typeof ext.lineDiscount === 'number' && ext.lineDiscount > 0
          ? ext.lineDiscount.toFixed(3)
          : '',
      vatRate: rowVat,
      extractedLineAmount:
        typeof ext.lineTotal === 'number' && !isNaN(ext.lineTotal) && ext.lineTotal >= 0
          ? roundBHD(ext.lineTotal)
          : null,
      pageNumber:
        typeof ext.pageNumber === 'number' && ext.pageNumber >= 1 ? ext.pageNumber : null,
      matchStatus,
      matchConfidence: resolvedConfidence,
      uncertaintyReason: reasons.length > 0 ? reasons.join(' • ') : null,
    };
  });
}

export function parseQuickPasteBillText(
  rawText: string,
  catalogProducts: Product[],
  shopId: string,
  defaultVatRate: '10' | '0' = '10',
  startingIndex: number = 0
): QuickPurchaseRow[] {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const extracted: ExtractedBillItemInput[] = [];

  for (const line of lines) {
    // Support pipe "|", tab "\t", semicolon ";", or comma "," separated formats
    // Format: Name | Qty | Cost | SalePrice? | Barcode? | Warranty?
    let parts: string[] = [];
    if (line.includes('\t')) parts = line.split('\t');
    else if (line.includes('|')) parts = line.split('|');
    else if (line.includes(';')) parts = line.split(';');
    else if (line.includes(',')) parts = line.split(',');

    if (parts.length >= 2) {
      const cleanParts = parts.map((p) => p.trim());
      const productName = cleanParts[0];
      if (!productName) continue;
      // Skip header lines like "Item | Qty | Cost"
      if (
        /^(item|product|name|description)$/i.test(productName) &&
        /^(qty|quantity)$/i.test(cleanParts[1] || '')
      ) {
        continue;
      }
      const qtyNum = parseFloat(cleanParts[1] || '');
      const costNum = parseFloat(cleanParts[2] || '');
      const saleNum = parseFloat(cleanParts[3] || '');
      const barcodeOrSku = cleanParts[4] || null;
      const warranty = cleanParts[5] || null;

      extracted.push({
        productName,
        barcodeOrSku,
        quantity: !isNaN(qtyNum) && qtyNum > 0 ? qtyNum : 1,
        unit: 'PCS',
        unitCost: !isNaN(costNum) && costNum >= 0 ? costNum : null,
        lineDiscount: null,
        lineVatRate: defaultVatRate === '10' ? 10 : 0,
        lineTotal: null,
        warranty,
        confidence: 'high',
        uncertaintyReason: !isNaN(saleNum) && saleNum > 0 ? `__SALE__:${saleNum}` : null,
      });
    } else {
      // Single-line natural fallback e.g. "iPhone 15 Case x10 @ 1.500" or "USB-C Cable 5 2.000"
      const atMatch = line.match(/^(.+?)\s+[xX*](\d+(?:\.\d+)?)\s*[@]\s*(\d+(?:\.\d+)?)$/);
      if (atMatch) {
        extracted.push({
          productName: atMatch[1].trim(),
          barcodeOrSku: null,
          quantity: parseFloat(atMatch[2]) || 1,
          unit: 'PCS',
          unitCost: parseFloat(atMatch[3]),
          lineDiscount: null,
          lineVatRate: defaultVatRate === '10' ? 10 : 0,
          lineTotal: null,
          warranty: null,
          confidence: 'high',
          uncertaintyReason: null,
        });
      } else {
        const spaceNumMatch = line.match(/^(.+?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)$/);
        if (spaceNumMatch) {
          extracted.push({
            productName: spaceNumMatch[1].trim(),
            barcodeOrSku: null,
            quantity: parseFloat(spaceNumMatch[2]) || 1,
            unit: 'PCS',
            unitCost: parseFloat(spaceNumMatch[3]),
            lineDiscount: null,
            lineVatRate: defaultVatRate === '10' ? 10 : 0,
            lineTotal: null,
            warranty: null,
            confidence: 'high',
            uncertaintyReason: null,
          });
        } else {
          extracted.push({
            productName: line,
            barcodeOrSku: null,
            quantity: 1,
            unit: 'PCS',
            unitCost: null,
            lineDiscount: null,
            lineVatRate: defaultVatRate === '10' ? 10 : 0,
            lineTotal: null,
            warranty: null,
            confidence: 'medium',
            uncertaintyReason: null,
          });
        }
      }
    }
  }

  const matchedRows = matchExtractedItemsToCatalog({
    extractedItems: extracted,
    catalogProducts,
    shopId,
    defaultVatRate,
    startingIndex,
    mode: 'quick_paste',
  });

  // Restore optional explicit sale price if provided in CSV 4th column (never from purchase cost!)
  return matchedRows.map((row, idx) => {
    const ext = extracted[idx];
    if (ext?.uncertaintyReason?.startsWith('__SALE__:')) {
      const sVal = parseFloat(ext.uncertaintyReason.replace('__SALE__:', ''));
      return {
        ...row,
        salePriceInput: !isNaN(sVal) && sVal > 0 ? sVal.toFixed(3) : row.salePriceInput,
        uncertaintyReason: null,
      };
    }
    return row;
  });
}

/**
 * Generates compact <=120KB JPEG thumbnail dataUrl for image bills so Firestore shard stays well below 1MB.
 * PDF files or oversized images return undefined previewDataUrl while full original file is preserved in IndexedDB.
 */
export async function createCompactBillPreviewDataUrl(
  fileDataUrl: string,
  mimeType: string
): Promise<string | undefined> {
  if (!mimeType.startsWith('image/')) {
    return undefined;
  }
  if (fileDataUrl.length <= 120 * 1024) {
    return fileDataUrl;
  }
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return undefined;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 900;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(undefined);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const compressed = canvas.toDataURL('image/jpeg', 0.65);
        resolve(compressed.length <= 140 * 1024 ? compressed : undefined);
      } catch {
        resolve(undefined);
      }
    };
    img.onerror = () => resolve(undefined);
    img.src = fileDataUrl;
  });
}

export function buildAttachedBillMeta(params: {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  uploadedAt: string;
  previewDataUrl?: string;
  extractedSupplierName?: string | null;
  extractedBillNumber?: string | null;
  extractedBillDate?: string | null;
}): AttachedBillMeta {
  return {
    id: params.id,
    fileName: params.fileName,
    mimeType: params.mimeType,
    fileSize: params.fileSize,
    uploadedAt: params.uploadedAt,
    ...(params.previewDataUrl ? { previewDataUrl: params.previewDataUrl } : {}),
    extractedSupplierName: params.extractedSupplierName ?? null,
    extractedBillNumber: params.extractedBillNumber ?? null,
    extractedBillDate: params.extractedBillDate ?? null,
  };
}

export function buildPurchaseItemsForSave(params: {
  rows: QuickPurchaseRow[];
  supplierVatOn: boolean;
  vatPricingMode: 'exclusive' | 'inclusive';
}): Array<Omit<PurchaseItem, 'id'>> {
  const { rows, supplierVatOn, vatPricingMode } = params;
  return rows
    .filter((r) => r.name.trim().length > 0 && r.quantity > 0)
    .map((row) => {
      const calc = calculateQuickPurchaseRowAmounts(row, supplierVatOn, vatPricingMode);
      const parsedSale = parseFloat(row.salePriceInput);
      const hasExplicitSale = !isNaN(parsedSale) && parsedSale > 0;
      const imeisList =
        row.imeis && row.imeis.length > 0
          ? row.imeis
          : row.serialNo.trim()
          ? row.serialNo
              .split(/[\n,;]+/)
              .map((s) => s.trim())
              .filter(Boolean)
          : undefined;

      return {
        productId: row.productId,
        name: row.name.trim(),
        category: row.category || 'accessories',
        unit: row.unit || 'PCS',
        sku: row.sku.trim() || undefined,
        barcode: row.barcode.trim() || undefined,
        batchNo: row.batchNo.trim() || undefined,
        costPrice: calc.unitCostExclVat,
        unitPrice: calc.unitCostRaw,
        sellingPrice: hasExplicitSale ? roundBHD(parsedSale) : undefined,
        allowZeroSellingPrice: !hasExplicitSale,
        lineDiscount: calc.lineDiscount > 0 ? calc.lineDiscount : undefined,
        vatRate: calc.effectiveVatPercent,
        quantity: calc.quantity,
        total: calc.netExclVat,
        warranty: row.warranty.trim(), // blank stays blank (''), never auto-fills warranty
        imeis: imeisList,
      };
    });
}
