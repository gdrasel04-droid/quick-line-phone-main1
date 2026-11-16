import { Customer, Sale, SaleItem } from '../types';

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
  const qty = Math.max(0, Number(item.quantity) || 1);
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

  const taxFraction = Math.max(0, Number(taxRatePercent) || 0) / 100;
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
