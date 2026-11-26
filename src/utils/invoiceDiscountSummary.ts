import { Customer, Sale, SaleItem, StoreSettings } from '../types';
import { computeSaleLineVat, normalizeVatRatePercent } from './consignmentVat';

export function roundBHD(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Number(num.toFixed(3));
}

export interface ComputedSaleItemDiscount {
  grossAmount: number;
  discount: number;
  discountPercent: number;
  total: number;
}

/**
 * Computes per-item discount and discounted line total safely in 3-decimal BHD precision.
 * Supports fixed BHD amount or percentage discount, clamped to [0, grossAmount].
 */
export function calculateSaleItemAmounts(
  quantity: number,
  unitPrice: number,
  discountInput: number,
  discountType: 'fixed' | 'percent' = 'fixed'
): ComputedSaleItemDiscount {
  const qty = Math.max(0, Number(quantity) || 0);
  const price = Math.max(0, Number(unitPrice) || 0);
  const grossAmount = roundBHD(qty * price);
  const rawInput = Math.max(0, Number(discountInput) || 0);

  if (grossAmount <= 0 || rawInput <= 0) {
    return {
      grossAmount,
      discount: 0,
      discountPercent: 0,
      total: grossAmount,
    };
  }

  let discount = 0;
  let discountPercent = 0;

  if (discountType === 'percent') {
    const pct = Math.min(100, rawInput);
    discount = roundBHD(Math.min(grossAmount, (grossAmount * pct) / 100));
    discountPercent = Number(pct.toFixed(2));
  } else {
    discount = roundBHD(Math.min(grossAmount, rawInput));
    discountPercent = Number(((discount / grossAmount) * 100).toFixed(2));
  }

  const total = roundBHD(Math.max(0, grossAmount - discount));

  return {
    grossAmount,
    discount,
    discountPercent,
    total,
  };
}

/**
 * Recalculates an existing SaleItem's discount & total when quantity, unitPrice,
 * or stock source changes, preserving fixed vs percent discount mode.
 */
export function recalculateSaleItemWithDiscount(
  item: SaleItem,
  nextQty: number,
  nextUnitPrice: number
): Pick<SaleItem, 'subtotal' | 'discount' | 'discountType' | 'discountValue' | 'discountPercent' | 'total'> {
  const mode: 'fixed' | 'percent' = item.discountType === 'percent' ? 'percent' : 'fixed';
  const rawVal =
    typeof item.discountValue === 'number' && !Number.isNaN(item.discountValue)
      ? item.discountValue
      : mode === 'percent'
      ? Number(item.discountPercent || 0)
      : Number(item.discount || 0);

  const calc = calculateSaleItemAmounts(nextQty, nextUnitPrice, rawVal, mode);
  return {
    subtotal: calc.grossAmount,
    discount: calc.discount,
    discountType: mode,
    discountValue: rawVal > 0 ? rawVal : 0,
    discountPercent: calc.discountPercent,
    total: calc.total,
  };
}

export interface SaleItemDiscountDisplay {
  hasDiscount: boolean;
  qty: number;
  unitPrice: number;
  grossAmount: number;
  discountAmount: number;
  netAmount: number;
  grossIncVat: number;
  discountIncVat: number;
  netIncVat: number;
  percentFormatted: string;
  discountLabel: string;
}

/**
 * Formats an item's pre-discount gross, discount percentage/label, and final discounted amount
 * consistently across Thermal 58mm, Thermal 80mm, A4, PDF, and WhatsApp PNG.
 */
export function getSaleItemDiscountDisplay(
  item: SaleItem,
  taxRatePercent: number = 0
): SaleItemDiscountDisplay {
  const rawQty = Number(item.quantity);
  const qty = Number.isFinite(rawQty) ? Math.max(0, rawQty) : 1;
  const unitPrice = Math.max(0, Number(item.unitPrice) || 0);
  const grossAmount = roundBHD(qty * unitPrice);
  const rawDisc = Math.max(0, Number(item.discount) || 0);
  const discountAmount = roundBHD(Math.min(grossAmount > 0 ? grossAmount : rawDisc, rawDisc));
  const hasDiscount = discountAmount > 0.0001;
  const netAmount = roundBHD(
    Math.max(
      0,
      typeof item.total === 'number' && !Number.isNaN(item.total)
        ? item.total
        : grossAmount - discountAmount
    )
  );

  const baseRate = normalizeVatRatePercent(taxRatePercent);
  const normalizedItemRate = normalizeVatRatePercent(item.taxRate);
  const effectiveTaxRate =
    baseRate <= 0 || item.vatApplicable === false || item.taxRate === 0
      ? 0
      : normalizedItemRate > 0
      ? normalizedItemRate
      : baseRate;
  const taxFraction = effectiveTaxRate / 100;
  const grossIncVat = roundBHD(grossAmount * (1 + taxFraction));
  const netIncVat = roundBHD(netAmount * (1 + taxFraction));
  const discountIncVat = roundBHD(Math.max(0, grossIncVat - netIncVat));

  const pct =
    typeof item.discountPercent === 'number' &&
    !Number.isNaN(item.discountPercent) &&
    item.discountPercent > 0
      ? item.discountPercent
      : grossAmount > 0 && hasDiscount
      ? Number(((discountAmount / grossAmount) * 100).toFixed(2))
      : 0;

  let percentFormatted = '';
  if (pct > 0) {
    const roundedInt = Math.round(pct);
    percentFormatted =
      Math.abs(pct - roundedInt) < 0.05
        ? `${roundedInt}%`
        : `${Number(pct.toFixed(1))}%`;
  }

  const discountLabel =
    hasDiscount && percentFormatted ? `Disc.(${percentFormatted})` : 'Disc.';

  return {
    hasDiscount,
    qty,
    unitPrice,
    grossAmount,
    discountAmount,
    netAmount,
    grossIncVat,
    discountIncVat,
    netIncVat,
    percentFormatted,
    discountLabel,
  };
}

export interface InvoiceSummaryMetrics {
  totalQty: number;
  received: number;
  balance: number;
  previousBalance: number;
  currentBalance: number;
  youSaved: number;
}

/**
 * Resolves exact display summary metrics for an invoice without mutating accounting state:
 * - Received: actual amount received on this invoice
 * - Balance: remaining due on this invoice
 * - Previous Balance: customer's prior due balance before this invoice
 * - Current Balance: customer's due balance including this invoice
 * - You Saved: total discount saved by the customer through item-level discounts
 */
export function getInvoiceSummaryMetrics(
  sale?: Sale | null,
  customerInfo?: Customer | null,
  customers?: Customer[],
  sales?: Sale[]
): InvoiceSummaryMetrics {
  if (!sale) {
    return {
      totalQty: 0,
      received: 0,
      balance: 0,
      previousBalance: 0,
      currentBalance: 0,
      youSaved: 0,
    };
  }

  const totalQty = (sale.items || []).reduce((sum, it) => sum + (Number(it.quantity) || 0), 0);
  const received = roundBHD(Math.max(0, Number(sale.paidAmount) || 0));
  const balance = roundBHD(Math.max(0, Number(sale.dueAmount) || 0));
  const youSaved = roundBHD(
    (sale.items || []).reduce((sum, it) => sum + Math.max(0, Number(it.discount) || 0), 0)
  );

  // Use snapshotted balance fields saved on the invoice when available
  if (
    typeof sale.previousCustomerBalance === 'number' &&
    !Number.isNaN(sale.previousCustomerBalance)
  ) {
    const previousBalance = roundBHD(Math.max(0, sale.previousCustomerBalance));
    const currentBalance =
      typeof sale.currentCustomerBalance === 'number' &&
      !Number.isNaN(sale.currentCustomerBalance)
        ? roundBHD(Math.max(0, sale.currentCustomerBalance))
        : roundBHD(previousBalance + balance);

    return {
      totalQty,
      received,
      balance,
      previousBalance,
      currentBalance,
      youSaved,
    };
  }

  // Fallback for older historical invoices without snapshotted customer balance
  const custNameLower = (sale.customerName || '').trim().toLowerCase();
  const isWalkIn =
    (!sale.customerId || sale.customerId === 'cust_walkin') &&
    (!custNameLower || custNameLower === 'walk-in customer' || custNameLower === 'walk-in customer (general)');

  if (isWalkIn) {
    return {
      totalQty,
      received,
      balance,
      previousBalance: 0,
      currentBalance: balance,
      youSaved,
    };
  }

  const matchedCust =
    customerInfo ||
    (customers || []).find(
      (c) =>
        (sale.customerId && c.id === sale.customerId) ||
        (custNameLower && c.name && c.name.trim().toLowerCase() === custNameLower)
    );

  let previousBalance = 0;

  if (Array.isArray(sales) && sales.length > 0) {
    const thisDate = sale.date || sale.createdAt || '';
    const otherUnpaidSalesForCustomer = sales.filter((other) => {
      if (!other || other.status === 'refunded') return false;
      if (other.id === sale.id || other.invoiceNumber === sale.invoiceNumber) return false;
      if ((other.dueAmount || 0) <= 0.0001) return false;
      if (sale.shopId && other.shopId && other.shopId !== sale.shopId) return false;

      const sameCustById =
        Boolean(sale.customerId && other.customerId && other.customerId === sale.customerId) ||
        Boolean(matchedCust?.id && other.customerId === matchedCust.id);
      const otherNameLower = (other.customerName || '').trim().toLowerCase();
      const sameCustByName = Boolean(custNameLower && otherNameLower === custNameLower);
      if (!sameCustById && !sameCustByName) return false;

      const otherDate = other.date || other.createdAt || '';
      if (thisDate && otherDate && otherDate > thisDate) {
        return false;
      }
      return true;
    });

    previousBalance = roundBHD(
      otherUnpaidSalesForCustomer.reduce((sum, s) => sum + Math.max(0, Number(s.dueAmount) || 0), 0)
    );
  } else if (matchedCust) {
    const custDue = Number(matchedCust.dueBalance ?? matchedCust.balanceDue ?? 0) || 0;
    previousBalance = roundBHD(Math.max(0, custDue - balance));
  }

  const currentBalance = roundBHD(Math.max(0, previousBalance + balance));

  return {
    totalQty,
    received,
    balance,
    previousBalance,
    currentBalance,
    youSaved,
  };
}

export interface SaleVatPresentation {
  isVatApplied: boolean;
  taxRatePercent: number;
  isRepairInvoice: boolean;
}

/**
 * Determines VAT display/calculation state for a saved invoice without letting later
 * shop VAT toggles alter historical invoices (neither hiding VAT on old VAT-ON invoices
 * nor injecting phantom VAT columns onto historical VAT-OFF invoices).
 */
export function resolveSaleVatPresentation(
  sale?: Sale | null,
  settings?: Partial<StoreSettings> | null
): SaleVatPresentation {
  const settingsVatEnabled =
    settings?.vatEnabled !== false && settings?.enableVat !== false;
  const settingsRate = settingsVatEnabled
    ? normalizeVatRatePercent(settings?.taxRate ?? 10) || 10
    : 0;

  if (!sale) {
    return {
      isVatApplied: settingsVatEnabled && settingsRate > 0,
      taxRatePercent: settingsRate,
      isRepairInvoice: false,
    };
  }

  const isRepairInvoice = sale.invoiceType === 'repair';
  const saleTaxAmt = roundBHD(Math.max(0, Number(sale.taxAmount) || 0));
  const saleRate = normalizeVatRatePercent(sale.taxRate);
  const items = Array.isArray(sale.items) ? sale.items : [];
  const itemWithVat = items.find(
    (it) =>
      it.vatApplicable === true ||
      (Number(it.taxAmount) || 0) > 0.0001 ||
      normalizeVatRatePercent(it.taxRate) > 0
  );

  const isVatApplied =
    saleTaxAmt > 0.0001 || saleRate > 0 || Boolean(itemWithVat);

  if (!isVatApplied) {
    return {
      isVatApplied: false,
      taxRatePercent: 0,
      isRepairInvoice,
    };
  }

  let resolvedRate = saleRate;
  if (resolvedRate <= 0 && itemWithVat) {
    resolvedRate = normalizeVatRatePercent(itemWithVat.taxRate);
  }
  if (resolvedRate <= 0 && saleTaxAmt > 0) {
    const netBase = roundBHD(
      Math.max(0, (Number(sale.subtotal) || 0) - (Number(sale.discount) || 0))
    );
    if (netBase > 0) {
      const implied = (saleTaxAmt / netBase) * 100;
      const fallbackRef = settingsRate > 0 ? settingsRate : 10;
      resolvedRate =
        Math.abs(implied - fallbackRef) < 0.25
          ? fallbackRef
          : Number(implied.toFixed(2));
    }
  }
  if (resolvedRate <= 0) {
    resolvedRate = settingsRate > 0 ? settingsRate : 10;
  }

  return {
    isVatApplied: true,
    taxRatePercent: resolvedRate,
    isRepairInvoice,
  };
}

export interface ComputedSaleInvoiceTotals {
  items: SaleItem[];
  subtotal: number;
  discount: number;
  discountType: 'fixed' | 'percent';
  additionalCharges: number;
  taxableAmount: number;
  taxRate: number;
  taxAmount: number;
  grandTotal: number;
}

/**
 * Authoritative invoice calculation across cart lines, item discounts, header discount
 * (with exact 3-decimal BHD reconciliation so sum of line taxable amounts == taxableAmount),
 * and Bahrain VAT rules.
 */
export function computeSaleInvoiceTotals(params: {
  items: SaleItem[];
  discountInput?: number;
  discountType?: 'fixed' | 'percent';
  additionalChargesInput?: number;
  vatEnabled: boolean;
  defaultTaxRatePercent: number;
}): ComputedSaleInvoiceTotals {
  const safeItems = Array.isArray(params.items) ? params.items : [];
  const dType: 'fixed' | 'percent' = params.discountType === 'percent' ? 'percent' : 'fixed';
  const shopRate = params.vatEnabled
    ? normalizeVatRatePercent(params.defaultTaxRatePercent)
    : 0;
  const activeVat = params.vatEnabled && shopRate > 0;

  // 1. Normalize line amounts
  const lineBases = safeItems.map((it) => {
    const rawQty = Number(it.quantity);
    const qty = Number.isFinite(rawQty) ? Math.max(0, rawQty) : 0;
    const price = roundBHD(Math.max(0, Number(it.unitPrice) || 0));
    const mode: 'fixed' | 'percent' = it.discountType === 'percent' ? 'percent' : 'fixed';
    const rawVal =
      typeof it.discountValue === 'number' && !Number.isNaN(it.discountValue)
        ? Math.max(0, it.discountValue)
        : mode === 'percent'
        ? Math.max(0, Number(it.discountPercent || 0))
        : Math.max(0, Number(it.discount || 0));
    const calc = calculateSaleItemAmounts(qty, price, rawVal, mode);
    return {
      original: it,
      qty,
      price,
      mode,
      rawVal,
      calc,
    };
  });

  const subtotal = roundBHD(
    lineBases.reduce((sum, entry) => sum + entry.calc.total, 0)
  );

  // 2. Clamp header discount cleanly
  const rawHeaderDisc = Math.max(0, Number(params.discountInput) || 0);
  const discount =
    dType === 'percent'
      ? roundBHD((subtotal * Math.min(100, rawHeaderDisc)) / 100)
      : roundBHD(Math.min(subtotal, rawHeaderDisc));

  const taxableAmount = roundBHD(Math.max(0, subtotal - discount));

  // 3. Distribute header discount proportionally with exact BHD residual reconciliation
  const proratedDiscounts = lineBases.map((entry) =>
    discount > 0 && subtotal > 0
      ? roundBHD((entry.calc.total * discount) / subtotal)
      : 0
  );

  if (lineBases.length > 0 && discount > 0 && subtotal > 0) {
    const sumProrated = roundBHD(proratedDiscounts.reduce((s, d) => s + d, 0));
    const discDiff = roundBHD(discount - sumProrated);
    if (Math.abs(discDiff) >= 0.0005) {
      let largestIdx = 0;
      for (let i = 1; i < lineBases.length; i++) {
        if (lineBases[i].calc.total > lineBases[largestIdx].calc.total) {
          largestIdx = i;
        }
      }
      proratedDiscounts[largestIdx] = roundBHD(
        Math.min(
          lineBases[largestIdx].calc.total,
          Math.max(0, proratedDiscounts[largestIdx] + discDiff)
        )
      );
    }
  }

  // 4. Compute line VAT
  let sumTax = 0;
  const computedItems: SaleItem[] = lineBases.map((entry, idx) => {
    const it = entry.original;
    const lineTaxableNet = roundBHD(
      Math.max(0, entry.calc.total - proratedDiscounts[idx])
    );
    const normalizedItemRate = normalizeVatRatePercent(it.taxRate);
    const isVatItem =
      activeVat &&
      it.vatApplicable !== false &&
      (it.taxRate === undefined ? shopRate : normalizedItemRate) > 0;
    const effectiveLineRate = isVatItem
      ? normalizedItemRate > 0
        ? normalizedItemRate
        : shopRate
      : 0;
    const lineVat = computeSaleLineVat({
      netLineTotal: lineTaxableNet,
      vatApplicable: isVatItem,
      taxRate: effectiveLineRate,
    });
    sumTax = roundBHD(sumTax + lineVat.taxAmount);

    return {
      ...it,
      quantity: entry.qty,
      unitPrice: entry.price,
      subtotal: entry.calc.grossAmount,
      discount: entry.calc.discount,
      discountType: entry.mode,
      discountValue: entry.rawVal > 0 ? entry.rawVal : 0,
      discountPercent: entry.calc.discountPercent,
      total: entry.calc.total,
      vatApplicable: lineVat.vatApplicable,
      taxRate: lineVat.taxRate,
      taxableAmount: lineVat.taxableAmount,
      taxAmount: lineVat.taxAmount,
      totalInclVat: lineVat.totalInclVat,
      sellingVatMode: !lineVat.vatApplicable
        ? 'exempt'
        : it.sellingVatMode === 'inclusive'
        ? 'inclusive'
        : 'exclusive',
    };
  });

  const taxAmount = activeVat ? roundBHD(sumTax) : 0;
  const additionalCharges = roundBHD(Math.max(0, Number(params.additionalChargesInput) || 0));
  const grandTotal = roundBHD(taxableAmount + taxAmount + additionalCharges);

  return {
    items: computedItems,
    subtotal,
    discount,
    discountType: dType,
    additionalCharges,
    taxableAmount,
    taxRate: activeVat ? shopRate : 0,
    taxAmount,
    grandTotal,
  };
}

/**
 * Computes effective net sales revenue excluding Output VAT and Card POS processing fees
 * for accounting P&L, Item-Wise Profit, and Balance Sheet calculations.
 */
export function getSaleEffectiveRevenue(sale?: Sale | null): number {
  if (!sale || sale.status === 'refunded') return 0;
  const gross = Number(sale.grandTotal || 0);
  const vat = Number(sale.taxAmount || 0);
  const cardFee = typeof sale.cardFeeAmount === 'number' && sale.cardFeeAmount > 0 ? sale.cardFeeAmount : 0;
  return roundBHD(Math.max(0, gross - vat - cardFee));
}

/**
 * Computes authoritative FIFO cost of goods sold for a sale (including batch allocations when available).
 */
export function getSaleActualCost(sale?: Sale | null): number {
  if (!sale || sale.status === 'refunded') return 0;
  const items = Array.isArray(sale.items) ? sale.items : [];
  if (items.length === 0) {
    return typeof sale.totalCost === 'number' && !Number.isNaN(sale.totalCost)
      ? roundBHD(Math.max(0, sale.totalCost))
      : 0;
  }
  const sumCost = items.reduce((sum, it) => {
    const qty = Math.max(0, Number(it.quantity) || 0);
    if (Array.isArray(it.batchAllocations) && it.batchAllocations.length > 0) {
      return (
        sum +
        it.batchAllocations.reduce(
          (bSum, b) => bSum + Number(b.quantity || 0) * Number(b.unitCost || 0),
          0
        )
      );
    }
    if (typeof it.totalCost === 'number' && !Number.isNaN(it.totalCost) && it.totalCost >= 0) {
      return sum + it.totalCost;
    }
    const uCost = Number(it.unitCost ?? it.purchasePrice ?? 0) || 0;
    return sum + uCost * qty;
  }, 0);
  return roundBHD(Math.max(0, sumCost));
}

/**
 * Computes gross profit for a sale (Net Revenue Excl. VAT & Card Fee minus FIFO Cost).
 */
export function getSaleGrossProfit(sale?: Sale | null): number {
  if (!sale || sale.status === 'refunded') return 0;
  return roundBHD(getSaleEffectiveRevenue(sale) - getSaleActualCost(sale));
}

