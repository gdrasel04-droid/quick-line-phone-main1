export type ConsignmentVatMode = 'exclusive' | 'inclusive' | 'exempt';

export const roundBHD = (val: number): number => {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Number(num.toFixed(3));
};

/**
 * Normalizes VAT rates expressed either as percentage (e.g. 10 -> 10)
 * or legacy decimal fraction (e.g. 0.1 -> 10).
 */
export function normalizeVatRatePercent(rawRate: unknown): number {
  const rate = Number(rawRate);
  if (!Number.isFinite(rate) || rate <= 0) return 0;
  return rate < 1 ? Number((rate * 100).toFixed(2)) : Number(rate.toFixed(2));
}

export interface ConsignmentPurchaseVatBreakdown {
  quantity: number;
  vatApplicable: boolean;
  vatMode: ConsignmentVatMode;
  vatRate: number;
  unitCostExclVat: number;
  purchaseVatPerUnit: number;
  unitCostInclVat: number;
  totalPurchaseExclVat: number;
  totalPurchaseVat: number;
  totalPurchaseInclVat: number;
}

export function computeConsignmentPurchaseVat(params: {
  quantity: number;
  enteredUnitCost: number;
  vatApplicable?: boolean;
  vatMode?: ConsignmentVatMode;
  vatRate?: number;
}): ConsignmentPurchaseVatBreakdown {
  const quantity = Math.max(0, Math.round(Number(params.quantity) || 0));
  const entered = Math.max(0, Number(params.enteredUnitCost) || 0);

  const vatMode: ConsignmentVatMode =
    params.vatApplicable === false || params.vatMode === 'exempt'
      ? 'exempt'
      : params.vatMode === 'inclusive'
      ? 'inclusive'
      : params.vatApplicable === true
      ? params.vatMode || 'exclusive'
      : 'exempt';

  const vatRate =
    vatMode === 'exempt'
      ? 0
      : normalizeVatRatePercent(params.vatRate !== undefined ? params.vatRate : 10);

  const vatApplicable = vatMode !== 'exempt' && vatRate > 0;
  const effectiveRate = vatApplicable ? vatRate : 0;

  if (!vatApplicable || effectiveRate <= 0) {
    const unitCost = roundBHD(entered);
    const total = roundBHD(unitCost * quantity);
    return {
      quantity,
      vatApplicable: false,
      vatMode: 'exempt',
      vatRate: 0,
      unitCostExclVat: unitCost,
      purchaseVatPerUnit: 0,
      unitCostInclVat: unitCost,
      totalPurchaseExclVat: total,
      totalPurchaseVat: 0,
      totalPurchaseInclVat: total,
    };
  }

  const divisor = 1 + effectiveRate / 100;

  if (vatMode === 'inclusive') {
    const unitCostInclVat = roundBHD(entered);
    const totalPurchaseInclVat = roundBHD(unitCostInclVat * quantity);
    const totalPurchaseExclVat = roundBHD(totalPurchaseInclVat / divisor);
    const totalPurchaseVat = roundBHD(Math.max(0, totalPurchaseInclVat - totalPurchaseExclVat));
    const unitCostExclVat = roundBHD(unitCostInclVat / divisor);
    const purchaseVatPerUnit = roundBHD(Math.max(0, unitCostInclVat - unitCostExclVat));
    return {
      quantity,
      vatApplicable: true,
      vatMode: 'inclusive',
      vatRate: effectiveRate,
      unitCostExclVat,
      purchaseVatPerUnit,
      unitCostInclVat,
      totalPurchaseExclVat,
      totalPurchaseVat,
      totalPurchaseInclVat,
    };
  }

  // VAT-exclusive purchase price
  const unitCostExclVat = roundBHD(entered);
  const totalPurchaseExclVat = roundBHD(unitCostExclVat * quantity);
  const totalPurchaseVat = roundBHD((totalPurchaseExclVat * effectiveRate) / 100);
  const totalPurchaseInclVat = roundBHD(totalPurchaseExclVat + totalPurchaseVat);
  const purchaseVatPerUnit = roundBHD((unitCostExclVat * effectiveRate) / 100);
  const unitCostInclVat = roundBHD(unitCostExclVat + purchaseVatPerUnit);

  return {
    quantity,
    vatApplicable: true,
    vatMode: 'exclusive',
    vatRate: effectiveRate,
    unitCostExclVat,
    purchaseVatPerUnit,
    unitCostInclVat,
    totalPurchaseExclVat,
    totalPurchaseVat,
    totalPurchaseInclVat,
  };
}

export interface ConsignmentSellingVatBreakdown {
  vatApplicable: boolean;
  vatMode: ConsignmentVatMode;
  vatRate: number;
  sellingPriceExclVat: number;
  sellingVatPerUnit: number;
  sellingPriceInclVat: number;
}

export function computeConsignmentSellingVat(params: {
  enteredSellingPrice: number;
  sellingVatApplicable?: boolean;
  sellingVatMode?: ConsignmentVatMode;
  vatRate?: number;
  shopVatEnabled?: boolean;
}): ConsignmentSellingVatBreakdown {
  const entered = Math.max(0, Number(params.enteredSellingPrice) || 0);
  const shopEnabled = params.shopVatEnabled !== false;
  const rawRate = normalizeVatRatePercent(params.vatRate !== undefined ? params.vatRate : 10);

  const requestedMode: ConsignmentVatMode =
    !shopEnabled || params.sellingVatApplicable === false || params.sellingVatMode === 'exempt' || rawRate <= 0
      ? 'exempt'
      : params.sellingVatMode === 'inclusive'
      ? 'inclusive'
      : 'exclusive';

  if (requestedMode === 'exempt') {
    const cleanPrice = roundBHD(entered);
    return {
      vatApplicable: false,
      vatMode: 'exempt',
      vatRate: 0,
      sellingPriceExclVat: cleanPrice,
      sellingVatPerUnit: 0,
      sellingPriceInclVat: cleanPrice,
    };
  }

  const divisor = 1 + rawRate / 100;
  if (requestedMode === 'inclusive') {
    const sellingPriceInclVat = roundBHD(entered);
    const sellingPriceExclVat = roundBHD(sellingPriceInclVat / divisor);
    const sellingVatPerUnit = roundBHD(Math.max(0, sellingPriceInclVat - sellingPriceExclVat));
    return {
      vatApplicable: true,
      vatMode: 'inclusive',
      vatRate: rawRate,
      sellingPriceExclVat,
      sellingVatPerUnit,
      sellingPriceInclVat,
    };
  }

  const sellingPriceExclVat = roundBHD(entered);
  const sellingVatPerUnit = roundBHD((sellingPriceExclVat * rawRate) / 100);
  const sellingPriceInclVat = roundBHD(sellingPriceExclVat + sellingVatPerUnit);
  return {
    vatApplicable: true,
    vatMode: 'exclusive',
    vatRate: rawRate,
    sellingPriceExclVat,
    sellingVatPerUnit,
    sellingPriceInclVat,
  };
}

export interface SaleLineVatBreakdown {
  vatApplicable: boolean;
  taxRate: number;
  taxableAmount: number;
  taxAmount: number;
  totalInclVat: number;
}

export function computeSaleLineVat(params: {
  netLineTotal: number;
  vatApplicable?: boolean;
  taxRate?: number;
}): SaleLineVatBreakdown {
  const net = roundBHD(Math.max(0, Number(params.netLineTotal) || 0));
  const rate =
    params.vatApplicable === false
      ? 0
      : normalizeVatRatePercent(params.taxRate !== undefined ? params.taxRate : 0);
  const vatApplicable = params.vatApplicable !== false && rate > 0;
  if (!vatApplicable) {
    return {
      vatApplicable: false,
      taxRate: 0,
      taxableAmount: net,
      taxAmount: 0,
      totalInclVat: net,
    };
  }
  const taxAmount = roundBHD((net * rate) / 100);
  return {
    vatApplicable: true,
    taxRate: rate,
    taxableAmount: net,
    taxAmount,
    totalInclVat: roundBHD(net + taxAmount),
  };
}
