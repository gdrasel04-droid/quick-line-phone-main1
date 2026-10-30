import {
  Product,
  ProductCategoryItem,
  ProductBrand,
  ProductIMEI,
  IMEIPhone,
  AccessoryItem,
  Customer,
  Supplier,
  RepairTicket,
  RepairStatus,
  RepairPartRecord,
  Sale,
  SaleItem,
  SaleItemRecord,
  PurchaseOrder,
  PurchaseItem,
  Expense,
  PaymentTransaction,
  PaymentMethod,
  InvoiceRecord,
  UserStaff,
  StockMovement,
  StoreSettings,
  CloudDatabaseConfig,
  HeldCart,
  OutstandingDueRecord,
  Salesman,
  SalesmanRemittance,
  CashHandover,
  CashBankTransaction,
  CashBankSummary,
  CashBankSource,
  CashBankDirection,
  CashBankTransactionType,
  ConsignmentStockItem,
  ConsignmentSaleLink,
  ConsignmentSettlement,
  ConsignmentSettlementItem,
  ConsignmentStockLog,
  ShopBranch,
  ModuleId,
} from '../types';
import {
  initialProducts,
  initialCategories,
  initialBrands,
  initialIMEIPhones,
  initialAccessories,
  initialCustomers,
  initialSuppliers,
  initialRepairTickets,
  initialRepairParts,
  initialSales,
  initialSaleItems,
  initialPurchases,
  initialPurchaseItems,
  initialExpenses,
  initialPaymentTransactions,
  initialInvoices,
  initialStaff,
  initialStockMovements,
  initialStoreSettings,
  initialCloudConfig,
} from './mockData';
import { doc, runTransaction } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { sanitizeForFirestore } from '../utils/firestoreSanitizer';

export interface DeletionMarker {
  id: string;
  collection: string;
  shopId: string;
  deletedAt: string;
  deletedBy?: string;
  secondaryKey?: string;
}

// 18 Collections State Definition
export interface DatabaseState {
  // Table 1: products
  products: Product[];
  // Table 2: product_categories
  product_categories: ProductCategoryItem[];
  // Table 3: product_brands
  product_brands: ProductBrand[];
  // Table 4: product_imei
  product_imei: ProductIMEI[];
  // Table 5: purchases
  purchases: PurchaseOrder[];
  // Table 6: purchase_items
  purchase_items: PurchaseItem[];
  // Table 7: sales
  sales: Sale[];
  // Table 8: sale_items
  sale_items: SaleItemRecord[];
  // Table 9: customers
  customers: Customer[];
  // Table 10: suppliers
  suppliers: Supplier[];
  // Table 11: repairs
  repairs: RepairTicket[];
  // Table 12: repair_parts
  repair_parts: RepairPartRecord[];
  // Table 13: expenses
  expenses: Expense[];
  // Table 14: payments
  payments: PaymentTransaction[];
  // Table 15: invoices
  invoices: InvoiceRecord[];
  // Table 16: users
  users: UserStaff[];
  // Table 17: stock_movements
  stock_movements: StockMovement[];
  // Table 18: settings
  settings: StoreSettings;
  // Multi-shop / Branch locations (Managed by Super Admin)
  branches?: ShopBranch[];
  activeShopId?: string;
  // Field Salesmen
  salesmen: Salesman[];

  // Cash & Bank Opening Balances (Admin Configured)
  cashOpeningBalance: number;
  bankOpeningBalance: number;
  cashOpeningBalanceSetBy?: string;
  bankOpeningBalanceSetBy?: string;
  cashOpeningBalanceDate?: string;
  bankOpeningBalanceDate?: string;

  // Compatibility aliases for existing UI components
  imeiPhones: ProductIMEI[];
  repairTickets: RepairTicket[];
  staff: UserStaff[];
  accessories: AccessoryItem[];
  cloudConfig: CloudDatabaseConfig;
  activeUserId: string;
  heldCarts: HeldCart[];
  held_sales: HeldCart[];

  // Consignment Module Collections
  consignment_stocks: ConsignmentStockItem[];
  consignment_sales: ConsignmentSaleLink[];
  consignment_settlements: ConsignmentSettlement[];
  consignment_logs: ConsignmentStockLog[];

  // Permanent Deletion Tombstone Tracking
  deleted_markers?: DeletionMarker[];
}

const STORAGE_KEY = 'quick_line_phone_db_v2';
const DELETED_MARKERS_KEY = 'quickline_deleted_markers_v1';

export const formatBHD = (amount: number): string => {
  const safeNum = isNaN(amount) ? 0 : amount;
  return `${safeNum.toFixed(3)} BD`;
};

const ONES_WORDS = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS_WORDS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function integerToEnglishWords(n: number): string {
  const num = Math.floor(Math.abs(n));
  if (num === 0) return 'Zero';

  const convertBelowThousand = (val: number): string => {
    const parts: string[] = [];
    if (val >= 100) {
      parts.push(`${ONES_WORDS[Math.floor(val / 100)]} Hundred`);
      val %= 100;
    }
    if (val >= 20) {
      const ten = TENS_WORDS[Math.floor(val / 10)];
      const one = ONES_WORDS[val % 10];
      parts.push(one ? `${ten} ${one}` : ten);
    } else if (val > 0) {
      parts.push(ONES_WORDS[val]);
    }
    return parts.join(' ');
  };

  const scales = ['', 'Thousand', 'Million', 'Billion'];
  let rem = num;
  let scaleIdx = 0;
  const chunks: string[] = [];

  while (rem > 0 && scaleIdx < scales.length) {
    const chunk = rem % 1000;
    if (chunk > 0) {
      const chunkWords = convertBelowThousand(chunk);
      const scaleLabel = scales[scaleIdx];
      chunks.unshift(scaleLabel ? `${chunkWords} ${scaleLabel}` : chunkWords);
    }
    rem = Math.floor(rem / 1000);
    scaleIdx++;
  }

  return chunks.join(' ');
}

export const formatAmountInWords = (amount: number, currency: string = 'BHD'): string => {
  const safeAmount = isNaN(amount) ? 0 : Math.max(0, amount);
  const upperCurr = (currency || 'BHD').trim().toUpperCase();

  if (upperCurr === 'BDT' || upperCurr === 'TK' || upperCurr === 'TAKA') {
    const whole = Math.floor(safeAmount + 1e-6);
    const paisa = Math.round((safeAmount - whole) * 100);
    const mainWords = `${integerToEnglishWords(whole)} Taka`;
    if (paisa > 0) {
      return `${mainWords} and ${integerToEnglishWords(paisa)} Paisa Only.`;
    }
    return `${mainWords} Only.`;
  }

  // Default Bahraini Dinar (3 decimal places = 1000 Fils)
  const whole = Math.floor(safeAmount + 1e-6);
  const fils = Math.round((safeAmount - whole) * 1000);
  const unitLabel = upperCurr === 'USD' ? 'Dollars' : 'Bahraini Dinar';
  const subLabel = upperCurr === 'USD' ? 'Cents' : 'Fils';
  const mainWords = `${integerToEnglishWords(whole)} ${unitLabel}`;
  if (fils > 0) {
    return `${mainWords} and ${integerToEnglishWords(fils)} ${subLabel} Only.`;
  }
  return `${mainWords} Only.`;
};

export interface SaleConsignmentBreakdown {
  consignmentSalesTotal: number;
  consignmentCostTotal: number;
  consignmentProfitTotal: number;
  consignmentUnitsSold: number;
  shopOwnedSalesTotal: number;
  shopOwnedCostTotal: number;
  shopOwnedProfitTotal: number;
  hasConsignmentItems: boolean;
}

export const getSaleConsignmentBreakdown = (sale: Sale): SaleConsignmentBreakdown => {
  let consignmentSalesTotal = 0;
  let consignmentCostTotal = 0;
  let consignmentUnitsSold = 0;
  let shopOwnedSalesTotal = 0;
  let shopOwnedCostTotal = 0;

  if (sale && Array.isArray(sale.items)) {
    sale.items.forEach((it) => {
      const qty = Number(it.quantity) || 1;
      const lineTotal = typeof it.total === 'number' ? it.total : (Number(it.unitPrice) || 0) * qty;
      const uCost =
        typeof it.unitCost === 'number'
          ? it.unitCost
          : typeof (it as any).purchasePrice === 'number'
          ? (it as any).purchasePrice
          : 0;
      const lineCost = uCost * qty;

      if (it.stockType === 'consignment' || Boolean(it.consignmentStockId)) {
        consignmentSalesTotal += lineTotal;
        consignmentCostTotal += lineCost;
        consignmentUnitsSold += qty;
      } else {
        shopOwnedSalesTotal += lineTotal;
        shopOwnedCostTotal += lineCost;
      }
    });
  }

  consignmentSalesTotal = Number(consignmentSalesTotal.toFixed(3));
  consignmentCostTotal = Number(consignmentCostTotal.toFixed(3));
  const consignmentProfitTotal = Number((consignmentSalesTotal - consignmentCostTotal).toFixed(3));
  shopOwnedSalesTotal = Number(shopOwnedSalesTotal.toFixed(3));
  shopOwnedCostTotal = Number(shopOwnedCostTotal.toFixed(3));
  const shopOwnedProfitTotal = Number((shopOwnedSalesTotal - shopOwnedCostTotal).toFixed(3));

  return {
    consignmentSalesTotal,
    consignmentCostTotal,
    consignmentProfitTotal,
    consignmentUnitsSold,
    shopOwnedSalesTotal,
    shopOwnedCostTotal,
    shopOwnedProfitTotal,
    hasConsignmentItems: consignmentUnitsSold > 0,
  };
};

// Main Shop Total Sales contribution:
// - Normal items contribute their full sale amount.
// - If Card POS Fee is applied, net sales = gross total - cardFeeAmount (deducted exactly once).
// - Consignment items contribute ONLY their Consignment Profit (Selling Price - Supplier Cost).
// - Customer invoice (sale.grandTotal) still displays the full invoice amount to the customer.
export const getSaleRevenue = (sale: Sale): number => {
  if (!sale) return 0;
  const cardFee = typeof sale.cardFeeAmount === 'number' && sale.cardFeeAmount > 0 ? sale.cardFeeAmount : 0;
  const breakdown = getSaleConsignmentBreakdown(sale);
  if (breakdown.hasConsignmentItems) {
    return Number(Math.max(0, (sale.grandTotal || 0) - breakdown.consignmentCostTotal - cardFee).toFixed(3));
  }
  return Number(Math.max(0, (sale.grandTotal || 0) - cardFee).toFixed(3));
};

// Main Shop COGS:
// - Consignment supplier cost must NEVER be added to normal shop COGS.
export const getSaleCost = (sale: Sale): number => {
  if (!sale) return 0;
  const breakdown = getSaleConsignmentBreakdown(sale);
  if (breakdown.hasConsignmentItems) {
    return breakdown.shopOwnedCostTotal;
  }
  if (typeof sale.totalCost === 'number' && !isNaN(sale.totalCost) && sale.totalCost >= 0) {
    return sale.totalCost;
  }
  if (Array.isArray(sale.items) && sale.items.length > 0) {
    return sale.items.reduce((sum, it) => {
      const uCost = typeof it.unitCost === 'number' ? it.unitCost : (typeof (it as any).purchasePrice === 'number' ? (it as any).purchasePrice : 0);
      return sum + (uCost * (it.quantity || 1));
    }, 0);
  }
  return 0;
};

// Main Shop Total Profit:
// - Includes normal item profit + consignment profit (never double-counted).
// - Deducts Card POS Fee exactly once from net profit if applied.
export const getSaleProfit = (sale: Sale): number => {
  if (!sale) return 0;
  const breakdown = getSaleConsignmentBreakdown(sale);
  if (breakdown.hasConsignmentItems) {
    return Number((getSaleRevenue(sale) - breakdown.shopOwnedCostTotal).toFixed(3));
  }
  if (typeof sale.grossProfit === 'number' && !isNaN(sale.grossProfit)) {
    return sale.grossProfit;
  }
  const cost = getSaleCost(sale);
  const cardFee = typeof sale.cardFeeAmount === 'number' && sale.cardFeeAmount > 0 ? sale.cardFeeAmount : 0;
  return Number(Math.max(0, (sale.grandTotal || 0) - cost - cardFee).toFixed(3));
};

/**
 * Resolves the financial attribution date for a sale in reports and daily summaries.
 * Card POS sales attribute to their selected settlement/accounting date (settlementDate).
 * Non-card sales (Cash, BenefitPay, Customer Credit) attribute to the actual transaction date.
 */
export const getSaleAttributionDate = (sale: Sale): string => {
  if (!sale) return '';
  if (sale.paymentMethod === 'card' && sale.settlementDate) {
    return sale.settlementDate.trim().split('T')[0].split(' ')[0].slice(0, 10);
  }
  const raw = sale.date || sale.createdAt || '';
  return raw.trim().split('T')[0].split(' ')[0].slice(0, 10);
};

export interface RepairFinancialSummary {
  partsCost: number;
  laborCost: number;
  repairTotal: number;
  repairRevenue: number;
  repairCost: number;
  repairProfit: number;
  advancePaid: number;
  remainingBalance: number;
  paidAmount: number;
  balanceDue: number;
  paymentStatus: 'pending' | 'partial' | 'received';
  isReceived: boolean;
}

export const getRepairFinancials = (ticket: RepairTicket): RepairFinancialSummary => {
  const sparePartsList = Array.isArray(ticket.spareParts) ? ticket.spareParts : [];
  const partsFromList = sparePartsList.reduce(
    (sum, p) => sum + ((Number(p.costPrice) || 0) * (Number(p.quantity) || 1)),
    0
  );
  const rawPartsCost =
    sparePartsList.length > 0
      ? partsFromList
      : typeof ticket.partsCost === 'number' && !isNaN(ticket.partsCost)
      ? ticket.partsCost
      : 0;
  const partsCost = Number(Math.max(0, rawPartsCost).toFixed(3));

  const rawLaborCost =
    typeof ticket.laborCost === 'number' && !isNaN(ticket.laborCost)
      ? ticket.laborCost
      : typeof ticket.estimatedCost === 'number' && !isNaN(ticket.estimatedCost)
      ? ticket.estimatedCost
      : Math.max(0, (Number(ticket.finalCost) || 0) - partsCost);
  const laborCost = Number(Math.max(0, rawLaborCost).toFixed(3));

  // Existing repair calculation: Repair Total = Spare Parts + Labor
  const computedTotal = Number((partsCost + laborCost).toFixed(3));
  const repairTotal =
    computedTotal > 0
      ? computedTotal
      : Number(Math.max(0, Number(ticket.finalCost) || Number(ticket.estimatedCost) || 0).toFixed(3));

  const repairRevenue = repairTotal;
  const repairCost = partsCost;
  // Repair Profit = Repair Revenue - Repair Cost
  const repairProfit = Number((repairRevenue - repairCost).toFixed(3));

  const advancePaid = Number(Math.max(0, Number(ticket.advancePaid) || 0).toFixed(3));
  const isReceived = Boolean(
    ticket.status !== 'cancelled' &&
      (ticket.paymentStatus === 'received' ||
        ticket.revenueRecorded === true ||
        (ticket.status === 'delivered' && (ticket.balanceDue ?? 0) <= 0.0001))
  );

  const remainingBalance = Math.max(0, Number((repairTotal - advancePaid).toFixed(3)));
  const paidAmount = isReceived
    ? repairTotal
    : Number(
        Math.min(
          repairTotal,
          typeof ticket.paidAmount === 'number' && !isNaN(ticket.paidAmount)
            ? Math.max(advancePaid, ticket.paidAmount)
            : advancePaid
        ).toFixed(3)
      );
  const balanceDue = isReceived ? 0 : Math.max(0, Number((repairTotal - paidAmount).toFixed(3)));
  const paymentStatus: 'pending' | 'partial' | 'received' = isReceived
    ? 'received'
    : paidAmount > 0
    ? 'partial'
    : 'pending';

  return {
    partsCost,
    laborCost,
    repairTotal,
    repairRevenue,
    repairCost,
    repairProfit,
    advancePaid,
    remainingBalance,
    paidAmount,
    balanceDue,
    paymentStatus,
    isReceived,
  };
};

export const isRepairRevenueRecognized = (ticket: RepairTicket): boolean => {
  return getRepairFinancials(ticket).isReceived;
};

export const getRepairCompletionDate = (ticket: RepairTicket): string => {
  return (
    ticket.deliveredDate ||
    ticket.completedDate ||
    ticket.updatedAt ||
    ticket.receivedDate ||
    ''
  );
};

export const getRepairInvoiceNumber = (ticket: RepairTicket, existingInv?: InvoiceRecord): string => {
  if (existingInv?.invoiceNumber) return existingInv.invoiceNumber;
  if (ticket.invoiceNumber) return ticket.invoiceNumber;
  const cleanSuffix = (ticket.ticketNumber || ticket.id).replace(/^REP-/i, '');
  return `QLP-RINV-${cleanSuffix}`;
};

export const buildRepairInvoiceSale = (ticket: RepairTicket, existingInv?: InvoiceRecord): Sale => {
  const fin = getRepairFinancials(ticket);
  const completionDate = getRepairCompletionDate(ticket) || new Date().toISOString().replace('T', ' ').slice(0, 16);
  const invoiceNumber = getRepairInvoiceNumber(ticket, existingInv);
  const invoiceId = existingInv?.id || ticket.invoiceId || `inv_rep_${ticket.id}`;
  const warrantyStr = ticket.warrantyGranted || ticket.warrantyPeriod || '15 Days Repair Warranty';
  const deviceImei = ticket.deviceImei || ticket.imeiOrSerial;
  const barcodeStr = ticket.barcode || ticket.ticketNumber;

  const items: SaleItem[] = [];
  const sparePartsList = Array.isArray(ticket.spareParts) ? ticket.spareParts : [];

  if (sparePartsList.length > 0) {
    sparePartsList.forEach((sp, idx) => {
      const qty = Math.max(1, Number(sp.quantity) || 1);
      const uCost = Number(sp.costPrice) || 0;
      const uPrice = uCost;
      const lineTotal = Number((uPrice * qty).toFixed(3));
      items.push({
        productId: sp.productId || sp.id || `rep_part_${ticket.id}_${idx}`,
        productName: `Repair Part: ${sp.partName} (${ticket.deviceBrand} ${ticket.deviceModel})`,
        sku: sp.sku || ticket.ticketNumber,
        category: 'services',
        unitCost: uCost,
        purchasePrice: uCost,
        unitPrice: uPrice,
        sellingPrice: uPrice,
        quantity: qty,
        subtotal: lineTotal,
        discount: 0,
        total: lineTotal,
        totalCost: lineTotal,
        totalRevenue: lineTotal,
        profit: 0,
        profitMargin: 0,
        imei: deviceImei,
        barcode: barcodeStr,
        description: `Ticket: ${ticket.ticketNumber} • Spare Part`,
        warranty: warrantyStr,
      });
    });
  } else if (fin.partsCost > 0) {
    items.push({
      productId: `rep_parts_${ticket.id}`,
      productName: `Repair Spare Parts (${ticket.deviceBrand} ${ticket.deviceModel})`,
      sku: ticket.ticketNumber,
      category: 'services',
      unitCost: fin.partsCost,
      purchasePrice: fin.partsCost,
      unitPrice: fin.partsCost,
      sellingPrice: fin.partsCost,
      quantity: 1,
      subtotal: fin.partsCost,
      discount: 0,
      total: fin.partsCost,
      totalCost: fin.partsCost,
      totalRevenue: fin.partsCost,
      profit: 0,
      profitMargin: 0,
      imei: deviceImei,
      barcode: barcodeStr,
      description: `Ticket: ${ticket.ticketNumber} • Spare Parts`,
      warranty: warrantyStr,
    });
  }

  if (fin.laborCost > 0 || items.length === 0) {
    const servicePrice = items.length === 0 ? fin.repairTotal : fin.laborCost;
    const serviceCost = items.length === 0 ? fin.partsCost : 0;
    const serviceProfit = Number((servicePrice - serviceCost).toFixed(3));
    items.push({
      productId: `rep_service_${ticket.id}`,
      productName: `Repair Service: ${ticket.deviceBrand} ${ticket.deviceModel} - ${ticket.issueDescription || 'Device Repair'}`,
      sku: ticket.ticketNumber,
      category: 'services',
      unitCost: serviceCost,
      purchasePrice: serviceCost,
      unitPrice: servicePrice,
      sellingPrice: servicePrice,
      quantity: 1,
      subtotal: servicePrice,
      discount: 0,
      total: servicePrice,
      totalCost: serviceCost,
      totalRevenue: servicePrice,
      profit: serviceProfit,
      profitMargin: servicePrice > 0 ? (serviceProfit / servicePrice) * 100 : 0,
      imei: deviceImei,
      barcode: barcodeStr,
      description: `Ticket: ${ticket.ticketNumber}${ticket.technicianName ? ` • Tech: ${ticket.technicianName}` : ''}`,
      warranty: warrantyStr,
    });
  }

  const paidAmount = existingInv ? existingInv.paidAmount : fin.paidAmount;
  const dueAmount = existingInv ? existingInv.dueAmount : fin.balanceDue;

  return {
    id: invoiceId,
    invoiceNumber,
    invoiceType: 'repair',
    repairTicketId: ticket.id,
    repairTicketNumber: ticket.ticketNumber,
    customerId: ticket.customerId,
    customerName: ticket.customerName || 'Walk-in Customer',
    customerPhone: ticket.customerPhone,
    deviceBrand: ticket.deviceBrand,
    deviceModel: ticket.deviceModel,
    deviceColor: ticket.deviceColor,
    deviceImei,
    issueDescription: ticket.issueDescription,
    partsCost: fin.partsCost,
    laborCost: fin.laborCost,
    advancePaid: fin.advancePaid,
    technicianName: ticket.technicianName,
    warrantyGranted: warrantyStr,
    items,
    subtotal: fin.repairTotal,
    discount: 0,
    discountType: 'fixed',
    taxAmount: 0,
    taxRate: 0,
    grandTotal: fin.repairTotal,
    paidAmount,
    dueAmount,
    totalCost: fin.repairCost,
    grossProfit: fin.repairProfit,
    netProfit: fin.repairProfit,
    profitMargin: fin.repairTotal > 0 ? (fin.repairProfit / fin.repairTotal) * 100 : 0,
    paymentMethod: (ticket.paymentMethod || existingInv?.paymentMethod || 'cash') as PaymentMethod,
    cashierId: ticket.technicianId || 'staff_repair',
    cashierName: ticket.technicianName || existingInv?.cashierName || 'Technician',
    date: completionDate,
    createdAt: completionDate,
    status: dueAmount > 0.0001 ? 'partial_due' : 'completed',
    notes:
      ticket.technicianNotes ||
      ticket.notes ||
      `Repair Ticket ${ticket.ticketNumber} (${ticket.deviceBrand} ${ticket.deviceModel})`,
  };
};

export const getUnifiedSalesAndRepairInvoices = (
  sales: Sale[],
  repairs: RepairTicket[],
  invoices: InvoiceRecord[] = []
): Sale[] => {
  const safeSales = Array.isArray(sales) ? sales : [];
  const safeRepairs = Array.isArray(repairs) ? repairs : [];
  const safeInvoices = Array.isArray(invoices) ? invoices : [];

  const seenRepairIds = new Set<string>();
  const seenTicketNumbers = new Set<string>();
  const seenInvoiceNumbers = new Set<string>();

  safeSales.forEach((s) => {
    if (s.repairTicketId) seenRepairIds.add(s.repairTicketId);
    if (s.repairTicketNumber) seenTicketNumbers.add(s.repairTicketNumber);
    if (s.invoiceNumber) seenInvoiceNumbers.add(s.invoiceNumber);
  });

  const repairSales: Sale[] = [];

  safeRepairs.forEach((ticket) => {
    if (!ticket || ticket.status === 'cancelled') return;
    const isCompletedHandover = ticket.status === 'delivered' || isRepairRevenueRecognized(ticket);
    if (!isCompletedHandover) return;

    if (seenRepairIds.has(ticket.id) || seenTicketNumbers.has(ticket.ticketNumber)) return;

    const linkedInv = safeInvoices.find(
      (inv) =>
        inv.repairTicketId === ticket.id ||
        inv.referenceId === ticket.id ||
        inv.repairTicketNumber === ticket.ticketNumber ||
        (ticket.invoiceNumber && inv.invoiceNumber === ticket.invoiceNumber)
    );

    const candidateInvNo = getRepairInvoiceNumber(ticket, linkedInv);
    if (seenInvoiceNumbers.has(candidateInvNo)) return;

    seenRepairIds.add(ticket.id);
    seenTicketNumbers.add(ticket.ticketNumber);
    seenInvoiceNumbers.add(candidateInvNo);

    repairSales.push(buildRepairInvoiceSale(ticket, linkedInv));
  });

  return [...safeSales, ...repairSales].sort((a, b) => {
    const dA = a.date || a.createdAt || '';
    const dB = b.date || b.createdAt || '';
    return dB.localeCompare(dA);
  });
};

const DEMO_USER_NAMES = new Set([
  'sayed ahmed al-alawi',
  'mohamed jaffar',
  'husain salman',
  'hussain salman',
  'husain salman (pos cashier)',
  'hussain salman (pos cashier)',
  'rodel santos',
  'rodel santos (lead tech)',
]);

const DEMO_USERNAMES = new Set(['ahmed', 'mjaffar', 'husain', 'hussain', 'rodel_tech']);

const DEMO_USER_EMAILS = new Set([
  'ahmed@quicklinephone.com',
  'mjaffar@quicklinephone.com',
  'husain@quicklinephone.com',
  'hussain@quicklinephone.com',
  'workshop@quicklinephone.com',
]);

export function normalizeUserRole(rawRole?: string): UserStaff['role'] {
  const r = (rawRole || '').trim().toLowerCase();
  if (r === 'super_admin' || r === 'super admin' || r === 'superadmin') {
    return 'super_admin';
  }
  if (r === 'admin' || r === 'owner') {
    return 'admin';
  }
  if (r === 'manager' || r === 'shop manager') {
    return 'manager';
  }
  if (r === 'technician' || r === 'technical' || r === 'repair technician' || r === 'tech') {
    return 'technician';
  }
  if (r === 'salesman' || r === 'sales' || r === 'field sales') {
    return 'salesman';
  }
  return 'cashier';
}

export interface RolePermissionSet {
  roleLabel: 'Super Admin' | 'Admin' | 'Manager' | 'Cashier' | 'Technical' | 'Salesman';
  summary: string;
  isSuperAdmin: boolean;
  isAdmin: boolean;
  canManageUsers: boolean;
  canManageRoles: boolean;
  canManageShops: boolean;
  canManageSettings: boolean;
  canDeleteRecords: boolean;
  canEditInvoices: boolean;
  canManageStockAndPurchases: boolean;
  canProcessPOS: boolean;
  canManageRepairs: boolean;
  canAccessFieldSales: boolean;
  canBackup: boolean;
  canFactoryReset: boolean;
}

export function getRolePermissionsForUser(user?: UserStaff | null): RolePermissionSet {
  const role = normalizeUserRole(user?.role);
  const email = (user?.email || '').trim().toLowerCase();
  const name = (user?.name || '').trim().toLowerCase();
  const isSuperAdmin = email === 'gdrasel04@gmail.com';

  if (isSuperAdmin) {
    return {
      roleLabel: 'Super Admin',
      summary:
        'Ultimate system authority: Full control over user accounts, role assignments, multi-shop / branch management, system settings, financials, invoices, and cloud database.',
      isSuperAdmin: true,
      isAdmin: true,
      canManageUsers: true,
      canManageRoles: true,
      canManageShops: true,
      canManageSettings: true,
      canDeleteRecords: true,
      canEditInvoices: true,
      canManageStockAndPurchases: true,
      canProcessPOS: true,
      canManageRepairs: true,
      canAccessFieldSales: true,
      canBackup: true,
      canFactoryReset: true,
    };
  }

  switch (role) {
    case 'admin':
      return {
        roleLabel: 'Admin',
        summary:
          'Store administrator with operational access to staff accounts, reports, inventory, sales, customer ledgers, and day-to-day settings.',
        isSuperAdmin: false,
        isAdmin: true,
        canManageUsers: true,
        canManageRoles: false,
        canManageShops: false,
        canManageSettings: true,
        canDeleteRecords: true,
        canEditInvoices: true,
        canManageStockAndPurchases: true,
        canProcessPOS: true,
        canManageRepairs: true,
        canAccessFieldSales: true,
        canBackup: true,
        canFactoryReset: false,
      };
    case 'manager':
      return {
        roleLabel: 'Manager',
        summary:
          'Manages stock adjustments, supplier purchases, customer dues collection, invoice editing/voiding, and daily sales auditing.',
        isSuperAdmin: false,
        isAdmin: false,
        canManageUsers: false,
        canManageRoles: false,
        canManageShops: false,
        canManageSettings: false,
        canDeleteRecords: false,
        canEditInvoices: true,
        canManageStockAndPurchases: true,
        canProcessPOS: true,
        canManageRepairs: true,
        canAccessFieldSales: true,
        canBackup: false,
        canFactoryReset: false,
      };
    case 'technician':
      return {
        roleLabel: 'Technical',
        summary:
          'Access to repair job tickets, device diagnostics, passcode reference, spare parts usage, and claim slips.',
        isSuperAdmin: false,
        isAdmin: false,
        canManageUsers: false,
        canManageRoles: false,
        canManageShops: false,
        canManageSettings: false,
        canDeleteRecords: false,
        canEditInvoices: false,
        canManageStockAndPurchases: false,
        canProcessPOS: false,
        canManageRepairs: true,
        canAccessFieldSales: false,
        canBackup: false,
        canFactoryReset: false,
      };
    case 'salesman':
      return {
        roleLabel: 'Salesman',
        summary:
          'Access to POS & field sales invoicing, customer order handling, and salesman cash handover tracking.',
        isSuperAdmin: false,
        isAdmin: false,
        canManageUsers: false,
        canManageRoles: false,
        canManageShops: false,
        canManageSettings: false,
        canDeleteRecords: false,
        canEditInvoices: false,
        canManageStockAndPurchases: false,
        canProcessPOS: true,
        canManageRepairs: false,
        canAccessFieldSales: true,
        canBackup: false,
        canFactoryReset: false,
      };
    case 'cashier':
    default:
      return {
        roleLabel: 'Cashier',
        summary:
          'Access to front-counter POS checkout, thermal receipt printing, BenefitPay collection, and customer registration.',
        isSuperAdmin: false,
        isAdmin: false,
        canManageUsers: false,
        canManageRoles: false,
        canManageShops: false,
        canManageSettings: false,
        canDeleteRecords: false,
        canEditInvoices: false,
        canManageStockAndPurchases: false,
        canProcessPOS: true,
        canManageRepairs: false,
        canAccessFieldSales: false,
        canBackup: false,
        canFactoryReset: false,
      };
  }
}

export function isModuleAllowedForUser(
  user: UserStaff | null | undefined,
  moduleId: ModuleId
): boolean {
  if (!user) return false;
  const role = normalizeUserRole(user.role);
  const email = (user.email || '').trim().toLowerCase();
  const name = (user.name || '').trim().toLowerCase();
  const isSuper = email === 'gdrasel04@gmail.com';

  if (isSuper) {
    return true; // Super Admin has access to all modules
  }

  switch (role) {
    case 'admin':
      // Admin has full operational access to all shop modules, including backup, import, and export
      return true;

    case 'manager':
      // Manager has operational access to stock, purchases, sales, repairs, invoices, and accounting
      return (
        moduleId === 'dashboard' ||
        moduleId === 'pos' ||
        moduleId === 'salesmen' ||
        moduleId === 'inventory' ||
        moduleId === 'imei' ||
        moduleId === 'accessories' ||
        moduleId === 'purchases' ||
        moduleId === 'consignment' ||
        moduleId === 'barcode_generator' ||
        moduleId === 'customers' ||
        moduleId === 'suppliers' ||
        moduleId === 'repairs' ||
        moduleId === 'warranty_lookup' ||
        moduleId === 'price_stock_checker' ||
        moduleId === 'cash_bank' ||
        moduleId === 'expenses' ||
        moduleId === 'payments' ||
        moduleId === 'invoices' ||
        moduleId === 'reports' ||
        moduleId === 'item_history_adjustment' ||
        moduleId === 'vat_report' ||
        moduleId === 'audit_log'
      );

    case 'cashier':
      // Cashier only has access to POS sales checkout, customer registration, warranty check, price/stock lookup, and invoice lookups
      return (
        moduleId === 'dashboard' ||
        moduleId === 'pos' ||
        moduleId === 'customers' ||
        moduleId === 'warranty_lookup' ||
        moduleId === 'price_stock_checker' ||
        moduleId === 'invoices'
      );

    case 'salesman':
      // Salesman only has access to field sales, POS, customers, warranty check, price/stock lookup, and invoice receipts
      return (
        moduleId === 'dashboard' ||
        moduleId === 'salesmen' ||
        moduleId === 'pos' ||
        moduleId === 'customers' ||
        moduleId === 'warranty_lookup' ||
        moduleId === 'price_stock_checker' ||
        moduleId === 'invoices'
      );

    case 'technician':
      // Technician has access to repair workshop, customer repair lookups, warranty checking, and parts stock lookup
      return (
        moduleId === 'dashboard' ||
        moduleId === 'repairs' ||
        moduleId === 'warranty_lookup' ||
        moduleId === 'price_stock_checker' ||
        moduleId === 'customers'
      );

    default:
      return moduleId === 'dashboard' || moduleId === 'pos';
  }
}

export function getDefaultModuleForUser(user: UserStaff | null | undefined): ModuleId {
  if (!user) return 'dashboard';
  const role = normalizeUserRole(user.role);
  if (role === 'technician') return 'repairs';
  if (role === 'cashier') return 'pos';
  if (role === 'salesman') return 'salesmen';
  return 'dashboard';
}

function sanitizeUsersList(rawUsers?: UserStaff[]): UserStaff[] {
  const superAdminDefault: UserStaff = {
    id: 'usr_1',
    name: 'Rasel',
    username: 'rasel',
    role: 'super_admin',
    phone: '+973 3998 7412',
    email: 'gdrasel04@gmail.com',
    pin: '1234',
    active: true,
    avatarColor: 'bg-purple-600',
    shopId: 'all',
  };

  if (!Array.isArray(rawUsers) || rawUsers.length === 0) {
    return [superAdminDefault];
  }

  const filtered = rawUsers
    .filter((u) => {
      if (!u) return false;
      const normName = (u.name || '').trim().toLowerCase();
      const normUser = (u.username || '').trim().toLowerCase();
      const normEmail = (u.email || '').trim().toLowerCase();
      if (
        DEMO_USER_NAMES.has(normName) ||
        DEMO_USERNAMES.has(normUser) ||
        DEMO_USER_EMAILS.has(normEmail)
      ) {
        return false;
      }
      return true;
    })
    .map((u) => {
      const email = (u.email || '').trim().toLowerCase();
      let role = normalizeUserRole(u.role);
      if (email === 'gdrasel04@gmail.com') {
        role = 'super_admin';
      } else if (role === 'super_admin') {
        role = 'admin';
      }
      return {
        ...u,
        role,
      };
    });

  const existingSuperAdminIdx = filtered.findIndex(
    (u) =>
      (u.email || '').trim().toLowerCase() === 'gdrasel04@gmail.com' ||
      (u.id === 'usr_1' && (u.email || '').trim().toLowerCase() === 'gdrasel04@gmail.com')
  );

  if (existingSuperAdminIdx >= 0) {
    const existing = filtered[existingSuperAdminIdx];
    filtered[existingSuperAdminIdx] = {
      ...existing,
      id: existing.id || 'usr_1',
      name: 'Rasel',
      username:
        existing.username && !DEMO_USERNAMES.has(existing.username.toLowerCase())
          ? existing.username
          : 'rasel',
      role: 'super_admin',
      email: 'gdrasel04@gmail.com',
      phone: existing.phone ?? superAdminDefault.phone,
      active: true,
      avatarColor: existing.avatarColor || 'bg-purple-600',
      shopId: existing.shopId || 'all',
    };
    return filtered;
  }

  return [superAdminDefault, ...filtered];
}

/**
 * Generates collision-free, stable unique IDs for offline-first replication and synchronization.
 * When a deterministic seed (e.g. invoiceNumber, purchaseNumber, ticketNumber, voucherNo) is provided,
 * it returns a stable deterministic ID so the record can never be duplicated under different IDs.
 * When no seed is provided, it uses standard crypto.randomUUID() (UUIDv4) with high-entropy fallback.
 */
export function generateStableUniqueId(prefix: string, seed?: string): string {
  if (seed && seed.trim()) {
    const cleanSeed = seed.trim().replace(/[^a-zA-Z0-9_\-]/g, '_');
    return `${prefix}_${cleanSeed}`;
  }
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  const timestamp = Date.now().toString(36);
  const randomPart = Math.random().toString(36).slice(2, 10);
  const perfPart = typeof performance !== 'undefined' ? Math.floor(performance.now() * 100).toString(36) : '';
  return `${prefix}_${timestamp}_${perfPart}_${randomPart}`;
}

export class StorageRepository {
  private state: DatabaseState;
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.state = this.loadFromStorage();
    this.reconcileIMEIInventory();
    this.reconcileRepairsData();
    this.reconcileCustomerDues();
    try {
      const cleanupDone = localStorage.getItem('quickline_demo_cleanup_done_v1');
      if (!cleanupDone) {
        this.purgeConfirmedDemoData();
      }
    } catch {}
    this.persist();
    try {
      const existingRecovery = localStorage.getItem('quickline_latest_backup_recovery_v1');
      if (!existingRecovery && this.state) {
        localStorage.setItem('quickline_latest_backup_recovery_v1', JSON.stringify(this.state, null, 2));
      }
    } catch {
      // ignore
    }
  }

  private loadFromStorage(): DatabaseState {
    try {
      const serialized = localStorage.getItem(STORAGE_KEY);
      if (serialized) {
        const parsed = JSON.parse(serialized);
        const imeiList = parsed.product_imei || parsed.imeiPhones || initialIMEIPhones;
        const repList = parsed.repairs || parsed.repairTickets || initialRepairTickets;
        let savedUsersSource = parsed.users || parsed.staff || initialStaff;
        try {
          const dedicatedUsers = localStorage.getItem('quickline_users_v1');
          if (dedicatedUsers) {
            const parsedDedicatedUsers = JSON.parse(dedicatedUsers);
            if (Array.isArray(parsedDedicatedUsers) && parsedDedicatedUsers.length > 0) {
              savedUsersSource = parsedDedicatedUsers;
            }
          }
        } catch {
          // ignore
        }
        const userList = sanitizeUsersList(savedUsersSource);
        const validActiveUserId = userList.some((u) => u.id === parsed.activeUserId)
          ? parsed.activeUserId
          : (userList[0]?.id || 'usr_1');

        // Load permanent deletion markers early so branch and entity loading respects tombstones
        let deletedMarkers: DeletionMarker[] = [];
        try {
          const rawMarkers = localStorage.getItem(DELETED_MARKERS_KEY);
          if (rawMarkers) {
            const parsedMarkers = JSON.parse(rawMarkers);
            if (Array.isArray(parsedMarkers)) {
              deletedMarkers = parsedMarkers;
            }
          }
        } catch {}
        if (Array.isArray(parsed.deleted_markers)) {
          const map = new Map<string, DeletionMarker>();
          for (const m of deletedMarkers) {
            if (m?.id && m?.collection) map.set(`${m.collection}_${m.id}`, m);
          }
          for (const m of parsed.deleted_markers) {
            if (m?.id && m?.collection) map.set(`${m.collection}_${m.id}`, m);
          }
          deletedMarkers = Array.from(map.values()).slice(0, 5000);
        }

        let branchesList: ShopBranch[] = [];
        let deletedShopIds = new Set<string>();
        try {
          const delRaw = localStorage.getItem('quickline_deleted_shops_v1');
          if (delRaw) {
            deletedShopIds = new Set(JSON.parse(delRaw));
          }
        } catch {
          // ignore
        }
        for (const m of deletedMarkers) {
          if (m?.collection === 'branches' && m?.id) {
            deletedShopIds.add(m.id);
          }
        }

        try {
          const dedicatedBranches = localStorage.getItem('quickline_shop_branches_v1');
          if (dedicatedBranches) {
            const parsedBranches = JSON.parse(dedicatedBranches);
            if (Array.isArray(parsedBranches) && parsedBranches.length > 0) {
              branchesList = parsedBranches;
            }
          }
        } catch {
          // ignore
        }
        if (!branchesList.length && Array.isArray(parsed.branches) && parsed.branches.length > 0) {
          branchesList = parsed.branches;
        }
        if (deletedShopIds.size > 0) {
          branchesList = branchesList.filter((b) => !deletedShopIds.has(b.id));
        }
        if (!branchesList.length) {
          branchesList = [
            {
              id: 'branch_1',
              name: 'Quick Line Phone - Sitra Main Branch',
              location: 'Sitra Industrial Area / Commercial Avenue, Bahrain',
              phone: '+973 3458 6629',
              crNumber: '154823-1',
              vatNumber: '200014582300002',
              isMain: true,
              active: true,
              createdAt: '2024-01-01',
            },
          ];
        }

        branchesList = branchesList.map((b) => {
          let bSettings = b.settings || {};
          try {
            const dedicated = localStorage.getItem(`quickline_shop_settings_${b.id}_v1`);
            if (dedicated) {
              bSettings = { ...bSettings, ...JSON.parse(dedicated) };
            }
          } catch {}

          if (bSettings.logoUrl && !bSettings.logo) bSettings.logo = bSettings.logoUrl;
          if (bSettings.logo && !bSettings.logoUrl) bSettings.logoUrl = bSettings.logo;
          if (bSettings.qrCodeUrl && !bSettings.qrCode) bSettings.qrCode = bSettings.qrCodeUrl;
          if (bSettings.qrCode && !bSettings.qrCodeUrl) bSettings.qrCodeUrl = bSettings.qrCode;

          const resolvedName = bSettings.shopName || bSettings.storeName || b.name;
          const resolvedLocation = bSettings.address || bSettings.location || b.location;
          const resolvedPhone = bSettings.phone !== undefined ? bSettings.phone : b.phone;
          const resolvedEmail = bSettings.email !== undefined ? bSettings.email : b.email;
          const resolvedCr = bSettings.crNumber !== undefined ? bSettings.crNumber : b.crNumber;
          const resolvedVat = bSettings.vatNumber !== undefined ? bSettings.vatNumber : b.vatNumber;

          return {
            ...b,
            name: resolvedName,
            location: resolvedLocation,
            phone: resolvedPhone,
            email: resolvedEmail,
            crNumber: resolvedCr,
            vatNumber: resolvedVat,
            settings: bSettings,
          };
        });

        try {
          const statusMapRaw = localStorage.getItem('quickline_shop_status_map_v1');
          if (statusMapRaw) {
            const statusMap = JSON.parse(statusMapRaw);
            branchesList = branchesList.map((b) => {
              if (b.id && statusMap[b.id] && statusMap[b.id].active !== undefined) {
                return {
                  ...b,
                  active: statusMap[b.id].active,
                  updatedAt: statusMap[b.id].updatedAt || b.updatedAt,
                };
              }
              return b;
            });
          }
        } catch {}

        const defaultShopId = 'branch_1';
        const initialShopId = branchesList.find((b) => b.isMain)?.id || branchesList[0]?.id || 'branch_1';
        const savedActiveShopId = localStorage.getItem('quickline_active_shop_id_v1') || parsed.activeShopId || initialShopId;

        const isDeleted = (id?: string, collection?: string, secKey?: string, itemShopId?: string): boolean => {
          if (!id && !secKey) return false;
          const cleanId = (id || '').trim();
          const cleanSec = (secKey || '').trim();
          return deletedMarkers.some((m) => {
            if (collection && m.collection !== collection) return false;
            if (
              itemShopId &&
              itemShopId !== 'all' &&
              m.shopId &&
              m.shopId !== 'all' &&
              m.shopId !== itemShopId
            ) {
              return false;
            }
            if (cleanId && (m.id === cleanId || m.secondaryKey === cleanId)) return true;
            if (cleanSec) {
              if (m.secondaryKey === cleanSec || m.id === cleanSec) return true;
              const secWithoutPrefix = cleanSec.includes('_') ? cleanSec.split('_').slice(1).join('_') : cleanSec;
              const markerSecWithoutPrefix = m.secondaryKey && m.secondaryKey.includes('_') ? m.secondaryKey.split('_').slice(1).join('_') : m.secondaryKey;
              if (secWithoutPrefix && (secWithoutPrefix === markerSecWithoutPrefix || secWithoutPrefix === m.secondaryKey || secWithoutPrefix === m.id)) {
                return true;
              }
              if (markerSecWithoutPrefix && (markerSecWithoutPrefix === cleanSec || markerSecWithoutPrefix === cleanId)) {
                return true;
              }
            }
            return false;
          });
        };

        return {
          products: (parsed.products || initialProducts)
            .filter((p: Product) => !isDeleted(p.id, 'products', p.barcode || p.sku, p.shopId))
            .map((p: Product) => ({
              ...p,
              shopId: p.shopId || defaultShopId,
            })),
          product_categories: (parsed.product_categories || initialCategories).filter(
            (c: ProductCategoryItem) => !isDeleted(c.id, 'product_categories', c.name)
          ),
          product_brands: (parsed.product_brands || initialBrands).filter(
            (b: ProductBrand) => !isDeleted(b.id, 'product_brands', b.name)
          ),
          product_imei: imeiList
            .filter((i: ProductIMEI) => !isDeleted(i.id, 'product_imei', i.imei1, i.shopId))
            .map((i: ProductIMEI) => ({
              ...i,
              shopId: i.shopId || defaultShopId,
            })),
          purchases: (parsed.purchases || initialPurchases)
            .filter((p: PurchaseOrder) => !isDeleted(p.id, 'purchases', p.purchaseNumber, p.shopId))
            .map((p: PurchaseOrder) => ({
              ...p,
              shopId: p.shopId || defaultShopId,
            })),
          purchase_items: (parsed.purchase_items || initialPurchaseItems)
            .filter((pi: PurchaseItem) => !isDeleted(pi.id, 'purchase_items', undefined, pi.shopId))
            .map((pi: PurchaseItem) => ({
              ...pi,
              shopId: pi.shopId || defaultShopId,
            })),
          sales: (parsed.sales || initialSales)
            .filter((s: Sale) => !isDeleted(s.id, 'sales', s.invoiceNumber, s.shopId))
            .map((s: Sale) => {
              const cost = getSaleCost(s);
              const profit = getSaleProfit(s);
              const rev = getSaleRevenue(s);
              return {
                ...s,
                shopId: s.shopId || defaultShopId,
                totalCost: cost,
                grossProfit: profit,
                netProfit: profit,
                profitMargin: rev > 0 ? (profit / rev) * 100 : 0,
              };
            }),
          sale_items: (parsed.sale_items || initialSaleItems)
            .filter((si: SaleItemRecord) => !isDeleted(si.id, 'sale_items', undefined, si.shopId))
            .map((si: SaleItemRecord) => ({
              ...si,
              shopId: si.shopId || defaultShopId,
            })),
          customers: (parsed.customers || initialCustomers)
            .filter((c: any) => !isDeleted(c.id, 'customers', c.phone ? c.phone.replace(/\D/g, '') : undefined, c.shopId))
            .map((c: any) => ({
              ...c,
              shopId: c.shopId || defaultShopId,
              totalPaid: typeof c.totalPaid === 'number' ? c.totalPaid : Math.max(0, (c.totalPurchases || 0) - (c.dueBalance ?? c.balanceDue ?? 0)),
            })),
          suppliers: (parsed.suppliers || initialSuppliers)
            .filter((s: Supplier) => !isDeleted(s.id, 'suppliers', s.phone ? s.phone.replace(/\D/g, '') : (s.companyName || s.name || '').trim().toLowerCase(), s.shopId))
            .map((s: Supplier) => ({
              ...s,
              shopId: s.shopId || defaultShopId,
            })),
          repairs: repList
            .filter((r: RepairTicket) => !isDeleted(r.id, 'repairs', r.ticketNumber, r.shopId))
            .map((r: RepairTicket) => ({
              ...r,
              shopId: r.shopId || defaultShopId,
            })),
          repair_parts: (parsed.repair_parts || initialRepairParts)
            .filter((rp: RepairPartRecord) => !isDeleted(rp.id, 'repair_parts', undefined, rp.shopId))
            .map((rp: RepairPartRecord) => ({
              ...rp,
              shopId: rp.shopId || defaultShopId,
            })),
          expenses: (parsed.expenses || initialExpenses)
            .filter((e: Expense) => !isDeleted(e.id, 'expenses', (e as any).voucherNo || e.referenceNo, e.shopId))
            .map((e: Expense) => ({
              ...e,
              shopId: e.shopId || defaultShopId,
            })),
          payments: (parsed.payments || initialPaymentTransactions)
            .filter((p: PaymentTransaction) => !isDeleted(p.id, 'payments', p.voucherNo, p.shopId))
            .map((p: PaymentTransaction) => ({
              ...p,
              shopId: p.shopId || defaultShopId,
            })),
          invoices: (parsed.invoices || initialInvoices)
            .filter((inv: InvoiceRecord) => !isDeleted(inv.id, 'invoices', inv.invoiceNumber, inv.shopId))
            .map((inv: InvoiceRecord) => ({
              ...inv,
              shopId: inv.shopId || defaultShopId,
            })),
          users: userList
            .filter((u: UserStaff) => !isDeleted(u.id, 'users', u.email ? u.email.trim().toLowerCase() : undefined, u.shopId))
            .map((u: UserStaff) => ({
              ...u,
              shopId: u.shopId || (u.role === 'super_admin' ? 'all' : defaultShopId),
            })),
          stock_movements: (parsed.stock_movements || initialStockMovements)
            .filter((m: StockMovement) => !isDeleted(m.id, 'stock_movements', m.referenceNumber || m.referenceId, m.shopId))
            .map((m: StockMovement) => ({
              ...m,
              shopId: m.shopId || defaultShopId,
            })),
          branches: branchesList,
          activeShopId: savedActiveShopId,
          settings: (() => {
            let loaded: StoreSettings = { ...initialStoreSettings, ...(parsed.settings || {}) };
            try {
              const dedicated = localStorage.getItem('quickline_phone_settings_v1');
              if (dedicated) {
                const parsedDed = JSON.parse(dedicated);
                loaded = { ...loaded, ...parsedDed };
              }
            } catch (e) {
              console.warn('Failed reading dedicated settings', e);
            }
            const sName = loaded.shopName || loaded.storeName || initialStoreSettings.storeName;
            loaded.storeName = sName;
            loaded.shopName = sName;
            let fText =
              typeof loaded.invoiceFooter === 'string'
                ? loaded.invoiceFooter
                : typeof loaded.receiptFooterText === 'string'
                ? loaded.receiptFooterText
                : (initialStoreSettings.receiptFooterText || '');
            try {
              const savedFooter = localStorage.getItem('quickline_invoice_footer_v1');
              if (savedFooter !== null) {
                fText = savedFooter;
              }
            } catch {}
            loaded.receiptFooterText = fText;
            loaded.invoiceFooter = fText;
            try {
              const savedTerms = localStorage.getItem('quickline_invoice_terms_v1');
              if (savedTerms !== null) {
                loaded.invoiceTermsAndConditions = savedTerms;
              } else if (typeof loaded.invoiceTermsAndConditions !== 'string') {
                loaded.invoiceTermsAndConditions = initialStoreSettings.invoiceTermsAndConditions || '';
              }
            } catch {
              loaded.invoiceTermsAndConditions =
                typeof loaded.invoiceTermsAndConditions === 'string'
                  ? loaded.invoiceTermsAndConditions
                  : (initialStoreSettings.invoiceTermsAndConditions || '');
            }
            if (typeof loaded.vatEnabled !== 'boolean') {
              loaded.vatEnabled = typeof loaded.enableVat === 'boolean' ? loaded.enableVat : true;
            }
            loaded.enableVat = loaded.vatEnabled;
            loaded.logoUrl = loaded.logoUrl || loaded.logo || '';
            loaded.logo = loaded.logoUrl;
            try {
              const savedQrUrl = localStorage.getItem('quickline_qr_code_url_v1');
              loaded.qrCodeUrl =
                savedQrUrl !== null ? savedQrUrl : (loaded.qrCodeUrl || loaded.qrCode || '');
              loaded.qrCode = loaded.qrCodeUrl;
            } catch {
              loaded.qrCodeUrl = loaded.qrCodeUrl || loaded.qrCode || '';
              loaded.qrCode = loaded.qrCodeUrl;
            }
            loaded.whatsappCustomMessage =
              typeof loaded.whatsappCustomMessage === 'string' ? loaded.whatsappCustomMessage : '';
            try {
              const savedTestWaPhone = localStorage.getItem('quickline_whatsapp_test_phone_v1');
              if (savedTestWaPhone !== null) {
                loaded.whatsappBusinessPhone = savedTestWaPhone;
              } else if (
                parsed.settings &&
                Object.prototype.hasOwnProperty.call(parsed.settings, 'whatsappBusinessPhone')
              ) {
                loaded.whatsappBusinessPhone = parsed.settings.whatsappBusinessPhone ?? '';
              }
            } catch {
              // ignore
            }
            try {
              const savedThermal = localStorage.getItem('quickline_thermal_printer_v1');
              const savedBarcode = localStorage.getItem('quickline_barcode_printer_v1');
              const savedA4 = localStorage.getItem('quickline_a4_printer_v1');
              const savedTheme = localStorage.getItem('quickline_invoice_theme_v1');
              const savedLogoSize = localStorage.getItem('quickline_thermal_logo_size_v1');
              const savedBarcodeSize = localStorage.getItem('quickline_barcode_label_size_v1');
              if (savedBarcode && savedBarcode.trim()) {
                loaded.barcodePrinterName = savedBarcode.trim();
              } else if (!loaded.barcodePrinterName) {
                loaded.barcodePrinterName = initialStoreSettings.barcodePrinterName;
              }
              if (
                savedThermal &&
                savedThermal.trim() &&
                savedThermal.trim() !== loaded.barcodePrinterName
              ) {
                loaded.thermalPrinterName = savedThermal.trim();
              } else if (
                !loaded.thermalPrinterName ||
                loaded.thermalPrinterName === loaded.barcodePrinterName
              ) {
                loaded.thermalPrinterName = 'Gainscha GA-E200I';
                localStorage.setItem('quickline_thermal_printer_v1', 'Gainscha GA-E200I');
              } else {
                localStorage.setItem('quickline_thermal_printer_v1', loaded.thermalPrinterName);
              }
              if (savedA4 && savedA4.trim()) {
                loaded.a4PrinterName = savedA4.trim();
              }
              if (
                savedTheme === 'green' ||
                savedTheme === 'blue' ||
                savedTheme === 'white' ||
                savedTheme === 'slate' ||
                savedTheme === 'classic'
              ) {
                loaded.invoiceTheme = savedTheme;
              } else if (!loaded.invoiceTheme) {
                loaded.invoiceTheme = 'green';
              }
              if (
                savedLogoSize === 'small' ||
                savedLogoSize === 'medium' ||
                savedLogoSize === 'large' ||
                savedLogoSize === 'custom'
              ) {
                loaded.thermalLogoSize = savedLogoSize;
              } else if (!loaded.thermalLogoSize) {
                loaded.thermalLogoSize = 'medium';
              }
              const savedLogoCustomW = Number(localStorage.getItem('quickline_thermal_logo_custom_w_v1'));
              if (!Number.isNaN(savedLogoCustomW) && savedLogoCustomW >= 12) {
                loaded.thermalLogoCustomWidthMm = savedLogoCustomW;
              }
              const savedLogoCustomH = Number(localStorage.getItem('quickline_thermal_logo_custom_h_v1'));
              if (!Number.isNaN(savedLogoCustomH) && savedLogoCustomH >= 6) {
                loaded.thermalLogoCustomHeightMm = savedLogoCustomH;
              }
              const savedQrSize = localStorage.getItem('quickline_qr_code_size_v1');
              if (
                savedQrSize === 'small' ||
                savedQrSize === 'medium' ||
                savedQrSize === 'large' ||
                savedQrSize === 'custom'
              ) {
                loaded.qrCodeSize = savedQrSize;
                loaded.thermalQrSize = savedQrSize;
              } else if (
                loaded.qrCodeSize === 'small' ||
                loaded.qrCodeSize === 'medium' ||
                loaded.qrCodeSize === 'large' ||
                loaded.qrCodeSize === 'custom'
              ) {
                loaded.thermalQrSize = loaded.qrCodeSize;
              } else if (
                loaded.thermalQrSize === 'small' ||
                loaded.thermalQrSize === 'medium' ||
                loaded.thermalQrSize === 'large' ||
                loaded.thermalQrSize === 'custom'
              ) {
                loaded.qrCodeSize = loaded.thermalQrSize;
              } else {
                loaded.qrCodeSize = 'medium';
                loaded.thermalQrSize = 'medium';
              }
              const savedQrCustomSize = Number(localStorage.getItem('quickline_thermal_qr_custom_size_v1'));
              if (!Number.isNaN(savedQrCustomSize) && savedQrCustomSize >= 10) {
                loaded.thermalQrCustomSizeMm = savedQrCustomSize;
              }
              const savedLogoDarkness = Number(localStorage.getItem('quickline_thermal_logo_darkness_v1'));
              if (!Number.isNaN(savedLogoDarkness) && savedLogoDarkness >= 20 && savedLogoDarkness <= 200) {
                loaded.thermalLogoDarkness = savedLogoDarkness;
              } else if (typeof loaded.thermalLogoDarkness !== 'number') {
                loaded.thermalLogoDarkness = 100;
              }
              const savedQrDarkness = Number(localStorage.getItem('quickline_thermal_qr_darkness_v1'));
              if (!Number.isNaN(savedQrDarkness) && savedQrDarkness >= 20 && savedQrDarkness <= 200) {
                loaded.thermalQrDarkness = savedQrDarkness;
              } else if (typeof loaded.thermalQrDarkness !== 'number') {
                loaded.thermalQrDarkness = 100;
              }
              const savedTextDarkness = Number(localStorage.getItem('quickline_thermal_text_darkness_v1'));
              if (!Number.isNaN(savedTextDarkness) && savedTextDarkness >= 20 && savedTextDarkness <= 200) {
                loaded.thermalTextDarkness = savedTextDarkness;
              } else if (typeof loaded.thermalTextDarkness !== 'number') {
                loaded.thermalTextDarkness = 100;
              }
              if (savedBarcodeSize) {
                const parsedSize = JSON.parse(savedBarcodeSize);
                if (parsedSize && typeof parsedSize.widthMm === 'number' && typeof parsedSize.heightMm === 'number') {
                  loaded.barcodeLabelWidthMm = parsedSize.widthMm;
                  loaded.barcodeLabelHeightMm = parsedSize.heightMm;
                  loaded.barcodeLabelPresetId = parsedSize.presetId || 'custom';
                }
              }
              const savedCardFeeEnabled = localStorage.getItem('quickline_card_fee_enabled_v1');
              if (savedCardFeeEnabled !== null) {
                loaded.cardFeeEnabled = savedCardFeeEnabled === 'true';
              }
              const savedCardFeePct = localStorage.getItem('quickline_card_fee_percentage_v1');
              if (savedCardFeePct !== null && !isNaN(parseFloat(savedCardFeePct))) {
                loaded.cardFeePercentage = parseFloat(savedCardFeePct);
              }
            } catch {
              // ignore
            }
            return loaded;
          })(),

          // Field Salesmen
          salesmen: (Array.isArray(parsed.salesmen) ? parsed.salesmen : [])
            .filter((sm: any) => !isDeleted(sm.id, 'salesmen', sm.name ? sm.name.trim().toLowerCase() : undefined, sm.shopId))
            .map((sm: any) => ({
              ...sm,
              shopId: sm.shopId || defaultShopId,
              openingBalance: typeof sm.openingBalance === 'number' ? sm.openingBalance : 0,
              handovers: sm.handovers || sm.remittances || [],
              remittances: sm.handovers || sm.remittances || [],
            })),

          // Cash & Bank Opening Balances
          cashOpeningBalance: typeof parsed.cashOpeningBalance === 'number' ? parsed.cashOpeningBalance : 0,
          bankOpeningBalance: typeof parsed.bankOpeningBalance === 'number' ? parsed.bankOpeningBalance : 0,
          cashOpeningBalanceSetBy: parsed.cashOpeningBalanceSetBy || '',
          bankOpeningBalanceSetBy: parsed.bankOpeningBalanceSetBy || '',
          cashOpeningBalanceDate: parsed.cashOpeningBalanceDate || '',
          bankOpeningBalanceDate: parsed.bankOpeningBalanceDate || '',

          // Aliases
          imeiPhones: imeiList
            .filter((i: ProductIMEI) => !isDeleted(i.id, 'product_imei', i.imei1, i.shopId))
            .map((i: ProductIMEI) => ({ ...i, shopId: i.shopId || defaultShopId })),
          repairTickets: repList
            .filter((r: RepairTicket) => !isDeleted(r.id, 'repairs', r.ticketNumber, r.shopId))
            .map((r: RepairTicket) => ({ ...r, shopId: r.shopId || defaultShopId })),
          staff: userList,
          accessories: (parsed.accessories || initialAccessories)
            .filter((a: AccessoryItem) => !isDeleted(a.id, 'accessories', a.barcode || a.name, a.shopId))
            .map((a: AccessoryItem) => ({
              ...a,
              shopId: a.shopId || defaultShopId,
            })),
          cloudConfig: { ...initialCloudConfig, ...(parsed.cloudConfig || {}) },
          activeUserId: validActiveUserId,
          heldCarts: (Array.isArray(parsed.heldCarts)
            ? parsed.heldCarts
            : Array.isArray(parsed.held_sales)
            ? parsed.held_sales
            : []
          )
            .filter((hc: any) => !isDeleted(hc.id, 'heldCarts', undefined, hc.shopId))
            .map((hc: any) => ({ ...hc, shopId: hc.shopId || defaultShopId })),
          held_sales: (Array.isArray(parsed.heldCarts)
            ? parsed.heldCarts
            : Array.isArray(parsed.held_sales)
            ? parsed.held_sales
            : []
          )
            .filter((hc: any) => !isDeleted(hc.id, 'heldCarts', undefined, hc.shopId))
            .map((hc: any) => ({ ...hc, shopId: hc.shopId || defaultShopId })),
          consignment_stocks: (Array.isArray(parsed.consignment_stocks) ? parsed.consignment_stocks : [])
            .filter((cs: any) => !isDeleted(cs.id, 'consignment_stocks', undefined, cs.shopId))
            .map((cs: any) => ({ ...cs, shopId: cs.shopId || defaultShopId })),
          consignment_sales: (Array.isArray(parsed.consignment_sales) ? parsed.consignment_sales : [])
            .filter((cs: any) => !isDeleted(cs.id, 'consignment_sales', undefined, cs.shopId))
            .map((cs: any) => ({ ...cs, shopId: cs.shopId || defaultShopId })),
          consignment_settlements: (Array.isArray(parsed.consignment_settlements)
            ? parsed.consignment_settlements
            : []
          )
            .filter((cs: any) => !isDeleted(cs.id, 'consignment_settlements', cs.settlementNumber, cs.shopId))
            .map((cs: any) => ({ ...cs, shopId: cs.shopId || defaultShopId })),
          consignment_logs: (Array.isArray(parsed.consignment_logs) ? parsed.consignment_logs : [])
            .filter((cl: any) => !isDeleted(cl.id, 'consignment_logs', undefined, cl.shopId))
            .map((cl: any) => ({ ...cl, shopId: cl.shopId || defaultShopId })),

          deleted_markers: deletedMarkers,
        };
      }
    } catch (e) {
      console.warn('Failed to load storage, initializing fresh store state', e);
    }

    let fallbackMarkers: DeletionMarker[] = [];
    try {
      const rawMarkers = localStorage.getItem(DELETED_MARKERS_KEY);
      if (rawMarkers) {
        const parsedMarkers = JSON.parse(rawMarkers);
        if (Array.isArray(parsedMarkers)) {
          fallbackMarkers = parsedMarkers;
        }
      }
    } catch {}

    const isFallbackDeleted = (id?: string, collection?: string, secKey?: string, itemShopId?: string): boolean => {
      if (!id && !secKey) return false;
      const cleanId = (id || '').trim();
      const cleanSec = (secKey || '').trim();
      return fallbackMarkers.some((m) => {
        if (collection && m.collection !== collection) return false;
        if (
          itemShopId &&
          itemShopId !== 'all' &&
          m.shopId &&
          m.shopId !== 'all' &&
          m.shopId !== itemShopId
        ) {
          return false;
        }
        if (cleanId && (m.id === cleanId || m.secondaryKey === cleanId)) return true;
        if (cleanSec) {
          if (m.secondaryKey === cleanSec || m.id === cleanSec) return true;
          const secWithoutPrefix = cleanSec.includes('_') ? cleanSec.split('_').slice(1).join('_') : cleanSec;
          const markerSecWithoutPrefix = m.secondaryKey && m.secondaryKey.includes('_') ? m.secondaryKey.split('_').slice(1).join('_') : m.secondaryKey;
          if (secWithoutPrefix && (secWithoutPrefix === markerSecWithoutPrefix || secWithoutPrefix === m.secondaryKey || secWithoutPrefix === m.id)) {
            return true;
          }
        }
        return false;
      });
    };

    const filteredInitialProducts = initialProducts.filter((p) => !isFallbackDeleted(p.id, 'products', p.barcode || p.sku || p.code, p.shopId));
    const filteredInitialCategories = initialCategories.filter((c) => !isFallbackDeleted(c.id, 'product_categories', c.name, c.shopId));
    const filteredInitialBrands = initialBrands.filter((b) => !isFallbackDeleted(b.id, 'product_brands', b.name, b.shopId));
    const filteredInitialIMEIPhones = initialIMEIPhones.filter((i) => !isFallbackDeleted(i.id, 'product_imei', i.imei1, i.shopId));
    const filteredInitialPurchases = initialPurchases.filter((p) => !isFallbackDeleted(p.id, 'purchases', p.purchaseNumber, p.shopId));
    const filteredInitialPurchaseItems = initialPurchaseItems.filter((pi) => !isFallbackDeleted(pi.id, 'purchase_items', undefined, pi.shopId));
    const filteredInitialSales = initialSales.filter((s) => !isFallbackDeleted(s.id, 'sales', s.invoiceNumber, s.shopId));
    const filteredInitialSaleItems = initialSaleItems.filter((si) => !isFallbackDeleted(si.id, 'sale_items', undefined, si.shopId));
    const filteredInitialCustomers = initialCustomers.filter((c) => !isFallbackDeleted(c.id, 'customers', c.phone ? c.phone.replace(/\D/g, '') : undefined, c.shopId));
    const filteredInitialSuppliers = initialSuppliers.filter((s) => !isFallbackDeleted(s.id, 'suppliers', s.phone ? s.phone.replace(/\D/g, '') : (s.companyName || s.name || '').trim().toLowerCase(), s.shopId));
    const filteredInitialRepairs = initialRepairTickets.filter((r) => !isFallbackDeleted(r.id, 'repairs', r.ticketNumber, r.shopId));
    const filteredInitialRepairParts = initialRepairParts.filter((rp) => !isFallbackDeleted(rp.id, 'repair_parts', undefined, rp.shopId));
    const filteredInitialExpenses = initialExpenses.filter((e) => !isFallbackDeleted(e.id, 'expenses', (e as any).voucherNo || e.referenceNo, e.shopId));
    const filteredInitialPayments = initialPaymentTransactions.filter((p) => !isFallbackDeleted(p.id, 'payments', p.voucherNo, p.shopId));
    const filteredInitialInvoices = initialInvoices.filter((inv) => !isFallbackDeleted(inv.id, 'invoices', inv.invoiceNumber, inv.shopId));
    const filteredInitialStaff = initialStaff.filter((u) => !isFallbackDeleted(u.id, 'users', u.email, u.shopId));
    const filteredInitialAccessories = initialAccessories.filter((a) => !isFallbackDeleted(a.id, 'accessories', a.barcode || a.name, a.shopId));

    return {
      products: filteredInitialProducts,
      product_categories: filteredInitialCategories,
      product_brands: filteredInitialBrands,
      product_imei: filteredInitialIMEIPhones,
      purchases: filteredInitialPurchases,
      purchase_items: filteredInitialPurchaseItems,
      sales: filteredInitialSales,
      sale_items: filteredInitialSaleItems,
      customers: filteredInitialCustomers,
      suppliers: filteredInitialSuppliers,
      repairs: filteredInitialRepairs,
      repair_parts: filteredInitialRepairParts,
      expenses: filteredInitialExpenses,
      payments: filteredInitialPayments,
      invoices: filteredInitialInvoices,
      users: filteredInitialStaff,
      stock_movements: initialStockMovements,
      settings: (() => {
        let loaded: StoreSettings = { ...initialStoreSettings };
        try {
          const dedicated = localStorage.getItem('quickline_phone_settings_v1');
          if (dedicated) {
            const parsedDed = JSON.parse(dedicated);
            loaded = { ...loaded, ...parsedDed };
          }
        } catch (e) {}
        const sName = loaded.shopName || loaded.storeName || initialStoreSettings.storeName;
        loaded.storeName = sName;
        loaded.shopName = sName;
        let fText =
          typeof loaded.invoiceFooter === 'string'
            ? loaded.invoiceFooter
            : typeof loaded.receiptFooterText === 'string'
            ? loaded.receiptFooterText
            : (initialStoreSettings.receiptFooterText || '');
        try {
          const savedFooter = localStorage.getItem('quickline_invoice_footer_v1');
          if (savedFooter !== null) {
            fText = savedFooter;
          }
        } catch {}
        loaded.receiptFooterText = fText;
        loaded.invoiceFooter = fText;
        try {
          const savedTerms = localStorage.getItem('quickline_invoice_terms_v1');
          if (savedTerms !== null) {
            loaded.invoiceTermsAndConditions = savedTerms;
          } else if (typeof loaded.invoiceTermsAndConditions !== 'string') {
            loaded.invoiceTermsAndConditions = initialStoreSettings.invoiceTermsAndConditions || '';
          }
        } catch {
          loaded.invoiceTermsAndConditions =
            typeof loaded.invoiceTermsAndConditions === 'string'
              ? loaded.invoiceTermsAndConditions
              : (initialStoreSettings.invoiceTermsAndConditions || '');
        }
        if (typeof loaded.vatEnabled !== 'boolean') {
          loaded.vatEnabled = typeof loaded.enableVat === 'boolean' ? loaded.enableVat : true;
        }
        loaded.enableVat = loaded.vatEnabled;
        loaded.logoUrl = loaded.logoUrl || loaded.logo || '';
        loaded.logo = loaded.logoUrl;
        try {
          const savedQrUrl = localStorage.getItem('quickline_qr_code_url_v1');
          loaded.qrCodeUrl =
            savedQrUrl !== null ? savedQrUrl : (loaded.qrCodeUrl || loaded.qrCode || '');
          loaded.qrCode = loaded.qrCodeUrl;
        } catch {
          loaded.qrCodeUrl = loaded.qrCodeUrl || loaded.qrCode || '';
          loaded.qrCode = loaded.qrCodeUrl;
        }
        try {
          const savedTestWaPhone = localStorage.getItem('quickline_whatsapp_test_phone_v1');
          if (savedTestWaPhone !== null) {
            loaded.whatsappBusinessPhone = savedTestWaPhone;
          }
        } catch {
          // ignore
        }
        try {
          const savedThermal = localStorage.getItem('quickline_thermal_printer_v1');
          const savedBarcode = localStorage.getItem('quickline_barcode_printer_v1');
          const savedA4 = localStorage.getItem('quickline_a4_printer_v1');
          if (savedBarcode && savedBarcode.trim()) {
            loaded.barcodePrinterName = savedBarcode.trim();
          } else if (!loaded.barcodePrinterName) {
            loaded.barcodePrinterName = initialStoreSettings.barcodePrinterName;
          }
          if (savedThermal && savedThermal.trim() && savedThermal.trim() !== loaded.barcodePrinterName) {
            loaded.thermalPrinterName = savedThermal.trim();
          } else if (!loaded.thermalPrinterName || loaded.thermalPrinterName === loaded.barcodePrinterName) {
            loaded.thermalPrinterName = initialStoreSettings.thermalPrinterName;
          }
          if (savedA4 && savedA4.trim()) {
            loaded.a4PrinterName = savedA4.trim();
          }
          const savedTheme = localStorage.getItem('quickline_invoice_theme_v1');
          if (
            savedTheme === 'green' ||
            savedTheme === 'blue' ||
            savedTheme === 'white' ||
            savedTheme === 'slate' ||
            savedTheme === 'classic'
          ) {
            loaded.invoiceTheme = savedTheme;
          } else if (!loaded.invoiceTheme) {
            loaded.invoiceTheme = 'green';
          }
          const savedLogoSize = localStorage.getItem('quickline_thermal_logo_size_v1');
          if (
            savedLogoSize === 'small' ||
            savedLogoSize === 'medium' ||
            savedLogoSize === 'large' ||
            savedLogoSize === 'custom'
          ) {
            loaded.thermalLogoSize = savedLogoSize;
          } else if (!loaded.thermalLogoSize) {
            loaded.thermalLogoSize = 'medium';
          }
          const savedLogoCustomW = Number(localStorage.getItem('quickline_thermal_logo_custom_w_v1'));
          if (!Number.isNaN(savedLogoCustomW) && savedLogoCustomW >= 12) {
            loaded.thermalLogoCustomWidthMm = savedLogoCustomW;
          }
          const savedLogoCustomH = Number(localStorage.getItem('quickline_thermal_logo_custom_h_v1'));
          if (!Number.isNaN(savedLogoCustomH) && savedLogoCustomH >= 6) {
            loaded.thermalLogoCustomHeightMm = savedLogoCustomH;
          }
          const savedQrSize = localStorage.getItem('quickline_qr_code_size_v1');
          if (
            savedQrSize === 'small' ||
            savedQrSize === 'medium' ||
            savedQrSize === 'large' ||
            savedQrSize === 'custom'
          ) {
            loaded.qrCodeSize = savedQrSize;
            loaded.thermalQrSize = savedQrSize;
          } else if (
            loaded.qrCodeSize === 'small' ||
            loaded.qrCodeSize === 'medium' ||
            loaded.qrCodeSize === 'large' ||
            loaded.qrCodeSize === 'custom'
          ) {
            loaded.thermalQrSize = loaded.qrCodeSize;
          } else {
            loaded.qrCodeSize = 'medium';
            loaded.thermalQrSize = 'medium';
          }
          const savedQrCustomSize = Number(localStorage.getItem('quickline_thermal_qr_custom_size_v1'));
          if (!Number.isNaN(savedQrCustomSize) && savedQrCustomSize >= 10) {
            loaded.thermalQrCustomSizeMm = savedQrCustomSize;
          }
          const savedLogoDarkness = Number(localStorage.getItem('quickline_thermal_logo_darkness_v1'));
          if (!Number.isNaN(savedLogoDarkness) && savedLogoDarkness >= 20 && savedLogoDarkness <= 200) {
            loaded.thermalLogoDarkness = savedLogoDarkness;
          } else if (typeof loaded.thermalLogoDarkness !== 'number') {
            loaded.thermalLogoDarkness = 100;
          }
          const savedQrDarkness = Number(localStorage.getItem('quickline_thermal_qr_darkness_v1'));
          if (!Number.isNaN(savedQrDarkness) && savedQrDarkness >= 20 && savedQrDarkness <= 200) {
            loaded.thermalQrDarkness = savedQrDarkness;
          } else if (typeof loaded.thermalQrDarkness !== 'number') {
            loaded.thermalQrDarkness = 100;
          }
          const savedTextDarkness = Number(localStorage.getItem('quickline_thermal_text_darkness_v1'));
          if (!Number.isNaN(savedTextDarkness) && savedTextDarkness >= 20 && savedTextDarkness <= 200) {
            loaded.thermalTextDarkness = savedTextDarkness;
          } else if (typeof loaded.thermalTextDarkness !== 'number') {
            loaded.thermalTextDarkness = 100;
          }
          const savedBarcodeSize = localStorage.getItem('quickline_barcode_label_size_v1');
          if (savedBarcodeSize) {
            const parsedSize = JSON.parse(savedBarcodeSize);
            if (parsedSize && typeof parsedSize.widthMm === 'number' && typeof parsedSize.heightMm === 'number') {
              loaded.barcodeLabelWidthMm = parsedSize.widthMm;
              loaded.barcodeLabelHeightMm = parsedSize.heightMm;
              loaded.barcodeLabelPresetId = parsedSize.presetId || 'custom';
            }
          }
        } catch {
          // ignore
        }
        return loaded;
      })(),
      salesmen: [],
      cashOpeningBalance: 0,
      bankOpeningBalance: 0,
      cashOpeningBalanceSetBy: '',
      bankOpeningBalanceSetBy: '',
      cashOpeningBalanceDate: '',
      bankOpeningBalanceDate: '',

      // Aliases
      imeiPhones: filteredInitialIMEIPhones,
      repairTickets: filteredInitialRepairs,
      staff: filteredInitialStaff,
      accessories: filteredInitialAccessories,
      cloudConfig: initialCloudConfig,
      activeUserId: 'usr_1',
      heldCarts: [],
      held_sales: [],
      consignment_stocks: [],
      consignment_sales: [],
      consignment_settlements: [],
      consignment_logs: [],
      deleted_markers: fallbackMarkers,
      branches: [
        {
          id: 'branch_1',
          name: 'Quick Line Phone - Sitra Main Branch',
          location: 'Sitra Industrial Area / Commercial Avenue, Bahrain',
          phone: '+973 3458 6629',
          crNumber: '154823-1',
          vatNumber: '200014582300002',
          isMain: true,
          active: true,
          createdAt: '2024-01-01',
        },
      ],
      activeShopId: 'branch_1',
    };
  }

  private persist() {
    // Keep compatibility aliases in sync
    this.state.imeiPhones = this.state.product_imei;
    this.state.repairTickets = this.state.repairs;
    this.state.staff = this.state.users;
    this.state.held_sales = this.state.heldCarts || [];

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
      if (this.state.settings) {
        localStorage.setItem('quickline_phone_settings_v1', JSON.stringify(this.state.settings));
      }
      if (Array.isArray(this.state.users)) {
        localStorage.setItem('quickline_users_v1', JSON.stringify(this.state.users));
      }
      if (Array.isArray(this.state.branches)) {
        localStorage.setItem('quickline_shop_branches_v1', JSON.stringify(this.state.branches));
      }
      if (this.state.activeShopId) {
        localStorage.setItem('quickline_active_shop_id_v1', this.state.activeShopId);
      }
      if (Array.isArray(this.state.deleted_markers)) {
        localStorage.setItem(DELETED_MARKERS_KEY, JSON.stringify(this.state.deleted_markers));
      }
    } catch (err) {
      console.error('Error saving state to localStorage', err);
    }
    this.notify();
  }

  public getDeletedMarkers(): DeletionMarker[] {
    const map = new Map<string, DeletionMarker>();
    try {
      const raw = localStorage.getItem(DELETED_MARKERS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const m of parsed) {
            if (m?.id && m?.collection) {
              const k = `${m.collection}_${m.shopId || 'all'}_${m.id}`;
              map.set(k, m);
            }
          }
        }
      }
    } catch {}

    if (Array.isArray(this.state?.deleted_markers)) {
      for (const m of this.state.deleted_markers) {
        if (m?.id && m?.collection) {
          const k = `${m.collection}_${m.shopId || 'all'}_${m.id}`;
          map.set(k, m);
        }
      }
    }

    const merged = Array.from(map.values());
    if (this.state) {
      this.state.deleted_markers = merged;
    }
    return merged;
  }

  public isRecordDeleted(
    id?: string,
    collection?: string,
    secondaryKey?: string,
    itemShopId?: string
  ): boolean {
    if (!id && !secondaryKey) return false;
    const cleanId = (id || '').trim();
    const cleanSec = (secondaryKey || '').trim();
    const markers = this.getDeletedMarkers();

    return markers.some((m) => {
      // 1. Collection check
      if (collection && m.collection !== collection) return false;

      // 2. Shop isolation check
      if (
        itemShopId &&
        itemShopId !== 'all' &&
        m.shopId &&
        m.shopId !== 'all' &&
        m.shopId !== itemShopId
      ) {
        return false;
      }

      // 3. ID match or secondary key match
      if (cleanId && (m.id === cleanId || m.secondaryKey === cleanId)) return true;

      // 4. Secondary key match (with or without shop prefix)
      if (cleanSec) {
        if (m.secondaryKey === cleanSec || m.id === cleanSec) return true;
        const secWithoutPrefix = cleanSec.includes('_') ? cleanSec.split('_').slice(1).join('_') : cleanSec;
        const markerSecWithoutPrefix = m.secondaryKey && m.secondaryKey.includes('_') ? m.secondaryKey.split('_').slice(1).join('_') : m.secondaryKey;

        if (secWithoutPrefix && (secWithoutPrefix === markerSecWithoutPrefix || secWithoutPrefix === m.secondaryKey || secWithoutPrefix === m.id)) {
          return true;
        }
        if (markerSecWithoutPrefix && (markerSecWithoutPrefix === cleanSec || markerSecWithoutPrefix === cleanId)) {
          return true;
        }
      }

      return false;
    });
  }

  public recordDeletion(params: {
    id: string;
    collection: string;
    shopId?: string;
    secondaryKey?: string;
  }): void {
    if (!params.id) return;
    this.recordDeletions([params]);
  }

  public recordDeletions(
    items: Array<{
      id: string;
      collection: string;
      shopId?: string;
      secondaryKey?: string;
    }>
  ): void {
    if (!items || items.length === 0) return;
    const existing = this.getDeletedMarkers();
    const map = new Map<string, DeletionMarker>();
    for (const m of existing) {
      if (m?.id && m?.collection) {
        const k = `${m.collection}_${m.shopId || 'all'}_${m.id}`;
        map.set(k, m);
      }
    }

    const nowIso = new Date().toISOString();
    const activeUser = this.getActiveUser();
    const defaultShop = this.getActiveShopId() || 'branch_1';

    for (const item of items) {
      if (!item.id) continue;
      const sId = item.shopId || defaultShop;
      const marker: DeletionMarker = {
        id: item.id,
        collection: item.collection,
        shopId: sId,
        deletedAt: nowIso,
        deletedBy: activeUser?.email || activeUser?.name || 'admin',
        secondaryKey: item.secondaryKey,
      };
      const k = `${marker.collection}_${marker.shopId}_${marker.id}`;
      map.set(k, marker);
    }

    const updated = Array.from(map.values()).slice(0, 5000);
    if (this.state) {
      this.state.deleted_markers = updated;
    }
    try {
      localStorage.setItem(DELETED_MARKERS_KEY, JSON.stringify(updated));
    } catch {}
  }

  public removeDeletion(id: string, collection?: string): void {
    if (!id) return;
    const existing = this.getDeletedMarkers();
    const filtered = existing.filter((m) => {
      if (collection && m.collection !== collection) return true;
      if (m.id === id || m.secondaryKey === id) return false;
      return true;
    });
    if (this.state) {
      this.state.deleted_markers = filtered;
    }
    try {
      localStorage.setItem(DELETED_MARKERS_KEY, JSON.stringify(filtered));
    } catch {}
  }

  public subscribe(callback: () => void): () => void {
    this.listeners.add(callback);
    return () => {
      this.listeners.delete(callback);
    };
  }

  private notify() {
    this.listeners.forEach((listener) => {
      try {
        listener();
      } catch (err) {
        console.error('Listener callback error', err);
      }
    });
  }

  public getRawState(): Readonly<DatabaseState> {
    return this.state;
  }

  private sanitizeSettingsForSync(settings: Partial<StoreSettings>): Partial<StoreSettings> {
    if (!settings || typeof settings !== 'object') return {};
    const clean: Record<string, any> = { ...settings };
    // Avoid storing duplicate Base64 image fields in sync payloads while preserving display and prints
    if (clean.logoUrl && clean.logo) {
      delete clean.logo;
    } else if (!clean.logoUrl && clean.logo) {
      clean.logoUrl = clean.logo;
      delete clean.logo;
    }
    if (clean.qrCodeUrl && clean.qrCode) {
      delete clean.qrCode;
    } else if (!clean.qrCodeUrl && clean.qrCode) {
      clean.qrCodeUrl = clean.qrCode;
      delete clean.qrCode;
    }
    return clean;
  }

  private sanitizeBranchForSync(branch: ShopBranch): ShopBranch {
    if (!branch) return branch;
    const cleanBranch: ShopBranch = { ...branch };
    if (cleanBranch.settings) {
      cleanBranch.settings = this.sanitizeSettingsForSync(cleanBranch.settings);
    }
    return cleanBranch;
  }

  public getShopDataForSync(targetShopId: string): Record<string, any> {
    const raw = this.state;
    const isAll = targetShopId === 'all';

    const filterByShop = <T extends { shopId?: string }>(list: T[]): T[] => {
      if (!Array.isArray(list)) return [];
      if (isAll) return list;
      if (targetShopId === 'branch_1') {
        return list.filter((item) => item.shopId === 'branch_1' || !item.shopId);
      }
      return list.filter((item) => item.shopId === targetShopId);
    };

    // Requirement 3: Make each shop's snapshot include only that shop's private data.
    // Do not bundle all branches, unrelated shop settings, or other shops' Base64 logos/QR codes into every shop snapshot.
    const currentBranch = raw.branches.find((b) => b.id === targetShopId);
    const syncBranches = isAll
      ? raw.branches.map((b) => this.sanitizeBranchForSync(b))
      : currentBranch
      ? [this.sanitizeBranchForSync(currentBranch)]
      : [];

    const payload: Record<string, any> = {
      shopId: targetShopId,
      products: filterByShop(raw.products),
      product_imei: filterByShop(raw.product_imei),
      sales: filterByShop(raw.sales),
      sale_items: filterByShop(raw.sale_items),
      purchases: filterByShop(raw.purchases),
      purchase_items: filterByShop(raw.purchase_items),
      repairs: filterByShop(raw.repairs),
      repair_parts: filterByShop(raw.repair_parts),
      customers: filterByShop(raw.customers),
      suppliers: filterByShop(raw.suppliers),
      invoices: filterByShop(raw.invoices),
      payments: filterByShop(raw.payments),
      expenses: filterByShop(raw.expenses),
      stock_movements: filterByShop(raw.stock_movements),
      consignment_stocks: filterByShop(raw.consignment_stocks),
      consignment_sales: filterByShop(raw.consignment_sales),
      consignment_settlements: filterByShop(raw.consignment_settlements),
      consignment_logs: filterByShop(raw.consignment_logs || []),
      heldCarts: filterByShop(raw.heldCarts || []),
      users: isAll ? raw.users : filterByShop(raw.users),
      branches: syncBranches,
      settings: this.sanitizeSettingsForSync(this.getShopSettings(targetShopId)),
      accessories: filterByShop(raw.accessories),
      salesmen: filterByShop(raw.salesmen),
      deleted_markers: this.getDeletedMarkers().filter(
        (m) => isAll || m.shopId === targetShopId || m.shopId === 'all'
      ),
    };

    // Requirement 6: Keep shared/global catalogs in snapshot_all without copying them repeatedly into every shop snapshot
    if (isAll) {
      payload.product_categories = raw.product_categories;
      payload.product_brands = raw.product_brands;
    }

    return payload;
  }

  public mergeFromCloud(cloudData: any): { updated: boolean; count: number } {
    if (!cloudData || typeof cloudData !== 'object') {
      return { updated: false, count: 0 };
    }

    let updatedCount = 0;

    // 1. Ingest incoming cloud deleted markers/tombstones first
    if (Array.isArray(cloudData.deleted_markers) && cloudData.deleted_markers.length > 0) {
      this.recordDeletions(cloudData.deleted_markers);
    }

    // Helper for safe non-duplicating entity merge that respects tombstones
    const mergeRecords = <T extends { id: string; updatedAt?: string; date?: string; createdAt?: string }>(
      collectionName: string,
      localList: T[],
      cloudList: any[],
      secondaryKeyFn?: (item: T) => string | undefined
    ): T[] => {
      // Step A: Purge local items that have been marked as deleted
      const sanitizedLocal = (localList || []).filter((item) => {
        if (!item || !item.id) return false;
        const sk = secondaryKeyFn ? secondaryKeyFn(item) : undefined;
        return !this.isRecordDeleted(item.id, collectionName, sk, (item as any).shopId);
      });
      if (sanitizedLocal.length < (localList || []).length) {
        updatedCount += ((localList || []).length - sanitizedLocal.length);
      }

      if (!Array.isArray(cloudList) || cloudList.length === 0) {
        return sanitizedLocal;
      }

      const map = new Map<string, T>();
      const secMap = new Map<string, string>();

      // Seed with existing sanitized local items
      for (const item of sanitizedLocal) {
        map.set(item.id, item);
        if (secondaryKeyFn) {
          const sk = secondaryKeyFn(item);
          if (sk) secMap.set(sk, item.id);
        }
      }

      // Merge incoming cloud items without creating duplicates and NEVER resurrecting deleted items
      for (const cItem of cloudList) {
        if (!cItem) continue;

        let existingId = cItem.id;
        const sk = secondaryKeyFn ? secondaryKeyFn(cItem) : undefined;

        // Skip if this record was permanently deleted
        if (
          (existingId && this.isRecordDeleted(existingId, collectionName, sk, cItem.shopId)) ||
          (sk && this.isRecordDeleted(sk, collectionName, undefined, cItem.shopId))
        ) {
          continue;
        }

        let existingItem = existingId ? map.get(existingId) : undefined;
        if (!existingItem && sk && secMap.has(sk)) {
          existingId = secMap.get(sk)!;
          existingItem = map.get(existingId);
        }

        if (!existingId) {
          existingId = sk ? generateStableUniqueId('rec', sk) : generateStableUniqueId('rec');
          cItem.id = existingId;
        }

        if (existingItem) {
          // Compare dates to see if cloud item is strictly newer
          const cDate = cItem.updatedAt || cItem.date || cItem.createdAt || '';
          const lDate = existingItem.updatedAt || existingItem.date || existingItem.createdAt || '';

          if (cDate && (!lDate || cDate > lDate)) {
            // Cloud version is strictly newer; merge in-place preserving local ID
            map.set(existingId, { ...existingItem, ...cItem, id: existingId });
            updatedCount++;
          } else if (lDate && (!cDate || lDate > cDate)) {
            // Local version is strictly newer; preserve local item and do not overwrite with stale cloud data
            map.set(existingId, existingItem);
          } else {
            // If timestamps match or are omitted, compare fields to merge any edits without overwriting local active edits
            let hasDifference = false;
            const cKeys = Object.keys(cItem);
            for (let i = 0; i < cKeys.length; i++) {
              const k = cKeys[i];
              if (k === 'id') continue;
              if (JSON.stringify((cItem as any)[k]) !== JSON.stringify((existingItem as any)[k])) {
                hasDifference = true;
                break;
              }
            }
            if (hasDifference) {
              // Cloud update takes precedence for remote modifications while preserving local entity ID
              map.set(existingId, { ...existingItem, ...cItem, id: existingId });
              updatedCount++;
            }
          }
        } else {
          // New record from cloud; add without duplicate
          map.set(existingId, cItem);
          if (sk) {
            secMap.set(sk, existingId);
          }
          updatedCount++;
        }
      }

      return Array.from(map.values());
    };

    const shopPrefix = (item: any) => item?.shopId || 'branch_1';

    // Apply deduplicating merge to all database collections with shopId-aware keys
    if (cloudData.sales) {
      this.state.sales = mergeRecords('sales', this.state.sales || [], cloudData.sales, (s) => `${shopPrefix(s)}_${s.invoiceNumber || s.id}`);
    }
    if (cloudData.sale_items) {
      this.state.sale_items = mergeRecords(
        'sale_items',
        this.state.sale_items || [],
        cloudData.sale_items,
        (si) => (si.invoiceNumber && si.productId ? `${shopPrefix(si)}_${si.invoiceNumber}_${si.productId}_${si.sku || ''}` : (si.saleId && si.productId ? `${shopPrefix(si)}_${si.saleId}_${si.productId}` : `${shopPrefix(si)}_${si.id}`))
      );
    }
    if (cloudData.purchases) {
      this.state.purchases = mergeRecords('purchases', this.state.purchases || [], cloudData.purchases, (p) => `${shopPrefix(p)}_${p.purchaseNumber || p.id}`);
    }
    if (cloudData.purchase_items) {
      this.state.purchase_items = mergeRecords(
        'purchase_items',
        this.state.purchase_items || [],
        cloudData.purchase_items,
        (pi) => (pi.purchaseNumber && pi.productId ? `${shopPrefix(pi)}_${pi.purchaseNumber}_${pi.productId}` : (pi.purchaseId && pi.productId ? `${shopPrefix(pi)}_${pi.purchaseId}_${pi.productId}` : `${shopPrefix(pi)}_${pi.id}`))
      );
    }
    if (cloudData.repairs) {
      this.state.repairs = mergeRecords('repairs', this.state.repairs || [], cloudData.repairs, (r) => `${shopPrefix(r)}_${r.ticketNumber || r.id}`);
      this.state.repairTickets = this.state.repairs;
    }
    if (cloudData.repair_parts) {
      this.state.repair_parts = mergeRecords(
        'repair_parts',
        this.state.repair_parts || [],
        cloudData.repair_parts,
        (rp) => (rp.repairId && (rp.productId || rp.partName) ? `${shopPrefix(rp)}_${rp.repairId}_${rp.productId || rp.partName}` : `${shopPrefix(rp)}_${rp.id}`)
      );
    }
    if (cloudData.products) {
      this.state.products = mergeRecords('products', this.state.products || [], cloudData.products, (p) => `${shopPrefix(p)}_${p.barcode || p.sku || p.id}`);
    }
    if (cloudData.product_imei) {
      this.state.product_imei = mergeRecords('product_imei', this.state.product_imei || [], cloudData.product_imei, (i) => (i.imei1 ? i.imei1.replace(/\D/g, '') : `${shopPrefix(i)}_${i.id}`));
      this.state.imeiPhones = this.state.product_imei;
    }
    if (cloudData.customers) {
      this.state.customers = mergeRecords('customers', this.state.customers || [], cloudData.customers, (c) => (c.phone && c.phone.trim().length > 3 ? `${shopPrefix(c)}_${c.phone.trim().replace(/\D/g, '')}` : `${shopPrefix(c)}_${c.id}`));
    }
    if (cloudData.suppliers) {
      this.state.suppliers = mergeRecords('suppliers', this.state.suppliers || [], cloudData.suppliers, (s) => (s.phone ? `${shopPrefix(s)}_${s.phone.replace(/\D/g, '')}` : `${shopPrefix(s)}_${(s.companyName || s.name || s.id).trim().toLowerCase()}`));
    }
    if (cloudData.invoices) {
      this.state.invoices = mergeRecords(
        'invoices',
        this.state.invoices || [],
        cloudData.invoices,
        (inv) => `${shopPrefix(inv)}_${inv.invoiceNumber || (inv.referenceId ? `inv_${inv.referenceId}` : inv.id)}`
      );
    }
    if (cloudData.payments) {
      this.state.payments = mergeRecords(
        'payments',
        this.state.payments || [],
        cloudData.payments,
        (pay) => `${shopPrefix(pay)}_${pay.voucherNo || (pay.referenceInvoice ? `${pay.referenceInvoice}_${pay.type}_${pay.paymentMethod || ''}_${pay.amount}` : pay.id)}`
      );
    }
    if (cloudData.expenses) {
      this.state.expenses = mergeRecords(
        'expenses',
        this.state.expenses || [],
        cloudData.expenses,
        (e) => `${shopPrefix(e)}_${(e as any).voucherNo || e.referenceNo || e.receiptNumber || (e.title ? `${e.date}_${e.category}_${e.amount}_${e.title}` : e.id)}`
      );
    }
    if (cloudData.stock_movements) {
      this.state.stock_movements = mergeRecords(
        'stock_movements',
        this.state.stock_movements || [],
        cloudData.stock_movements,
        (sm) => `${shopPrefix(sm)}_${sm.referenceId && sm.productId ? `${sm.referenceId}_${sm.productId}_${sm.movementType}` : (sm.referenceNumber && sm.productId ? `${sm.referenceNumber}_${sm.productId}_${sm.movementType}` : sm.id)}`
      );
    }
    if (cloudData.users) {
      this.state.users = mergeRecords('users', this.state.users || [], cloudData.users, (u) => (u.email ? u.email.trim().toLowerCase() : undefined));
      this.state.users = sanitizeUsersList(this.state.users);
      this.state.staff = this.state.users;
    }
    if (cloudData.branches) {
      let deletedIds = new Set<string>();
      try {
        const delRaw = localStorage.getItem('quickline_deleted_shops_v1');
        if (delRaw) deletedIds = new Set(JSON.parse(delRaw));
      } catch {}
      if (Array.isArray(this.state.deleted_markers)) {
        for (const m of this.state.deleted_markers) {
          if (m?.collection === 'branches' && m?.id) deletedIds.add(m.id);
        }
      }
      if (Array.isArray(cloudData.deleted_markers)) {
        for (const m of cloudData.deleted_markers) {
          if (m?.collection === 'branches' && m?.id) deletedIds.add(m.id);
        }
      }

      let statusMap: Record<string, { active: boolean; updatedAt: string }> = {};
      try {
        const statusMapRaw = localStorage.getItem('quickline_shop_status_map_v1');
        if (statusMapRaw) statusMap = JSON.parse(statusMapRaw);
      } catch {}

      // Ensure logo and qrCode aliases are mutually set in any incoming branch settings
      if (Array.isArray(cloudData.branches)) {
        for (const b of cloudData.branches) {
          if (b && b.settings) {
            if (b.settings.logoUrl && !b.settings.logo) b.settings.logo = b.settings.logoUrl;
            if (b.settings.logo && !b.settings.logoUrl) b.settings.logoUrl = b.settings.logo;
            if (b.settings.qrCodeUrl && !b.settings.qrCode) b.settings.qrCode = b.settings.qrCodeUrl;
            if (b.settings.qrCode && !b.settings.qrCodeUrl) b.settings.qrCodeUrl = b.settings.qrCode;
          }
        }
      }

      const cloudBranchIds = new Set(
        Array.isArray(cloudData.branches)
          ? cloudData.branches.map((cb: any) => cb?.id).filter(Boolean)
          : []
      );

      this.state.branches = mergeRecords('branches', this.state.branches || [], cloudData.branches, (b) => (b.name ? b.name.trim().toLowerCase() : undefined));
      
      // Authoritatively filter out deleted branches or branches absent from cloud snapshot
      this.state.branches = this.state.branches.filter((b) => {
        if (b.isMain || b.id === 'branch_1') return true;
        if (deletedIds.has(b.id)) return false;
        if (cloudBranchIds.size > 0 && !cloudBranchIds.has(b.id)) return false;
        return true;
      });
      this.state.branches = this.state.branches.map((b) => {
        const localStatus = statusMap[b.id];
        const cloudBranch = Array.isArray(cloudData.branches)
          ? cloudData.branches.find((cb: any) => cb && cb.id === b.id)
          : null;

        if (cloudBranch) {
          const cloudActive = cloudBranch.active === false ? false : true;
          const cloudUpdated = cloudBranch.updatedAt || '';
          const localUpdated = localStatus?.updatedAt || b.updatedAt || '';

          if (localStatus !== undefined && localUpdated) {
            if (cloudUpdated && cloudUpdated > localUpdated) {
              b.active = cloudActive;
              b.updatedAt = cloudUpdated;
              statusMap[b.id] = { active: b.active, updatedAt: cloudUpdated };
            } else {
              b.active = localStatus.active === true;
            }
          } else {
            b.active = cloudActive;
            b.updatedAt = cloudUpdated || new Date().toISOString();
            statusMap[b.id] = { active: b.active, updatedAt: b.updatedAt };
          }
        } else if (localStatus) {
          b.active = localStatus.active === true;
        } else {
          b.active = b.active !== false;
        }

        let bSettings = b.settings || {};
        try {
          const localSaved = localStorage.getItem(`quickline_shop_settings_${b.id}_v1`);
          if (localSaved) {
            bSettings = { ...JSON.parse(localSaved), ...bSettings };
          }
        } catch {}

        if (bSettings.logoUrl && !bSettings.logo) bSettings.logo = bSettings.logoUrl;
        if (bSettings.logo && !bSettings.logoUrl) bSettings.logoUrl = bSettings.logo;
        if (bSettings.qrCodeUrl && !bSettings.qrCode) bSettings.qrCode = bSettings.qrCodeUrl;
        if (bSettings.qrCode && !bSettings.qrCodeUrl) bSettings.qrCodeUrl = bSettings.qrCode;

        try {
          localStorage.setItem(`quickline_shop_settings_${b.id}_v1`, JSON.stringify(bSettings));
        } catch {}

        const resolvedName = bSettings.shopName || bSettings.storeName || b.name;
        const resolvedLocation = bSettings.address || bSettings.location || b.location;
        const resolvedPhone = bSettings.phone !== undefined ? bSettings.phone : b.phone;
        const resolvedEmail = bSettings.email !== undefined ? bSettings.email : b.email;
        const resolvedCr = bSettings.crNumber !== undefined ? bSettings.crNumber : b.crNumber;
        const resolvedVat = bSettings.vatNumber !== undefined ? bSettings.vatNumber : b.vatNumber;

        if (b.id === 'branch_1') {
          this.state.settings = { ...this.state.settings, ...bSettings };
          try {
            localStorage.setItem('quickline_phone_settings_v1', JSON.stringify(this.state.settings));
          } catch {}
        }

        return {
          ...b,
          name: resolvedName,
          location: resolvedLocation,
          phone: resolvedPhone,
          email: resolvedEmail,
          crNumber: resolvedCr,
          vatNumber: resolvedVat,
          settings: bSettings,
        };
      });
      try {
        localStorage.setItem('quickline_shop_status_map_v1', JSON.stringify(statusMap));
        localStorage.setItem('quickline_shop_branches_v1', JSON.stringify(this.state.branches));
      } catch {}
    }
    if (cloudData.shopId && cloudData.settings && cloudData.shopId !== 'all') {
      const targetId = cloudData.shopId;
      let targetBranch = (this.state.branches || []).find((b) => b.id === targetId);
      if (!targetBranch) {
        targetBranch = {
          id: targetId,
          name: cloudData.settings.shopName || cloudData.settings.storeName || `Shop ${targetId}`,
          location: cloudData.settings.address || cloudData.settings.location || 'Branch',
          phone: cloudData.settings.phone,
          email: cloudData.settings.email,
          crNumber: cloudData.settings.crNumber,
          vatNumber: cloudData.settings.vatNumber,
          active: true,
          isMain: targetId === 'branch_1',
          settings: cloudData.settings,
        };
        this.state.branches.push(targetBranch);
      }

      // Ensure both logoUrl and logo, qrCodeUrl and qrCode are mutually set
      const s = cloudData.settings;
      if (s.logoUrl && !s.logo) s.logo = s.logoUrl;
      if (s.logo && !s.logoUrl) s.logoUrl = s.logo;
      if (s.qrCodeUrl && !s.qrCode) s.qrCode = s.qrCodeUrl;
      if (s.qrCode && !s.qrCodeUrl) s.qrCodeUrl = s.qrCode;

      targetBranch.settings = { ...(targetBranch.settings || {}), ...s };
      if (s.storeName || s.shopName) {
        targetBranch.name = s.shopName || s.storeName;
      }
      if (s.address || s.location) {
        targetBranch.location = s.address || s.location;
      }
      if (s.phone) targetBranch.phone = s.phone;
      if (s.email) targetBranch.email = s.email;
      if (s.crNumber) targetBranch.crNumber = s.crNumber;
      if (s.vatNumber) targetBranch.vatNumber = s.vatNumber;
      try {
        localStorage.setItem(`quickline_shop_settings_${targetId}_v1`, JSON.stringify(targetBranch.settings));
        localStorage.setItem('quickline_shop_branches_v1', JSON.stringify(this.state.branches));
      } catch {}
      if (targetId === 'branch_1') {
        this.state.settings = { ...this.state.settings, ...s };
      }
      updatedCount++;
    }
    if (cloudData.product_categories) {
      this.state.product_categories = mergeRecords('product_categories', this.state.product_categories || [], cloudData.product_categories, (c) => (c.name ? c.name.trim().toLowerCase() : undefined));
    }
    if (cloudData.product_brands) {
      this.state.product_brands = mergeRecords('product_brands', this.state.product_brands || [], cloudData.product_brands, (b) => (b.name ? b.name.trim().toLowerCase() : undefined));
    }
    if (cloudData.salesmen) {
      this.state.salesmen = mergeRecords('salesmen', this.state.salesmen || [], cloudData.salesmen, (sm) => (sm.phone ? sm.phone.replace(/\D/g, '') : (sm.name || '').trim().toLowerCase()));
    }
    if (cloudData.accessories) {
      this.state.accessories = mergeRecords('accessories', this.state.accessories || [], cloudData.accessories, (a) => a.barcode || (a.name ? a.name.trim().toLowerCase() : undefined));
    }
    if (cloudData.consignment_stocks) {
      this.state.consignment_stocks = mergeRecords(
        'consignment_stocks',
        this.state.consignment_stocks || [],
        cloudData.consignment_stocks,
        (cs) => (cs.supplierId && cs.productId ? `${shopPrefix(cs)}_${cs.supplierId}_${cs.productId}` : `${shopPrefix(cs)}_${cs.id}`)
      );
    }
    if (cloudData.consignment_sales) {
      this.state.consignment_sales = mergeRecords(
        'consignment_sales',
        this.state.consignment_sales || [],
        cloudData.consignment_sales,
        (csl) => (csl.saleId && csl.consignmentStockId ? `${shopPrefix(csl)}_${csl.saleId}_${csl.consignmentStockId}` : (csl.invoiceNumber && csl.consignmentStockId ? `${shopPrefix(csl)}_${csl.invoiceNumber}_${csl.consignmentStockId}` : `${shopPrefix(csl)}_${csl.id}`))
      );
    }
    if (cloudData.consignment_settlements) {
      this.state.consignment_settlements = mergeRecords(
        'consignment_settlements',
        this.state.consignment_settlements || [],
        cloudData.consignment_settlements,
        (css) => `${shopPrefix(css)}_${css.settlementNumber || css.id}`
      );
    }
    if (cloudData.consignment_logs) {
      this.state.consignment_logs = mergeRecords(
        'consignment_logs',
        this.state.consignment_logs || [],
        cloudData.consignment_logs,
        (csl) => (csl.consignmentStockId && csl.type && csl.quantity && csl.date ? `${shopPrefix(csl)}_${csl.consignmentStockId}_${csl.type}_${csl.date}_${csl.quantity}` : `${shopPrefix(csl)}_${csl.id}`)
      );
    }
    if (cloudData.heldCarts) {
      this.state.heldCarts = mergeRecords(
        'heldCarts',
        this.state.heldCarts || [],
        cloudData.heldCarts,
        (hc) => (hc.timestamp && hc.customerName ? `${shopPrefix(hc)}_${hc.timestamp}_${hc.customerName}` : `${shopPrefix(hc)}_${hc.id}`)
      );
      this.state.held_sales = this.state.heldCarts;
    }

    if (updatedCount > 0) {
      this.persist();
    }

    return { updated: updatedCount > 0, count: updatedCount };
  }

  public getActiveShopId(): string {
    const activeUser = this.getActiveUser();
    const isSuper = this.isSuperAdmin(activeUser);
    const shops = this.getAllShopsRaw();
    const mainShop = shops.find((s) => s.isMain) || shops[0] || { id: 'branch_1' };

    // Non-super-admins are strictly locked to their assigned shop
    // They can NEVER access or switch to another shop's data
    // NEVER silently fall back to Main Branch for an assigned shop!
    if (!isSuper) {
      if (activeUser?.shopId && activeUser.shopId !== 'all') {
        // Ensure assigned shop branch exists in local state so lookups succeed
        if (!shops.some((s) => s.id === activeUser.shopId)) {
          const fallbackBranch: ShopBranch = {
            id: activeUser.shopId,
            name: `Branch (${activeUser.shopId})`,
            location: 'Assigned Shop Location',
            active: true,
            isMain: false,
          };
          this.state.branches.push(fallbackBranch);
          try {
            localStorage.setItem('quickline_shop_branches_v1', JSON.stringify(this.state.branches));
          } catch {}
        }
        return activeUser.shopId;
      }
      const savedShopId = localStorage.getItem('quickline_active_shop_id_v1');
      if (savedShopId && savedShopId !== 'all') {
        return savedShopId;
      }
      return mainShop.id;
    }

    // Super Admin:
    const savedShopId = this.state.activeShopId || localStorage.getItem('quickline_active_shop_id_v1');
    if (savedShopId === 'all') {
      return 'all';
    }
    if (savedShopId && shops.some((s) => s.id === savedShopId)) {
      return savedShopId;
    }
    return mainShop.id;
  }

  public getActiveShop(): ShopBranch {
    const activeId = this.getActiveShopId();
    const shops = this.getAllShopsRaw();
    if (activeId === 'all') {
      return {
        id: 'all',
        name: 'All Shops (Super Admin Overview)',
        location: 'Consolidated Multi-Shop Network',
        active: true,
        isMain: false,
      };
    }
    const found = shops.find((s) => s.id === activeId);
    return found || shops.find((s) => s.isMain) || shops[0];
  }

  public setActiveShop(shopId: string, force: boolean = false): boolean {
    const activeUser = this.getActiveUser();
    const isSuper = this.isSuperAdmin(activeUser);
    if (!force && !isSuper && activeUser?.shopId && activeUser.shopId !== shopId) {
      return false; // Forbidden for non-super-admins to switch away from assigned shop
    }
    const shops = this.getAllShopsRaw();
    if (shopId !== 'all' && !shops.some((s) => s.id === shopId)) {
      this.state.branches.push({
        id: shopId,
        name: `Shop (${shopId})`,
        location: 'Branch Location',
        active: true,
        isMain: false,
      });
    }
    this.state.activeShopId = shopId;
    try {
      localStorage.setItem('quickline_active_shop_id_v1', shopId);
    } catch {}
    this.persist();
    return true;
  }

  public resolveNewItemShopId(): string {
    const active = this.getActiveShopId();
    if (active && active !== 'all') return active;
    const main = this.getAllShopsRaw().find((s) => s.isMain) || this.getAllShopsRaw()[0];
    return main ? main.id : 'branch_1';
  }

  /**
   * Strictly enforces shopId-based access for every existing data type.
   * - Super Admin keeps global access (returns true for any shop).
   * - Other users can ONLY access data belonging to their assigned shop.
   */
  public isItemAccessible(itemShopId?: string): boolean {
    const activeUser = this.getActiveUser();
    if (this.isSuperAdmin(activeUser)) {
      return true; // Super Admin keeps global access
    }
    const userShopId = this.getActiveShopId();
    if (!itemShopId) {
      return userShopId === 'branch_1';
    }
    return itemShopId === userShopId;
  }

  public getShopStats(shopId: string) {
    const isSuper = this.isSuperAdmin();
    const activeShopId = this.getActiveShopId();
    if (!isSuper && shopId !== activeShopId) {
      return {
        productsCount: 0,
        salesCount: 0,
        salesTotal: 0,
        staffCount: 0,
        activeRepairsCount: 0,
      };
    }
    const matches = (id?: string) => id === shopId || (!id && shopId === 'branch_1');
    const productsCount = (this.state.products || []).filter((p) => matches(p.shopId)).length;
    const shopSales = (this.state.sales || []).filter((s) => matches(s.shopId) && s.status !== 'refunded');
    const salesCount = shopSales.length;
    const salesTotal = Number(shopSales.reduce((sum, s) => sum + getSaleRevenue(s), 0).toFixed(3));
    const staffCount = (this.state.users || []).filter((u) => {
      const uEmail = (u.email || '').trim().toLowerCase();
      if (u.role === 'super_admin' || uEmail === 'gdrasel04@gmail.com') {
        return false;
      }
      return matches(u.shopId) || (shopId === 'branch_1' && u.shopId === 'all');
    }).length;
    const activeRepairsCount = (this.state.repairs || []).filter(
      (r) => matches(r.shopId) && r.status !== 'delivered' && r.status !== 'cancelled'
    ).length;
    return {
      productsCount,
      salesCount,
      salesTotal,
      staffCount,
      activeRepairsCount,
    };
  }

  public getState(): Readonly<DatabaseState> {
    const activeShopId = this.getActiveShopId();
    const shops = this.getShops();
    const fallbackShop: ShopBranch = {
      id: 'branch_1',
      name: 'Main Branch',
      location: 'Manama, Bahrain',
      active: true,
      isMain: true,
    };
    const mainShop: ShopBranch = shops.find((s) => s.isMain) || shops[0] || fallbackShop;
    const mainShopId = mainShop.id;

    // Super Admin overview ('all') returns the complete state
    if (activeShopId === 'all' && this.isSuperAdmin()) {
      return this.state;
    }

    const matchesShop = (itemShopId?: string): boolean => {
      if (!itemShopId) {
        return activeShopId === 'branch_1';
      }
      return itemShopId === activeShopId;
    };

    const filteredProducts = (this.state.products || []).filter((p) => matchesShop(p.shopId));
    const filteredProductIds = new Set(filteredProducts.map((p) => p.id));

    const filteredPurchases = (this.state.purchases || []).filter((p) => matchesShop(p.shopId));
    const filteredPurchaseIds = new Set(filteredPurchases.map((p) => p.id));

    const filteredSales = (this.state.sales || []).filter((s) => matchesShop(s.shopId));
    const filteredSaleIds = new Set(filteredSales.map((s) => s.id));

    const filteredRepairs = (this.state.repairs || []).filter((r) => matchesShop(r.shopId));
    const filteredRepairIds = new Set(filteredRepairs.map((r) => r.id));

    const filteredImeis = (this.state.product_imei || []).filter(
      (i) => matchesShop(i.shopId) || (i.productId && filteredProductIds.has(i.productId))
    );
    const filteredAccessories = (this.state.accessories || []).filter((a) => matchesShop(a.shopId));
    const filteredCustomers = (this.state.customers || []).filter((c) => matchesShop(c.shopId));
    const filteredSuppliers = (this.state.suppliers || []).filter((s) => matchesShop(s.shopId));
    const filteredExpenses = (this.state.expenses || []).filter((e) => matchesShop(e.shopId));
    const filteredPayments = (this.state.payments || []).filter((p) => matchesShop(p.shopId));
    const filteredInvoices = (this.state.invoices || []).filter((inv) => {
      if (!matchesShop(inv.shopId)) return false;
      if (inv.saleId && !filteredSaleIds.has(inv.saleId)) return false;
      if (inv.repairTicketId && !filteredRepairIds.has(inv.repairTicketId)) return false;
      return true;
    });
    const filteredStockMovements = (this.state.stock_movements || []).filter((m) => matchesShop(m.shopId));
    const filteredSalesmen = (this.state.salesmen || []).filter((s) => matchesShop(s.shopId));
    const filteredHeldCarts = (this.state.heldCarts || []).filter((h) => matchesShop(h.shopId));

    const filteredConsignmentStocks = (this.state.consignment_stocks || []).filter((c) => matchesShop(c.shopId));
    const filteredConsignmentSales = (this.state.consignment_sales || []).filter((c) => matchesShop(c.shopId));
    const filteredConsignmentSettlements = (this.state.consignment_settlements || []).filter((c) =>
      matchesShop(c.shopId)
    );
    const filteredConsignmentLogs = (this.state.consignment_logs || []).filter((c) => matchesShop(c.shopId));

    const filteredCategories = (this.state.product_categories || []).filter(
      (c) => !c.shopId || matchesShop(c.shopId)
    );
    const filteredBrands = (this.state.product_brands || []).filter(
      (b) => !b.shopId || matchesShop(b.shopId)
    );

    const currentShop: ShopBranch = shops.find((s) => s.id === activeShopId) || mainShop;
    const scopedSettings: StoreSettings = this.getShopSettings(activeShopId);

    const isSuper = this.isSuperAdmin();
    const filteredUsers = isSuper
      ? this.state.users
      : (this.state.users || []).filter((u) => {
          const uEmail = (u.email || '').trim().toLowerCase();
          if (
            uEmail === 'gdrasel04@gmail.com' ||
            (u.role === 'super_admin' && uEmail === 'gdrasel04@gmail.com') ||
            u.shopId === 'all'
          ) {
            return false;
          }
          return matchesShop(u.shopId);
        });

    return {
      ...this.state,
      products: filteredProducts,
      product_categories: filteredCategories,
      product_brands: filteredBrands,
      product_imei: filteredImeis,
      imeiPhones: filteredImeis,
      accessories: filteredAccessories,
      purchases: filteredPurchases,
      purchase_items: (this.state.purchase_items || []).filter(
        (pi) => filteredPurchaseIds.has(pi.purchaseId || '') && (matchesShop(pi.shopId) || !pi.shopId)
      ),
      sales: filteredSales,
      sale_items: (this.state.sale_items || []).filter(
        (si) => filteredSaleIds.has(si.saleId) && (matchesShop(si.shopId) || !si.shopId)
      ),
      customers: filteredCustomers,
      suppliers: filteredSuppliers,
      repairs: filteredRepairs,
      repairTickets: filteredRepairs,
      repair_parts: (this.state.repair_parts || []).filter(
        (rp) =>
          ((rp.repairId && filteredRepairIds.has(rp.repairId)) ||
            (rp.ticketNumber && filteredRepairs.some((r) => r.ticketNumber === rp.ticketNumber))) &&
          (matchesShop(rp.shopId) || !rp.shopId)
      ),
      expenses: filteredExpenses,
      payments: filteredPayments,
      invoices: filteredInvoices,
      stock_movements: filteredStockMovements,
      salesmen: filteredSalesmen,
      consignment_stocks: filteredConsignmentStocks,
      consignment_sales: filteredConsignmentSales,
      consignment_settlements: filteredConsignmentSettlements,
      consignment_logs: filteredConsignmentLogs,
      heldCarts: filteredHeldCarts,
      held_sales: filteredHeldCarts,
      users: filteredUsers,
      staff: filteredUsers,
      branches: isSuper ? shops : shops.filter((b) => b.id === activeShopId),
      settings: scopedSettings,
    };
  }

  public getActiveUser(): UserStaff {
    const found = this.state.users.find(
      (s) => s.id === this.state.activeUserId && s.active !== false && !this.isUserShopDeactivated(s)
    );
    const resolved =
      found ||
      this.state.users.find((s) => s.active !== false && !this.isUserShopDeactivated(s)) ||
      this.state.users.find((s) => s.active !== false) ||
      this.state.users[0] ||
      initialStaff[0];
    const email = (resolved.email || '').trim().toLowerCase();
    const isSuperAdminAccount = email === 'gdrasel04@gmail.com';
    const normalizedRole = normalizeUserRole(resolved.role);
    const effectiveRole = isSuperAdminAccount
      ? 'super_admin'
      : (normalizedRole === 'super_admin' ? 'admin' : normalizedRole);
    return {
      ...resolved,
      role: effectiveRole,
    };
  }

  public getUserPermissions(user?: UserStaff | null): RolePermissionSet {
    return getRolePermissionsForUser(user || this.getActiveUser());
  }

  public isSuperAdmin(user?: UserStaff | null): boolean {
    const target = user || this.getActiveUser();
    return this.getUserPermissions(target).isSuperAdmin;
  }

  public isAdmin(): boolean {
    const activeUser = this.getActiveUser();
    const role = normalizeUserRole(activeUser?.role);
    return !activeUser || role === 'super_admin' || role === 'admin' || role === 'manager';
  }

  public canManageUsers(user?: UserStaff | null): boolean {
    return this.getUserPermissions(user || this.getActiveUser()).canManageUsers;
  }

  public canManageRoles(user?: UserStaff | null): boolean {
    return this.getUserPermissions(user || this.getActiveUser()).canManageRoles;
  }

  public canManageShops(user?: UserStaff | null): boolean {
    return this.getUserPermissions(user || this.getActiveUser()).canManageShops;
  }

  public canBackup(user?: UserStaff | null): boolean {
    return this.getUserPermissions(user || this.getActiveUser()).canBackup;
  }

  public canFactoryReset(user?: UserStaff | null): boolean {
    const target = user || this.getActiveUser();
    const email = (target?.email || '').trim().toLowerCase();
    return email === 'gdrasel04@gmail.com';
  }

  public isUserShopDeactivated(userOrEmail?: UserStaff | string | null): boolean {
    if (!userOrEmail) return false;
    let cleanEmail = '';
    let shopId = '';

    if (typeof userOrEmail === 'string') {
      cleanEmail = userOrEmail.trim().toLowerCase();
      if (cleanEmail === 'gdrasel04@gmail.com') return false;
      const found = (this.state.users || []).find(
        (u) =>
          (u.email || '').trim().toLowerCase() === cleanEmail ||
          (u.username || '').trim().toLowerCase() === cleanEmail
      );
      if (found) {
        shopId = found.shopId || '';
        if (found.role === 'super_admin' || found.shopId === 'all') {
          return false;
        }
      }
    } else {
      cleanEmail = (userOrEmail.email || '').trim().toLowerCase();
      shopId = userOrEmail.shopId || '';
      if (
        this.isSuperAdmin(userOrEmail) ||
        cleanEmail === 'gdrasel04@gmail.com' ||
        userOrEmail.role === 'super_admin' ||
        shopId === 'all'
      ) {
        return false;
      }
    }

    const allShops = this.getAllShopsRaw();

    // Check if the user is the designated admin for a deactivated shop
    if (cleanEmail) {
      const adminOfShop = allShops.find(
        (s) => (s.adminEmail || '').trim().toLowerCase() === cleanEmail
      );
      if (adminOfShop && adminOfShop.active === false) {
        return true;
      }
    }

    // Check if the user is assigned to a deactivated shop
    if (shopId && shopId !== 'all') {
      const assignedShop = allShops.find((s) => s.id === shopId);
      if (assignedShop && assignedShop.active === false) {
        return true;
      }
    }

    return false;
  }

  public isModuleAllowed(moduleId: ModuleId, user?: UserStaff | null): boolean {
    return isModuleAllowedForUser(user || this.getActiveUser(), moduleId);
  }

  public getDefaultModule(user?: UserStaff | null): ModuleId {
    return getDefaultModuleForUser(user || this.getActiveUser());
  }

  public setActiveUser(userOrId: string | UserStaff, force: boolean = false) {
    const nextId = typeof userOrId === 'string' ? userOrId : userOrId?.id;
    if (!nextId) return;
    const target = this.state.users.find((u) => u.id === nextId);
    if (!target || target.active === false) {
      return;
    }
    if (!this.isSuperAdmin(target) && this.isUserShopDeactivated(target)) {
      return;
    }
    const currentActive = this.getActiveUser();
    const isCurrentSuper = this.isSuperAdmin(currentActive);
    if (!force && !isCurrentSuper) {
      // Normal staff (Manager, Cashier, Salesman, Technician) can NEVER switch accounts
      if (currentActive.role !== 'admin' && currentActive.id !== nextId) {
        return;
      }
      // Shop admin can ONLY switch to staff within their own assigned shop.
      // CAN NEVER switch to Super Admin or another shop's user.
      const targetEmail = (target.email || '').trim().toLowerCase();
      const isTargetSuper =
        this.isSuperAdmin(target) ||
        targetEmail === 'gdrasel04@gmail.com';

      if (isTargetSuper) {
        return;
      }
      if (target.shopId && currentActive.shopId && target.shopId !== currentActive.shopId) {
        return;
      }
      if (target.shopId === 'all') {
        return;
      }
    }
    this.state.activeUserId = nextId;
    if (!this.isSuperAdmin(target) && target.shopId && target.shopId !== 'all') {
      this.state.activeShopId = target.shopId;
      try {
        localStorage.setItem('quickline_active_shop_id_v1', target.shopId);
      } catch {}
    }
    this.persist();
  }

  // ==========================================
  // TABLE 17: STOCK MOVEMENTS (Traceability Engine)
  // ==========================================

  public recordStockMovement(
    movement: Omit<StockMovement, 'id' | 'createdAt'> & { createdAt?: string }
  ): StockMovement {
    const nowStr = movement.createdAt || new Date().toISOString().replace('T', ' ').slice(0, 16);
    const assignedShopId = this.isSuperAdmin()
      ? (movement.shopId || this.resolveNewItemShopId())
      : this.getActiveShopId();
    const seed = movement.referenceId ? `${movement.referenceId}_${movement.productId}_${movement.movementType}` : undefined;
    const smId = generateStableUniqueId('sm', seed);
    if (seed) {
      const existing = (this.state.stock_movements || []).find((sm) => sm.id === smId);
      if (existing) {
        return existing;
      }
    }
    const newMovement: StockMovement = {
      ...movement,
      id: smId,
      shopId: assignedShopId,
      createdAt: nowStr,
    };
    this.state.stock_movements = [newMovement, ...this.state.stock_movements];
    this.persist();
    return newMovement;
  }

  public getStockMovements(): StockMovement[] {
    return this.getState().stock_movements;
  }

  public getProductStockHistory(productId: string): StockMovement[] {
    return this.getStockMovements().filter((m) => m.productId === productId);
  }

  public deleteStockMovement(idOrReference: string): boolean {
    const prevLen = (this.state.stock_movements || []).length;
    this.state.stock_movements = (this.state.stock_movements || []).filter(
      (m) => m.id !== idOrReference && m.referenceNumber !== idOrReference && m.referenceId !== idOrReference
    );
    if (this.state.stock_movements.length !== prevLen) {
      this.persist();
      return true;
    }
    return false;
  }

  // ==========================================
  // TABLE 1: PRODUCTS
  // ==========================================

  public getProducts(): Product[] {
    return this.getState().products;
  }

  public addProduct(product: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>): Product {
    const nowIso = new Date().toISOString();
    const initialQty = product.quantity ?? product.stock ?? 0;
    const assignedShopId = this.isSuperAdmin()
      ? (product.shopId || this.resolveNewItemShopId())
      : this.getActiveShopId();
    const seed = product.barcode || product.sku;
    const prodId = generateStableUniqueId('prod', seed);
    if (seed) {
      const existing = (this.state.products || []).find((p) => p.id === prodId || (product.barcode && p.barcode === product.barcode) || (product.sku && p.sku === product.sku));
      if (existing) {
        return existing;
      }
    }
    const newProduct: Product = {
      ...product,
      id: prodId,
      shopId: assignedShopId,
      sku: product.sku || product.code || `SKU-${Date.now().toString().slice(-6)}`,
      code: product.code || product.sku || `SKU-${Date.now().toString().slice(-6)}`,
      quantity: initialQty,
      stock: initialQty,
      purchasePrice: product.purchasePrice ?? product.costPrice ?? 0,
      costPrice: product.purchasePrice ?? product.costPrice ?? 0,
      sellingPrice: product.sellingPrice || 0,
      wholesalePrice: product.wholesalePrice ?? product.sellingPrice ?? 0,
      minimumStock: product.minimumStock ?? product.reorderLevel ?? 2,
      reorderLevel: product.minimumStock ?? product.reorderLevel ?? 2,
      productType: product.productType || (product.hasImei ? 'phone' : 'accessory'),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.state.products = [newProduct, ...this.state.products];

    // Log stock movement if initial quantity > 0
    if (initialQty > 0) {
      this.recordStockMovement({
        productId: newProduct.id,
        productName: newProduct.name,
        sku: newProduct.sku,
        shopId: assignedShopId,
        movementType: 'adjustment_in',
        quantity: initialQty,
        previousStock: 0,
        newStock: initialQty,
        referenceType: 'manual_adjustment',
        referenceNumber: 'INITIAL-STOCK',
        unitCost: newProduct.costPrice,
        totalValue: newProduct.costPrice * initialQty,
        performedById: this.getActiveUser().id,
        performedByName: this.getActiveUser().name,
        notes: 'Initial catalog creation stock entry',
      });
    }

    this.persist();
    return newProduct;
  }

  public updateProduct(id: string, updates: Partial<Product>) {
    const prod = this.state.products.find((p) => p.id === id);
    if (!prod || !this.isItemAccessible(prod.shopId)) return;

    if (!this.isSuperAdmin()) {
      delete updates.shopId;
    }

    this.state.products = this.state.products.map((p) => {
      if (p.id !== id) return p;
      const updated = {
        ...p,
        ...updates,
        shopId: this.isSuperAdmin() ? (updates.shopId || p.shopId) : p.shopId,
        updatedAt: new Date().toISOString(),
      };
      if (updates.quantity !== undefined && updates.stock === undefined) {
        updated.stock = updates.quantity;
      } else if (updates.stock !== undefined && updates.quantity === undefined) {
        updated.quantity = updates.stock;
      }
      return updated;
    });
    this.persist();
  }

  public deleteProduct(id: string) {
    const prod = this.state.products.find((p) => p.id === id);
    if (!prod || !this.isItemAccessible(prod.shopId)) return;
    const prodShopId = prod.shopId || this.getActiveShopId() || 'branch_1';

    // Also remove and mark associated IMEIs for this product if still in_stock
    const linkedImeis = (this.state.product_imei || []).filter((ph) => ph.productId === id);
    const imeiMarkers = linkedImeis.map((ph) => ({
      id: ph.id,
      collection: 'product_imei',
      shopId: ph.shopId || prodShopId,
      secondaryKey: ph.imei1,
    }));

    this.recordDeletions([
      {
        id: prod.id,
        collection: 'products',
        shopId: prodShopId,
        secondaryKey: prod.barcode || prod.sku || prod.code,
      },
      ...imeiMarkers,
    ]);

    this.state.products = this.state.products.filter((p) => p.id !== id);
    if (linkedImeis.length > 0) {
      const linkedIds = new Set(linkedImeis.map((ph) => ph.id));
      this.state.product_imei = (this.state.product_imei || []).filter((ph) => !linkedIds.has(ph.id));
      this.state.imeiPhones = this.state.product_imei;
    }
    this.persist();
  }

  /**
   * Generates a standard retail EAN-13 barcode with valid Modulo 10 check digit.
   * Prefix '200' is standard in-store private barcode allocation.
   * Guarantees uniqueness against all existing products.
   */
  public generateUniqueBarcode(prefix: string = '200'): string {
    let attempts = 0;
    while (attempts < 1000) {
      attempts++;
      let body = prefix;
      while (body.length < 12) {
        body += Math.floor(Math.random() * 10).toString();
      }
      let sum = 0;
      for (let i = 0; i < 12; i++) {
        const digit = parseInt(body[i], 10);
        sum += i % 2 === 0 ? digit : digit * 3;
      }
      const checkDigit = (10 - (sum % 10)) % 10;
      const barcode = body + checkDigit.toString();

      if (this.isBarcodeUnique(barcode)) {
        return barcode;
      }
    }
    return `${prefix}${Date.now().toString().slice(-9)}${Math.floor(Math.random() * 10)}`;
  }

  public isBarcodeUnique(barcode: string, excludeId?: string): boolean {
    if (!barcode || !barcode.trim()) return true;
    const clean = barcode.trim().toLowerCase();
    const productConflict = this.state.products.some(
      (p) =>
        p.id !== excludeId &&
        ((p.barcode && p.barcode.trim().toLowerCase() === clean) ||
          (p.code && p.code.trim().toLowerCase() === clean))
    );
    if (productConflict) return false;

    const imeiConflict = (this.state.product_imei || []).some(
      (ph) =>
        ph.id !== excludeId &&
        ph.productId !== excludeId &&
        ph.barcode &&
        ph.barcode.trim().toLowerCase() === clean
    );
    if (imeiConflict) return false;

    const repairConflict = (this.state.repairs || []).some(
      (r) =>
        r.id !== excludeId &&
        r.ticketNumber !== excludeId &&
        ((r.barcode && r.barcode.trim().toLowerCase() === clean) ||
          (r.ticketNumber && r.ticketNumber.trim().toLowerCase() === clean))
    );
    if (repairConflict) return false;

    return true;
  }

  public findRepairByBarcode(barcode: string): RepairTicket | undefined {
    if (!barcode || !barcode.trim()) return undefined;
    const clean = barcode.trim().toLowerCase();
    return this.getState().repairs.find(
      (r) =>
        (r.barcode && r.barcode.trim().toLowerCase() === clean) ||
        (r.ticketNumber && r.ticketNumber.trim().toLowerCase() === clean) ||
        (r.deviceImei && r.deviceImei.trim().toLowerCase() === clean) ||
        (r.imeiOrSerial && r.imeiOrSerial.trim().toLowerCase() === clean)
    );
  }

  public findProductByBarcode(barcode: string): Product | undefined {
    if (!barcode || !barcode.trim()) return undefined;
    const clean = barcode.trim().toLowerCase();
    const scoped = this.getState();
    const directMatch = scoped.products.find(
      (p) =>
        (p.barcode && p.barcode.trim().toLowerCase() === clean) ||
        (p.code && p.code.trim().toLowerCase() === clean) ||
        (p.sku && p.sku.trim().toLowerCase() === clean)
    );
    if (directMatch) return directMatch;

    const imeiMatch = scoped.product_imei.find(
      (ph) =>
        ph.imei1.trim().toLowerCase() === clean ||
        (ph.imei2 && ph.imei2.trim().toLowerCase() === clean) ||
        (ph.serialNumber && ph.serialNumber.trim().toLowerCase() === clean) ||
        (ph.barcode && ph.barcode.trim().toLowerCase() === clean) ||
        (ph.sku && ph.sku.trim().toLowerCase() === clean)
    );
    if (imeiMatch) {
      return this.findMatchingInventoryProductForPhone(imeiMatch);
    }
    return undefined;
  }

  public adjustProductStock(
    id: string,
    newStock: number,
    reasonOrOptions?:
      | string
      | {
          reason?: string;
          costPrice?: number;
          sellingPrice?: number;
          dateTime?: string;
          performedById?: string;
          performedByName?: string;
          referenceNumber?: string;
          shopId?: string;
        }
  ) {
    const prod = this.state.products.find((p) => p.id === id);
    if (!prod || !this.isItemAccessible(prod.shopId)) return;

    const prevStock = prod.stock;
    const diff = newStock - prevStock;
    if (diff === 0) return;

    const safeNewStock = Math.max(0, newStock);

    const isObj = typeof reasonOrOptions === 'object' && reasonOrOptions !== null;
    const reason = isObj ? reasonOrOptions.reason : (reasonOrOptions as string | undefined);
    const newCostPrice =
      isObj && typeof reasonOrOptions.costPrice === 'number' && reasonOrOptions.costPrice >= 0
        ? reasonOrOptions.costPrice
        : (prod.purchasePrice ?? prod.costPrice);
    const newSellingPrice =
      isObj && typeof reasonOrOptions.sellingPrice === 'number' && reasonOrOptions.sellingPrice >= 0
        ? reasonOrOptions.sellingPrice
        : prod.sellingPrice;
    const customDateTime = isObj ? reasonOrOptions.dateTime : undefined;
    const customRefNumber =
      isObj && reasonOrOptions.referenceNumber
        ? reasonOrOptions.referenceNumber
        : `ADJ-${Date.now().toString().slice(-6)}`;
    const assignedShopId =
      isObj && reasonOrOptions.shopId ? reasonOrOptions.shopId : (prod.shopId || this.getActiveShopId());

    this.state.products = this.state.products.map((p) =>
      p.id === id
        ? {
            ...p,
            stock: safeNewStock,
            quantity: safeNewStock,
            costPrice: newCostPrice,
            purchasePrice: newCostPrice,
            sellingPrice: newSellingPrice,
            updatedAt: new Date().toISOString(),
          }
        : p
    );

    // Record traceable movement as a separate history record (never touches sales/purchases)
    this.recordStockMovement({
      productId: prod.id,
      productName: prod.name,
      sku: prod.sku || prod.code,
      shopId: assignedShopId,
      movementType: diff > 0 ? 'adjustment_in' : 'adjustment_out',
      quantity: diff,
      previousStock: prevStock,
      newStock: safeNewStock,
      referenceType: 'manual_adjustment',
      referenceNumber: customRefNumber,
      unitCost: newCostPrice,
      unitPrice: newSellingPrice,
      totalValue: Math.abs(diff) * newCostPrice,
      performedById: (isObj && reasonOrOptions.performedById) || this.getActiveUser().id,
      performedByName: (isObj && reasonOrOptions.performedByName) || this.getActiveUser().name,
      notes: reason || `Manual stock level adjustment (${diff > 0 ? '+' : ''}${diff})`,
      createdAt: customDateTime || new Date().toISOString().replace('T', ' ').slice(0, 16),
    });

    this.persist();
  }

  public transferProductStock(
    id: string,
    quantity: number,
    fromLocation: string,
    toLocation: string,
    notes?: string
  ) {
    const prod = this.state.products.find((p) => p.id === id);
    if (!prod || !this.isItemAccessible(prod.shopId)) return;

    // Update product location
    this.state.products = this.state.products.map((p) =>
      p.id === id
        ? {
            ...p,
            location: toLocation,
            updatedAt: new Date().toISOString(),
          }
        : p
    );

    // Record traceable movement for the transfer
    this.recordStockMovement({
      productId: prod.id,
      productName: prod.name,
      sku: prod.sku || prod.code,
      shopId: prod.shopId,
      movementType: 'transfer',
      quantity: quantity,
      previousStock: prod.stock,
      newStock: prod.stock,
      referenceType: 'manual_adjustment',
      referenceNumber: `TRF-${Date.now().toString().slice(-6)}`,
      unitCost: prod.costPrice,
      totalValue: quantity * prod.costPrice,
      performedById: this.getActiveUser().id,
      performedByName: this.getActiveUser().name,
      notes: `Transferred ${quantity} ${prod.unit || 'pcs'} from "${fromLocation}" to "${toLocation}". ${notes || ''}`.trim(),
    });

    this.persist();
  }

  // ==========================================
  // TABLE 2: PRODUCT CATEGORIES
  // ==========================================

  public getCategories(): ProductCategoryItem[] {
    return this.getState().product_categories;
  }

  public addCategory(category: Omit<ProductCategoryItem, 'id' | 'createdAt'>): ProductCategoryItem {
    const cleanName = category.name.toLowerCase().trim();
    const existing = this.state.product_categories.find((c) => c.name.toLowerCase().trim() === cleanName);
    if (existing) {
      return existing;
    }
    const assignedShopId = this.isSuperAdmin()
      ? category.shopId
      : this.getActiveShopId();
    const newCat: ProductCategoryItem = {
      ...category,
      id: generateStableUniqueId('cat', cleanName),
      shopId: assignedShopId,
      productCount: 0,
      createdAt: new Date().toISOString().split('T')[0],
    };
    this.state.product_categories = [...this.state.product_categories, newCat];
    this.persist();
    return newCat;
  }

  public updateCategory(id: string, updates: Partial<ProductCategoryItem>) {
    const cat = this.state.product_categories.find((c) => c.id === id);
    if (!cat || (cat.shopId && !this.isItemAccessible(cat.shopId))) return;
    if (!this.isSuperAdmin()) delete updates.shopId;
    this.state.product_categories = this.state.product_categories.map((c) =>
      c.id === id ? { ...c, ...updates } : c
    );
    this.persist();
  }

  public deleteCategory(id: string) {
    const cat = this.state.product_categories.find((c) => c.id === id);
    if (!cat || (cat.shopId && !this.isItemAccessible(cat.shopId))) return;
    this.recordDeletion({
      id: cat.id,
      collection: 'product_categories',
      shopId: cat.shopId || 'all',
      secondaryKey: cat.name,
    });
    this.state.product_categories = this.state.product_categories.filter((c) => c.id !== id);
    this.persist();
  }

  // ==========================================
  // TABLE 3: PRODUCT BRANDS
  // ==========================================

  public getBrands(): ProductBrand[] {
    return this.getState().product_brands;
  }

  public addBrand(brand: Omit<ProductBrand, 'id' | 'createdAt'>): ProductBrand {
    const cleanName = brand.name.toLowerCase().trim();
    const existing = this.state.product_brands.find((b) => b.name.toLowerCase().trim() === cleanName);
    if (existing) {
      return existing;
    }
    const assignedShopId = this.isSuperAdmin()
      ? brand.shopId
      : this.getActiveShopId();
    const newBrand: ProductBrand = {
      ...brand,
      id: generateStableUniqueId('brand', cleanName),
      shopId: assignedShopId,
      productCount: 0,
      createdAt: new Date().toISOString().split('T')[0],
    };
    this.state.product_brands = [...this.state.product_brands, newBrand];
    this.persist();
    return newBrand;
  }

  public updateBrand(id: string, updates: Partial<ProductBrand>) {
    const b = this.state.product_brands.find((brand) => brand.id === id);
    if (!b || (b.shopId && !this.isItemAccessible(b.shopId))) return;
    if (!this.isSuperAdmin()) delete updates.shopId;
    this.state.product_brands = this.state.product_brands.map((brand) =>
      brand.id === id ? { ...brand, ...updates } : brand
    );
    this.persist();
  }

  public deleteBrand(id: string) {
    const b = this.state.product_brands.find((brand) => brand.id === id);
    if (!b || (b.shopId && !this.isItemAccessible(b.shopId))) return;
    this.recordDeletion({
      id: b.id,
      collection: 'product_brands',
      shopId: b.shopId || 'all',
      secondaryKey: b.name,
    });
    this.state.product_brands = this.state.product_brands.filter((brand) => brand.id !== id);
    this.persist();
  }

  // ==========================================
  // TABLE 4: PRODUCT IMEI (Mobile Phones & Traceability)
  // "Do not allow the same IMEI to be sold twice."
  // "When a phone is sold, automatically mark its IMEI as SOLD."
  // ==========================================

  public getProductIMEIs(): ProductIMEI[] {
    return this.getState().product_imei;
  }

  public getIMEIPhones(): ProductIMEI[] {
    return this.getState().product_imei;
  }

  public findIMEI(imei: string): ProductIMEI | undefined {
    const clean = (imei || '').trim().toLowerCase();
    if (!clean) return undefined;
    return this.getState().product_imei.find(
      (p) =>
        p.imei1.trim().toLowerCase() === clean ||
        (p.imei2 && p.imei2.trim().toLowerCase() === clean) ||
        (p.serialNumber && p.serialNumber.trim().toLowerCase() === clean)
    );
  }

  public buildPhoneProductName(phone: {
    brand?: string;
    model?: string;
    storage?: string;
    color?: string;
    productName?: string;
  }): string {
    if (phone.productName && phone.productName.trim()) {
      return phone.productName.trim();
    }
    const brand = (phone.brand || '').trim();
    const model = (phone.model || '').trim();
    if (!brand && !model) return 'Mobile Device';
    if (!brand) return model;
    if (!model) return brand;
    if (model.toLowerCase().startsWith(brand.toLowerCase())) {
      return model;
    }
    return `${brand} ${model}`;
  }

  public findMatchingInventoryProductForPhone(phone: Partial<ProductIMEI>): Product | undefined {
    // 1. Direct productId match
    if (phone.productId) {
      const byId = this.state.products.find((p) => p.id === phone.productId);
      if (byId) return byId;
    }

    // 2. SKU or Barcode match (if explicitly provided)
    if (phone.sku && phone.sku.trim()) {
      const skuClean = phone.sku.trim().toLowerCase();
      const bySku = this.state.products.find(
        (p) =>
          (p.sku && p.sku.trim().toLowerCase() === skuClean) ||
          (p.code && p.code.trim().toLowerCase() === skuClean)
      );
      if (bySku) return bySku;
    }

    if (phone.barcode && phone.barcode.trim()) {
      const bcClean = phone.barcode.trim().toLowerCase();
      const byBc = this.state.products.find(
        (p) => p.barcode && p.barcode.trim().toLowerCase() === bcClean
      );
      if (byBc) return byBc;
    }

    // 3. Name / Brand + Model match
    const canonicalName = this.buildPhoneProductName(phone).toLowerCase();
    const modelClean = (phone.model || '').trim().toLowerCase();
    const brandClean = (phone.brand || '').trim().toLowerCase();
    const storageClean = (phone.storage || '').trim().toLowerCase();

    const candidates = this.state.products.filter((p) => {
      const pName = (p.name || '').trim().toLowerCase();
      const pModel = (p.model || '').trim().toLowerCase();
      const pBrand = (p.brand || '').trim().toLowerCase();

      if (pName === canonicalName) return true;
      if (phone.productName && pName === phone.productName.trim().toLowerCase()) return true;
      if (modelClean && pName === modelClean) return true;
      if (brandClean && modelClean && pName === `${brandClean} ${modelClean}`) return true;
      if (storageClean && brandClean && modelClean && pName === `${brandClean} ${modelClean} ${storageClean}`) {
        return true;
      }
      if (modelClean && pModel === modelClean && (!brandClean || !pBrand || pBrand === brandClean)) {
        return true;
      }
      if (p.category === 'phones' && modelClean && pName.includes(modelClean) && (!brandClean || pName.includes(brandClean) || pBrand === brandClean)) {
        return true;
      }
      return false;
    });

    if (candidates.length === 1) {
      return candidates[0];
    }
    if (candidates.length > 1) {
      if (storageClean) {
        const storageMatch = candidates.find(
          (p) =>
            (p.storage && p.storage.trim().toLowerCase() === storageClean) ||
            p.name.toLowerCase().includes(storageClean)
        );
        if (storageMatch) return storageMatch;
      }
      return candidates[0];
    }

    return undefined;
  }

  /**
   * Ensures every IMEI phone in product_imei is linked to a valid Product in products,
   * and deduplicates any duplicate IMEI records so IMEI Hub and Inventory stay 100% unified.
   */
  public reconcileIMEIInventory(): void {
    if (!Array.isArray(this.state.product_imei)) return;

    // 1. Deduplicate product_imei by imei1
    const seenImeis = new Map<string, ProductIMEI>();
    const dedupedPhones: ProductIMEI[] = [];
    for (const ph of this.state.product_imei) {
      const clean = (ph.imei1 || '').trim().toLowerCase();
      if (!clean) continue;
      if (!seenImeis.has(clean)) {
        seenImeis.set(clean, ph);
        dedupedPhones.push(ph);
      }
    }
    this.state.product_imei = dedupedPhones;

    // 2. Ensure every phone is linked to an existing or newly created Product in this.state.products
    const nowDate = new Date().toISOString().split('T')[0];

    this.state.product_imei = this.state.product_imei.map((ph) => {
      let prod = this.findMatchingInventoryProductForPhone(ph);
      const isInStock = ph.status === 'in_stock';
      const costPrice = Number(ph.purchasePrice ?? ph.purchaseCost ?? 0);
      const sellingPrice = Number(ph.sellingPrice || (costPrice > 0 ? Number((costPrice * 1.15).toFixed(3)) : 0));

      if (!prod) {
        const productName = this.buildPhoneProductName(ph);
        const brandCode = (ph.brand || 'MOB').replace(/[^a-zA-Z0-9]/g, '').slice(0, 3).toUpperCase() || 'MOB';
        const modelCode = (ph.model || 'DEV').replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() || 'DEV';
        const sku = ph.sku?.trim() || `${brandCode}-${modelCode}-${ph.imei1.slice(-4)}`;
        const barcode = ph.barcode?.trim() || '';

        const newProd: Product = {
          id: `prod_imei_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
          name: productName,
          sku,
          code: sku,
          barcode,
          category: 'phones',
          categoryId: 'cat_phones',
          categoryName: 'Smartphones',
          brand: ph.brand || 'Generic',
          model: ph.model || productName,
          color: ph.color || '',
          storage: ph.storage || '',
          costPrice,
          sellingPrice,
          stock: isInStock ? 1 : 0,
          quantity: isInStock ? 1 : 0,
          minStockAlert: 1,
          reorderLevel: 1,
          supplier: ph.supplierName || 'Direct Stock',
          supplierId: ph.supplierId,
          supplierName: ph.supplierName || 'Direct Stock',
          unit: 'pcs',
          hasImei: true,
          isImeiTracked: true,
          productType: 'phone',
          warranty: ph.warranty || ph.warrantyPeriod || '1 Year Official Warranty',
          status: 'active',
          createdAt: nowDate,
          updatedAt: nowDate,
        };
        this.state.products = [newProd, ...this.state.products];
        prod = newProd;
      } else {
        const wasUnlinked = !ph.productId || !this.state.products.some((p) => p.id === ph.productId);
        const nextStock = wasUnlinked && isInStock ? Math.max(1, (prod.stock || 0) + 1) : prod.stock;
        if (wasUnlinked || !prod.hasImei || !prod.model || (ph.barcode && !prod.barcode)) {
          this.state.products = this.state.products.map((p) =>
            p.id === prod!.id
              ? {
                  ...p,
                  hasImei: true,
                  isImeiTracked: true,
                  productType: p.productType || 'phone',
                  brand: p.brand || ph.brand,
                  model: p.model || ph.model,
                  storage: p.storage || ph.storage,
                  color: p.color || ph.color,
                  barcode: p.barcode || ph.barcode || '',
                  costPrice: p.costPrice || costPrice,
                  sellingPrice: p.sellingPrice || sellingPrice,
                  stock: nextStock,
                  quantity: nextStock,
                }
              : p
          );
        }
      }

      return {
        ...ph,
        productId: prod.id,
        productName: prod.name,
        sku: ph.sku || prod.sku || prod.code,
        barcode: ph.barcode || prod.barcode || '',
      };
    });

    this.state.imeiPhones = this.state.product_imei;
  }

  public validateIMEIForSale(imei: string): { valid: boolean; error?: string; phone?: ProductIMEI } {
    const clean = (imei || '').trim();
    if (!clean) return { valid: false, error: 'IMEI number is required' };

    const phone = this.findIMEI(clean);
    if (!phone) {
      return { valid: false, error: `IMEI ${clean} not found in inventory register` };
    }

    if (phone.status === 'sold') {
      return {
        valid: false,
        error: `IMEI ${clean} has ALREADY BEEN SOLD (Invoice: ${phone.soldInvoiceNo || 'N/A'}, Customer: ${phone.soldCustomerName || 'N/A'})! Duplicate sales of the same IMEI are strictly blocked.`,
        phone,
      };
    }

    if (phone.status !== 'in_stock') {
      return {
        valid: false,
        error: `IMEI ${clean} is currently marked as "${phone.status.toUpperCase()}" and cannot be sold.`,
        phone,
      };
    }

    return { valid: true, phone };
  }

  public addIMEIPhone(
    phone: Omit<ProductIMEI, 'id' | 'createdAt'> & { createdAt?: string; sku?: string; barcode?: string }
  ): ProductIMEI {
    const cleanImei1 = (phone.imei1 || '').trim();
    if (!cleanImei1) {
      throw new Error('Primary IMEI 1 is required.');
    }

    const nowStr = phone.createdAt || new Date().toISOString().split('T')[0];
    const costPrice = Number(phone.purchasePrice ?? phone.purchaseCost ?? 0);
    const sellingPrice = Number(
      phone.sellingPrice || (costPrice > 0 ? Number((costPrice * 1.15).toFixed(3)) : 0)
    );
    const desiredStatus = phone.status || 'in_stock';

    // Requirement 5 & 8: If the same IMEI already exists, link it instead of creating a duplicate
    const existing = this.findIMEI(cleanImei1);
    if (existing) {
      const wasInStock = existing.status === 'in_stock';
      const willBeInStock = desiredStatus === 'in_stock';

      let linkedProd = this.findMatchingInventoryProductForPhone({
        ...existing,
        ...phone,
        productId: phone.productId || existing.productId,
      });

      if (!linkedProd) {
        const productName = this.buildPhoneProductName({ ...existing, ...phone });
        const brandCode =
          (phone.brand || existing.brand || 'MOB').replace(/[^a-zA-Z0-9]/g, '').slice(0, 3).toUpperCase() ||
          'MOB';
        const modelCode =
          (phone.model || existing.model || 'DEV').replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() ||
          'DEV';
        const sku =
          phone.sku?.trim() || existing.sku?.trim() || `${brandCode}-${modelCode}-${cleanImei1.slice(-4)}`;
        const barcode = phone.barcode?.trim() || existing.barcode?.trim() || '';

        linkedProd = this.addProduct({
          name: productName,
          sku,
          code: sku,
          barcode,
          category: 'phones',
          categoryId: 'cat_phones',
          categoryName: 'Smartphones',
          brand: phone.brand || existing.brand || 'Generic',
          model: phone.model || existing.model || productName,
          color: phone.color || existing.color || '',
          storage: phone.storage || existing.storage || '',
          costPrice,
          sellingPrice,
          stock: willBeInStock ? 1 : 0,
          quantity: willBeInStock ? 1 : 0,
          minStockAlert: 1,
          reorderLevel: 1,
          supplier: phone.supplierName || existing.supplierName || 'Direct Stock',
          supplierId: phone.supplierId || existing.supplierId,
          supplierName: phone.supplierName || existing.supplierName || 'Direct Stock',
          unit: 'pcs',
          hasImei: true,
          isImeiTracked: true,
          productType: 'phone',
          warranty: phone.warranty || phone.warrantyPeriod || existing.warranty || '1 Year Official Warranty',
          status: 'active',
        });
      } else {
        let updatedStock = linkedProd.stock || 0;
        if (!wasInStock && willBeInStock) {
          updatedStock += 1;
        } else if (wasInStock && !willBeInStock) {
          updatedStock = Math.max(0, updatedStock - 1);
        }
        this.updateProduct(linkedProd.id, {
          brand: phone.brand || linkedProd.brand,
          model: phone.model || linkedProd.model,
          color: phone.color || linkedProd.color,
          storage: phone.storage || linkedProd.storage,
          costPrice: costPrice > 0 ? costPrice : linkedProd.costPrice,
          sellingPrice: sellingPrice > 0 ? sellingPrice : linkedProd.sellingPrice,
          barcode: phone.barcode?.trim() || linkedProd.barcode || '',
          sku: phone.sku?.trim() || linkedProd.sku || linkedProd.code,
          hasImei: true,
          isImeiTracked: true,
          productType: 'phone',
          stock: updatedStock,
          quantity: updatedStock,
        });
        linkedProd = this.state.products.find((p) => p.id === linkedProd!.id) || linkedProd;
      }

      const updatedPhone: ProductIMEI = {
        ...existing,
        ...phone,
        id: existing.id,
        imei1: cleanImei1,
        imei2: phone.imei2 !== undefined ? phone.imei2.trim() : existing.imei2 || '',
        serialNumber: phone.serialNumber !== undefined ? phone.serialNumber : existing.serialNumber || '',
        productId: linkedProd.id,
        productName: linkedProd.name,
        sku: phone.sku?.trim() || linkedProd.sku || linkedProd.code,
        barcode: phone.barcode?.trim() || existing.barcode || linkedProd.barcode || '',
        status: desiredStatus,
        purchasePrice: costPrice > 0 ? costPrice : existing.purchasePrice,
        purchaseCost: costPrice > 0 ? costPrice : existing.purchaseCost,
        sellingPrice: sellingPrice > 0 ? sellingPrice : existing.sellingPrice,
        warranty: phone.warranty || phone.warrantyPeriod || existing.warranty || '1 Year Warranty',
        warrantyPeriod:
          phone.warranty || phone.warrantyPeriod || existing.warrantyPeriod || '1 Year Warranty',
        shopId: phone.shopId || existing.shopId || this.resolveNewItemShopId(),
        updatedAt: new Date().toISOString(),
      };

      this.state.product_imei = this.state.product_imei.map((p) =>
        p.id === existing.id ? updatedPhone : p
      );
      this.state.imeiPhones = this.state.product_imei;
      this.persist();
      return updatedPhone;
    }

    // Requirement 1, 2, 3, 4: Find or automatically create corresponding Inventory Product
    let matchingProd = this.findMatchingInventoryProductForPhone(phone);
    const isInStock = desiredStatus === 'in_stock';

    if (matchingProd) {
      const previousStock = matchingProd.stock || 0;
      const newStock = isInStock ? previousStock + 1 : previousStock;
      this.updateProduct(matchingProd.id, {
        brand: phone.brand || matchingProd.brand,
        model: phone.model || matchingProd.model,
        color: phone.color || matchingProd.color,
        storage: phone.storage || matchingProd.storage,
        costPrice: costPrice > 0 ? costPrice : matchingProd.costPrice,
        sellingPrice: sellingPrice > 0 ? sellingPrice : matchingProd.sellingPrice,
        barcode: phone.barcode?.trim() || matchingProd.barcode || '',
        hasImei: true,
        isImeiTracked: true,
        productType: 'phone',
        stock: newStock,
        quantity: newStock,
      });
      matchingProd = this.state.products.find((p) => p.id === matchingProd!.id) || matchingProd;

      if (isInStock) {
        this.recordStockMovement({
          productId: matchingProd.id,
          productName: matchingProd.name,
          sku: matchingProd.sku || matchingProd.code,
          movementType: 'adjustment_in',
          quantity: 1,
          previousStock,
          newStock,
          referenceType: 'manual_adjustment',
          referenceNumber: cleanImei1,
          imeis: [cleanImei1],
          unitCost: costPrice || matchingProd.costPrice,
          totalValue: costPrice || matchingProd.costPrice,
          performedById: this.getActiveUser().id,
          performedByName: this.getActiveUser().name,
          notes: `New IMEI phone added: ${phone.brand} ${phone.model} (${cleanImei1})`,
          createdAt: nowStr,
        });
      }
    } else {
      const productName = this.buildPhoneProductName(phone);
      const brandCode = (phone.brand || 'MOB').replace(/[^a-zA-Z0-9]/g, '').slice(0, 3).toUpperCase() || 'MOB';
      const modelCode = (phone.model || 'DEV').replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() || 'DEV';
      const sku = phone.sku?.trim() || `${brandCode}-${modelCode}-${cleanImei1.slice(-4)}`;
      const barcode = phone.barcode?.trim() || '';

      matchingProd = this.addProduct({
        name: productName,
        sku,
        code: sku,
        barcode,
        category: 'phones',
        categoryId: 'cat_phones',
        categoryName: 'Smartphones',
        brand: phone.brand || 'Generic',
        model: phone.model || productName,
        color: phone.color || '',
        storage: phone.storage || '',
        costPrice,
        sellingPrice,
        stock: isInStock ? 1 : 0,
        quantity: isInStock ? 1 : 0,
        minStockAlert: 1,
        reorderLevel: 1,
        supplier: phone.supplierName || 'Direct Stock',
        supplierId: phone.supplierId,
        supplierName: phone.supplierName || 'Direct Stock',
        unit: 'pcs',
        hasImei: true,
        isImeiTracked: true,
        productType: 'phone',
        warranty: phone.warranty || phone.warrantyPeriod || '1 Year Official Warranty',
        status: 'active',
      });
    }

    const newPhone: ProductIMEI = {
      ...phone,
      id: generateStableUniqueId('imei', cleanImei1),
      productId: matchingProd.id,
      productName: matchingProd.name,
      sku: phone.sku?.trim() || matchingProd.sku || matchingProd.code,
      barcode: phone.barcode?.trim() || matchingProd.barcode || '',
      imei1: cleanImei1,
      imei2: phone.imei2 ? phone.imei2.trim() : '',
      serialNumber: phone.serialNumber || '',
      status: desiredStatus,
      purchasePrice: costPrice,
      purchaseCost: costPrice,
      sellingPrice,
      warranty: phone.warranty || phone.warrantyPeriod || '1 Year Warranty',
      warrantyPeriod: phone.warranty || phone.warrantyPeriod || '1 Year Warranty',
      shopId: this.isSuperAdmin()
        ? (phone.shopId || matchingProd.shopId || this.resolveNewItemShopId())
        : this.getActiveShopId(),
      createdAt: nowStr,
    };

    this.state.product_imei = [newPhone, ...this.state.product_imei];
    this.state.imeiPhones = this.state.product_imei;
    this.persist();
    return newPhone;
  }

  public updateIMEIPhone(id: string, updates: Partial<ProductIMEI>) {
    const existing = this.state.product_imei.find((p) => p.id === id);
    if (!existing || !this.isItemAccessible(existing.shopId)) return;
    if (!this.isSuperAdmin()) delete updates.shopId;

    const oldImei1 = existing.imei1;
    const oldImei2 = existing.imei2;
    const newImei1 = updates.imei1 !== undefined ? updates.imei1.trim() : existing.imei1;
    const newImei2 = updates.imei2 !== undefined ? updates.imei2.trim() : existing.imei2;

    const updatedPhone: ProductIMEI = {
      ...existing,
      ...updates,
      imei1: newImei1,
      imei2: newImei2,
      updatedAt: new Date().toISOString(),
    };
    for (const key of Object.keys(updates) as (keyof ProductIMEI)[]) {
      if (updates[key] === undefined) {
        delete (updatedPhone as any)[key];
      }
    }
    if (updates.purchasePrice !== undefined && updates.purchaseCost === undefined) {
      updatedPhone.purchaseCost = updates.purchasePrice;
    } else if (updates.purchaseCost !== undefined && updates.purchasePrice === undefined) {
      updatedPhone.purchasePrice = updates.purchaseCost;
    }

    // Reconcile stock if status changed between in_stock and non-stock states
    if (updates.status && updates.status !== existing.status) {
      if (existing.status === 'in_stock' && updates.status !== 'in_stock' && updates.status !== 'sold') {
        const prod = this.findMatchingInventoryProductForPhone(existing);
        if (prod && prod.stock > 0) {
          const newStock = Math.max(0, prod.stock - 1);
          this.updateProduct(prod.id, { stock: newStock, quantity: newStock });
        }
      } else if (existing.status !== 'in_stock' && updates.status === 'in_stock' && existing.status !== 'sold') {
        const prod = this.findMatchingInventoryProductForPhone(updatedPhone);
        if (prod) {
          const newStock = (prod.stock || 0) + 1;
          this.updateProduct(prod.id, { stock: newStock, quantity: newStock });
        }
      }
    }

    // If IMEI was corrected, maintain referential integrity in linked records
    if (oldImei1 && newImei1 && oldImei1 !== newImei1) {
      // Update sales items
      this.state.sales = (this.state.sales || []).map((sale) => ({
        ...sale,
        items: (sale.items || []).map((item) => ({
          ...item,
          imei: item.imei === oldImei1 ? newImei1 : item.imei,
          imeiNumbers: item.imeiNumbers ? item.imeiNumbers.map((im) => (im === oldImei1 ? newImei1 : im)) : item.imeiNumbers,
        })),
      }));
      this.state.sale_items = (this.state.sale_items || []).map((item) => ({
        ...item,
        imei: item.imei === oldImei1 ? newImei1 : item.imei,
        imeiNumbers: item.imeiNumbers ? item.imeiNumbers.map((im) => (im === oldImei1 ? newImei1 : im)) : item.imeiNumbers,
      }));
      // Update purchase items
      this.state.purchase_items = (this.state.purchase_items || []).map((item) => ({
        ...item,
        imeis: item.imeis ? item.imeis.map((im) => (im === oldImei1 ? newImei1 : im)) : item.imeis,
      }));
      // Update repair tickets
      const repairs = (this.state as any).repair_tickets || (this.state as any).repairs || [];
      const updatedRepairs = repairs.map((rep: any) => ({
        ...rep,
        deviceImei: rep.deviceImei === oldImei1 ? newImei1 : rep.deviceImei,
        imeiOrSerial: rep.imeiOrSerial === oldImei1 ? newImei1 : rep.imeiOrSerial,
      }));
      if ((this.state as any).repair_tickets) (this.state as any).repair_tickets = updatedRepairs;
      if ((this.state as any).repairs) (this.state as any).repairs = updatedRepairs;
      // Update stock movements
      this.state.stock_movements = (this.state.stock_movements || []).map((mov) => ({
        ...mov,
        referenceNumber: mov.referenceNumber === oldImei1 ? newImei1 : mov.referenceNumber,
        imeis: mov.imeis ? mov.imeis.map((im) => (im === oldImei1 ? newImei1 : im)) : mov.imeis,
      }));
    }

    const prod = this.findMatchingInventoryProductForPhone(updatedPhone);
    if (prod) {
      updatedPhone.productId = prod.id;
      if (!updates.productName) {
        updatedPhone.productName = prod.name;
      }
      const metadataUpdates: Partial<Product> = {};
      if (updates.sellingPrice !== undefined && updates.sellingPrice > 0) {
        metadataUpdates.sellingPrice = updates.sellingPrice;
      }
      if (updates.purchasePrice !== undefined && updates.purchasePrice > 0) {
        metadataUpdates.costPrice = updates.purchasePrice;
      }
      if (updates.barcode !== undefined && updates.barcode.trim()) {
        metadataUpdates.barcode = updates.barcode.trim();
      }
      if (updates.brand && updates.brand !== existing.brand) {
        metadataUpdates.brand = updates.brand;
      }
      if (updates.model && updates.model !== existing.model) {
        metadataUpdates.model = updates.model;
      }
      if (Object.keys(metadataUpdates).length > 0) {
        this.updateProduct(prod.id, metadataUpdates);
      }
    }

    this.state.product_imei = this.state.product_imei.map((p) =>
      p.id === id ? updatedPhone : p
    );
    this.state.imeiPhones = this.state.product_imei;
    this.persist();
    return updatedPhone;
  }

  public checkIMEIDeviceLinks(target: ProductIMEI): {
    isLinked: boolean;
    reasons: string[];
    links: {
      sales: Array<{ id: string; invoiceNumber: string; customerName: string; date?: string }>;
      purchases: Array<{ id: string; purchaseNumber: string; supplierName: string; date?: string }>;
      repairs: Array<{ id: string; ticketNumber: string; customerName: string; status?: string }>;
      invoices: Array<{ id: string; invoiceNumber: string }>;
    };
  } {
    const cleanImei1 = (target.imei1 || '').trim().toLowerCase();
    const cleanImei2 = (target.imei2 || '').trim().toLowerCase();
    const cleanSerial = (target.serialNumber || '').trim().toLowerCase();

    const matchesImei = (val?: string) => {
      if (!val) return false;
      const c = val.trim().toLowerCase();
      if (!c) return false;
      return (cleanImei1 && c === cleanImei1) || (cleanImei2 && c === cleanImei2);
    };

    const arrayMatchesImei = (arr?: string[]) => {
      if (!Array.isArray(arr) || arr.length === 0) return false;
      return arr.some((im) => matchesImei(im));
    };

    const salesLinks: Array<{ id: string; invoiceNumber: string; customerName: string; date?: string }> = [];
    if (target.status === 'sold' || target.soldInvoiceNo) {
      salesLinks.push({
        id: target.soldInvoiceNo || target.id,
        invoiceNumber: target.soldInvoiceNo || 'Sales Invoice Record',
        customerName: target.soldCustomerName || 'Walk-in Customer',
        date: target.soldDate,
      });
    }

    const sales = this.state.sales || [];
    for (const s of sales) {
      if (salesLinks.some((l) => l.invoiceNumber.toLowerCase() === (s.invoiceNumber || '').trim().toLowerCase())) continue;
      const hasItem = (s.items || []).some((it) => matchesImei(it.imei) || arrayMatchesImei(it.imeiNumbers));
      if (hasItem) {
        salesLinks.push({
          id: s.id,
          invoiceNumber: s.invoiceNumber,
          customerName: s.customerName || 'Customer',
          date: s.date,
        });
      }
    }

    const purchaseLinks: Array<{ id: string; purchaseNumber: string; supplierName: string; date?: string }> = [];
    if (target.purchaseInvoiceNo) {
      purchaseLinks.push({
        id: target.purchaseInvoiceNo,
        purchaseNumber: target.purchaseInvoiceNo,
        supplierName: target.supplierName || 'Wholesale Supplier',
        date: target.purchaseDate,
      });
    }

    const purchases = this.state.purchases || [];
    for (const po of purchases) {
      const poNumLower = (po.purchaseNumber || '').trim().toLowerCase();
      const supInvLower = (po.supplierInvoiceNo || '').trim().toLowerCase();
      if (
        purchaseLinks.some(
          (l) =>
            l.purchaseNumber.toLowerCase() === poNumLower ||
            (supInvLower && l.purchaseNumber.toLowerCase() === supInvLower)
        )
      ) {
        continue;
      }
      const hasItem = (po.items || []).some((it) => arrayMatchesImei(it.imeis));
      if (hasItem) {
        purchaseLinks.push({
          id: po.id,
          purchaseNumber: po.purchaseNumber || po.supplierInvoiceNo || 'Purchase Order',
          supplierName: po.supplierName || 'Wholesale Supplier',
          date: po.date || po.createdAt,
        });
      }
    }

    const repairLinks: Array<{ id: string; ticketNumber: string; customerName: string; status?: string }> = [];
    const repairs = (this.state as any).repair_tickets || (this.state as any).repairs || [];
    for (const rep of repairs) {
      const repImei = (rep.deviceImei || '').trim().toLowerCase();
      const repSerial = (rep.imeiOrSerial || '').trim().toLowerCase();
      const repSn = (rep.serialNumber || '').trim().toLowerCase();
      const isMatch =
        (cleanImei1 && (repImei === cleanImei1 || repSerial === cleanImei1)) ||
        (cleanImei2 && (repImei === cleanImei2 || repSerial === cleanImei2)) ||
        (cleanSerial && (repSerial === cleanSerial || repSn === cleanSerial));
      if (isMatch) {
        repairLinks.push({
          id: rep.id,
          ticketNumber: rep.ticketNumber,
          customerName: rep.customerName || 'Customer',
          status: rep.status,
        });
      }
    }

    const invoiceLinks: Array<{ id: string; invoiceNumber: string }> = [];
    const invoices = this.state.invoices || [];
    for (const inv of invoices) {
      const invNumLower = (inv.invoiceNumber || '').trim().toLowerCase();
      if (
        salesLinks.some((sl) => sl.invoiceNumber.toLowerCase() === invNumLower) ||
        purchaseLinks.some((pl) => pl.purchaseNumber.toLowerCase() === invNumLower)
      ) {
        continue;
      }
      const invDeviceImeiMatch = matchesImei(inv.deviceImei);
      const hasItem =
        invDeviceImeiMatch ||
        ((inv as any).items || []).some(
          (it: any) => matchesImei(it.imei) || arrayMatchesImei(it.imeis) || arrayMatchesImei(it.imeiNumbers)
        );
      if (hasItem) {
        invoiceLinks.push({
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
        });
      }
    }

    const reasons: string[] = [];
    if (salesLinks.length > 0) {
      reasons.push(
        `Linked to ${salesLinks.length} sale/invoice record(s): ${salesLinks.map((s) => s.invoiceNumber).join(', ')}`
      );
    }
    if (purchaseLinks.length > 0) {
      reasons.push(
        `Linked to ${purchaseLinks.length} purchase record(s): ${purchaseLinks.map((p) => p.purchaseNumber).join(', ')}`
      );
    }
    if (repairLinks.length > 0) {
      reasons.push(
        `Linked to ${repairLinks.length} repair ticket(s): ${repairLinks.map((r) => r.ticketNumber).join(', ')}`
      );
    }
    if (invoiceLinks.length > 0) {
      reasons.push(
        `Linked to ${invoiceLinks.length} general invoice(s): ${invoiceLinks.map((i) => i.invoiceNumber).join(', ')}`
      );
    }
    if (target.status === 'sold' && !reasons.some((r) => r.includes('sale'))) {
      reasons.push(`Device is marked as sold to customer ${target.soldCustomerName || 'Customer'}`);
    }
    if (target.status === 'in_repair' && !reasons.some((r) => r.includes('repair'))) {
      reasons.push(`Device is currently checked in for repair`);
    }

    return {
      isLinked: reasons.length > 0,
      reasons,
      links: {
        sales: salesLinks,
        purchases: purchaseLinks,
        repairs: repairLinks,
        invoices: invoiceLinks,
      },
    };
  }

  public deleteIMEIPhone(id: string): { success: boolean; error?: string } {
    const target = this.state.product_imei.find((p) => p.id === id);
    if (!target) return { success: false, error: 'Device record not found' };
    if (!this.isItemAccessible(target.shopId)) {
      return { success: false, error: 'Unauthorized: Cross-shop device deletion is not allowed' };
    }

    const linkCheck = this.checkIMEIDeviceLinks(target);
    if (linkCheck.isLinked) {
      console.warn(`Blocked unsafe deletion of device ${target.imei1}: ${linkCheck.reasons.join('; ')}`);
      return {
        success: false,
        error: `Cannot delete device: ${linkCheck.reasons.join('. ')}`,
      };
    }

    const imeiShopId = target.shopId || this.getActiveShopId() || 'branch_1';

    this.recordDeletion({
      id: target.id,
      collection: 'product_imei',
      shopId: imeiShopId,
      secondaryKey: target.imei1,
    });

    if (target.status === 'in_stock') {
      const prod = this.findMatchingInventoryProductForPhone(target);
      if (prod && prod.stock > 0) {
        const newStock = Math.max(0, prod.stock - 1);
        this.updateProduct(prod.id, { stock: newStock, quantity: newStock });
      }
    }
    this.state.product_imei = this.state.product_imei.filter((p) => p.id !== id);
    this.state.imeiPhones = this.state.product_imei;
    this.persist();
    return { success: true };
  }

  // ==========================================
  // TABLE 5 & 6: PURCHASES & PURCHASE ITEMS
  // "When a purchase is entered, automatically increase stock."
  // ==========================================

  public getPurchases(): PurchaseOrder[] {
    return this.getState().purchases;
  }

  public getPurchaseItems(): PurchaseItem[] {
    return this.getState().purchase_items;
  }

  public addPurchase(
    purchase: Omit<PurchaseOrder, 'id' | 'purchaseNumber' | 'createdAt'> & { createdAt?: string }
  ): PurchaseOrder {
    // Idempotency: Prevent duplicate stock movement if purchase with exact supplier invoice is retried
    if (purchase.supplierInvoiceNo && purchase.supplierId) {
      const cleanInv = purchase.supplierInvoiceNo.trim().toLowerCase();
      const existingPO = (this.state.purchases || []).find(
        (p) =>
          p.supplierId === purchase.supplierId &&
          p.supplierInvoiceNo &&
          p.supplierInvoiceNo.trim().toLowerCase() === cleanInv &&
          Math.abs(p.grandTotal - purchase.grandTotal) < 0.001
      );
      if (existingPO) {
        return existingPO;
      }
    }

    const year = new Date().getFullYear();
    const existingNums = (this.state.purchases || []).map((p) => {
      const m = (p.purchaseNumber || '').match(/PO-\d{4}-(\d+)/);
      return m ? parseInt(m[1], 10) : 0;
    });
    const maxExisting = existingNums.length > 0 ? Math.max(0, ...existingNums) : 0;
    const count = Math.max((this.state.purchases || []).length + 19, maxExisting + 1);
    let purchaseNumber = `PO-${year}-${String(count).padStart(4, '0')}`;
    let offset = 0;
    while ((this.state.purchases || []).some((p) => p.purchaseNumber === purchaseNumber)) {
      offset++;
      purchaseNumber = `PO-${year}-${String(count + offset).padStart(4, '0')}`;
    }
    const nowStr = purchase.date || new Date().toISOString().replace('T', ' ').slice(0, 16);
    const today = nowStr.split(' ')[0];

    const assignedShopId = this.isSuperAdmin()
      ? (purchase.shopId || this.resolveNewItemShopId())
      : this.getActiveShopId();

    const nowIso = new Date().toISOString();
    const newPO: PurchaseOrder = {
      ...purchase,
      id: generateStableUniqueId('po', purchaseNumber),
      shopId: assignedShopId,
      purchaseNumber,
      date: nowStr,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    // Update supplier balance and total purchases
    const sup = this.state.suppliers.find((s) => s.id === purchase.supplierId);
    if (sup) {
      this.updateSupplier(sup.id, {
        totalPurchases: sup.totalPurchases + purchase.grandTotal,
        dueBalance: sup.dueBalance + purchase.dueAmount,
      });
    }

    // Process each item: Increase stock and generate purchase_item records
    const processedPurchaseItems: PurchaseItem[] = [];

    purchase.items.forEach((item, itemIdx) => {
      const purchaseItemId = generateStableUniqueId('poi', `${newPO.id}_${itemIdx}_${(item as any).productId || 'item'}`);

      // 1. Find product or create if missing
      let prod = this.state.products.find(
        (p) =>
          p.id === (item as any).productId ||
          p.name.toLowerCase() === item.name.toLowerCase() ||
          (p.sku && (item as any).sku && p.sku.toLowerCase() === (item as any).sku.toLowerCase())
      );

      const previousStock = prod ? prod.stock : 0;
      const addedQty = item.quantity;
      const newStock = previousStock + addedQty;

      if (prod) {
        const updates: Partial<Product> = {
          stock: newStock,
          quantity: newStock,
          costPrice: item.costPrice || prod.costPrice,
          purchasePrice: item.costPrice || prod.purchasePrice,
        };
        const providedSku = ((item as any).sku || '').trim();
        if (providedSku) {
          updates.sku = providedSku;
          updates.code = providedSku;
        }
        const providedBarcode = ((item as any).barcode || '').trim();
        if (providedBarcode) {
          updates.barcode = providedBarcode;
          if (!prod.code || prod.code.startsWith('SKU-')) {
            updates.code = providedBarcode;
          }
        }
        if ((item as any).sellingPrice && Number((item as any).sellingPrice) > 0) {
          updates.sellingPrice = Number((item as any).sellingPrice);
        }
        if ((item as any).warranty && String((item as any).warranty).trim()) {
          updates.warranty = String((item as any).warranty).trim();
        }
        this.updateProduct(prod.id, updates);
        prod = { ...prod, ...updates };
      } else {
        const itemBarcode =
          ((item as any).barcode || '').trim() || this.generateUniqueBarcode();
        const itemSellingPrice =
          (item as any).sellingPrice && Number((item as any).sellingPrice) > 0
            ? Number((item as any).sellingPrice)
            : Number((item.costPrice * 1.25).toFixed(3));

        prod = this.addProduct({
          sku: (item as any).sku || `SKU-${Date.now().toString().slice(-6)}`,
          code: itemBarcode,
          barcode: itemBarcode,
          name: item.name,
          category: item.category || 'accessories',
          brand: 'General',
          purchasePrice: item.costPrice,
          costPrice: item.costPrice,
          sellingPrice: itemSellingPrice,
          wholesalePrice: Number((item.costPrice * 1.15).toFixed(3)),
          quantity: addedQty,
          stock: addedQty,
          minimumStock: 2,
          reorderLevel: 2,
          supplier: purchase.supplierName,
          supplierId: purchase.supplierId,
          supplierName: purchase.supplierName,
          warranty: (item as any).warranty || '1 Year Warranty',
          unit: 'pcs',
          hasImei: Boolean(item.imeis && item.imeis.length > 0),
          productType: item.category === 'phones' ? 'phone' : 'accessory',
        });
      }

      // 2. Add to purchase_items collection (Table 6)
      const purchaseItemRecord: PurchaseItem = {
        id: purchaseItemId,
        purchaseId: newPO.id,
        purchaseNumber: newPO.purchaseNumber,
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        barcode: prod.barcode || (item as any).barcode || '',
        category: prod.category,
        costPrice: item.costPrice,
        unitPrice: item.costPrice,
        sellingPrice:
          (typeof (item as any).sellingPrice === 'number' && (item as any).sellingPrice > 0)
            ? Number((item as any).sellingPrice)
            : prod.sellingPrice,
        quantity: item.quantity,
        receivedQuantity: item.quantity,
        total: item.total,
        imeis: item.imeis || [],
        warranty: (item as any).warranty || '1 Year Official Warranty',
        shopId: newPO.shopId,
        createdAt: nowStr,
      };
      this.state.purchase_items = [purchaseItemRecord, ...this.state.purchase_items];
      processedPurchaseItems.push(purchaseItemRecord);

      // 3. If item has IMEIs, auto-create or link IMEI phone records in table 4
      if (item.imeis && item.imeis.length > 0) {
        item.imeis.forEach((imei) => {
          const clean = imei.trim();
          if (!clean) return;
          const existingPhone = this.findIMEI(clean);
          const resolvedSellingPrice =
            Number((item as any).sellingPrice) ||
            Number(prod!.sellingPrice) ||
            Number((item.costPrice * 1.15).toFixed(3));

          if (!existingPhone) {
            const newPhone: ProductIMEI = {
              id: `imei_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
              shopId: newPO.shopId,
              productId: prod!.id,
              productName: prod!.name,
              sku: prod!.sku || prod!.code,
              barcode: prod!.barcode || (item as any).barcode || '',
              brand: prod!.brand || (item as any).brand || 'Apple',
              model: prod!.model || item.name,
              color: (item as any).color || prod!.color || 'Default',
              storage: (item as any).storage || prod!.storage || 'Standard',
              imei1: clean,
              imei2: '',
              condition: 'new',
              purchasePrice: item.costPrice,
              purchaseCost: item.costPrice,
              sellingPrice: resolvedSellingPrice,
              status: 'in_stock',
              supplierId: purchase.supplierId,
              supplierName: purchase.supplierName,
              purchaseInvoiceNo: newPO.purchaseNumber,
              purchaseDate: nowStr,
              warranty: (item as any).warranty || '1 Year Warranty',
              warrantyPeriod: (item as any).warranty || '1 Year Warranty',
              createdAt: nowStr,
            };
            this.state.product_imei = [newPhone, ...this.state.product_imei];
            this.state.imeiPhones = this.state.product_imei;
          } else {
            this.updateIMEIPhone(existingPhone.id, {
              productId: prod!.id,
              productName: prod!.name,
              sku: prod!.sku || prod!.code,
              barcode: existingPhone.barcode || prod!.barcode || '',
              purchasePrice: item.costPrice || existingPhone.purchasePrice,
              purchaseCost: item.costPrice || existingPhone.purchaseCost,
              sellingPrice: resolvedSellingPrice || existingPhone.sellingPrice,
              supplierId: purchase.supplierId || existingPhone.supplierId,
              supplierName: purchase.supplierName || existingPhone.supplierName,
              purchaseInvoiceNo: newPO.purchaseNumber,
              status: 'in_stock',
            });
          }
        });
      }

      // 4. Traceable Stock Movement (Table 17)
      this.recordStockMovement({
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku || prod.code,
        movementType: 'purchase_in',
        quantity: addedQty,
        previousStock,
        newStock,
        referenceType: 'purchase_order',
        referenceId: newPO.id,
        referenceNumber: newPO.purchaseNumber,
        imeis: item.imeis || [],
        unitCost: item.costPrice,
        unitPrice:
          (typeof (item as any).sellingPrice === 'number' && (item as any).sellingPrice > 0)
            ? Number((item as any).sellingPrice)
            : prod.sellingPrice,
        totalValue: item.costPrice * addedQty,
        performedById: this.getActiveUser().id,
        performedByName: this.getActiveUser().name,
        notes: `Purchase order ${newPO.purchaseNumber} from ${purchase.supplierName}`,
        createdAt: nowStr,
      });
    });

    // Settle supplier transaction if advance/full payment made
    if (purchase.paidAmount > 0) {
      this.addPaymentTransaction({
        voucherNo: `SP-${purchaseNumber.replace(/^PO-/, '')}`,
        type: 'supplier_payment',
        partyId: purchase.supplierId,
        partyName: purchase.supplierName,
        amount: purchase.paidAmount,
        paymentMethod: purchase.paymentMethod as any,
        referenceInvoice: purchaseNumber,
        date: nowStr,
        previousBalance: purchase.grandTotal,
        newBalance: purchase.dueAmount,
        processedBy: this.getActiveUser().name,
        notes: `Payment for Purchase Order ${purchaseNumber} (Supplier Inv #${purchase.supplierInvoiceNo})`,
      });
    }

    newPO.items = processedPurchaseItems;
    this.state.purchases = [newPO, ...this.state.purchases];
    this.persist();
    return newPO;
  }

  public payPurchaseOrder(
    purchaseId: string,
    amount: number,
    paymentMethod: string = 'bank_transfer',
    notes?: string
  ): PurchaseOrder | null {
    const po = this.state.purchases.find((p) => p.id === purchaseId);
    if (!po || !this.isItemAccessible(po.shopId)) return null;

    const payAmount = Math.min(amount, po.dueAmount);
    if (payAmount <= 0) return po;

    const newPaidAmount = po.paidAmount + payAmount;
    const newDueAmount = Math.max(0, po.grandTotal - newPaidAmount);
    const newStatus: 'paid' | 'partial' | 'due' = newDueAmount === 0 ? 'paid' : 'partial';

    po.paidAmount = newPaidAmount;
    po.dueAmount = newDueAmount;
    po.paymentStatus = newStatus;

    // Settle supplier balance
    const sup = this.state.suppliers.find((s) => s.id === po.supplierId);
    if (sup) {
      const prevBal = sup.dueBalance || sup.balanceDue || 0;
      const updatedBal = Math.max(0, prevBal - payAmount);
      this.updateSupplier(sup.id, { dueBalance: updatedBal, balanceDue: updatedBal });
    }

    // Record payment transaction
    this.addPaymentTransaction({
      voucherNo: `SP-${Date.now().toString().slice(-5)}`,
      type: 'supplier_payment',
      partyId: po.supplierId,
      partyName: po.supplierName,
      amount: payAmount,
      paymentMethod: paymentMethod as any,
      referenceInvoice: po.purchaseNumber,
      date: new Date().toISOString().replace('T', ' ').slice(0, 16),
      previousBalance: po.dueAmount + payAmount,
      newBalance: newDueAmount,
      processedBy: this.getActiveUser().name,
      notes: notes || `Payment for PO ${po.purchaseNumber} (Supplier Inv #${po.supplierInvoiceNo})`,
    });

    this.persist();
    return po;
  }

  public deletePurchaseOrder(purchaseId: string): {
    success: boolean;
    message: string;
    error?: string;
  } {
    // 1. Role verification
    const activeUser = this.getActiveUser();
    const isAdmin =
      !activeUser ||
      activeUser.role === 'admin' ||
      activeUser.role === 'manager' ||
      activeUser.role === 'super_admin' ||
      this.isSuperAdmin(activeUser);
    if (!isAdmin) {
      return {
        success: false,
        message: 'Access Denied: Only Administrator or Manager can delete purchase orders.',
        error: 'Unauthorized',
      };
    }

    const poIndex = this.state.purchases.findIndex((p) => p.id === purchaseId);
    if (poIndex === -1) {
      return {
        success: false,
        message: 'Purchase order not found or has already been permanently deleted.',
        error: 'Not found',
      };
    }

    const po = this.state.purchases[poIndex];
    if (!this.isItemAccessible(po.shopId)) {
      return {
        success: false,
        message: 'Access Denied: You cannot delete purchase orders from another shop.',
        error: 'Forbidden',
      };
    }

    // Conflict Check 1: Check if any IMEI in this purchase order was already sold in a sales invoice
    const soldImeis: string[] = [];
    (po.items || []).forEach((item) => {
      if (item.imeis && item.imeis.length > 0) {
        item.imeis.forEach((im) => {
          const ph = this.findIMEI(im);
          if (ph && ph.status === 'sold') {
            soldImeis.push(im);
          }
        });
      }
    });
    if (soldImeis.length > 0) {
      return {
        success: false,
        message: `Cannot delete purchase order ${po.purchaseNumber}: ${soldImeis.length} device(s) with IMEI (${soldImeis.slice(0, 3).join(', ')}${soldImeis.length > 3 ? '...' : ''}) have already been sold in customer sales invoices. Deleting this purchase would corrupt stock and sales history.`,
        error: 'Conflict: Items already sold',
      };
    }

    // Conflict Check 2: Check if product inventory stock has sufficient quantity to revert safely
    const insufficientStockItems: string[] = [];
    (po.items || []).forEach((item) => {
      const prod = this.state.products.find(
        (p) =>
          p.id === (item as any).productId ||
          p.name.toLowerCase() === (item.name || '').toLowerCase()
      );
      if (prod && prod.stock < item.quantity) {
        insufficientStockItems.push(`"${prod.name}" (Current stock: ${prod.stock}, Purchased: ${item.quantity})`);
      }
    });
    if (insufficientStockItems.length > 0) {
      return {
        success: false,
        message: `Cannot delete purchase order ${po.purchaseNumber}: Stock has already been sold or consumed for ${insufficientStockItems.join(', ')}. Remaining stock is insufficient to revert this purchase without corrupting stock history.`,
        error: 'Conflict: Insufficient stock',
      };
    }

    const poShopId = po.shopId || this.getActiveShopId() || 'branch_1';
    const removedPurchaseItems = (this.state.purchase_items || []).filter((pi) => pi.purchaseId === po.id);
    const removedImeis: ProductIMEI[] = [];

    // 2. Revert inventory stock for each item in the purchase
    po.items.forEach((item) => {
      const prod = this.state.products.find(
        (p) =>
          p.id === (item as any).productId ||
          p.name.toLowerCase() === (item.name || '').toLowerCase()
      );
      if (prod) {
        const previousStock = prod.stock;
        const newStock = Math.max(0, prod.stock - item.quantity);
        this.updateProduct(prod.id, { stock: newStock, quantity: newStock });

        // Record stock movement (purchase_return / reversal)
        this.recordStockMovement({
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku || prod.code,
          movementType: 'purchase_return',
          quantity: item.quantity,
          previousStock,
          newStock,
          referenceType: 'purchase_order',
          referenceId: po.id,
          referenceNumber: po.purchaseNumber,
          unitCost: item.costPrice,
          totalValue: item.costPrice * item.quantity,
          performedById: this.getActiveUser().id,
          performedByName: this.getActiveUser().name,
          notes: `Reversal of purchase order ${po.purchaseNumber} on deletion`,
        });
      }

      // Revert created IMEIs if they are in_stock
      if (item.imeis && item.imeis.length > 0) {
        const imeisToRemove = new Set(item.imeis.map((s) => s.trim().toLowerCase()));
        this.state.product_imei = this.state.product_imei.filter((ph) => {
          if (imeisToRemove.has(ph.imei1.trim().toLowerCase()) && ph.status === 'in_stock') {
            removedImeis.push(ph);
            return false;
          }
          return true;
        });
        this.state.imeiPhones = this.state.product_imei;
      }
    });

    // 3. Adjust supplier ledger: deduct grandTotal and dueAmount
    const sup = this.state.suppliers.find((s) => s.id === po.supplierId);
    if (sup) {
      const newTotalPurchases = Math.max(0, (sup.totalPurchases || 0) - po.grandTotal);
      const newDueBalance = Math.max(0, (sup.dueBalance || sup.balanceDue || 0) - po.dueAmount);
      this.updateSupplier(sup.id, {
        totalPurchases: newTotalPurchases,
        dueBalance: newDueBalance,
        balanceDue: newDueBalance,
      });
    }

    // 4. Handle linked payment vouchers
    const linkedPayments = (this.state.payments || []).filter(
      (p) => p.referenceInvoice === po.purchaseNumber || p.referenceInvoice === po.id
    );

    // Record tombstones for purchase order, purchase items, removed IMEIs, and payments
    const markers: Array<{ id: string; collection: string; shopId: string; secondaryKey?: string }> = [
      {
        id: po.id,
        collection: 'purchases',
        shopId: poShopId,
        secondaryKey: `${poShopId}_${po.purchaseNumber}`,
      },
    ];
    if (po.purchaseNumber) {
      markers.push({
        id: po.purchaseNumber,
        collection: 'purchases',
        shopId: poShopId,
        secondaryKey: po.purchaseNumber,
      });
    }
    for (const pi of removedPurchaseItems) {
      markers.push({
        id: pi.id,
        collection: 'purchase_items',
        shopId: pi.shopId || poShopId,
      });
    }
    for (const ph of removedImeis) {
      markers.push({
        id: ph.id,
        collection: 'product_imei',
        shopId: ph.shopId || poShopId,
        secondaryKey: ph.imei1,
      });
    }
    for (const p of linkedPayments) {
      markers.push({
        id: p.id,
        collection: 'payments',
        shopId: p.shopId || poShopId,
        secondaryKey: p.voucherNo ? `${p.shopId || poShopId}_${p.voucherNo}` : undefined,
      });
    }
    this.recordDeletions(markers);

    // 5. Remove linked payments, purchase items and the purchase order
    this.state.payments = (this.state.payments || []).filter(
      (p) => p.referenceInvoice !== po.purchaseNumber && p.referenceInvoice !== po.id
    );
    this.state.purchase_items = this.state.purchase_items.filter((pi) => pi.purchaseId !== po.id);
    this.state.purchases.splice(poIndex, 1);

    this.persist();
    return {
      success: true,
      message: `Purchase order ${po.purchaseNumber} permanently deleted. Inventory stock reverted and supplier ledger updated.`,
    };
  }

  // ==========================================
  // TABLE 7 & 8: SALES & SALE ITEMS (POS Engine)
  // "Do not allow the same IMEI to be sold twice."
  // "When a phone is sold, automatically mark its IMEI as SOLD."
  // "When a sale is completed, automatically decrease stock."
  // "Calculate profit automatically from purchase cost and selling price."
  // ==========================================

  public getSales(): Sale[] {
    return this.getState().sales;
  }

  public getSaleItems(): SaleItemRecord[] {
    return this.getState().sale_items;
  }

  /**
   * Generates next sequential invoice number synchronously using local state and persistent register sequence.
   */
  public generateNextInvoiceNumberSync(targetShopId?: string): string {
    const year = new Date().getFullYear();
    const activeShopId = targetShopId || this.getActiveShopId() || 'branch_1';
    const cleanShopId = activeShopId.replace(/[^a-zA-Z0-9_\-]/g, '_') || 'branch_1';

    const existingNums = (this.state.sales || []).map((s) => {
      const m = (s.invoiceNumber || '').match(/QLP-INV-\d{4}-(\d+)/);
      return m ? parseInt(m[1], 10) : 0;
    });
    const invNums = (this.state.invoices || []).map((inv) => {
      const m = (inv.invoiceNumber || '').match(/QLP-INV-\d{4}-(\d+)/);
      return m ? parseInt(m[1], 10) : 0;
    });
    const maxLocal = Math.max(0, ...existingNums, ...invNums);
    const localBaseCount = Math.max((this.state.sales || []).length + 45, maxLocal);

    const lastIssuedKey = `quickline_last_invoice_seq_${cleanShopId}_${year}`;
    let savedSeq = 0;
    try {
      const raw = localStorage.getItem(lastIssuedKey);
      if (raw) savedSeq = parseInt(raw, 10) || 0;
    } catch {}

    const nextSeq = Math.max(localBaseCount + 1, savedSeq + 1);
    try {
      localStorage.setItem(lastIssuedKey, String(nextSeq));
    } catch {}

    let invoiceNumber = `QLP-INV-${year}-${String(nextSeq).padStart(4, '0')}`;
    let offset = 0;
    while (
      (this.state.sales || []).some((s) => s.invoiceNumber === invoiceNumber) ||
      (this.state.invoices || []).some((inv) => inv.invoiceNumber === invoiceNumber)
    ) {
      offset++;
      invoiceNumber = `QLP-INV-${year}-${String(nextSeq + offset).padStart(4, '0')}`;
    }
    return invoiceNumber;
  }

  /**
   * Concurrently-safe atomic invoice reservation.
   * Ensures two users in the same shop confirming sales at the same time
   * can never receive the same invoice number.
   * The earlier confirmed sale receives the earlier sequential number.
   */
  public async reserveNextInvoiceNumber(targetShopId?: string): Promise<string> {
    const year = new Date().getFullYear();
    const activeShopId = targetShopId || this.getActiveShopId() || 'branch_1';
    const cleanShopId = activeShopId.replace(/[^a-zA-Z0-9_\-]/g, '_') || 'branch_1';

    const existingNums = (this.state.sales || []).map((s) => {
      const m = (s.invoiceNumber || '').match(/QLP-INV-\d{4}-(\d+)/);
      return m ? parseInt(m[1], 10) : 0;
    });
    const invNums = (this.state.invoices || []).map((inv) => {
      const m = (inv.invoiceNumber || '').match(/QLP-INV-\d{4}-(\d+)/);
      return m ? parseInt(m[1], 10) : 0;
    });
    const maxLocal = Math.max(0, ...existingNums, ...invNums);
    const localBaseCount = Math.max((this.state.sales || []).length + 45, maxLocal);

    // If online and Firebase auth available, allocate through atomic Firestore transaction
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      try {
        const seqDocRef = doc(db, 'store_sequences', `invoice_${cleanShopId}`);

        // Set a timeout so network issues or slow connection never stall checkout
        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Sequence allocation timed out')), 2200)
        );

        const transactionPromise = runTransaction(db, async (transaction) => {
          const seqSnap = await transaction.get(seqDocRef);
          let currentSeq = localBaseCount;

          if (seqSnap.exists()) {
            const data = seqSnap.data();
            const cloudSeq = typeof data?.lastSeq === 'number' ? data.lastSeq : 0;
            currentSeq = Math.max(currentSeq, cloudSeq);
          }

          const nextSeq = currentSeq + 1;
          const ownerId = auth.currentUser?.uid || `staff_${cleanShopId}`;

          transaction.set(
            seqDocRef,
            sanitizeForFirestore({
              id: `invoice_${cleanShopId}`,
              shopId: cleanShopId,
              ownerId: ownerId,
              lastSeq: nextSeq,
              updatedAt: new Date().toISOString(),
            }),
            { merge: true }
          );

          return nextSeq;
        });

        const allocatedSeq = await Promise.race([transactionPromise, timeoutPromise]);

        const lastIssuedKey = `quickline_last_invoice_seq_${cleanShopId}_${year}`;
        try {
          localStorage.setItem(lastIssuedKey, String(allocatedSeq));
        } catch {}

        let invoiceNumber = `QLP-INV-${year}-${String(allocatedSeq).padStart(4, '0')}`;
        let offset = 0;
        while (
          (this.state.sales || []).some((s) => s.invoiceNumber === invoiceNumber) ||
          (this.state.invoices || []).some((inv) => inv.invoiceNumber === invoiceNumber)
        ) {
          offset++;
          invoiceNumber = `QLP-INV-${year}-${String(allocatedSeq + offset).padStart(4, '0')}`;
        }
        return invoiceNumber;
      } catch (err: any) {
        console.warn('Atomic cloud sequence reservation note, proceeding with local sequential reservation:', err?.message || err);
      }
    }

    return this.generateNextInvoiceNumberSync(activeShopId);
  }

  public completeSale(
    saleData: Omit<Sale, 'id' | 'invoiceNumber' | 'date'> & { date?: string; invoiceNumber?: string }
  ): Sale {
    let invoiceNumber = saleData.invoiceNumber;
    if (invoiceNumber) {
      const existing = (this.state.sales || []).find((s) => s.invoiceNumber === invoiceNumber);
      if (existing) {
        // Idempotency: Return existing completed sale without duplicate stock deduction
        return existing;
      }
    } else {
      invoiceNumber = this.generateNextInvoiceNumberSync(saleData.shopId);
    }

    let offset = 0;
    const baseInvoice = invoiceNumber;
    while (
      (this.state.sales || []).some((s) => s.invoiceNumber === invoiceNumber) ||
      (this.state.invoices || []).some((inv) => inv.invoiceNumber === invoiceNumber)
    ) {
      offset++;
      const m = baseInvoice.match(/QLP-INV-(\d{4})-(\d+)/);
      if (m) {
        const yr = m[1];
        const num = parseInt(m[2], 10) + offset;
        invoiceNumber = `QLP-INV-${yr}-${String(num).padStart(4, '0')}`;
      } else {
        invoiceNumber = `${baseInvoice}-${offset}`;
      }
    }
    const nowStr = saleData.date || new Date().toISOString().replace('T', ' ').slice(0, 16);
    const saleId = generateStableUniqueId('sale', invoiceNumber);
    const resolvedSaleShopId = this.isSuperAdmin()
      ? (saleData.shopId || this.resolveNewItemShopId())
      : this.getActiveShopId();

    // 1. CRITICAL VALIDATION: Check for duplicate / already-sold IMEIs
    const requestedImeis: string[] = [];
    saleData.items.forEach((item) => {
      if (item.imeiNumbers && item.imeiNumbers.length > 0) {
        requestedImeis.push(...item.imeiNumbers);
      }
    });

    for (const imei of requestedImeis) {
      const validation = this.validateIMEIForSale(imei);
      if (!validation.valid) {
        throw new Error(validation.error);
      }
    }

    // 2. AUTOMATIC PROFIT CALCULATION (Shop COGS excludes Consignment Supplier Cost; Shop Profit includes Consignment Profit)
    let totalSaleCost = 0;
    let consignmentSupplierCostOnSale = 0;
    const processedSaleItems: SaleItemRecord[] = [];

    saleData.items.forEach((item, itemIdx) => {
      // Find matching product (by productId, name, or linked IMEI phone) to retrieve accurate unit cost if not provided
      const matchedImeiPhone =
        item.imeiNumbers && item.imeiNumbers.length > 0 ? this.findIMEI(item.imeiNumbers[0]) : undefined;
      const prod =
        this.state.products.find(
          (p) =>
            p.id === item.productId ||
            (matchedImeiPhone?.productId && p.id === matchedImeiPhone.productId) ||
            p.name.toLowerCase() === item.productName.toLowerCase()
        ) || (matchedImeiPhone ? this.findMatchingInventoryProductForPhone(matchedImeiPhone) : undefined);

      if (prod && item.productId !== prod.id) {
        item.productId = prod.id;
      }

      const isConsignmentItem = item.stockType === 'consignment' || Boolean(item.consignmentStockId);
      const matchedConsignmentStock = isConsignmentItem
        ? (this.state.consignment_stocks || []).find(
            (cs) =>
              cs.id === item.consignmentStockId ||
              (item.consignmentSupplierId &&
                cs.supplierId === item.consignmentSupplierId &&
                cs.productId === item.productId)
          )
        : undefined;

      const unitCost = isConsignmentItem
        ? item.unitCost ?? matchedConsignmentStock?.supplierCost ?? 0
        : item.unitCost ??
          (matchedImeiPhone ? matchedImeiPhone.purchasePrice || matchedImeiPhone.purchaseCost : undefined) ??
          (prod ? prod.costPrice : 0);
      item.unitCost = unitCost;
      if (isConsignmentItem) {
        item.stockType = 'consignment';
        if (matchedConsignmentStock) {
          item.consignmentStockId = matchedConsignmentStock.id;
          item.consignmentSupplierId = matchedConsignmentStock.supplierId;
          item.consignmentSupplierName = matchedConsignmentStock.supplierName;
        }
      } else {
        item.stockType = 'shop_owned';
      }

      const lineCost = unitCost * item.quantity;
      const lineRevenue = item.total;
      const lineProfit = lineRevenue - lineCost;
      if (isConsignmentItem) {
        consignmentSupplierCostOnSale += lineCost;
      } else {
        totalSaleCost += lineCost;
      }

      const rawResolvedWarranty = isConsignmentItem
        ? item.warranty !== undefined
          ? item.warranty
          : matchedConsignmentStock?.warranty !== undefined
          ? matchedConsignmentStock.warranty
          : prod?.warranty
        : item.warranty !== undefined
        ? item.warranty
        : matchedImeiPhone?.warranty ||
          matchedImeiPhone?.warrantyPeriod ||
          prod?.warranty;
      const resolvedWarranty = (rawResolvedWarranty || '').trim() || undefined;
      item.warranty = resolvedWarranty;

      const saleItemRecord: SaleItemRecord = {
        id: generateStableUniqueId('sli', `${saleId}_${itemIdx}_${item.productId || 'item'}`),
        saleId,
        invoiceNumber,
        productId: item.productId,
        productName: item.productName,
        sku: prod?.sku || `SKU-${item.productId}`,
        category: item.category || prod?.category || 'general',
        unitCost,
        unitPrice: item.unitPrice,
        quantity: item.quantity,
        subtotal: item.unitPrice * item.quantity,
        discount: 0,
        total: item.total,
        profit: lineProfit,
        imeiNumbers: item.imeiNumbers || [],
        warranty: resolvedWarranty,
        stockType: item.stockType,
        consignmentStockId: item.consignmentStockId,
        consignmentSupplierId: item.consignmentSupplierId,
        consignmentSupplierName: item.consignmentSupplierName,
        shopId: resolvedSaleShopId,
        createdAt: nowStr,
      };

      processedSaleItems.push(saleItemRecord);
    });

    // Card POS Fee Calculation (Shop-Scoped & applied ONLY when paymentMethod is 'card'):
    const shopConfig = this.getShopSettings(resolvedSaleShopId);
    const isCardPayment = saleData.paymentMethod === 'card';
    const isCardFeeEnabled = isCardPayment && Boolean(shopConfig.cardFeeEnabled);
    const cardFeePercentage = isCardFeeEnabled
      ? (typeof saleData.cardFeePercentage === 'number' && !isNaN(saleData.cardFeePercentage)
          ? saleData.cardFeePercentage
          : (shopConfig.cardFeePercentage ?? 2.5))
      : undefined;
    const cardFeeAmount = isCardFeeEnabled && cardFeePercentage !== undefined
      ? Number(((saleData.grandTotal * cardFeePercentage) / 100).toFixed(3))
      : undefined;
    const grossSaleAmount = saleData.grandTotal;
    const netSalesAmount = cardFeeAmount !== undefined
      ? Number(Math.max(0, saleData.grandTotal - cardFeeAmount).toFixed(3))
      : saleData.grandTotal;

    const baseRecognizedSalesRevenue = Number(
      Math.max(0, saleData.grandTotal - consignmentSupplierCostOnSale).toFixed(3)
    );
    // Deduct Card POS fee exactly once from recognized net sales revenue
    const shopRecognizedSalesRevenue = Number(
      Math.max(0, baseRecognizedSalesRevenue - (cardFeeAmount || 0)).toFixed(3)
    );
    // Deduct Card POS fee from profit exactly once (item totalSaleCost remains unchanged)
    const grossProfit = Number((shopRecognizedSalesRevenue - totalSaleCost).toFixed(3));
    const netProfit = grossProfit; // Net profit computed automatically
    const profitMargin =
      shopRecognizedSalesRevenue > 0 ? (grossProfit / shopRecognizedSalesRevenue) * 100 : 0;

    const rawSettlementDate = isCardPayment
      ? (saleData.settlementDate || (saleData.date ? saleData.date.split(' ')[0] : nowStr.split(' ')[0]))
      : undefined;
    const expectedSettlementAmount = isCardPayment
      ? netSalesAmount
      : undefined;

    const finalNotes = saleData.notes ? saleData.notes.trim() : undefined;

    const nowIso = new Date().toISOString();
    const newSale: Sale = {
      ...saleData,
      id: saleId,
      shopId: resolvedSaleShopId,
      invoiceNumber,
      date: nowStr,
      createdAt: nowIso,
      updatedAt: nowIso,
      salesmanId: saleData.salesmanId || undefined,
      salesmanName: saleData.salesmanName || undefined,
      isFieldSale: !!saleData.isFieldSale,
      totalCost: totalSaleCost,
      grossProfit,
      netProfit,
      profitMargin,
      cardFeePercentage,
      cardFeeAmount,
      grossSaleAmount,
      netSalesAmount,
      settlementDate: rawSettlementDate,
      expectedSettlementAmount,
      notes: finalNotes,
    };

    // 3. INVENTORY DEDUCTION & STOCK MOVEMENT TRACEABILITY
    newSale.items.forEach((item) => {
      // If item is from Consignment Stock, deduct ONLY from Consignment Stock and NEVER from Shop-Owned stock
      if (item.stockType === 'consignment' || Boolean(item.consignmentStockId)) {
        this.recordConsignmentSaleFromInvoice(newSale, item);
        return;
      }

      const matchedImeiPhone =
        item.imeiNumbers && item.imeiNumbers.length > 0 ? this.findIMEI(item.imeiNumbers[0]) : undefined;
      const prod =
        this.state.products.find(
          (p) =>
            p.id === item.productId ||
            (matchedImeiPhone?.productId && p.id === matchedImeiPhone.productId) ||
            p.name.toLowerCase() === item.productName.toLowerCase()
        ) || (matchedImeiPhone ? this.findMatchingInventoryProductForPhone(matchedImeiPhone) : undefined);

      if (prod) {
        const previousStock = prod.stock;
        const newStock = Math.max(0, prod.stock - item.quantity);

        this.updateProduct(prod.id, {
          stock: newStock,
          quantity: newStock,
        });

        // Traceable Stock Movement (Table 17)
        this.recordStockMovement({
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku || prod.code,
          movementType: 'sale_out',
          quantity: -item.quantity,
          previousStock,
          newStock,
          referenceType: 'sale',
          referenceId: newSale.id,
          referenceNumber: invoiceNumber,
          imeis: item.imeiNumbers || [],
          unitCost: item.unitCost || prod.costPrice,
          totalValue: (item.unitCost || prod.costPrice) * item.quantity,
          performedById: this.getActiveUser().id,
          performedByName: newSale.cashierName || this.getActiveUser().name,
          notes: `POS Sale to ${newSale.customerName} (${invoiceNumber})`,
          createdAt: nowStr,
        });
      }

      // Also adjust accessories collection if matched
      const acc = this.state.accessories.find((a) => a.name.toLowerCase() === item.productName.toLowerCase());
      if (acc) {
        this.updateAccessory(acc.id, { stockQty: Math.max(0, acc.stockQty - item.quantity) });
      }

      // 4. AUTOMATICALLY MARK SOLD IMEIs AS SOLD (Table 4)
      if (item.imeiNumbers && item.imeiNumbers.length > 0) {
        item.imeiNumbers.forEach((imei) => {
          const phone = this.findIMEI(imei);
          if (phone) {
            this.updateIMEIPhone(phone.id, {
              status: 'sold',
              soldInvoiceNo: invoiceNumber,
              soldCustomerName: newSale.customerName,
              soldCustomerId: newSale.customerId || 'cust_walkin',
              soldDate: nowStr,
              soldPrice: item.unitPrice,
            });
          }
        });
      }
    });

    // 5. STORE SALE ITEMS (Table 8)
    this.state.sale_items = [...processedSaleItems, ...this.state.sale_items];

    // 6. AUTO-CREATE OFFICIAL INVOICE (Table 15)
    const newInvoice: InvoiceRecord = {
      id: generateStableUniqueId('inv', invoiceNumber),
      invoiceNumber,
      invoiceType: 'pos_sale',
      referenceId: newSale.id,
      customerId: newSale.customerId || 'cust_walkin',
      customerName: newSale.customerName,
      customerPhone: newSale.customerPhone,
      issueDate: nowStr,
      subtotal: newSale.subtotal,
      discount: newSale.discount,
      taxRate: newSale.taxRate,
      taxAmount: newSale.taxAmount,
      grandTotal: newSale.grandTotal,
      paidAmount: newSale.paidAmount,
      dueAmount: newSale.dueAmount,
      cardFeePercentage: newSale.cardFeePercentage,
      cardFeeAmount: newSale.cardFeeAmount,
      grossSaleAmount: newSale.grossSaleAmount,
      netSalesAmount: newSale.netSalesAmount,
      settlementDate: newSale.settlementDate,
      expectedSettlementAmount: newSale.expectedSettlementAmount,
      paymentStatus: newSale.dueAmount > 0 ? (newSale.paidAmount > 0 ? 'partial' : 'unpaid') : 'paid',
      paymentMethod: newSale.paymentMethod as any,
      cashierName: newSale.cashierName,
      salesmanId: newSale.salesmanId,
      salesmanName: newSale.salesmanName,
      isFieldSale: newSale.isFieldSale,
      createdById: newSale.cashierId || this.getActiveUser().id,
      createdByName: newSale.cashierName || this.getActiveUser().name,
      vatRegistered: true,
      currency: 'BHD',
      shopId: resolvedSaleShopId,
      notes: newSale.notes || `POS Checkout invoice for ${newSale.customerName}`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.state.invoices = [newInvoice, ...this.state.invoices];

    // 7. CUSTOMER DUE BALANCE UPDATE (Table 9)
    if (newSale.customerId) {
      const cust = this.state.customers.find((c) => c.id === newSale.customerId);
      if (cust) {
        const currentPaid = this.getCustomerTotalPaid(cust);
        this.updateCustomer(cust.id, {
          totalPurchases: cust.totalPurchases + newSale.grandTotal,
          totalPaid: currentPaid + (newSale.paidAmount || 0),
          dueBalance: cust.dueBalance + newSale.dueAmount,
          balanceDue: cust.dueBalance + newSale.dueAmount,
          lastVisit: nowStr.split(' ')[0],
        });
      }
    }

    // 8. PAYMENT TRANSACTION RECORD (Table 14)
    if (newSale.paidAmount > 0) {
      const invoiceSuffix = invoiceNumber.replace(/^QLP-INV-/, '');
      if (newSale.paymentMethod === 'split' && newSale.splitDetails) {
        if ((newSale.splitDetails.cash || 0) > 0) {
          this.addPaymentTransaction({
            voucherNo: `CR-${invoiceSuffix}-CS`,
            type: 'customer_receipt',
            shopId: resolvedSaleShopId,
            partyId: newSale.customerId || 'cust_walkin',
            partyName: newSale.customerName,
            amount: newSale.splitDetails.cash || 0,
            paymentMethod: 'cash',
            referenceInvoice: invoiceNumber,
            date: nowStr,
            previousBalance: newSale.grandTotal,
            newBalance: newSale.dueAmount,
            processedBy: newSale.cashierName,
            notes: `Split Payment (Cash) for Invoice ${invoiceNumber}`,
          });
        }
        if ((newSale.splitDetails.benefitPay || 0) > 0) {
          this.addPaymentTransaction({
            voucherNo: `CR-${invoiceSuffix}-BP`,
            type: 'customer_receipt',
            shopId: resolvedSaleShopId,
            partyId: newSale.customerId || 'cust_walkin',
            partyName: newSale.customerName,
            amount: newSale.splitDetails.benefitPay || 0,
            paymentMethod: 'benefit_pay',
            referenceInvoice: invoiceNumber,
            date: nowStr,
            previousBalance: newSale.grandTotal,
            newBalance: newSale.dueAmount,
            processedBy: newSale.cashierName,
            notes: `Split Payment (BenefitPay) for Invoice ${invoiceNumber}`,
          });
        }
        if ((newSale.splitDetails.card || 0) > 0) {
          this.addPaymentTransaction({
            voucherNo: `CR-${invoiceSuffix}-CD`,
            type: 'customer_receipt',
            shopId: resolvedSaleShopId,
            partyId: newSale.customerId || 'cust_walkin',
            partyName: newSale.customerName,
            amount: newSale.splitDetails.card || 0,
            paymentMethod: 'card',
            referenceInvoice: invoiceNumber,
            date: nowStr,
            previousBalance: newSale.grandTotal,
            newBalance: newSale.dueAmount,
            processedBy: newSale.cashierName,
            notes: `Split Payment (Card) for Invoice ${invoiceNumber}`,
          });
        }
      } else {
        this.addPaymentTransaction({
          voucherNo: `CR-${invoiceSuffix}`,
          type: 'customer_receipt',
          shopId: resolvedSaleShopId,
          partyId: newSale.customerId || 'cust_walkin',
          partyName: newSale.customerName,
          amount: newSale.paidAmount,
          paymentMethod: newSale.paymentMethod as any,
          referenceInvoice: invoiceNumber,
          date: nowStr,
          previousBalance: newSale.grandTotal,
          newBalance: newSale.dueAmount,
          processedBy: newSale.cashierName,
          notes: `POS Sale Invoice ${invoiceNumber}`,
        });
      }
    }

    this.state.sales = [newSale, ...this.state.sales];
    this.reconcileCustomerDues();
    this.persist();
    return newSale;
  }

  public refundSale(saleId: string) {
    const sale = this.state.sales.find((s) => s.id === saleId);
    if (!sale || sale.status === 'refunded' || !this.isItemAccessible(sale.shopId)) return;

    // Return items to inventory
    sale.items.forEach((item) => {
      if (item.stockType === 'consignment' || Boolean(item.consignmentStockId)) {
        return;
      }
      const matchedImeiPhone =
        item.imeiNumbers && item.imeiNumbers.length > 0 ? this.findIMEI(item.imeiNumbers[0]) : undefined;
      const prod =
        this.state.products.find(
          (p) =>
            p.id === item.productId ||
            (matchedImeiPhone?.productId && p.id === matchedImeiPhone.productId) ||
            p.name.toLowerCase() === item.productName.toLowerCase()
        ) || (matchedImeiPhone ? this.findMatchingInventoryProductForPhone(matchedImeiPhone) : undefined);
      if (prod) {
        const previousStock = prod.stock;
        const newStock = prod.stock + item.quantity;
        this.updateProduct(prod.id, { stock: newStock, quantity: newStock });

        // Record stock movement (Table 17)
        this.recordStockMovement({
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku || prod.code,
          movementType: 'return_in',
          quantity: item.quantity,
          previousStock,
          newStock,
          referenceType: 'refund',
          referenceId: sale.id,
          referenceNumber: sale.invoiceNumber,
          imeis: item.imeiNumbers || [],
          unitCost: item.unitCost || prod.costPrice,
          totalValue: (item.unitCost || prod.costPrice) * item.quantity,
          performedById: this.getActiveUser().id,
          performedByName: this.getActiveUser().name,
          notes: `Returned items for refunded sale ${sale.invoiceNumber}`,
        });
      }

      // Restock accessory if matched
      const acc = this.state.accessories.find(
        (a) => a.name.toLowerCase() === item.productName.toLowerCase()
      );
      if (acc) {
        this.updateAccessory(acc.id, { stockQty: acc.stockQty + item.quantity });
      }

      // If IMEIs were sold, mark them back to 'in_stock'
      if (item.imeiNumbers && item.imeiNumbers.length > 0) {
        item.imeiNumbers.forEach((imei) => {
          const phone = this.findIMEI(imei);
          if (phone) {
            this.updateIMEIPhone(phone.id, {
              status: 'in_stock',
              soldInvoiceNo: undefined,
              soldCustomerName: undefined,
              soldCustomerId: undefined,
              soldDate: undefined,
              soldPrice: undefined,
            });
          }
        });
      }
    });

    // If customer had due balance or purchases, update customer ledger
    if (sale.customerId) {
      const cust = this.state.customers.find((c) => c.id === sale.customerId);
      if (cust) {
        this.updateCustomer(cust.id, {
          totalPurchases: Math.max(0, cust.totalPurchases - sale.grandTotal),
          dueBalance: Math.max(0, cust.dueBalance - sale.dueAmount),
        });
      }
    }

    // Record refund payment voucher if money was paid
    if (sale.paidAmount > 0) {
      this.addPaymentTransaction({
        voucherNo: `REF-${sale.invoiceNumber.replace(/^QLP-INV-/, '')}`,
        type: 'refund',
        shopId: sale.shopId,
        partyId: sale.customerId || 'cust_walkin',
        partyName: sale.customerName,
        amount: sale.paidAmount,
        paymentMethod: (sale.paymentMethod === 'split' ? 'cash' : sale.paymentMethod) as any,
        referenceInvoice: sale.invoiceNumber,
        date: new Date().toISOString().replace('T', ' ').slice(0, 16),
        previousBalance: 0,
        newBalance: 0,
        processedBy: this.getActiveUser().name,
        notes: `Refund processed for invoice ${sale.invoiceNumber}`,
      });
    }

    // Update corresponding invoice status
    const nowIso = new Date().toISOString();
    this.state.invoices = this.state.invoices.map((inv) =>
      inv.invoiceNumber === sale.invoiceNumber
        ? { ...inv, paymentStatus: 'refunded' as const, notes: `${inv.notes || ''} [REFUNDED]`, updatedAt: nowIso }
        : inv
    );

    this.reverseConsignmentSalesForInvoice(sale.id, sale.invoiceNumber);

    this.state.sales = this.state.sales.map((s) =>
      s.id === saleId ? { ...s, status: 'refunded' as const, updatedAt: nowIso } : s
    );
    this.reconcileCustomerDues();
    this.persist();
  }

  /**
   * Admin-Only: Permanently deletes and voids a Sales Invoice, reversing all linked effects:
   * - Total Sales (-grandTotal)
   * - Paid amount (-paidAmount from Cash/Bank)
   * - Customer Due (-dueAmount from Customer receivables)
   * - Cash / Bank payment vouchers removed cleanly from payments table
   * - COGS (-totalCost)
   * - Gross Profit (-grossProfit)
   * - Salesman statistics & Hand Cash (automatically reversed)
   * - Inventory stock movement (restores sold quantity, releases IMEIs to in_stock, logs return_in)
   * - Prevents double reversal (if already refunded, does not restock items twice)
   * - Does not touch unrelated invoices or transactions
   */
  public deleteSale(
    saleId: string,
    options?: { restockItems?: boolean }
  ): {
    success: boolean;
    message: string;
    error?: string;
    reversedSale?: Sale;
    reversedTotal?: number;
    reversedPaid?: number;
    reversedDue?: number;
    reversedCost?: number;
    reversedProfit?: number;
    reversedItemsCount?: number;
  } {
    // 1. Role verification (Requirement 1: Admin-only access)
    const activeUser = this.getActiveUser();
    const isAdmin =
      !activeUser ||
      activeUser.role === 'admin' ||
      activeUser.role === 'manager' ||
      activeUser.role === 'super_admin' ||
      this.isSuperAdmin(activeUser);
    if (!isAdmin) {
      return {
        success: false,
        message: 'Access Denied: Only Administrator or Manager can delete or void sales invoices.',
        error: 'Unauthorized',
      };
    }

    // 2. Locate sale record (Requirement 8 & 9: Prevent double reversal)
    let sale = this.state.sales.find((s) => s.id === saleId);
    if (!sale) {
      if (
        saleId.startsWith('repair_sale_') ||
        saleId.startsWith('inv_rep_') ||
        (this.state.repairs || []).some((r) => r.id === saleId || r.ticketNumber === saleId || `inv_rep_${r.id}` === saleId || r.invoiceId === saleId)
      ) {
        const repId = saleId.replace(/^repair_sale_/, '').replace(/^inv_rep_/, '');
        const rep = (this.state.repairs || []).find((r) => r.id === repId || r.ticketNumber === repId || r.id === saleId || `inv_rep_${r.id}` === saleId || r.invoiceId === saleId);
        if (rep) {
          const ok = this.deleteRepairTicket(rep.id);
          if (ok) {
            return {
              success: true,
              message: `Repair invoice for ticket ${rep.ticketNumber} permanently deleted and removed from records.`,
            };
          }
        }
      }
      return {
        success: false,
        message: 'Sales invoice not found or has already been permanently deleted.',
        error: 'Not found',
      };
    }

    if (!this.isItemAccessible(sale.shopId)) {
      return {
        success: false,
        message: 'Access Denied: You cannot delete sales invoices from another shop.',
        error: 'Forbidden',
      };
    }

    // Conflict Check: Check if any consignment items sold on this invoice have already been settled with the supplier
    const matchingConsignmentSales = (this.state.consignment_sales || []).filter(
      (link) => link.saleId === sale.id || (sale.invoiceNumber && link.invoiceNumber === sale.invoiceNumber)
    );
    const settledLinks = matchingConsignmentSales.filter(
      (link) => link.isSettled || (link.settledAmount && link.settledAmount > 0)
    );
    if (settledLinks.length > 0) {
      return {
        success: false,
        message: `Cannot delete invoice ${sale.invoiceNumber}: Consignment item "${settledLinks[0].productName}" has already been settled and paid to supplier "${settledLinks[0].supplierName}". Revert the supplier consignment settlement before deleting this invoice.`,
        error: 'Conflict: Consignment already settled',
      };
    }

    const restock = options?.restockItems !== false;
    const isAlreadyRefunded = sale.status === 'refunded';
    let restoredItemsCount = 0;

    // Always release consignment sales links for this invoice so they don't remain stuck
    if (matchingConsignmentSales.length > 0) {
      this.reverseConsignmentSalesForInvoice(sale.id, sale.invoiceNumber);
    }

    // 3. Stock restoration & movement reversal (Requirement 3 & 7)
    // Prevent double reversal (Requirement 9): Only restock if invoice was NOT already refunded
    if (!isAlreadyRefunded && restock && Array.isArray(sale.items) && sale.items.length > 0) {
      sale.items.forEach((item) => {
        if (item.stockType === 'consignment' || Boolean(item.consignmentStockId)) {
          restoredItemsCount += item.quantity;
          return;
        }
        const matchedImeiPhone =
          item.imeiNumbers && item.imeiNumbers.length > 0 ? this.findIMEI(item.imeiNumbers[0]) : undefined;
        const prod =
          this.state.products.find(
            (p) =>
              p.id === item.productId ||
              (matchedImeiPhone?.productId && p.id === matchedImeiPhone.productId) ||
              p.name.toLowerCase() === item.productName.toLowerCase()
          ) || (matchedImeiPhone ? this.findMatchingInventoryProductForPhone(matchedImeiPhone) : undefined);
        if (prod) {
          const previousStock = prod.stock;
          const newStock = prod.stock + item.quantity;
          this.updateProduct(prod.id, { stock: newStock, quantity: newStock });
          restoredItemsCount += item.quantity;

          this.recordStockMovement({
            productId: prod.id,
            productName: prod.name,
            sku: prod.sku || prod.code,
            movementType: 'return_in',
            quantity: item.quantity,
            previousStock,
            newStock,
            referenceType: 'refund',
            referenceId: sale.id,
            referenceNumber: sale.invoiceNumber,
            imeis: item.imeiNumbers || [],
            unitCost: item.unitCost || prod.costPrice,
            totalValue: (item.unitCost || prod.costPrice) * item.quantity,
            performedById: this.getActiveUser().id,
            performedByName: this.getActiveUser().name,
            notes: `Restocked items upon deleting/voiding sales invoice ${sale.invoiceNumber}`,
          });
        }

        // Restock accessory if matched
        const acc = this.state.accessories.find(
          (a) => a.name.toLowerCase() === item.productName.toLowerCase()
        );
        if (acc) {
          this.updateAccessory(acc.id, { stockQty: acc.stockQty + item.quantity });
        }

        // Release sold IMEIs back to 'in_stock'
        if (item.imeiNumbers && item.imeiNumbers.length > 0) {
          item.imeiNumbers.forEach((imei) => {
            const phone = this.findIMEI(imei);
            if (phone) {
              this.updateIMEIPhone(phone.id, {
                status: 'in_stock',
                soldInvoiceNo: undefined,
                soldCustomerName: undefined,
                soldCustomerId: undefined,
                soldDate: undefined,
                soldPrice: undefined,
              });
            }
          });
        }
      });
    }

    // 4. Reverse Customer Due, Purchases & Paid amounts (Requirement 3 & 5)
    if (!isAlreadyRefunded) {
      const cust = this.state.customers.find(
        (c) =>
          c.id === sale.customerId ||
          (sale.customerName &&
            sale.customerName.trim().toLowerCase() !== 'walk-in customer' &&
            c.name.toLowerCase() === sale.customerName.toLowerCase())
      );
      if (cust) {
        const newPurchases = Math.max(0, Number(((cust.totalPurchases || 0) - sale.grandTotal).toFixed(3)));
        const newDue = Math.max(0, Number(((cust.dueBalance || cust.balanceDue || 0) - (sale.dueAmount || 0)).toFixed(3)));
        const newPaid = Math.max(0, Number((this.getCustomerTotalPaid(cust) - (sale.paidAmount || 0)).toFixed(3)));
        this.updateCustomer(cust.id, {
          totalPurchases: newPurchases,
          dueBalance: newDue,
          balanceDue: newDue,
          totalPaid: newPaid,
        });
      }
    }

    const saleShopId = sale.shopId || this.getActiveShopId() || 'branch_1';
    const saleInvoiceNo = sale.invoiceNumber;

    // Identify linked items to record tombstones before filtering
    const linkedPayments = (this.state.payments || []).filter(
      (p) => p.referenceInvoice === saleInvoiceNo
    );
    const linkedSaleItems = (this.state.sale_items || []).filter(
      (si) => si.saleId === sale.id || si.invoiceNumber === saleInvoiceNo
    );
    const linkedInvoices = (this.state.invoices || []).filter(
      (inv) => inv.invoiceNumber === saleInvoiceNo || inv.referenceId === sale.id
    );

    const saleMarkers: Array<{ id: string; collection: string; shopId: string; secondaryKey?: string }> = [
      {
        id: sale.id,
        collection: 'sales',
        shopId: saleShopId,
        secondaryKey: `${saleShopId}_${saleInvoiceNo}`,
      },
    ];
    if (saleInvoiceNo) {
      saleMarkers.push({
        id: saleInvoiceNo,
        collection: 'sales',
        shopId: saleShopId,
        secondaryKey: saleInvoiceNo,
      });
    }
    for (const inv of linkedInvoices) {
      saleMarkers.push({
        id: inv.id,
        collection: 'invoices',
        shopId: inv.shopId || saleShopId,
        secondaryKey: `${inv.shopId || saleShopId}_${inv.invoiceNumber}`,
      });
      if (inv.invoiceNumber) {
        saleMarkers.push({
          id: inv.invoiceNumber,
          collection: 'invoices',
          shopId: inv.shopId || saleShopId,
          secondaryKey: inv.invoiceNumber,
        });
      }
    }
    for (const p of linkedPayments) {
      saleMarkers.push({
        id: p.id,
        collection: 'payments',
        shopId: p.shopId || saleShopId,
        secondaryKey: p.voucherNo ? `${p.shopId || saleShopId}_${p.voucherNo}` : undefined,
      });
    }
    for (const si of linkedSaleItems) {
      saleMarkers.push({
        id: si.id,
        collection: 'sale_items',
        shopId: si.shopId || saleShopId,
      });
    }
    this.recordDeletions(saleMarkers);

    // 5. Remove linked payment records from payments table (Table 14) (Requirement 3 & 8)
    // Deletes the checkout payment voucher AND any subsequent debt collection vouchers tied to this invoice
    this.state.payments = (this.state.payments || []).filter(
      (p) => p.referenceInvoice !== sale.invoiceNumber
    );

    // 6. Remove sale items from sale_items table (Table 8)
    this.state.sale_items = (this.state.sale_items || []).filter(
      (si) => si.saleId !== sale.id && si.invoiceNumber !== sale.invoiceNumber
    );

    // 7. Remove invoice from invoices table (Table 15)
    this.state.invoices = this.state.invoices.filter(
      (inv) => inv.invoiceNumber !== sale.invoiceNumber && inv.referenceId !== sale.id
    );

    // 8. Remove sale from sales table (Table 7)
    this.state.sales = this.state.sales.filter((s) => s.id !== saleId);

    // 9. Reconcile customer dues across all active unpaid invoices
    this.reconcileCustomerDues();

    // 10. Persist changes
    this.persist();

    const saleCost = getSaleCost(sale);
    const saleProfit = sale.grandTotal - saleCost;

    return {
      success: true,
      message: `Invoice ${sale.invoiceNumber} permanently deleted. All linked effects (Sales: -${formatBHD(sale.grandTotal)}, Bank/Cash: -${formatBHD(sale.paidAmount)}, Customer Due: -${formatBHD(sale.dueAmount)}, COGS: -${formatBHD(saleCost)}, Profit: -${formatBHD(saleProfit)}) reversed.`,
      reversedSale: sale,
      reversedTotal: sale.grandTotal,
      reversedPaid: sale.paidAmount,
      reversedDue: sale.dueAmount,
      reversedCost: saleCost,
      reversedProfit: saleProfit,
      reversedItemsCount: restoredItemsCount,
    };
  }

  public voidSaleInvoice(saleId: string) {
    return this.deleteSale(saleId);
  }

  public updateSaleItems(
    saleId: string,
    updatedItems: SaleItem[],
    options?: {
      discount?: number;
      paidAmount?: number;
      notes?: string;
      settlementDate?: string;
      customDate?: string;
      customTime?: string;
    }
  ): {
    success: boolean;
    message: string;
    updatedSale?: Sale;
  } {
    const activeUser = this.getActiveUser();
    const isAdmin =
      !activeUser ||
      activeUser.role === 'admin' ||
      activeUser.role === 'manager' ||
      activeUser.role === 'super_admin' ||
      this.isSuperAdmin(activeUser);
    if (!isAdmin) {
      return {
        success: false,
        message: 'Access Denied: Only authorized Admin users can edit sales invoices.',
      };
    }

    const sale = this.state.sales.find((s) => s.id === saleId);
    if (!sale || sale.status === 'refunded' || !this.isItemAccessible(sale.shopId)) {
      return {
        success: false,
        message: 'Sales invoice not found, access denied, or is already refunded.',
      };
    }

    const safeUpdatedItems = Array.isArray(updatedItems) ? updatedItems : [];

    // 1. Reconcile Inventory Stock & Serialized IMEIs between old items and updated items
    const resolveProduct = (item: SaleItem) => {
      const matchedImeiPhone =
        item.imeiNumbers && item.imeiNumbers.length > 0 ? this.findIMEI(item.imeiNumbers[0]) : undefined;
      return (
        this.state.products.find(
          (p) =>
            p.id === item.productId ||
            (matchedImeiPhone?.productId && p.id === matchedImeiPhone.productId) ||
            p.name.toLowerCase() === item.productName.toLowerCase()
        ) || (matchedImeiPhone ? this.findMatchingInventoryProductForPhone(matchedImeiPhone) : undefined)
      );
    };

    const oldQtyByProd = new Map<string, { item: SaleItem; qty: number }>();
    sale.items.forEach((item) => {
      if (item.stockType === 'consignment' || Boolean(item.consignmentStockId)) return;
      const prod = resolveProduct(item);
      const key = prod?.id || item.productId || item.productName.toLowerCase();
      const prev = oldQtyByProd.get(key);
      oldQtyByProd.set(key, { item, qty: (prev?.qty || 0) + (item.quantity || 0) });
    });

    const newQtyByProd = new Map<string, { item: SaleItem; qty: number }>();
    safeUpdatedItems.forEach((item) => {
      if (item.stockType === 'consignment' || Boolean(item.consignmentStockId)) return;
      const prod = resolveProduct(item);
      const key = prod?.id || item.productId || item.productName.toLowerCase();
      const prev = newQtyByProd.get(key);
      newQtyByProd.set(key, { item, qty: (prev?.qty || 0) + (item.quantity || 0) });
    });

    const allKeys = new Set([...oldQtyByProd.keys(), ...newQtyByProd.keys()]);
    allKeys.forEach((key) => {
      const oldEntry = oldQtyByProd.get(key);
      const newEntry = newQtyByProd.get(key);
      const oldQty = oldEntry?.qty || 0;
      const newQty = newEntry?.qty || 0;
      const refItem = newEntry?.item || oldEntry?.item;
      if (!refItem) return;

      const delta = oldQty - newQty; // positive means returned to inventory; negative means deducted from inventory
      if (delta === 0) return;

      const prod = resolveProduct(refItem);
      if (prod) {
        const previousStock = prod.stock;
        const newStock = Math.max(0, prod.stock + delta);
        this.updateProduct(prod.id, { stock: newStock, quantity: newStock });

        this.recordStockMovement({
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku || prod.code,
          movementType: delta > 0 ? 'return_in' : 'sale_out',
          quantity: delta > 0 ? delta : -Math.abs(delta),
          previousStock,
          newStock,
          referenceType: delta > 0 ? 'refund' : 'sale',
          referenceId: sale.id,
          referenceNumber: sale.invoiceNumber,
          imeis: refItem.imeiNumbers || [],
          unitCost: refItem.unitCost || prod.costPrice,
          totalValue: (refItem.unitCost || prod.costPrice) * Math.abs(delta),
          performedById: this.getActiveUser().id,
          performedByName: this.getActiveUser().name,
          notes:
            delta > 0
              ? `Returned ${delta} unit(s) to inventory from editing invoice ${sale.invoiceNumber}`
              : `Deducted ${Math.abs(delta)} unit(s) from inventory for edited invoice ${sale.invoiceNumber}`,
        });
      }

      const acc = this.state.accessories.find(
        (a) => a.name.toLowerCase() === refItem.productName.toLowerCase()
      );
      if (acc) {
        this.updateAccessory(acc.id, { stockQty: Math.max(0, acc.stockQty + delta) });
      }
    });

    // Release any removed IMEIs back to 'in_stock' and mark any newly added IMEIs as 'sold'
    const oldImeis = new Set(sale.items.flatMap((it) => it.imeiNumbers || []));
    const newImeis = new Set(safeUpdatedItems.flatMap((it) => it.imeiNumbers || []));
    oldImeis.forEach((imei) => {
      if (!newImeis.has(imei)) {
        const phone = this.findIMEI(imei);
        if (phone) {
          this.updateIMEIPhone(phone.id, {
            status: 'in_stock',
            soldInvoiceNo: undefined,
            soldCustomerName: undefined,
            soldCustomerId: undefined,
            soldDate: undefined,
            soldPrice: undefined,
          });
        }
      }
    });
    newImeis.forEach((imei) => {
      if (!oldImeis.has(imei)) {
        const phone = this.findIMEI(imei);
        if (phone) {
          const matchingItem = safeUpdatedItems.find((it) => (it.imeiNumbers || []).includes(imei));
          this.updateIMEIPhone(phone.id, {
            status: 'sold',
            soldInvoiceNo: sale.invoiceNumber,
            soldCustomerName: sale.customerName,
            soldCustomerId: sale.customerId || 'cust_walkin',
            soldDate: sale.date || sale.createdAt,
            soldPrice: matchingItem?.unitPrice ?? phone.sellingPrice,
          });
        }
      }
    });

    // 2. Recalculate Invoice Financials, COGS & Gross Profit
    const normalizedItems: SaleItem[] = safeUpdatedItems.map((it) => {
      const prod = resolveProduct(it);
      const matchedImeiPhone =
        it.imeiNumbers && it.imeiNumbers.length > 0 ? this.findIMEI(it.imeiNumbers[0]) : undefined;
      const qty = Math.max(1, Number(it.quantity) || 1);
      const price = Math.max(0, Number(it.unitPrice) || 0);
      const disc = Number(it.discount) || 0;
      const resolvedCost = Number(
        (it.unitCost !== undefined && it.unitCost > 0
          ? it.unitCost
          : matchedImeiPhone
          ? matchedImeiPhone.purchasePrice || matchedImeiPhone.purchaseCost
          : prod?.costPrice) || 0
      );
      const lineTotal = Number(Math.max(0, qty * price - disc).toFixed(3));
      const lineCost = Number((resolvedCost * qty).toFixed(3));
      return {
        ...it,
        productId: prod?.id || it.productId,
        category: it.category || prod?.category || 'accessories',
        quantity: qty,
        unitPrice: price,
        unitCost: resolvedCost,
        discount: disc,
        total: lineTotal,
        totalCost: lineCost,
        profit: Number((lineTotal - lineCost).toFixed(3)),
      };
    });

    const newSubtotal = Number(
      normalizedItems.reduce((sum, it) => sum + (it.total || 0), 0).toFixed(3)
    );
    const requestedDiscount =
      options?.discount !== undefined ? Number(options.discount) || 0 : Number(sale.discount || 0);
    const newDiscount = Math.min(newSubtotal, Math.max(0, requestedDiscount));
    const taxableAmount = Math.max(0, newSubtotal - newDiscount);
    const rateFraction =
      sale.taxRate > 1 ? sale.taxRate / 100 : sale.taxRate || (sale.taxAmount > 0 ? 0.1 : 0);
    const newTaxAmount =
      sale.taxAmount > 0 || rateFraction > 0
        ? Number((taxableAmount * rateFraction).toFixed(3))
        : 0;
    const newGrandTotal = Number((taxableAmount + newTaxAmount).toFixed(3));

    const newTotalCost = Number(
      normalizedItems
        .filter((it) => !(it.stockType === 'consignment' || Boolean(it.consignmentStockId)))
        .reduce((sum, it) => sum + (Number(it.unitCost) || 0) * (Number(it.quantity) || 1), 0)
        .toFixed(3)
    );
    const updatedConsignmentCost = Number(
      normalizedItems
        .filter((it) => it.stockType === 'consignment' || Boolean(it.consignmentStockId))
        .reduce((sum, it) => sum + (Number(it.unitCost) || 0) * (Number(it.quantity) || 1), 0)
        .toFixed(3)
    );
    const isCard = sale.paymentMethod === 'card';
    const shopConfig = this.getShopSettings(sale.shopId);
    const isCardFeeEnabled = isCard && (sale.cardFeeAmount !== undefined || Boolean(shopConfig.cardFeeEnabled));
    const cardFeePercentage = isCardFeeEnabled
      ? (sale.cardFeePercentage ?? shopConfig.cardFeePercentage ?? 2.5)
      : undefined;
    const cardFeeAmount = isCardFeeEnabled && cardFeePercentage !== undefined
      ? Number(((newGrandTotal * cardFeePercentage) / 100).toFixed(3))
      : undefined;
    const grossSaleAmount = newGrandTotal;
    const netSalesAmount = cardFeeAmount !== undefined
      ? Number(Math.max(0, newGrandTotal - cardFeeAmount).toFixed(3))
      : newGrandTotal;

    const baseUpdatedShopRevenue = Number(Math.max(0, newGrandTotal - updatedConsignmentCost).toFixed(3));
    const updatedShopRevenue = Number(Math.max(0, baseUpdatedShopRevenue - (cardFeeAmount || 0)).toFixed(3));
    const newGrossProfit = Number((updatedShopRevenue - newTotalCost).toFixed(3));
    const newProfitMargin =
      updatedShopRevenue > 0 ? Number(((newGrossProfit / updatedShopRevenue) * 100).toFixed(2)) : 0;

    // Preserve baseline received payment across temporary 0-item state during item replacement
    const storedBaselinePaid =
      typeof (sale as any).originalPaidAmount === 'number'
        ? (sale as any).originalPaidAmount
        : sale.paidAmount;
    const baselinePaid =
      options?.paidAmount !== undefined
        ? Math.max(0, Number(options.paidAmount) || 0)
        : Math.max(sale.paidAmount || 0, storedBaselinePaid || 0);

    let newPaidAmount = 0;
    let newDueAmount = 0;
    if (sale.paymentMethod === 'customer_credit' && options?.paidAmount === undefined && baselinePaid <= 0) {
      newPaidAmount = 0;
      newDueAmount = newGrandTotal;
    } else if (options?.paidAmount !== undefined) {
      newPaidAmount = Number(Math.min(newGrandTotal, Math.max(0, Number(options.paidAmount) || 0)).toFixed(3));
      newDueAmount = Number(Math.max(0, newGrandTotal - newPaidAmount).toFixed(3));
    } else {
      newPaidAmount = Number(Math.min(newGrandTotal, baselinePaid).toFixed(3));
      newDueAmount = Number(Math.max(0, newGrandTotal - newPaidAmount).toFixed(3));
    }

    // Preserve original transaction date and history
    const originalDate = sale.originalDate || (sale as any).originalTransactionDate || sale.date || sale.createdAt || new Date().toISOString();

    // Determine updated invoice date and time (customizable to past or future dates)
    let newDate = sale.date;
    if (options?.customDate) {
      const cleanCustomDate = options.customDate.trim().slice(0, 10);
      let timePart = options.customTime?.trim();
      if (!timePart) {
        const existingTimeMatch = (sale.date || '').match(/(?:T|\s)(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AaPp][Mm])?)/);
        timePart = existingTimeMatch ? existingTimeMatch[1] : '12:00';
      }
      newDate = `${cleanCustomDate} ${timePart}`.trim();
    } else if (options?.customTime && sale.date) {
      const datePart = sale.date.split(/[T\s]/)[0];
      newDate = `${datePart} ${options.customTime.trim()}`.trim();
    }

    const rawSettlementDate = isCard
      ? (options?.settlementDate || (options?.customDate ? options.customDate.trim().slice(0, 10) : sale.settlementDate) || (newDate ? newDate.split(' ')[0] : undefined))
      : undefined;
    const expectedSettlementAmount = isCard ? netSalesAmount : undefined;

    const updatedSaleRecord: Sale = {
      ...sale,
      items: normalizedItems,
      date: newDate,
      originalDate,
      originalTransactionDate: originalDate,
      updatedAt: new Date().toISOString(),
      subtotal: newSubtotal,
      discount: newDiscount,
      taxAmount: newTaxAmount,
      grandTotal: newGrandTotal,
      paidAmount: newPaidAmount,
      dueAmount: newDueAmount,
      totalCost: newTotalCost,
      grossProfit: newGrossProfit,
      netProfit: newGrossProfit,
      profitMargin: newProfitMargin,
      cardFeePercentage,
      cardFeeAmount,
      grossSaleAmount,
      netSalesAmount,
      settlementDate: rawSettlementDate,
      expectedSettlementAmount,
      notes: options?.notes !== undefined ? options.notes : sale.notes,
      status: newDueAmount > 0 ? 'partial_due' : 'completed',
      ...( { originalPaidAmount: baselinePaid } as any ),
    };

    this.state.sales = this.state.sales.map((s) =>
      s.id === saleId ? updatedSaleRecord : s
    );

    // Reconcile consignment items if any existed on old or updated sale
    const hadConsignment = sale.items.some((it) => it.stockType === 'consignment' || Boolean(it.consignmentStockId));
    const hasConsignmentNow = normalizedItems.some((it) => it.stockType === 'consignment' || Boolean(it.consignmentStockId));
    if (hadConsignment || hasConsignmentNow) {
      this.reverseConsignmentSalesForInvoice(sale.id, sale.invoiceNumber);
      normalizedItems.forEach((it) => {
        if (it.stockType === 'consignment' || Boolean(it.consignmentStockId)) {
          this.recordConsignmentSaleFromInvoice(updatedSaleRecord, it);
        }
      });
    }

    this.state.invoices = (this.state.invoices || []).map((inv) =>
      inv.invoiceNumber === sale.invoiceNumber || inv.referenceId === saleId
        ? {
            ...inv,
            date: newDate,
            originalDate,
            items: normalizedItems,
            subtotal: newSubtotal,
            discount: newDiscount,
            taxAmount: newTaxAmount,
            grandTotal: newGrandTotal,
            paidAmount: newPaidAmount,
            dueAmount: newDueAmount,
            cardFeePercentage,
            cardFeeAmount,
            grossSaleAmount,
            netSalesAmount,
            settlementDate: rawSettlementDate,
            expectedSettlementAmount,
            paymentStatus: newDueAmount === 0 ? 'paid' : newPaidAmount > 0 ? 'partial' : 'unpaid',
            status: newDueAmount === 0 ? 'paid' : 'partial',
          }
        : inv
    );

    // Update sale_items table with customized date
    const oldSaleItems = (this.state.sale_items || []).filter(
      (si) => si.saleId === saleId || si.invoiceNumber === sale.invoiceNumber
    );
    if (oldSaleItems.length > 0) {
      this.recordDeletions(
        oldSaleItems.map((si) => ({
          id: si.id,
          collection: 'sale_items',
          shopId: (si as any).shopId || sale.shopId || this.getActiveShopId() || 'branch_1',
        }))
      );
    }
    const filteredSaleItems = (this.state.sale_items || []).filter(
      (si) => si.saleId !== saleId && si.invoiceNumber !== sale.invoiceNumber
    );
    const rebuiltSaleItems = normalizedItems.map((it, idx) => ({
      id: `sli_${Date.now()}_${idx}`,
      saleId: sale.id,
      invoiceNumber: sale.invoiceNumber,
      productId: it.productId,
      productName: it.productName,
      category: it.category || 'accessories',
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      unitCost: it.unitCost || 0,
      discount: it.discount || 0,
      taxAmount: 0,
      total: it.total,
      profit: (it.total || 0) - (it.unitCost || 0) * (it.quantity || 1),
      imeiNumbers: it.imeiNumbers || [],
      warranty: it.warranty,
      createdAt: newDate,
      date: newDate,
    }));
    this.state.sale_items = [...rebuiltSaleItems, ...filteredSaleItems];

    // Safely update existing payment records linked without duplicating or double-reversing
    if (normalizedItems.length > 0) {
      const subsequentPaid = (this.state.payments || [])
        .filter(
          (p) =>
            p.referenceInvoice === sale.invoiceNumber &&
            p.type === 'customer_receipt' &&
            p.referenceType === 'account_settlement'
        )
        .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

      const checkoutReceipts = (this.state.payments || []).filter(
        (p) =>
          p.referenceInvoice === sale.invoiceNumber &&
          p.type === 'customer_receipt' &&
          p.referenceType !== 'account_settlement'
      );

      if (checkoutReceipts.length === 1) {
        const primaryCheckoutId = checkoutReceipts[0].id;
        const checkoutPortion = Math.max(0, Number((newPaidAmount - subsequentPaid).toFixed(3)));
        this.state.payments = (this.state.payments || []).map((p) =>
          p.id === primaryCheckoutId
            ? {
                ...p,
                amount: checkoutPortion,
                previousBalance: newGrandTotal,
                newBalance: newDueAmount,
                date: (options?.customDate || options?.customTime) ? newDate : p.date,
              }
            : p
        );
      } else if (options?.customDate || options?.customTime) {
        // Update payment transaction dates for all checkout receipts tied to this sale
        this.state.payments = (this.state.payments || []).map((p) =>
          p.referenceInvoice === sale.invoiceNumber && p.type === 'customer_receipt' && p.referenceType !== 'account_settlement'
            ? {
                ...p,
                date: newDate,
              }
            : p
        );
      }
    }

    // Chronologically sort sales by date descending
    this.state.sales.sort((a, b) => {
      const dA = a.date || a.createdAt || '';
      const dB = b.date || b.createdAt || '';
      return dB.localeCompare(dA);
    });

    this.reconcileCustomerDues();
    this.persist();

    return {
      success: true,
      message: `Invoice ${sale.invoiceNumber} updated successfully. Date set to ${newDate}.`,
      updatedSale: updatedSaleRecord,
    };
  }

  public updateSaleDateAndTime(
    saleId: string,
    customDate: string,
    customTime?: string,
    options?: {
      settlementDate?: string;
      notes?: string;
    }
  ): {
    success: boolean;
    message: string;
    updatedSale?: Sale;
  } {
    const sale = this.state.sales.find((s) => s.id === saleId);
    if (!sale) {
      return { success: false, message: 'Sale invoice not found.' };
    }
    return this.updateSaleItems(saleId, sale.items, {
      customDate,
      customTime,
      settlementDate: options?.settlementDate,
      notes: options?.notes,
    });
  }

  public updateSaleCustomerPhone(saleId: string, newPhone: string): Sale | undefined {
    const target = this.state.sales.find((s) => s.id === saleId);
    if (!target || !this.isItemAccessible(target.shopId)) return undefined;

    const cleanPhone = newPhone.trim();
    if (!cleanPhone) return target;

    let updatedSale: Sale | undefined;
    this.state.sales = this.state.sales.map((s) => {
      if (s.id === saleId) {
        updatedSale = { ...s, customerPhone: cleanPhone };
        return updatedSale;
      }
      return s;
    });

    if (updatedSale) {
      this.state.invoices = (this.state.invoices || []).map((inv) =>
        inv.referenceId === saleId || inv.invoiceNumber === updatedSale?.invoiceNumber
          ? { ...inv, customerPhone: cleanPhone }
          : inv
      );

      if (updatedSale.customerId && updatedSale.customerId !== 'cust_walkin') {
        this.state.customers = this.state.customers.map((c) =>
          c.id === updatedSale?.customerId ? { ...c, phone: cleanPhone } : c
        );
      } else if (
        updatedSale.customerName &&
        updatedSale.customerName.trim().toLowerCase() !== 'walk-in customer'
      ) {
        this.state.customers = this.state.customers.map((c) =>
          c.name.trim().toLowerCase() === updatedSale?.customerName?.trim().toLowerCase()
            ? { ...c, phone: cleanPhone }
            : c
        );
      }
      this.persist();
    }

    return updatedSale;
  }

  // Held Sales / Carts
  public getHeldCarts(): HeldCart[] {
    return this.getState().heldCarts;
  }

  public getHeldSales(): HeldCart[] {
    return this.getHeldCarts();
  }

  public holdSale(cart: Omit<HeldCart, 'id' | 'timestamp'>): HeldCart {
    const assignedShopId = this.isSuperAdmin()
      ? (cart.shopId || this.resolveNewItemShopId())
      : this.getActiveShopId();
    const newHeld: HeldCart = {
      ...cart,
      id: `hc_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      shopId: assignedShopId,
      timestamp: new Date().toISOString().replace('T', ' ').slice(0, 16),
    };
    this.state.heldCarts = [newHeld, ...(this.state.heldCarts || [])];
    this.persist();
    return newHeld;
  }

  public holdCart(cart: Omit<HeldCart, 'id' | 'timestamp'>): HeldCart {
    return this.holdSale(cart);
  }

  public deleteHeldSale(id: string): void {
    const held = (this.state.heldCarts || []).find((h) => h.id === id);
    if (!held || !this.isItemAccessible(held.shopId)) return;
    this.recordDeletion({
      id: held.id,
      collection: 'heldCarts',
      shopId: held.shopId || this.getActiveShopId() || 'branch_1',
    });
    this.state.heldCarts = (this.state.heldCarts || []).filter((h) => h.id !== id);
    this.persist();
  }

  public deleteHeldCart(id: string): void {
    this.deleteHeldSale(id);
  }

  public restoreHeldSale(id: string): HeldCart | undefined {
    const found = (this.state.heldCarts || []).find((h) => h.id === id);
    if (found && this.isItemAccessible(found.shopId)) {
      this.deleteHeldSale(id);
      return found;
    }
    return undefined;
  }

  public restoreHeldCart(id: string): HeldCart | undefined {
    return this.restoreHeldSale(id);
  }

  // ==========================================
  // TABLE 9: CUSTOMERS
  // ==========================================

  public getCustomers(): Customer[] {
    return this.getState().customers;
  }

  public getCustomerTotalPaid(cust: Customer): number {
    if (typeof cust.totalPaid === 'number') {
      return cust.totalPaid;
    }
    const due = cust.dueBalance ?? cust.balanceDue ?? 0;
    return Math.max(0, (cust.totalPurchases || 0) - due);
  }

  public addCustomer(cust: Omit<Customer, 'id' | 'totalPurchases' | 'dueBalance' | 'createdAt'>): Customer {
    const targetShopId = this.isSuperAdmin()
      ? (cust.shopId || this.resolveNewItemShopId())
      : this.getActiveShopId();
    const isMain = targetShopId === 'branch_1';
    const matchesShop = (c: Customer) => c.shopId === targetShopId || (!c.shopId && isMain);

    const normalizeLocalPhone = (p?: string) => {
      if (!p) return '';
      const d = p.replace(/\D/g, '');
      if (d.startsWith('00973')) return d.slice(5);
      if (d.startsWith('973') && (d.length > 8 || p.trim().startsWith('+973'))) return d.slice(3);
      return d;
    };
    const inputPhoneDigits = normalizeLocalPhone(cust.phone);
    if (inputPhoneDigits && inputPhoneDigits.length >= 6) {
      const existingByPhone = this.state.customers.filter(matchesShop).find((c) => {
        const cDigits = normalizeLocalPhone(c.phone);
        if (!cDigits) return false;
        if (cDigits.length >= 8 && inputPhoneDigits.length >= 8) {
          return cDigits.slice(-8) === inputPhoneDigits.slice(-8);
        }
        return cDigits === inputPhoneDigits;
      });
      if (existingByPhone) {
        const newNameClean = (cust.name || '').trim();
        if (
          newNameClean &&
          newNameClean.toLowerCase() !== 'walk-in customer' &&
          (!existingByPhone.name || existingByPhone.name.trim().toLowerCase() === 'walk-in customer')
        ) {
          return this.updateCustomer(existingByPhone.id, { name: newNameClean }) || existingByPhone;
        }
        return existingByPhone;
      }
    }

    const newCust: Customer = {
      ...cust,
      id: generateStableUniqueId('cust', inputPhoneDigits ? `phone_${inputPhoneDigits}` : undefined),
      shopId: targetShopId,
      totalPurchases: 0,
      totalPaid: 0,
      dueBalance: 0,
      balanceDue: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      lastVisit: new Date().toISOString().split('T')[0],
    };
    this.state.customers = [newCust, ...this.state.customers];
    this.persist();
    return newCust;
  }

  public updateCustomer(id: string, updates: Partial<Customer>): Customer | undefined {
    const existing = this.state.customers.find((c) => c.id === id);
    if (!existing || !this.isItemAccessible(existing.shopId)) return undefined;
    if (!this.isSuperAdmin()) delete updates.shopId;

    const oldNameLower = (existing.name || '').trim().toLowerCase();
    const oldPhoneClean = (existing.phone || '').replace(/\s+/g, '');

    const updatedCust: Customer = {
      ...existing,
      ...updates,
      id: existing.id,
      updatedAt: new Date().toISOString(),
    };

    this.state.customers = this.state.customers.map((c) => (c.id === id ? updatedCust : c));

    const newName = updatedCust.name;
    const newPhone = updatedCust.phone;

    // Keep all linked historical sales, invoices, payments, and repairs linked to the same customer record
    if (updates.name !== undefined || updates.phone !== undefined) {
      this.state.sales = this.state.sales.map((s) => {
        const isLinked =
          s.customerId === id ||
          (oldNameLower &&
            oldNameLower !== 'walk-in customer' &&
            (s.customerName || '').trim().toLowerCase() === oldNameLower) ||
          (oldPhoneClean &&
            oldPhoneClean.length >= 6 &&
            (s.customerPhone || '').replace(/\s+/g, '') === oldPhoneClean);
        if (isLinked) {
          return {
            ...s,
            customerId: id,
            customerName: newName || s.customerName,
            customerPhone: newPhone !== undefined ? newPhone : s.customerPhone,
          };
        }
        return s;
      });

      this.state.invoices = (this.state.invoices || []).map((inv) => {
        const isLinked =
          inv.customerId === id ||
          (oldNameLower &&
            oldNameLower !== 'walk-in customer' &&
            (inv.customerName || '').trim().toLowerCase() === oldNameLower) ||
          (oldPhoneClean &&
            oldPhoneClean.length >= 6 &&
            (inv.customerPhone || '').replace(/\s+/g, '') === oldPhoneClean);
        if (isLinked) {
          return {
            ...inv,
            customerId: id,
            customerName: newName || inv.customerName,
            customerPhone: newPhone !== undefined ? newPhone : inv.customerPhone,
          };
        }
        return inv;
      });

      this.state.payments = (this.state.payments || []).map((p) => {
        const isLinked =
          p.partyId === id ||
          (p.type !== 'supplier_payment' &&
            oldNameLower &&
            oldNameLower !== 'walk-in customer' &&
            (p.partyName || '').trim().toLowerCase() === oldNameLower);
        if (isLinked) {
          return {
            ...p,
            partyId: id,
            partyName: newName || p.partyName,
          };
        }
        return p;
      });

      this.state.repairs = (this.state.repairs || []).map((r) => {
        const isLinked =
          r.customerId === id ||
          (oldNameLower && (r.customerName || '').trim().toLowerCase() === oldNameLower) ||
          (oldPhoneClean &&
            oldPhoneClean.length >= 6 &&
            (r.customerPhone || '').replace(/\s+/g, '') === oldPhoneClean);
        if (isLinked) {
          return {
            ...r,
            customerId: id,
            customerName: newName || r.customerName,
            customerPhone: newPhone || r.customerPhone,
          };
        }
        return r;
      });
      this.state.repairTickets = this.state.repairs;
    }

    this.persist();
    return updatedCust;
  }

  public deleteOrArchiveCustomer(id: string): {
    success: boolean;
    action: 'archived' | 'deleted' | 'denied' | 'not_found';
    message: string;
  } {
    const activeUser = this.getActiveUser();
    const isAdmin =
      !activeUser ||
      activeUser.role === 'admin' ||
      activeUser.role === 'manager' ||
      activeUser.role === 'super_admin' ||
      this.isSuperAdmin(activeUser);
    if (!isAdmin) {
      return {
        success: false,
        action: 'denied',
        message: 'Access Denied: Only authorized Admin users can delete or archive customers.',
      };
    }

    const cust = this.state.customers.find((c) => c.id === id);
    if (!cust) {
      return {
        success: false,
        action: 'not_found',
        message: 'Customer record not found.',
      };
    }

    if (!this.isItemAccessible(cust.shopId)) {
      return {
        success: false,
        action: 'denied',
        message: 'Access Denied: You cannot delete or archive customers from another shop.',
      };
    }

    const nameLower = (cust.name || '').trim().toLowerCase();
    const isWalkInName = nameLower === 'walk-in customer';
    const hasDue = (cust.balanceDue || 0) > 0.0001 || (cust.dueBalance || 0) > 0.0001;
    const hasSales = this.state.sales.some(
      (s) => s.customerId === id || (!isWalkInName && nameLower && (s.customerName || '').trim().toLowerCase() === nameLower)
    );
    const hasInvoices = (this.state.invoices || []).some(
      (inv) => inv.customerId === id || (!isWalkInName && nameLower && (inv.customerName || '').trim().toLowerCase() === nameLower)
    );
    const hasPayments = (this.state.payments || []).some(
      (p) => p.partyId === id || (!isWalkInName && nameLower && (p.partyName || '').trim().toLowerCase() === nameLower)
    );
    const hasRepairs = (this.state.repairs || []).some(
      (r) => r.customerId === id || (!isWalkInName && nameLower && (r.customerName || '').trim().toLowerCase() === nameLower)
    );
    const hasFinancialHistory =
      hasDue || hasSales || hasInvoices || hasPayments || hasRepairs || (cust.totalPurchases || 0) > 0;

    if (hasFinancialHistory) {
      const today = new Date().toISOString().split('T')[0];
      this.state.customers = this.state.customers.map((c) =>
        c.id === id ? { ...c, status: 'archived', archivedAt: today } : c
      );
      this.persist();
      return {
        success: true,
        action: 'archived',
        message: `Customer "${cust.name}" has linked financial history/due and was safely archived (inactive) while preserving all invoices, payments, and due records.`,
      };
    }

    const custShopId = cust.shopId || this.getActiveShopId() || 'branch_1';
    const cleanPhone = cust.phone ? cust.phone.replace(/\D/g, '') : undefined;
    this.recordDeletion({
      id: cust.id,
      collection: 'customers',
      shopId: custShopId,
      secondaryKey: cleanPhone ? `${custShopId}_${cleanPhone}` : undefined,
    });

    this.state.customers = this.state.customers.filter((c) => c.id !== id);
    this.persist();
    return {
      success: true,
      action: 'deleted',
      message: `Customer "${cust.name}" had no linked financial records and was permanently deleted.`,
    };
  }

  public restoreCustomer(id: string): void {
    const cust = this.state.customers.find((c) => c.id === id);
    if (!cust || !this.isItemAccessible(cust.shopId)) return;
    this.removeDeletion(id, 'customers');
    if (cust.phone) {
      this.removeDeletion(cust.phone.replace(/\D/g, ''), 'customers');
    }
    this.state.customers = this.state.customers.map((c) =>
      c.id === id ? { ...c, status: 'active', archivedAt: undefined } : c
    );
    this.persist();
  }

  public deleteCustomer(id: string) {
    return this.deleteOrArchiveCustomer(id);
  }

  // ==========================================
  // TABLE 10: SUPPLIERS
  // ==========================================

  public getSuppliers(): Supplier[] {
    return this.getState().suppliers;
  }

  public addSupplier(sup: Omit<Supplier, 'id' | 'totalPurchases' | 'dueBalance' | 'createdAt'>): Supplier {
    const targetShopId = this.isSuperAdmin()
      ? (sup.shopId || this.resolveNewItemShopId())
      : this.getActiveShopId();
    const isMain = targetShopId === 'branch_1';
    const matchesShop = (s: Supplier) => s.shopId === targetShopId || (!s.shopId && isMain);

    const cleanCompany = (sup.companyName || sup.name || '').trim();
    const cleanPhone = (sup.phone || '').replace(/\D/g, '');
    const existing = this.state.suppliers.filter(matchesShop).find((s) => {
      const sName = (s.companyName || s.name || '').trim().toLowerCase();
      const sPhone = (s.phone || '').replace(/\D/g, '');
      if (cleanCompany && sName === cleanCompany.toLowerCase()) return true;
      if (cleanPhone && cleanPhone.length >= 6 && sPhone.length >= 6 && sPhone.slice(-8) === cleanPhone.slice(-8)) {
        return true;
      }
      return false;
    });
    if (existing) {
      return existing;
    }

    const newSup: Supplier = {
      ...sup,
      id: generateStableUniqueId('sup', cleanCompany ? `co_${cleanCompany.toLowerCase().replace(/[^a-z0-9]/g, '_')}` : undefined),
      shopId: targetShopId,
      name: cleanCompany,
      companyName: cleanCompany,
      totalPurchases: 0,
      totalPurchased: 0,
      dueBalance: 0,
      balanceDue: 0,
      status: 'active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.state.suppliers = [newSup, ...this.state.suppliers];
    this.persist();
    return newSup;
  }

  public updateSupplier(id: string, updates: Partial<Supplier>): Supplier | undefined {
    const existing = this.state.suppliers.find((s) => s.id === id);
    if (!existing || !this.isItemAccessible(existing.shopId)) return undefined;
    if (!this.isSuperAdmin()) delete updates.shopId;

    const oldCompanyLower = (existing.companyName || existing.name || '').trim().toLowerCase();
    const nextCompanyName =
      updates.companyName !== undefined
        ? updates.companyName.trim()
        : updates.name !== undefined
        ? updates.name.trim()
        : existing.companyName;

    const updatedSup: Supplier = {
      ...existing,
      ...updates,
      id: existing.id,
      companyName: nextCompanyName,
      name: nextCompanyName,
      updatedAt: new Date().toISOString(),
    };

    this.state.suppliers = this.state.suppliers.map((s) => (s.id === id ? updatedSup : s));

    // Keep all historical Purchases, Supplier Payments, Products, and IMEI records linked to the same supplier
    if (nextCompanyName && nextCompanyName.toLowerCase() !== oldCompanyLower) {
      this.state.purchases = (this.state.purchases || []).map((p) => {
        const isLinked =
          p.supplierId === id ||
          (oldCompanyLower && (p.supplierName || p.supplier || '').trim().toLowerCase() === oldCompanyLower);
        if (isLinked) {
          return {
            ...p,
            supplierId: id,
            supplierName: nextCompanyName,
            supplier: nextCompanyName,
          };
        }
        return p;
      });

      this.state.payments = (this.state.payments || []).map((pay) => {
        const isLinked =
          pay.partyId === id ||
          (pay.type === 'supplier_payment' &&
            oldCompanyLower &&
            (pay.partyName || '').trim().toLowerCase() === oldCompanyLower);
        if (isLinked) {
          return {
            ...pay,
            partyId: id,
            partyName: nextCompanyName,
          };
        }
        return pay;
      });

      this.state.products = (this.state.products || []).map((prod) => {
        const isLinked =
          prod.supplierId === id ||
          (oldCompanyLower &&
            (prod.supplierName || prod.supplier || '').trim().toLowerCase() === oldCompanyLower);
        if (isLinked) {
          return {
            ...prod,
            supplierId: id,
            supplierName: nextCompanyName,
            supplier: nextCompanyName,
          };
        }
        return prod;
      });

      this.state.product_imei = (this.state.product_imei || []).map((im) => {
        const isLinked =
          im.supplierId === id ||
          (oldCompanyLower && (im.supplierName || '').trim().toLowerCase() === oldCompanyLower);
        if (isLinked) {
          return {
            ...im,
            supplierId: id,
            supplierName: nextCompanyName,
          };
        }
        return im;
      });
      this.state.imeiPhones = this.state.product_imei;
    }

    this.persist();
    return updatedSup;
  }

  public deleteOrArchiveSupplier(id: string): {
    success: boolean;
    action: 'archived' | 'deleted' | 'denied' | 'not_found';
    message: string;
  } {
    const activeUser = this.getActiveUser();
    const isAdmin =
      !activeUser ||
      activeUser.role === 'admin' ||
      activeUser.role === 'manager' ||
      activeUser.role === 'super_admin' ||
      this.isSuperAdmin(activeUser);
    if (!isAdmin) {
      return {
        success: false,
        action: 'denied',
        message: 'Access Denied: Only authorized Admin users can delete or archive suppliers.',
      };
    }

    const sup = this.state.suppliers.find((s) => s.id === id);
    if (!sup) {
      return {
        success: false,
        action: 'not_found',
        message: 'Supplier record not found.',
      };
    }

    if (!this.isItemAccessible(sup.shopId)) {
      return {
        success: false,
        action: 'denied',
        message: 'Access Denied: You cannot delete or archive suppliers from another shop.',
      };
    }

    const companyLower = (sup.companyName || sup.name || '').trim().toLowerCase();
    const hasDue = (sup.balanceDue || 0) > 0.0001 || (sup.dueBalance || 0) > 0.0001;
    const hasPurchases = (this.state.purchases || []).some(
      (p) => p.supplierId === id || (companyLower && (p.supplierName || p.supplier || '').trim().toLowerCase() === companyLower)
    );
    const hasPayments = (this.state.payments || []).some(
      (p) => p.partyId === id || (companyLower && (p.partyName || '').trim().toLowerCase() === companyLower)
    );
    const hasProducts = (this.state.products || []).some(
      (p) => p.supplierId === id || (companyLower && (p.supplierName || p.supplier || '').trim().toLowerCase() === companyLower)
    );
    const hasImeis = (this.state.product_imei || []).some(
      (im) => im.supplierId === id || (companyLower && (im.supplierName || '').trim().toLowerCase() === companyLower)
    );
    const hasFinancialHistory =
      hasDue ||
      hasPurchases ||
      hasPayments ||
      hasProducts ||
      hasImeis ||
      (sup.totalPurchased || 0) > 0 ||
      (sup.totalPurchases || 0) > 0;

    if (hasFinancialHistory) {
      const today = new Date().toISOString().split('T')[0];
      this.state.suppliers = this.state.suppliers.map((s) =>
        s.id === id ? { ...s, status: 'archived', archivedAt: today } : s
      );
      this.persist();
      return {
        success: true,
        action: 'archived',
        message: `Supplier "${sup.companyName}" has linked purchase/financial history and was safely archived (inactive) while preserving all historical purchases, payments, and due records.`,
      };
    }

    const supShopId = sup.shopId || this.getActiveShopId() || 'branch_1';
    const cleanPhone = sup.phone ? sup.phone.replace(/\D/g, '') : undefined;
    const cleanCompany = (sup.companyName || sup.name || '').trim().toLowerCase();
    this.recordDeletion({
      id: sup.id,
      collection: 'suppliers',
      shopId: supShopId,
      secondaryKey: cleanPhone ? `${supShopId}_${cleanPhone}` : (cleanCompany ? `${supShopId}_${cleanCompany}` : undefined),
    });

    this.state.suppliers = this.state.suppliers.filter((s) => s.id !== id);
    this.persist();
    return {
      success: true,
      action: 'deleted',
      message: `Supplier "${sup.companyName}" had no linked financial records and was permanently deleted.`,
    };
  }

  public restoreSupplier(id: string): void {
    const sup = this.state.suppliers.find((s) => s.id === id);
    if (!sup || !this.isItemAccessible(sup.shopId)) return;
    this.removeDeletion(id, 'suppliers');
    if (sup.phone) {
      this.removeDeletion(sup.phone.replace(/\D/g, ''), 'suppliers');
    }
    this.state.suppliers = this.state.suppliers.map((s) =>
      s.id === id ? { ...s, status: 'active', archivedAt: undefined } : s
    );
    this.persist();
  }

  public deleteSupplier(id: string) {
    return this.deleteOrArchiveSupplier(id);
  }

  // ==========================================
  // TABLE 11 & 12: REPAIRS & REPAIR PARTS
  // ==========================================

  private reconcileRepairsData(): void {
    if (!Array.isArray(this.state.repairs)) {
      this.state.repairs = [];
    }

    // Deduplicate repair tickets by id and ticketNumber
    const seenIds = new Set<string>();
    const seenTicketNos = new Set<string>();
    const uniqueRepairs: RepairTicket[] = [];

    this.state.repairs.forEach((t) => {
      if (!t || !t.id) return;
      const tNo = (t.ticketNumber || '').trim();
      if (seenIds.has(t.id) || (tNo && seenTicketNos.has(tNo))) return;
      seenIds.add(t.id);
      if (tNo) seenTicketNos.add(tNo);

      const fin = getRepairFinancials(t);
      const syncedImei = t.deviceImei || t.imeiOrSerial || undefined;

      // Link customer if not linked
      let customerId = t.customerId;
      if (!customerId && (t.customerPhone || t.customerName)) {
        const cleanPhone = (t.customerPhone || '').replace(/\s+/g, '');
        const matchedCust = (this.state.customers || []).find(
          (c) =>
            (cleanPhone && (c.phone || '').replace(/\s+/g, '') === cleanPhone) ||
            (t.customerName && c.name.toLowerCase() === t.customerName.trim().toLowerCase())
        );
        if (matchedCust) customerId = matchedCust.id;
      }

      uniqueRepairs.push({
        ...t,
        barcode: t.barcode && t.barcode.trim() ? t.barcode.trim() : t.ticketNumber,
        customerId,
        deviceImei: syncedImei,
        imeiOrSerial: syncedImei,
        partsCost: fin.partsCost,
        laborCost: fin.laborCost,
        finalCost: fin.repairTotal,
        advancePaid: fin.advancePaid,
        paidAmount: fin.paidAmount,
        balanceDue: fin.balanceDue,
        paymentStatus: fin.paymentStatus,
        revenueRecorded: fin.isReceived,
        completedDate:
          fin.isReceived || t.status === 'ready' || t.status === 'delivered'
            ? t.completedDate || t.deliveredDate || t.receivedDate
            : t.completedDate,
        deliveredDate: fin.isReceived
          ? t.deliveredDate || t.completedDate || t.receivedDate
          : t.deliveredDate,
      });
    });

    this.state.repairs = uniqueRepairs;
    this.state.repairTickets = this.state.repairs;

    // Deduplicate repair payment records in this.state.payments so the same repair settlement is never counted twice
    if (Array.isArray(this.state.payments)) {
      const seenSettlementTickets = new Set<string>();
      const seenAdvanceTickets = new Set<string>();
      const dedupedPayments: PaymentTransaction[] = [];

      for (const p of this.state.payments) {
        const ref = (p.referenceInvoice || '').trim();
        if (ref.startsWith('REP-')) {
          const isAdvance =
            p.id?.startsWith('pay_rep_adv_') ||
            Boolean(p.notes && p.notes.toLowerCase().includes('advance'));
          if (isAdvance) {
            if (seenAdvanceTickets.has(ref)) continue;
            seenAdvanceTickets.add(ref);
          } else {
            if (seenSettlementTickets.has(ref)) continue;
            seenSettlementTickets.add(ref);
          }
        }
        dedupedPayments.push(p);
      }
      this.state.payments = dedupedPayments;
    }

    // Ensure every handed-over / completed repair ticket has ONE linked Repair Invoice in this.state.invoices
    this.state.repairs = this.state.repairs.map((t) => {
      if (t.status !== 'cancelled' && (t.status === 'delivered' || t.revenueRecorded)) {
        const inv = this.ensureRepairInvoiceRecord(t);
        return {
          ...t,
          invoiceId: inv.id,
          invoiceNumber: inv.invoiceNumber,
        };
      }
      return t;
    });
    this.state.repairTickets = this.state.repairs;
  }

  public ensureRepairInvoiceRecord(ticket: RepairTicket): InvoiceRecord {
    if (!Array.isArray(this.state.invoices)) {
      this.state.invoices = [];
    }

    const fin = getRepairFinancials(ticket);
    const completionDate = (
      getRepairCompletionDate(ticket) ||
      new Date().toISOString().replace('T', ' ').slice(0, 16)
    ).slice(0, 16);
    const warrantyStr = ticket.warrantyGranted || ticket.warrantyPeriod || '15 Days Repair Warranty';
    const deviceImei = ticket.deviceImei || ticket.imeiOrSerial;

    // Find existing linked Repair Invoice (never create a duplicate)
    const existingIndex = this.state.invoices.findIndex(
      (inv) =>
        inv.repairTicketId === ticket.id ||
        inv.referenceId === ticket.id ||
        inv.repairTicketNumber === ticket.ticketNumber ||
        (ticket.invoiceId && inv.id === ticket.invoiceId) ||
        (ticket.invoiceNumber && inv.invoiceNumber === ticket.invoiceNumber) ||
        inv.invoiceNumber === `QLP-RINV-${(ticket.ticketNumber || ticket.id).replace(/^REP-/i, '')}`
    );

    if (existingIndex !== -1) {
      const existing = this.state.invoices[existingIndex];
      const updatedInv: InvoiceRecord = {
        ...existing,
        invoiceType: 'repair',
        referenceId: ticket.id,
        repairTicketId: ticket.id,
        repairTicketNumber: ticket.ticketNumber,
        customerId: ticket.customerId || existing.customerId || 'cust_walkin',
        customerName: ticket.customerName || existing.customerName || 'Walk-in Customer',
        customerPhone: ticket.customerPhone || existing.customerPhone,
        deviceBrand: ticket.deviceBrand,
        deviceModel: ticket.deviceModel,
        deviceColor: ticket.deviceColor,
        deviceImei,
        issueDescription: ticket.issueDescription,
        partsCost: fin.partsCost,
        laborCost: fin.laborCost,
        advancePaid: fin.advancePaid,
        technicianName: ticket.technicianName,
        warrantyGranted: warrantyStr,
        issueDate: completionDate,
        date: completionDate,
        subtotal: fin.repairTotal,
        discount: 0,
        taxRate: 0,
        taxAmount: 0,
        grandTotal: fin.repairTotal,
        paidAmount: fin.paidAmount,
        dueAmount: fin.balanceDue,
        paymentMethod: ticket.paymentMethod || existing.paymentMethod || 'cash',
        cashierName: ticket.technicianName || existing.cashierName || this.getActiveUser().name,
        paymentStatus: fin.balanceDue <= 0.0001 ? 'paid' : fin.paidAmount > 0 ? 'partial' : 'unpaid',
        status: fin.balanceDue <= 0.0001 ? 'paid' : fin.paidAmount > 0 ? 'partial' : 'unpaid',
        notes: ticket.technicianNotes || ticket.notes || existing.notes,
      };
      this.state.invoices[existingIndex] = updatedInv;

      // Remove any accidental duplicates for the same repair ticket
      const primaryId = updatedInv.id;
      this.state.invoices = this.state.invoices.filter(
        (inv) =>
          inv.id === primaryId ||
          !(
            inv.repairTicketId === ticket.id ||
            inv.referenceId === ticket.id ||
            inv.repairTicketNumber === ticket.ticketNumber
          )
      );
      return updatedInv;
    }

    const invoiceNumber = getRepairInvoiceNumber(ticket);
    const newInv: InvoiceRecord = {
      id: `inv_rep_${ticket.id}`,
      invoiceNumber,
      invoiceType: 'repair',
      referenceId: ticket.id,
      repairTicketId: ticket.id,
      repairTicketNumber: ticket.ticketNumber,
      customerId: ticket.customerId || 'cust_walkin',
      customerName: ticket.customerName || 'Walk-in Customer',
      customerPhone: ticket.customerPhone,
      deviceBrand: ticket.deviceBrand,
      deviceModel: ticket.deviceModel,
      deviceColor: ticket.deviceColor,
      deviceImei,
      issueDescription: ticket.issueDescription,
      partsCost: fin.partsCost,
      laborCost: fin.laborCost,
      advancePaid: fin.advancePaid,
      technicianName: ticket.technicianName,
      warrantyGranted: warrantyStr,
      issueDate: completionDate,
      date: completionDate,
      subtotal: fin.repairTotal,
      discount: 0,
      taxRate: 0,
      taxAmount: 0,
      grandTotal: fin.repairTotal,
      paidAmount: fin.paidAmount,
      dueAmount: fin.balanceDue,
      paymentMethod: ticket.paymentMethod || 'cash',
      cashierName: ticket.technicianName || this.getActiveUser().name,
      paymentStatus: fin.balanceDue <= 0.0001 ? 'paid' : fin.paidAmount > 0 ? 'partial' : 'unpaid',
      status: fin.balanceDue <= 0.0001 ? 'paid' : fin.paidAmount > 0 ? 'partial' : 'unpaid',
      currency: 'BHD',
      notes: ticket.technicianNotes || ticket.notes,
      createdAt: completionDate,
    };

    this.state.invoices = [newInv, ...this.state.invoices];
    return newInv;
  }

  public getRepairInvoiceSale(ticketIdOrNumber: string): Sale | null {
    const ticket = this.state.repairs.find(
      (t) =>
        t.id === ticketIdOrNumber ||
        t.ticketNumber === ticketIdOrNumber ||
        t.invoiceId === ticketIdOrNumber ||
        t.invoiceNumber === ticketIdOrNumber
    );
    if (!ticket) return null;
    const inv = (this.state.invoices || []).find(
      (i) =>
        i.repairTicketId === ticket.id ||
        i.referenceId === ticket.id ||
        i.repairTicketNumber === ticket.ticketNumber ||
        (ticket.invoiceNumber && i.invoiceNumber === ticket.invoiceNumber)
    );
    return buildRepairInvoiceSale(ticket, inv);
  }

  public getRepairs(): RepairTicket[] {
    return this.getState().repairs;
  }

  public getRepairParts(repairId?: string): RepairPartRecord[] {
    if (repairId) {
      return this.getState().repair_parts.filter((p) => p.repairId === repairId);
    }
    return this.getState().repair_parts;
  }

  public addRepairTicket(ticket: Omit<RepairTicket, 'id' | 'ticketNumber' | 'receivedDate'>): RepairTicket {
    const year = new Date().getFullYear();
    const existingNums = this.state.repairs.map((r) => {
      const m = (r.ticketNumber || '').match(/REP-\d{4}-(\d+)/);
      return m ? parseInt(m[1], 10) : 0;
    });
    const nextSeq = Math.max(1041, ...existingNums) + 1;
    let ticketNumber = `REP-${year}-${nextSeq}`;
    let offset = 0;
    while (this.state.repairs.some((r) => r.ticketNumber === ticketNumber)) {
      offset++;
      ticketNumber = `REP-${year}-${nextSeq + offset}`;
    }

    const now = new Date();
    const localDateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    // Final Cost = Total Spare Parts Cost + Labor Charge
    // Balance Due = Final Cost - Advance Payment
    const partsCost = Number((ticket.partsCost !== undefined ? ticket.partsCost : 0).toFixed(3));
    const laborCost = Number(
      (ticket.laborCost !== undefined
        ? ticket.laborCost
        : ticket.estimatedCost !== undefined
        ? ticket.estimatedCost
        : 0
      ).toFixed(3)
    );
    const finalCost = Number((partsCost + laborCost).toFixed(3));
    const advancePaid = Number((ticket.advancePaid !== undefined ? ticket.advancePaid : 0).toFixed(3));
    const balanceDue = Math.max(0, Number((finalCost - advancePaid).toFixed(3)));

    // Link existing customer by ID, phone, or name if available
    let linkedCustomerId = ticket.customerId;
    if (!linkedCustomerId && (ticket.customerPhone || ticket.customerName)) {
      const cleanPhone = (ticket.customerPhone || '').replace(/\s+/g, '');
      const matchedCust = (this.state.customers || []).find(
        (c) =>
          (cleanPhone && (c.phone || '').replace(/\s+/g, '') === cleanPhone) ||
          (ticket.customerName && c.name.toLowerCase() === ticket.customerName.trim().toLowerCase())
      );
      if (matchedCust) {
        linkedCustomerId = matchedCust.id;
      }
    }

    const syncedImei = ticket.deviceImei || ticket.imeiOrSerial || undefined;
    const ticketId = generateStableUniqueId('rep', ticketNumber);
    const resolvedBarcode =
      ticket.barcode && ticket.barcode.trim() && this.isBarcodeUnique(ticket.barcode.trim(), ticketId)
        ? ticket.barcode.trim()
        : ticketNumber;

    const resolvedShopId = this.isSuperAdmin()
      ? (ticket.shopId || this.resolveNewItemShopId())
      : this.getActiveShopId();

    const newTicket: RepairTicket = {
      ...ticket,
      id: ticketId,
      shopId: resolvedShopId,
      ticketNumber,
      barcode: resolvedBarcode,
      customerId: linkedCustomerId,
      deviceImei: syncedImei,
      imeiOrSerial: syncedImei,
      partsCost,
      laborCost,
      finalCost,
      advancePaid,
      paidAmount: advancePaid,
      balanceDue,
      paymentStatus: advancePaid > 0 ? 'partial' : 'pending',
      revenueRecorded: false,
      receivedDate: localDateStr,
    };

    if (linkedCustomerId) {
      const cust = this.state.customers.find((c) => c.id === linkedCustomerId);
      if (cust) {
        this.updateCustomer(cust.id, {
          lastVisit: localDateStr.split(' ')[0],
        });
      }
    }

    if (advancePaid > 0) {
      const advPaymentId = generateStableUniqueId('pay', `adv_${ticketNumber}`);
      const alreadyHasAdvance = (this.state.payments || []).some(
        (p) =>
          p.id === advPaymentId ||
          (p.referenceInvoice === ticketNumber && p.notes?.toLowerCase().includes('advance'))
      );
      if (!alreadyHasAdvance) {
        const newPayment: PaymentTransaction = {
          id: advPaymentId,
          shopId: resolvedShopId,
          voucherNo: `CR-ADV-${ticketNumber.replace(/^REP-/, '')}`,
          type: 'repair_payment',
          partyId: linkedCustomerId || 'cust_walkin',
          partyName: ticket.customerName,
          amount: advancePaid,
          paymentMethod: ticket.paymentMethod || 'cash',
          referenceInvoice: ticketNumber,
          date: localDateStr,
          previousBalance: finalCost,
          newBalance: balanceDue,
          processedBy: ticket.technicianName || this.getActiveUser().name,
          notes: `Advance deposit for repair ${ticketNumber}: ${ticket.deviceBrand} ${ticket.deviceModel}`,
        };
        this.state.payments = [newPayment, ...(this.state.payments || [])];
      }
    }

    this.state.repairs = [newTicket, ...this.state.repairs];
    this.state.repairTickets = this.state.repairs;
    this.persist();
    return newTicket;
  }

  public updateRepairTicket(id: string, updates: Partial<RepairTicket>) {
    const existingTicket = this.state.repairs.find((t) => t.id === id);
    if (!existingTicket || !this.isItemAccessible(existingTicket.shopId)) return;
    if (!this.isSuperAdmin()) delete updates.shopId;

    const now = new Date();
    const nowStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    // 1. Calculate Spare Parts Cost (from spareParts if provided, or partsCost, or existing)
    let partsCost: number;
    if (updates.spareParts !== undefined) {
      partsCost = updates.spareParts.reduce(
        (sum, p) => sum + (Number(p.costPrice) || 0) * (Number(p.quantity) || 1),
        0
      );
    } else if (updates.partsCost !== undefined) {
      partsCost = Number(updates.partsCost) || 0;
    } else if (Array.isArray(existingTicket.spareParts) && existingTicket.spareParts.length > 0) {
      partsCost = existingTicket.spareParts.reduce(
        (sum, p) => sum + (Number(p.costPrice) || 0) * (Number(p.quantity) || 1),
        0
      );
    } else {
      partsCost = Number(existingTicket.partsCost) || 0;
    }
    partsCost = Number(Math.max(0, partsCost).toFixed(3));

    // 2. Determine Labor Charge
    const rawLaborCost =
      updates.laborCost !== undefined
        ? Number(updates.laborCost)
        : existingTicket.laborCost !== undefined
        ? Number(existingTicket.laborCost)
        : Number(updates.estimatedCost ?? existingTicket.estimatedCost ?? 0);
    const laborCost = Number(Math.max(0, isNaN(rawLaborCost) ? 0 : rawLaborCost).toFixed(3));

    // 3. Final Cost = Total Spare Parts Cost + Labor Charge (Requirement 4: Repair Total = Spare Parts + Labor)
    const computedFinal = Number((partsCost + laborCost).toFixed(3));
    const finalCost =
      computedFinal > 0
        ? computedFinal
        : Number(Math.max(0, Number(updates.finalCost ?? existingTicket.finalCost ?? 0)).toFixed(3));

    // 4. Advance Payment (Requirement 8: If customer already paid an advance, keep advance unchanged)
    const advancePaid = Number(
      Math.max(
        0,
        existingTicket.advancePaid && existingTicket.advancePaid > 0
          ? existingTicket.advancePaid
          : updates.advancePaid !== undefined
          ? Number(updates.advancePaid) || 0
          : existingTicket.advancePaid ?? 0
      ).toFixed(3)
    );

    // If advance was added/updated on an active ticket that had no advance payment record yet
    if (advancePaid > 0 && (existingTicket.advancePaid || 0) === 0) {
      const advPaymentId = `pay_rep_adv_${existingTicket.id}`;
      const alreadyHasAdvance = (this.state.payments || []).some(
        (p) =>
          p.id === advPaymentId ||
          (p.referenceInvoice === existingTicket.ticketNumber && p.notes?.toLowerCase().includes('advance'))
      );
      if (!alreadyHasAdvance) {
        const newAdvPayment: PaymentTransaction = {
          id: advPaymentId,
          shopId: existingTicket.shopId,
          voucherNo: `CR-${Date.now().toString().slice(-5)}`,
          type: 'repair_payment',
          partyId: existingTicket.customerId || 'cust_walkin',
          partyName: updates.customerName || existingTicket.customerName,
          amount: advancePaid,
          paymentMethod: updates.paymentMethod || existingTicket.paymentMethod || 'cash',
          referenceInvoice: existingTicket.ticketNumber,
          date: nowStr,
          previousBalance: finalCost,
          newBalance: Math.max(0, Number((finalCost - advancePaid).toFixed(3))),
          processedBy: this.getActiveUser().name,
          notes: `Advance deposit for repair ${existingTicket.ticketNumber}`,
        };
        this.state.payments = [newAdvPayment, ...(this.state.payments || [])];
      }
    }

    // 5. Determine if this update is completing handover / selecting "Received"
    const wasAlreadyCompletedOrHandedOver =
      existingTicket.status === 'ready' ||
      existingTicket.status === 'delivered' ||
      Boolean(existingTicket.completedDate) ||
      Boolean(existingTicket.deliveredDate) ||
      Boolean(existingTicket.revenueRecorded) ||
      existingTicket.paymentStatus === 'received';

    const selectedReceivedAfterCompletion =
      updates.status === 'received' && wasAlreadyCompletedOrHandedOver;

    const isHandoverAndReceived =
      updates.status !== 'cancelled' &&
      (updates.paymentStatus === 'received' ||
        updates.revenueRecorded === true ||
        selectedReceivedAfterCompletion ||
        (updates.status === 'delivered' && updates.paymentStatus !== 'pending') ||
        (existingTicket.revenueRecorded === true && updates.paymentStatus !== 'pending'));

    // Determine effective repair status
    let nextStatus: RepairStatus = updates.status !== undefined ? updates.status : existingTicket.status;
    if (selectedReceivedAfterCompletion || updates.paymentStatus === 'received') {
      // When handed over to customer and "Received" is selected, status is delivered (handed over)
      if (nextStatus === 'received' || nextStatus === 'ready') {
        nextStatus = 'delivered';
      }
    }

    let completedDate = updates.completedDate ?? existingTicket.completedDate;
    if (nextStatus === 'ready' || nextStatus === 'delivered' || isHandoverAndReceived) {
      if (!completedDate) {
        completedDate = nowStr;
      }
    }

    let deliveredDate = updates.deliveredDate ?? existingTicket.deliveredDate;
    if (nextStatus === 'delivered' || isHandoverAndReceived) {
      if (!deliveredDate) {
        deliveredDate = nowStr;
      }
    }

    // Link customer if needed
    let linkedCustomerId = updates.customerId ?? existingTicket.customerId;
    const effectiveCustName = updates.customerName ?? existingTicket.customerName;
    const effectiveCustPhone = updates.customerPhone ?? existingTicket.customerPhone;
    if (!linkedCustomerId && (effectiveCustPhone || effectiveCustName)) {
      const cleanPhone = (effectiveCustPhone || '').replace(/\s+/g, '');
      const matchedCust = (this.state.customers || []).find(
        (c) =>
          (cleanPhone && (c.phone || '').replace(/\s+/g, '') === cleanPhone) ||
          (effectiveCustName && c.name.toLowerCase() === effectiveCustName.trim().toLowerCase())
      );
      if (matchedCust) {
        linkedCustomerId = matchedCust.id;
      }
    }

    const syncedImei =
      updates.deviceImei !== undefined
        ? updates.deviceImei
        : updates.imeiOrSerial !== undefined
        ? updates.imeiOrSerial
        : existingTicket.deviceImei || existingTicket.imeiOrSerial;

    const paymentMethod: PaymentMethod =
      updates.paymentMethod || existingTicket.paymentMethod || 'cash';

    // 6. Idempotent Payment & Customer Ledger Recording when "Received" is selected
    let paidAmount = advancePaid;
    let balanceDue = Math.max(0, Number((finalCost - advancePaid).toFixed(3)));
    let paymentStatus: 'pending' | 'partial' | 'received' =
      advancePaid > 0 ? (balanceDue <= 0 && finalCost > 0 ? 'received' : 'partial') : 'pending';
    let revenueRecorded = Boolean(existingTicket.revenueRecorded);

    if (isHandoverAndReceived) {
      const remainingBalance = Math.max(0, Number((finalCost - advancePaid).toFixed(3)));
      const settlePaymentId = `pay_rep_settle_${existingTicket.id}`;

      // Check existing settlement payments for this repair ticket to prevent duplicate payment records
      const existingSettlementPayments = (this.state.payments || []).filter(
        (p) =>
          p.id === settlePaymentId ||
          (p.referenceInvoice === existingTicket.ticketNumber &&
            !p.id?.startsWith('pay_rep_adv_') &&
            !p.notes?.toLowerCase().includes('advance'))
      );

      const alreadySettledAmount = existingSettlementPayments.reduce(
        (sum, p) => sum + (Number(p.amount) || 0),
        0
      );
      const amountToRecordNow = Math.max(
        0,
        Number((remainingBalance - alreadySettledAmount).toFixed(3))
      );

      // Only record remaining payment when actually received and never count the same payment twice (Req 6 & 8)
      if (amountToRecordNow > 0 && existingSettlementPayments.length === 0) {
        const settlementTx: PaymentTransaction = {
          id: settlePaymentId,
          shopId: existingTicket.shopId,
          voucherNo: `CR-REP-${existingTicket.ticketNumber.split('-').pop() || Date.now().toString().slice(-4)}`,
          type: 'repair_payment',
          partyId: linkedCustomerId || 'cust_walkin',
          partyName: effectiveCustName,
          amount: amountToRecordNow,
          paymentMethod,
          referenceInvoice: existingTicket.ticketNumber,
          date: deliveredDate || nowStr,
          previousBalance: remainingBalance,
          newBalance: 0,
          processedBy: this.getActiveUser().name,
          notes: `Repair handover payment received for ${existingTicket.ticketNumber} (${existingTicket.deviceBrand} ${existingTicket.deviceModel})`,
        };
        this.state.payments = [settlementTx, ...(this.state.payments || [])];
      } else if (existingSettlementPayments.length > 0 && remainingBalance > 0) {
        // Keep existing settlement record synchronized with remainingBalance without creating a duplicate
        const primarySettleId = existingSettlementPayments[0].id;
        this.state.payments = (this.state.payments || []).map((p) =>
          p.id === primarySettleId
            ? {
                ...p,
                amount: remainingBalance,
                paymentMethod,
                partyId: linkedCustomerId || p.partyId,
                partyName: effectiveCustName || p.partyName,
              }
            : p
        );
      }

      // Update linked Customer totalPurchases & totalPaid ONCE when revenue is first recorded
      if (!existingTicket.revenueRecorded && linkedCustomerId) {
        const cust = this.state.customers.find((c) => c.id === linkedCustomerId);
        if (cust) {
          const currentPaid = this.getCustomerTotalPaid(cust);
          this.updateCustomer(cust.id, {
            totalPurchases: Number(((cust.totalPurchases || 0) + finalCost).toFixed(3)),
            totalPaid: Number((currentPaid + finalCost).toFixed(3)),
            lastVisit: (deliveredDate || nowStr).split(' ')[0],
          });
        }
      }

      paidAmount = finalCost;
      balanceDue = 0;
      paymentStatus = 'received';
      revenueRecorded = true;
    } else if (updates.paymentStatus === 'pending') {
      paidAmount = advancePaid;
      balanceDue = Math.max(0, Number((finalCost - advancePaid).toFixed(3)));
      paymentStatus = advancePaid > 0 ? 'partial' : 'pending';
    }

    this.state.repairs = this.state.repairs.map((t) => {
      if (t.id !== id) return t;
      const nextBarcode =
        updates.barcode !== undefined && updates.barcode.trim()
          ? updates.barcode.trim()
          : t.barcode || t.ticketNumber;
      return {
        ...t,
        ...updates,
        barcode: nextBarcode,
        customerId: linkedCustomerId,
        customerName: effectiveCustName,
        customerPhone: effectiveCustPhone,
        deviceImei: syncedImei,
        imeiOrSerial: syncedImei,
        status: nextStatus,
        partsCost,
        laborCost,
        finalCost,
        advancePaid,
        paidAmount,
        balanceDue,
        paymentStatus,
        paymentMethod,
        revenueRecorded,
        completedDate,
        deliveredDate,
        updatedAt: nowStr,
      };
    });

    if (isHandoverAndReceived || nextStatus === 'delivered') {
      const targetTicket = this.state.repairs.find((t) => t.id === id);
      if (targetTicket && targetTicket.status !== 'cancelled') {
        const linkedInv = this.ensureRepairInvoiceRecord(targetTicket);
        this.state.repairs = this.state.repairs.map((t) =>
          t.id === id
            ? {
                ...t,
                invoiceId: linkedInv.id,
                invoiceNumber: linkedInv.invoiceNumber,
              }
            : t
        );
      }
    }

    this.state.repairTickets = this.state.repairs;
    this.persist();
  }

  public completeRepairHandover(
    id: string,
    options?: {
      paymentMethod?: PaymentMethod;
      paymentStatus?: 'pending' | 'partial' | 'received';
      notes?: string;
    }
  ) {
    const ticket = this.state.repairs.find((t) => t.id === id);
    if (!ticket || !this.isItemAccessible(ticket.shopId)) return null;

    const now = new Date();
    const nowStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const paymentStatus = options?.paymentStatus || 'received';
    const paymentMethod = options?.paymentMethod || ticket.paymentMethod || 'cash';

    this.updateRepairTicket(id, {
      status: 'delivered',
      paymentStatus,
      paymentMethod,
      revenueRecorded: paymentStatus === 'received' ? true : ticket.revenueRecorded,
      completedDate: ticket.completedDate || nowStr,
      deliveredDate: ticket.deliveredDate || nowStr,
      technicianNotes: options?.notes !== undefined ? options.notes : ticket.technicianNotes,
    });

    return this.state.repairs.find((t) => t.id === id) || null;
  }

  public deliverRepairTicket(id: string, paymentMethod: string, _amountCollected?: number) {
    return this.completeRepairHandover(id, {
      paymentMethod: (paymentMethod as PaymentMethod) || 'cash',
      paymentStatus: 'received',
    });
  }

  public cancelRepairTicket(id: string, reason?: string): boolean {
    const ticket = this.state.repairs.find((t) => t.id === id);
    if (!ticket || !this.isItemAccessible(ticket.shopId)) return false;

    // Cancellation marks status as 'cancelled', updates notes, and keeps the record in history
    const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
    const cancelNote = reason ? `[Cancelled on ${nowStr}: ${reason}]` : `[Cancelled on ${nowStr}]`;

    this.updateRepairTicket(id, {
      status: 'cancelled',
      notes: ticket.notes ? `${cancelNote} ${ticket.notes}` : cancelNote,
      technicianNotes: ticket.technicianNotes ? `${cancelNote} ${ticket.technicianNotes}` : cancelNote,
    });
    return true;
  }

  public cancelRepairJob(id: string, reason?: string): boolean {
    return this.cancelRepairTicket(id, reason);
  }

  public deleteRepairTicket(id: string): boolean {
    const ticket = this.state.repairs.find((t) => t.id === id);
    if (!ticket || !this.isItemAccessible(ticket.shopId)) return false;

    // If ticket had spare parts allocated, restore them back to inventory
    if (ticket.spareParts && ticket.spareParts.length > 0) {
      ticket.spareParts.forEach((part) => {
        const prodId = part.productId || (part as any).partRecordId;
        const qty = part.quantity || 1;
        const costPrice = part.costPrice || 0;
        if (prodId) {
          const prod = this.state.products.find((p) => p.id === prodId);
          if (prod) {
            const previousStock = prod.stock;
            const newStock = prod.stock + qty;
            this.updateProduct(prod.id, { stock: newStock, quantity: newStock });

            this.recordStockMovement({
              productId: prod.id,
              productName: prod.name,
              sku: prod.sku || prod.code,
              movementType: 'repair_in',
              quantity: qty,
              previousStock,
              newStock,
              referenceType: 'repair_ticket',
              referenceId: ticket.id,
              referenceNumber: ticket.ticketNumber,
              unitCost: costPrice,
              totalValue: costPrice * qty,
              performedById: this.getActiveUser().id,
              performedByName: this.getActiveUser().name,
              notes: `Restored ${qty}x ${part.partName} upon permanent deletion of ticket ${ticket.ticketNumber}`,
            });
          }
        }
      });
    }

    const repShopId = ticket.shopId || this.getActiveShopId() || 'branch_1';
    const removedParts = (this.state.repair_parts || []).filter(
      (rp) => rp.repairId === id || rp.ticketNumber === ticket.ticketNumber
    );
    const removedPayments = (this.state.payments || []).filter(
      (p) =>
        p.referenceInvoice === ticket.ticketNumber ||
        p.id === `pay_rep_adv_${id}` ||
        p.id === `pay_rep_settle_${id}`
    );
    const removedInvoices = (this.state.invoices || []).filter(
      (inv) =>
        inv.repairTicketId === id ||
        inv.referenceId === id ||
        inv.repairTicketNumber === ticket.ticketNumber ||
        inv.id === `inv_rep_${id}` ||
        (ticket.invoiceNumber && inv.invoiceNumber === ticket.invoiceNumber)
    );

    const repMarkers: Array<{ id: string; collection: string; shopId: string; secondaryKey?: string }> = [
      {
        id: ticket.id,
        collection: 'repairs',
        shopId: repShopId,
        secondaryKey: `${repShopId}_${ticket.ticketNumber}`,
      },
    ];
    if (ticket.ticketNumber) {
      repMarkers.push({
        id: ticket.ticketNumber,
        collection: 'repairs',
        shopId: repShopId,
        secondaryKey: ticket.ticketNumber,
      });
    }
    for (const rp of removedParts) {
      repMarkers.push({
        id: rp.id,
        collection: 'repair_parts',
        shopId: rp.shopId || repShopId,
      });
    }
    for (const p of removedPayments) {
      repMarkers.push({
        id: p.id,
        collection: 'payments',
        shopId: p.shopId || repShopId,
        secondaryKey: p.voucherNo,
      });
    }
    for (const inv of removedInvoices) {
      repMarkers.push({
        id: inv.id,
        collection: 'invoices',
        shopId: inv.shopId || repShopId,
        secondaryKey: `${inv.shopId || repShopId}_${inv.invoiceNumber}`,
      });
    }
    this.recordDeletions(repMarkers);

    // Remove from repair_parts if any
    this.state.repair_parts = (this.state.repair_parts || []).filter(
      (rp) => rp.repairId !== id && rp.ticketNumber !== ticket.ticketNumber
    );

    // Remove linked payment records for this repair ticket
    this.state.payments = (this.state.payments || []).filter(
      (p) =>
        p.referenceInvoice !== ticket.ticketNumber &&
        p.id !== `pay_rep_adv_${id}` &&
        p.id !== `pay_rep_settle_${id}`
    );

    // Remove linked Repair Invoice record if any
    this.state.invoices = (this.state.invoices || []).filter(
      (inv) =>
        inv.repairTicketId !== id &&
        inv.referenceId !== id &&
        inv.repairTicketNumber !== ticket.ticketNumber &&
        inv.id !== `inv_rep_${id}` &&
        (!ticket.invoiceNumber || inv.invoiceNumber !== ticket.invoiceNumber)
    );

    // Remove from repairs and repairTickets
    this.state.repairs = this.state.repairs.filter((t) => t.id !== id);
    this.state.repairTickets = this.state.repairs;
    this.persist();
    return true;
  }

  public deleteRepairJob(id: string): boolean {
    return this.deleteRepairTicket(id);
  }

  public addRepairPart(part: Omit<RepairPartRecord, 'id' | 'dateAdded'>): RepairPartRecord {
    const linkedTicket = part.repairId ? this.state.repairs.find((t) => t.id === part.repairId) : undefined;
    if (linkedTicket && !this.isItemAccessible(linkedTicket.shopId)) {
      throw new Error('Forbidden: Access denied to repair ticket from another shop.');
    }
    const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
    const assignedShopId = this.isSuperAdmin()
      ? (part.shopId || linkedTicket?.shopId || this.resolveNewItemShopId())
      : (linkedTicket?.shopId || this.getActiveShopId());
    const newPart: RepairPartRecord = {
      ...part,
      id: generateStableUniqueId('rpr', `${part.repairId}_${part.productId || part.partProductId || 'part'}_${part.partName}`),
      shopId: assignedShopId,
      dateAdded: nowStr,
    };

    // Deduct stock of the spare part product
    if (part.productId) {
      const prod = this.state.products.find((p) => p.id === part.productId);
      if (prod) {
        const previousStock = prod.stock;
        const newStock = Math.max(0, prod.stock - part.quantity);
        this.updateProduct(prod.id, { stock: newStock, quantity: newStock });

        // Record stock movement (Table 17)
        this.recordStockMovement({
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku || prod.code,
          movementType: 'repair_out',
          quantity: -part.quantity,
          previousStock,
          newStock,
          referenceType: 'repair_ticket',
          referenceId: part.repairId,
          referenceNumber: part.ticketNumber,
          unitCost: part.costPrice,
          totalValue: part.costPrice * part.quantity,
          performedById: this.getActiveUser().id,
          performedByName: this.getActiveUser().name,
          notes: `Used in repair ticket ${part.ticketNumber}`,
        });
      }
    }

    this.state.repair_parts = [newPart, ...this.state.repair_parts];

    // Synchronize ticket's spareParts list and recalculate total spare parts cost
    const ticketIndex = this.state.repairs.findIndex((t) => t.id === part.repairId);
    if (ticketIndex !== -1) {
      const currentTicket = this.state.repairs[ticketIndex];
      const spareItem = {
        id: newPart.id,
        partName: newPart.partName,
        costPrice: newPart.costPrice,
        chargedPrice: newPart.chargedPrice,
        quantity: newPart.quantity,
        productId: newPart.productId,
        partRecordId: newPart.id,
        sku: newPart.sku,
        totalCost: newPart.costPrice * newPart.quantity,
      };
      const existingSpareParts = currentTicket.spareParts || [];
      const updatedSpareParts = [...existingSpareParts, spareItem];

      const totalSparePartsCost = updatedSpareParts.reduce(
        (sum, p) => sum + (p.costPrice || 0) * (p.quantity || 1),
        0
      );
      const laborCost = currentTicket.laborCost !== undefined ? currentTicket.laborCost : (currentTicket.estimatedCost || 0);
      const finalCost = totalSparePartsCost + laborCost;
      const advancePaid = currentTicket.advancePaid || 0;
      const balanceDue = Math.max(0, finalCost - advancePaid);

      this.state.repairs[ticketIndex] = {
        ...currentTicket,
        spareParts: updatedSpareParts,
        partsCost: totalSparePartsCost,
        finalCost,
        balanceDue,
      };
      this.state.repairTickets = this.state.repairs;
    }

    this.persist();
    return newPart;
  }

  public removeRepairPart(repairId: string, partId: string): boolean {
    const ticketIndex = this.state.repairs.findIndex((t) => t.id === repairId);
    const currentTicket = ticketIndex !== -1 ? this.state.repairs[ticketIndex] : null;
    if (currentTicket && !this.isItemAccessible(currentTicket.shopId)) return false;

    // Find the part either in repair_parts or in ticket's spareParts
    const partRecord = this.state.repair_parts.find(
      (p) => p.repairId === repairId && (p.id === partId || (p as any).partRecordId === partId)
    );
    if (partRecord && !this.isItemAccessible(partRecord.shopId)) return false;
    const spareItem = currentTicket?.spareParts?.find(
      (p) => p.id === partId || p.partRecordId === partId
    );

    const productId = partRecord?.productId || spareItem?.productId;
    const quantity = partRecord?.quantity || spareItem?.quantity || 1;
    const partName = partRecord?.partName || spareItem?.partName || 'Spare Part';
    const unitCost = partRecord?.costPrice ?? spareItem?.costPrice ?? 0;
    const ticketNumber = currentTicket?.ticketNumber || partRecord?.ticketNumber || 'Repair';

    // Restore inventory quantity and record stock movement
    if (productId) {
      const prod = this.state.products.find((p) => p.id === productId);
      if (prod) {
        const previousStock = prod.stock;
        const newStock = prod.stock + quantity;
        this.updateProduct(prod.id, { stock: newStock, quantity: newStock });

        this.recordStockMovement({
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku || prod.code,
          movementType: 'repair_in',
          quantity: quantity,
          previousStock,
          newStock,
          referenceType: 'repair_ticket',
          referenceId: repairId,
          referenceNumber: ticketNumber,
          unitCost: unitCost,
          totalValue: unitCost * quantity,
          performedById: this.getActiveUser().id,
          performedByName: this.getActiveUser().name,
          notes: `Restored stock: removed "${partName}" from repair ticket ${ticketNumber}`,
        });
      }
    }

    if (partRecord) {
      this.recordDeletion({
        id: partRecord.id,
        collection: 'repair_parts',
        shopId: partRecord.shopId || currentTicket?.shopId || this.getActiveShopId() || 'branch_1',
      });
    }

    // Remove from repair_parts collection
    this.state.repair_parts = this.state.repair_parts.filter(
      (p) => !(p.repairId === repairId && (p.id === partId || (p as any).partRecordId === partId))
    );

    // Update ticket spareParts list and recalculate costs
    if (currentTicket && ticketIndex !== -1) {
      const updatedSpareParts = (currentTicket.spareParts || []).filter(
        (p) => p.id !== partId && p.partRecordId !== partId
      );

      const totalSparePartsCost = updatedSpareParts.reduce(
        (sum, p) => sum + (p.costPrice || 0) * (p.quantity || 1),
        0
      );
      const laborCost = currentTicket.laborCost !== undefined ? currentTicket.laborCost : 0;
      const finalCost = totalSparePartsCost + laborCost;
      const advancePaid = currentTicket.advancePaid || 0;
      const balanceDue = Math.max(0, finalCost - advancePaid);

      this.state.repairs[ticketIndex] = {
        ...currentTicket,
        spareParts: updatedSpareParts,
        partsCost: totalSparePartsCost,
        finalCost,
        balanceDue,
      };
      this.state.repairTickets = this.state.repairs;
    }

    this.persist();
    return true;
  }

  public updateRepairPartQuantity(repairId: string, partId: string, newQuantity: number): boolean {
    if (newQuantity <= 0) {
      return this.removeRepairPart(repairId, partId);
    }

    const ticketIndex = this.state.repairs.findIndex((t) => t.id === repairId);
    if (ticketIndex === -1) return false;
    const currentTicket = this.state.repairs[ticketIndex];
    if (!this.isItemAccessible(currentTicket.shopId)) return false;

    const sparePartIndex = (currentTicket.spareParts || []).findIndex(
      (p) => p.id === partId || p.partRecordId === partId
    );
    if (sparePartIndex === -1) return false;

    const currentPart = currentTicket.spareParts![sparePartIndex];
    const oldQuantity = currentPart.quantity || 1;
    const delta = newQuantity - oldQuantity;

    if (delta === 0) return true;

    const productId = currentPart.productId;
    const unitCost = currentPart.costPrice || 0;
    const ticketNumber = currentTicket.ticketNumber;

    // Inventory adjustment & stock movement
    if (productId) {
      const prod = this.state.products.find((p) => p.id === productId);
      if (prod) {
        if (delta > 0 && prod.stock < delta) {
          // Cannot increase beyond available stock
          return false;
        }
        const previousStock = prod.stock;
        const newStock = Math.max(0, prod.stock - delta);
        this.updateProduct(prod.id, { stock: newStock, quantity: newStock });

        this.recordStockMovement({
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku || prod.code,
          movementType: delta > 0 ? 'repair_out' : 'repair_in',
          quantity: delta > 0 ? -delta : Math.abs(delta),
          previousStock,
          newStock,
          referenceType: 'repair_ticket',
          referenceId: repairId,
          referenceNumber: ticketNumber,
          unitCost: unitCost,
          totalValue: unitCost * Math.abs(delta),
          performedById: this.getActiveUser().id,
          performedByName: this.getActiveUser().name,
          notes: `Quantity changed from ${oldQuantity} to ${newQuantity} for repair ticket ${ticketNumber}`,
        });
      }
    }

    // Update in repair_parts record as well
    const partRecord = this.state.repair_parts.find(
      (p) => p.repairId === repairId && (p.id === partId || (p as any).partRecordId === partId)
    );
    if (partRecord) {
      partRecord.quantity = newQuantity;
      partRecord.totalCost = unitCost * newQuantity;
      if (partRecord.chargedPrice !== undefined) {
        partRecord.totalCharged = partRecord.chargedPrice * newQuantity;
        partRecord.profit = partRecord.totalCharged - partRecord.totalCost;
      }
    }

    // Update in ticket's spareParts
    const updatedSpareParts = [...currentTicket.spareParts!];
    updatedSpareParts[sparePartIndex] = {
      ...currentPart,
      quantity: newQuantity,
      totalCost: unitCost * newQuantity,
    };

    // Calculate:
    // Final Cost = Total Spare Parts Cost + Labor Charge
    // Balance Due = Final Cost - Advance Payment
    const totalSparePartsCost = updatedSpareParts.reduce(
      (sum, p) => sum + (p.costPrice || 0) * (p.quantity || 1),
      0
    );
    const laborCost = currentTicket.laborCost !== undefined
      ? currentTicket.laborCost
      : (currentTicket.estimatedCost || 0);
    const finalCost = totalSparePartsCost + laborCost;
    const advancePaid = currentTicket.advancePaid || 0;
    const balanceDue = Math.max(0, finalCost - advancePaid);

    this.state.repairs[ticketIndex] = {
      ...currentTicket,
      spareParts: updatedSpareParts,
      partsCost: totalSparePartsCost,
      laborCost,
      finalCost,
      balanceDue,
    };
    this.state.repairTickets = this.state.repairs;
    this.persist();
    return true;
  }

  // ==========================================
  // TABLE 13: EXPENSES
  // ==========================================

  public getExpenses(): Expense[] {
    return this.getState().expenses;
  }

  public addExpense(exp: Omit<Expense, 'id' | 'createdAt'>): Expense {
    const assignedShopId = this.isSuperAdmin()
      ? (exp.shopId || this.resolveNewItemShopId())
      : this.getActiveShopId();

    const voucherNo = (exp as any).voucherNo;
    if (voucherNo) {
      const existing = (this.state.expenses || []).find((e) => (e as any).voucherNo === voucherNo);
      if (existing) {
        return existing;
      }
    }

    const seed = voucherNo || (exp.referenceNo ? `${assignedShopId}_${exp.category}_${exp.amount}_${exp.referenceNo}` : (exp.title ? `${assignedShopId}_${exp.category}_${exp.amount}_${exp.title}` : undefined));
    const newExp: Expense = {
      ...exp,
      id: generateStableUniqueId('exp', seed),
      shopId: assignedShopId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.state.expenses = [newExp, ...this.state.expenses];
    this.persist();
    return newExp;
  }

  public updateExpense(id: string, updates: Partial<Expense>): boolean {
    const target = this.state.expenses.find((e) => e.id === id);
    if (!target || !this.isItemAccessible(target.shopId)) return false;
    if (!this.isSuperAdmin()) delete updates.shopId;
    this.state.expenses = this.state.expenses.map((e) =>
      e.id === id ? { ...e, ...updates, updatedAt: new Date().toISOString() } : e
    );
    this.persist();
    return true;
  }

  public deleteExpense(id: string) {
    const target = this.state.expenses.find((e) => e.id === id);
    if (!target || !this.isItemAccessible(target.shopId)) return;
    const expShopId = target.shopId || this.getActiveShopId() || 'branch_1';
    const voucher = (target as any).voucherNo || target.referenceNo;

    this.recordDeletion({
      id: target.id,
      collection: 'expenses',
      shopId: expShopId,
      secondaryKey: voucher ? `${expShopId}_${voucher}` : undefined,
    });

    this.state.expenses = this.state.expenses.filter((e) => e.id !== id);
    this.persist();
  }

  // ==========================================
  // TABLE 14: PAYMENTS & DUE
  // ==========================================

  public getPayments(): PaymentTransaction[] {
    return this.getState().payments;
  }

  public addPaymentTransaction(pay: Omit<PaymentTransaction, 'id'>): PaymentTransaction {
    // Prevent duplicate payment record by voucherNo or exact reference
    if (pay.voucherNo) {
      const existing = (this.state.payments || []).find((p) => p.voucherNo === pay.voucherNo);
      if (existing) {
        return existing;
      }
    } else if (pay.referenceInvoice && pay.type && pay.amount) {
      const existing = (this.state.payments || []).find(
        (p) =>
          p.referenceInvoice === pay.referenceInvoice &&
          p.type === pay.type &&
          p.paymentMethod === pay.paymentMethod &&
          Math.abs(p.amount - pay.amount) < 0.001 &&
          p.date === pay.date
      );
      if (existing) {
        return existing;
      }
    }

    const assignedShopId = this.isSuperAdmin()
      ? (pay.shopId || this.resolveNewItemShopId())
      : this.getActiveShopId();
    const seed = pay.voucherNo || (pay.referenceInvoice ? `${pay.referenceInvoice}_${pay.type}_${pay.paymentMethod || 'cash'}_${pay.amount}` : undefined);
    const newPay: PaymentTransaction = {
      ...pay,
      id: generateStableUniqueId('pay', seed),
      shopId: assignedShopId,
    };
    this.state.payments = [newPay, ...this.state.payments];
    this.persist();
    return newPay;
  }

  /**
   * Reconciles all customer dues using unpaid sales and invoices as the single source of truth.
   * Cleans up stale, demo, duplicate, or orphan dues, ensuring:
   * 1. Every unpaid invoice is matched with a valid sale and customer.
   * 2. Customer.dueBalance and Customer.balanceDue strictly equal the sum of their real unpaid invoices/sales.
   * 3. Fully paid or refunded invoices have dueAmount = 0 and are not counted.
   * 4. Customers with zero unpaid invoices have dueBalance = 0 and balanceDue = 0.
   */
  public reconcileCustomerDues(): void {
    // 1. Build lookup maps
    const salesByInvoiceNo = new Map<string, Sale>();
    this.state.sales.forEach((s) => {
      if (s.invoiceNumber) {
        salesByInvoiceNo.set(s.invoiceNumber, s);
      }
    });

    const invoicesByInvoiceNo = new Map<string, InvoiceRecord>();
    this.state.invoices.forEach((inv) => {
      if (inv.invoiceNumber) {
        invoicesByInvoiceNo.set(inv.invoiceNumber, inv);
      }
    });

    // 2. Synchronize sales and invoices for consistency
    this.state.sales = this.state.sales.map((sale) => {
      const inv = invoicesByInvoiceNo.get(sale.invoiceNumber);
      if (!inv) return sale;

      if (sale.status === 'refunded' || inv.status === 'refunded') {
        return {
          ...sale,
          status: 'refunded',
          dueAmount: 0,
        };
      }

      const grandTotal = typeof sale.grandTotal === 'number' ? sale.grandTotal : (inv.grandTotal || 0);
      const maxPaid =
        typeof sale.paidAmount === 'number'
          ? sale.paidAmount
          : Math.max(sale.paidAmount || 0, inv.paidAmount || 0);
      const effectivePaid = Math.min(grandTotal, maxPaid);
      const effectiveDue = Math.max(0, grandTotal - effectivePaid);

      return {
        ...sale,
        salesmanId: sale.salesmanId || inv.salesmanId,
        salesmanName: sale.salesmanName || inv.salesmanName,
        cashierName: sale.cashierName || inv.cashierName,
        isFieldSale: sale.isFieldSale ?? inv.isFieldSale,
        paidAmount: effectivePaid,
        dueAmount: effectiveDue,
        status: effectiveDue <= 0.0001 ? 'completed' : (effectivePaid > 0 ? 'partial_due' : 'completed'),
      };
    });

    this.state.invoices = this.state.invoices.map((inv) => {
      const sale = salesByInvoiceNo.get(inv.invoiceNumber);
      if (!sale) {
        if (inv.status === 'refunded') {
          return { ...inv, dueAmount: 0, paymentStatus: 'refunded' as const };
        }
        const grandTotal = inv.grandTotal || 0;
        const paid = Math.min(grandTotal, inv.paidAmount || 0);
        const due = Math.max(0, grandTotal - paid);
        return {
          ...inv,
          paidAmount: paid,
          dueAmount: due,
          paymentStatus: due <= 0.0001 ? ('paid' as const) : (paid > 0 ? ('partial' as const) : ('unpaid' as const)),
        };
      }

      if (sale.status === 'refunded' || inv.status === 'refunded') {
        return {
          ...inv,
          salesmanId: sale.salesmanId || inv.salesmanId,
          salesmanName: sale.salesmanName || inv.salesmanName,
          cashierName: sale.cashierName || inv.cashierName,
          isFieldSale: sale.isFieldSale ?? inv.isFieldSale,
          status: 'refunded' as any,
          paymentStatus: 'refunded' as const,
          dueAmount: 0,
        };
      }

      const grandTotal = typeof sale.grandTotal === 'number' ? sale.grandTotal : (inv.grandTotal || 0);
      const paid = Math.min(
        grandTotal,
        typeof sale.paidAmount === 'number'
          ? sale.paidAmount
          : Math.max(sale.paidAmount || 0, inv.paidAmount || 0)
      );
      const due = Math.max(0, grandTotal - paid);

      return {
        ...inv,
        salesmanId: sale.salesmanId || inv.salesmanId,
        salesmanName: sale.salesmanName || inv.salesmanName,
        cashierName: sale.cashierName || inv.cashierName,
        isFieldSale: sale.isFieldSale ?? inv.isFieldSale,
        grandTotal,
        paidAmount: paid,
        dueAmount: due,
        paymentStatus: due <= 0.0001 ? ('paid' as const) : (paid > 0 ? ('partial' as const) : ('unpaid' as const)),
        status: due <= 0.0001 ? ('paid' as const) : ('partial' as const),
      };
    });

    // 3. Ensure all unpaid sales have a matching invoice record
    const activeUnpaidInvoices = this.state.invoices.filter(
      (inv) => inv.status !== 'refunded' && (inv.dueAmount || 0) > 0.0001
    );

    this.state.sales.forEach((s) => {
      if (s.status !== 'refunded' && (s.dueAmount || 0) > 0.0001) {
        if (!this.state.invoices.some((inv) => inv.invoiceNumber === s.invoiceNumber || inv.referenceId === s.id)) {
          const newInv: InvoiceRecord = {
            id: generateStableUniqueId('inv', s.invoiceNumber),
            invoiceNumber: s.invoiceNumber,
            invoiceType: 'pos_sale',
            referenceId: s.id,
            customerId: s.customerId || 'cust_walkin',
            customerName: s.customerName || 'Customer',
            customerPhone: s.customerPhone,
            issueDate: (s.date || s.createdAt || new Date().toISOString()).slice(0, 16),
            subtotal: s.subtotal,
            discount: s.discount,
            taxRate: s.taxRate,
            taxAmount: s.taxAmount,
            grandTotal: s.grandTotal,
            paidAmount: s.paidAmount,
            dueAmount: s.dueAmount,
            paymentMethod: s.paymentMethod || 'cash',
            cashierName: s.cashierName,
            salesmanId: s.salesmanId,
            salesmanName: s.salesmanName,
            isFieldSale: s.isFieldSale,
            paymentStatus: s.paidAmount > 0 ? 'partial' : 'unpaid',
            status: s.dueAmount <= 0.0001 ? 'paid' : 'partial',
            currency: 'BHD',
            createdAt: (s.date || s.createdAt || new Date().toISOString()).slice(0, 16),
          };
          this.state.invoices = [newInv, ...this.state.invoices];
          activeUnpaidInvoices.push(newInv);
        }
      }
    });

    // 4. Ensure each active unpaid invoice has a valid customer record
    activeUnpaidInvoices.forEach((inv) => {
      const invNameLower = (inv.customerName || '').trim().toLowerCase();
      let cust = this.state.customers.find(
        (c) =>
          c.id === inv.customerId ||
          (invNameLower &&
            invNameLower !== 'walk-in customer' &&
            c.name.trim().toLowerCase() === invNameLower)
      );
      if (!cust && inv.customerName && inv.customerName.trim().length > 0) {
        const newCust: Customer = {
          id: inv.customerId && inv.customerId !== 'cust_walkin' ? inv.customerId : `cust_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
          name: inv.customerName,
          phone: inv.customerPhone || '',
          totalPurchases: inv.grandTotal,
          totalPaid: inv.paidAmount,
          dueBalance: inv.dueAmount,
          balanceDue: inv.dueAmount,
          createdAt: (inv.issueDate || new Date().toISOString()).split('T')[0],
          lastVisit: (inv.issueDate || new Date().toISOString()).split('T')[0],
        };
        this.state.customers.push(newCust);
        inv.customerId = newCust.id;
      } else if (cust && inv.customerId !== cust.id) {
        inv.customerId = cust.id;
      }

      if (inv.customerId && inv.customerId !== 'cust_walkin') {
        const matchedSale = this.state.sales.find((s) => s.invoiceNumber === inv.invoiceNumber);
        if (matchedSale && (!matchedSale.customerId || matchedSale.customerId === 'cust_walkin')) {
          matchedSale.customerId = inv.customerId;
        }
        this.state.payments.forEach((p) => {
          if (p.referenceInvoice === inv.invoiceNumber && (!p.partyId || p.partyId === 'cust_walkin')) {
            p.partyId = inv.customerId;
          }
        });
      }
    });

    // 5. Reconcile Customer Balances strictly from real unpaid sales/invoices
    this.state.customers = this.state.customers.map((c) => {
      const cNameLower = (c.name || '').trim().toLowerCase();
      const isWalkInName = cNameLower === 'walk-in customer';
      const unpaidInvs = this.state.invoices.filter(
        (inv) =>
          inv.status !== 'refunded' &&
          (inv.dueAmount || 0) > 0.0001 &&
          (inv.customerId === c.id ||
            (!isWalkInName && inv.customerName && inv.customerName.trim().toLowerCase() === cNameLower))
      );

      const totalDue = unpaidInvs.reduce((sum, inv) => sum + (inv.dueAmount || 0), 0);
      const roundedDue = Number(totalDue.toFixed(3));

      // Calculate lifetime purchases from all non-refunded sales
      const custSales = this.state.sales.filter(
        (s) =>
          s.status !== 'refunded' &&
          (s.customerId === c.id ||
            (!isWalkInName && s.customerName && s.customerName.trim().toLowerCase() === cNameLower))
      );
      const totalPurchasesCalc = custSales.reduce((sum, s) => sum + (s.grandTotal || 0), 0);
      const custRepairs = (this.state.repairs || []).filter(
        (r) =>
          r.status !== 'cancelled' &&
          r.revenueRecorded &&
          (r.customerId === c.id ||
            (!isWalkInName && r.customerName && r.customerName.trim().toLowerCase() === cNameLower))
      );
      const totalRepairsCalc = custRepairs.reduce((sum, r) => sum + (r.finalCost || 0), 0);
      const totalPurchases =
        custSales.length > 0 || custRepairs.length > 0
          ? Math.max(totalPurchasesCalc + totalRepairsCalc, roundedDue)
          : Math.max(c.totalPurchases || 0, roundedDue);
      const totalPaidCalc = Math.max(0, totalPurchases - roundedDue);

      return {
        ...c,
        dueBalance: roundedDue,
        balanceDue: roundedDue,
        totalPurchases: Number(totalPurchases.toFixed(3)),
        totalPaid: Number(totalPaidCalc.toFixed(3)),
      };
    });
  }

  /**
   * Retrieves all outstanding customer due records from real unpaid invoices/sales.
   * Every record includes customerName, customerPhone, invoiceNumber, invoiceDate,
   * grandTotal, paidAmount, dueAmount, and the associated customer object.
   */
  public getOutstandingCustomerDueRecords(): OutstandingDueRecord[] {
    const list: OutstandingDueRecord[] = [];
    const seenInvoices = new Set<string>();
    const currentData = this.getState();

    currentData.invoices
      .filter((inv) => inv.status !== 'refunded' && (inv.dueAmount || 0) > 0.0001)
      .forEach((inv) => {
        seenInvoices.add(inv.invoiceNumber);
        const cust = currentData.customers.find(
          (c) => c.id === inv.customerId || (inv.customerName && c.name.toLowerCase() === inv.customerName.toLowerCase())
        );
        const customerPhone = inv.customerPhone || cust?.phone || '-';
        const customerName = inv.customerName || cust?.name || 'Customer';
        const rawDate = inv.issueDate || inv.date || inv.createdAt || '';
        const invoiceDate = rawDate ? rawDate.slice(0, 16) : 'N/A';

        const safeCust: Customer = cust || {
          id: inv.customerId || `cust_${Date.now()}`,
          name: customerName,
          phone: customerPhone,
          totalPurchases: inv.grandTotal,
          totalPaid: inv.paidAmount,
          dueBalance: inv.dueAmount,
          balanceDue: inv.dueAmount,
          createdAt: invoiceDate.slice(0, 10),
          lastVisit: invoiceDate.slice(0, 10),
        };

        list.push({
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          invoiceDate,
          customerId: safeCust.id,
          customerName,
          customerPhone,
          grandTotal: inv.grandTotal,
          paidAmount: inv.paidAmount,
          dueAmount: inv.dueAmount,
          customer: safeCust,
        });
      });

    // Catch any sales with due balance that may not have an invoice record
    currentData.sales
      .filter((s) => s.status !== 'refunded' && (s.dueAmount || 0) > 0.0001 && !seenInvoices.has(s.invoiceNumber))
      .forEach((s) => {
        seenInvoices.add(s.invoiceNumber);
        const cust = currentData.customers.find(
          (c) => c.id === s.customerId || (s.customerName && c.name.toLowerCase() === s.customerName.toLowerCase())
        );
        const customerPhone = s.customerPhone || cust?.phone || '-';
        const customerName = s.customerName || cust?.name || 'Customer';
        const rawDate = s.date || s.createdAt || '';
        const invoiceDate = rawDate ? rawDate.slice(0, 16) : 'N/A';

        const safeCust: Customer = cust || {
          id: s.customerId || `cust_${Date.now()}`,
          name: customerName,
          phone: customerPhone,
          totalPurchases: s.grandTotal,
          totalPaid: s.paidAmount,
          dueBalance: s.dueAmount,
          balanceDue: s.dueAmount,
          createdAt: invoiceDate.slice(0, 10),
          lastVisit: invoiceDate.slice(0, 10),
        };

        list.push({
          id: s.id,
          invoiceNumber: s.invoiceNumber,
          invoiceDate,
          customerId: safeCust.id,
          customerName,
          customerPhone,
          grandTotal: s.grandTotal,
          paidAmount: s.paidAmount,
          dueAmount: s.dueAmount,
          customer: safeCust,
        });
      });

    return list.sort((a, b) => b.dueAmount - a.dueAmount);
  }

  public settleCustomerDue(
    customerId: string,
    amount: number,
    paymentMethod: string,
    notes?: string,
    options?: { invoiceNumber?: string }
  ) {
    if (isNaN(amount) || amount <= 0) return null;

    let cust = this.state.customers.find((c) => c.id === customerId);
    const targetInvoiceNo = options?.invoiceNumber;

    if (!cust && targetInvoiceNo) {
      const inv = this.state.invoices.find((i) => i.invoiceNumber === targetInvoiceNo);
      if (inv) {
        cust = this.state.customers.find(
          (c) => c.id === inv.customerId || (inv.customerName && c.name.toLowerCase() === inv.customerName.toLowerCase())
        );
      }
    }

    if (!cust || !this.isItemAccessible(cust.shopId)) return null;

    const prevBal = cust.dueBalance || cust.balanceDue || 0;

    // Prevent overpayment: calculate exact max collectable
    let maxCollectable = prevBal;
    if (targetInvoiceNo) {
      const targetInv = this.state.invoices.find((i) => i.invoiceNumber === targetInvoiceNo);
      const targetSale = this.state.sales.find((s) => s.invoiceNumber === targetInvoiceNo);
      const targetDue = targetInv?.dueAmount ?? targetSale?.dueAmount ?? 0;
      if (targetDue > 0) {
        maxCollectable = targetDue;
      }
    }

    const paymentVal = Number(Math.min(amount, maxCollectable).toFixed(3));
    if (paymentVal <= 0) return null;

    // Update related invoice(s) and sale(s)
    let remainingToAllocate = paymentVal;

    if (targetInvoiceNo) {
      // Allocate to specific invoice first
      const allocTarget = (due: number) => Math.min(remainingToAllocate, due);

      this.state.invoices = this.state.invoices.map((inv) => {
        if (inv.invoiceNumber === targetInvoiceNo && inv.dueAmount > 0) {
          const alloc = allocTarget(inv.dueAmount);
          const newPaidAmt = Number((inv.paidAmount + alloc).toFixed(3));
          const newDueAmt = Number(Math.max(0, inv.dueAmount - alloc).toFixed(3));
          return {
            ...inv,
            paidAmount: newPaidAmt,
            dueAmount: newDueAmt,
            paymentStatus: newDueAmt <= 0.0001 ? ('paid' as const) : ('partial' as const),
            status: newDueAmt <= 0.0001 ? 'paid' : 'partial',
          };
        }
        return inv;
      });

      this.state.sales = this.state.sales.map((sale) => {
        if (sale.invoiceNumber === targetInvoiceNo && sale.dueAmount > 0) {
          const alloc = allocTarget(sale.dueAmount);
          const newPaidAmt = Number((sale.paidAmount + alloc).toFixed(3));
          const newDueAmt = Number(Math.max(0, sale.dueAmount - alloc).toFixed(3));
          return {
            ...sale,
            paidAmount: newPaidAmt,
            dueAmount: newDueAmt,
            status: newDueAmt <= 0.0001 ? 'completed' : 'partial_due',
          };
        }
        return sale;
      });

      const allocDone = Math.min(paymentVal, maxCollectable);
      remainingToAllocate = Math.max(0, remainingToAllocate - allocDone);
    }

    // Allocate any remaining collected amount across oldest outstanding sales/invoices for this customer
    if (remainingToAllocate > 0) {
      let remainingForSales = remainingToAllocate;
      this.state.sales = this.state.sales.map((sale) => {
        const isCustSale =
          sale.customerId === cust.id ||
          (sale.customerName && sale.customerName.toLowerCase() === cust.name.toLowerCase());
        if (isCustSale && sale.dueAmount > 0 && remainingForSales > 0) {
          const alloc = Math.min(remainingForSales, sale.dueAmount);
          remainingForSales -= alloc;
          const newPaidAmt = Number((sale.paidAmount + alloc).toFixed(3));
          const newDueAmt = Number(Math.max(0, sale.dueAmount - alloc).toFixed(3));
          return {
            ...sale,
            paidAmount: newPaidAmt,
            dueAmount: newDueAmt,
            status: newDueAmt <= 0.0001 ? 'completed' : 'partial_due',
          };
        }
        return sale;
      });

      let remainingForInvoices = remainingToAllocate;
      this.state.invoices = this.state.invoices.map((inv) => {
        const isCustInv =
          inv.customerId === cust.id ||
          (inv.customerName && inv.customerName.toLowerCase() === cust.name.toLowerCase());
        if (isCustInv && inv.dueAmount > 0 && remainingForInvoices > 0) {
          const alloc = Math.min(remainingForInvoices, inv.dueAmount);
          remainingForInvoices -= alloc;
          const newPaidAmt = Number((inv.paidAmount + alloc).toFixed(3));
          const newDueAmt = Number(Math.max(0, inv.dueAmount - alloc).toFixed(3));
          return {
            ...inv,
            paidAmount: newPaidAmt,
            dueAmount: newDueAmt,
            paymentStatus: newDueAmt <= 0.0001 ? ('paid' as const) : ('partial' as const),
            status: newDueAmt <= 0.0001 ? 'paid' : 'partial',
          };
        }
        return inv;
      });
    }

    // Reconcile customer balances with the newly updated invoices/sales
    this.reconcileCustomerDues();

    // Reload refreshed customer to get exact new balance
    const updatedCust = this.state.customers.find((c) => c.id === cust.id) || cust;
    const newBal = updatedCust.dueBalance || updatedCust.balanceDue || 0;

    const refInvoice = targetInvoiceNo || `DUE-SETTLE-${cust.id.slice(-4)}`;

    const transaction = this.addPaymentTransaction({
      voucherNo: `CR-SETTLE-${cust.id.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(-8)}-${Date.now().toString(36).toUpperCase()}`,
      type: 'customer_receipt',
      partyId: cust.id,
      partyName: cust.name,
      amount: paymentVal,
      paymentMethod: paymentMethod as any,
      referenceInvoice: refInvoice,
      referenceType: 'account_settlement',
      date: new Date().toISOString().replace('T', ' ').slice(0, 16),
      previousBalance: prevBal,
      newBalance: newBal,
      processedBy: this.getActiveUser().name,
      notes: notes || `Customer Due Settlement by ${cust.name}${targetInvoiceNo ? ` for ${targetInvoiceNo}` : ''}`,
    });

    this.persist();
    return transaction;
  }

  public settleSupplierDue(supplierId: string, amount: number, paymentMethod: string, notes?: string) {
    const sup = this.state.suppliers.find((s) => s.id === supplierId);
    if (!sup || !this.isItemAccessible(sup.shopId)) return;

    const prevBal = sup.dueBalance || sup.balanceDue || 0;
    const newBal = Math.max(0, prevBal - amount);
    this.updateSupplier(sup.id, { dueBalance: newBal, balanceDue: newBal });

    this.addPaymentTransaction({
      voucherNo: `SP-SETTLE-${sup.id.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(-8)}-${Date.now().toString(36).toUpperCase()}`,
      type: 'supplier_payment',
      partyId: sup.id,
      partyName: sup.companyName,
      amount,
      paymentMethod: paymentMethod as any,
      date: new Date().toISOString().replace('T', ' ').slice(0, 16),
      previousBalance: prevBal,
      newBalance: newBal,
      processedBy: this.getActiveUser().name,
      notes: notes || `Supplier Due Payment to ${sup.companyName}`,
    });
  }

  // ==========================================
  // TABLE 15: INVOICES
  // ==========================================

  public getInvoices(): InvoiceRecord[] {
    return this.getState().invoices;
  }

  public getInvoiceByNumber(invoiceNumber: string): InvoiceRecord | undefined {
    return this.getState().invoices.find((i) => i.invoiceNumber === invoiceNumber);
  }

  // ==========================================
  // TABLE 16: USERS & STAFF
  // ==========================================

  public getAllUsersRaw(): UserStaff[] {
    return this.state.users;
  }

  public getUsers(): UserStaff[] {
    const isSuper = this.isSuperAdmin();
    if (isSuper) {
      return this.state.users;
    }
    const activeShopId = this.getActiveShopId();
    return (this.state.users || []).filter((u) => {
      const uEmail = (u.email || '').trim().toLowerCase();
      if (
        uEmail === 'gdrasel04@gmail.com' ||
        (u.role === 'super_admin' && uEmail === 'gdrasel04@gmail.com') ||
        u.shopId === 'all'
      ) {
        return false;
      }
      return u.shopId === activeShopId || (!u.shopId && activeShopId === 'branch_1');
    });
  }

  public getStaff(): UserStaff[] {
    return this.getUsers();
  }

  public addStaff(user: Omit<UserStaff, 'id'>): UserStaff {
    const isSuper = this.isSuperAdmin();
    const activeUser = this.getActiveUser();
    const cleanEmail = (user.email || '').trim().toLowerCase();
    let normalizedRole = normalizeUserRole(user.role);
    // Super Admin role is permanently locked: only gdrasel04@gmail.com can ever be Super Admin
    if (normalizedRole === 'super_admin' && cleanEmail !== 'gdrasel04@gmail.com') {
      normalizedRole = 'admin';
    }

    let assignedShopId: string;
    if (isSuper) {
      if (normalizedRole === 'super_admin' && cleanEmail === 'gdrasel04@gmail.com') {
        assignedShopId = 'all';
      } else if (user.shopId && user.shopId !== 'all') {
        assignedShopId = user.shopId;
      } else {
        assignedShopId = this.resolveNewItemShopId();
      }
    } else {
      // Non-super-admins (Admins) are strictly locked to their assigned shop
      assignedShopId = activeUser?.shopId || this.getActiveShopId();
    }
    const derivedName =
      (user.name || '').trim() ||
      (cleanEmail ? cleanEmail.split('@')[0] : 'Staff Member');
    const derivedUsername =
      (user.username || '').trim() ||
      (cleanEmail ? cleanEmail.split('@')[0].replace(/[^a-z0-9_.-]/gi, '').toLowerCase() : '') ||
      `user_${Date.now()}`;

    const newUser: UserStaff = {
      phone: '',
      active: true,
      avatarColor: 'bg-blue-600',
      ...user,
      name: derivedName,
      username: derivedUsername,
      role: normalizedRole,
      shopId: assignedShopId,
      id: `usr_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      createdAt: user.createdAt || new Date().toISOString().split('T')[0],
    };
    this.state.users = [...this.state.users, newUser];
    this.state.staff = this.state.users;
    this.persist();
    return newUser;
  }

  public createStaff(user: Omit<UserStaff, 'id'>): UserStaff {
    return this.addStaff(user);
  }

  public createUser(user: any): UserStaff {
    return this.addStaff(user);
  }

  public updateStaff(id: string, updates: Partial<UserStaff>) {
    const isSuper = this.isSuperAdmin();
    const activeShopId = this.getActiveShopId();

    this.state.users = this.state.users.map((u) => {
      if (u.id !== id) return u;
      const uEmail = (u.email || '').trim().toLowerCase();
      const isTargetSuperAdmin = uEmail === 'gdrasel04@gmail.com';

      // Non-super-admins cannot modify super admin or users from other shops
      if (!isSuper) {
        if (isTargetSuperAdmin) return u;
        if (u.shopId && u.shopId !== activeShopId && u.shopId !== 'all') return u;
      }

      let nextRole = updates.role !== undefined ? normalizeUserRole(updates.role) : normalizeUserRole(u.role);
      // Super Admin role is permanently locked: only gdrasel04@gmail.com can ever be Super Admin
      if (nextRole === 'super_admin' && !isTargetSuperAdmin) {
        nextRole = 'admin';
      }

      const nextShopId = isSuper
        ? (isTargetSuperAdmin
            ? 'all'
            : (updates.shopId !== undefined && updates.shopId !== 'all' ? updates.shopId : u.shopId))
        : (u.shopId || activeShopId);

      return {
        ...u,
        ...updates,
        name: updates.name !== undefined ? updates.name : u.name,
        email: isTargetSuperAdmin ? 'gdrasel04@gmail.com' : (updates.email !== undefined ? updates.email : u.email),
        role: isTargetSuperAdmin ? 'super_admin' : (nextRole === 'super_admin' ? 'admin' : nextRole),
        shopId: nextShopId,
      };
    });
    this.state.staff = this.state.users;
    this.persist();
  }

  public updateUser(id: string, updates: Partial<UserStaff>) {
    return this.updateStaff(id, updates);
  }

  public deleteStaff(id: string) {
    if (this.state.users.length <= 1) return;
    const target = this.state.users.find((u) => u.id === id);
    if (!target) return;

    const isSuper = this.isSuperAdmin();
    const activeShopId = this.getActiveShopId();
    const targetEmail = (target.email || '').trim().toLowerCase();
    const isTargetSuperAdmin = targetEmail === 'gdrasel04@gmail.com';

    if (isTargetSuperAdmin) return;
    if (!isSuper && target.shopId && target.shopId !== activeShopId) return;

    const staffShopId = target.shopId || 'all';
    this.recordDeletion({
      id: target.id,
      collection: 'users',
      shopId: staffShopId,
      secondaryKey: targetEmail || undefined,
    });

    this.state.users = this.state.users.filter((u) => u.id !== id);
    this.state.staff = this.state.users;
    if (!this.state.users.some((u) => u.id === this.state.activeUserId)) {
      this.state.activeUserId = this.state.users[0]?.id || 'usr_1';
    }
    this.persist();
  }

  public toggleUserStatus(id: string): boolean {
    const target = this.state.users.find((u) => u.id === id);
    if (!target) return false;
    const isSuper = this.isSuperAdmin();
    const activeShopId = this.getActiveShopId();
    const targetEmail = (target.email || '').trim().toLowerCase();
    const isTargetSuperAdmin = targetEmail === 'gdrasel04@gmail.com';
    if (isTargetSuperAdmin) return false;
    if (!isSuper && target.shopId && target.shopId !== activeShopId) return false;

    const nextStatus = !target.active;
    this.updateStaff(id, { active: nextStatus });
    if (!nextStatus && this.state.activeUserId === id) {
      const fallback =
        this.state.users.find((u) => u.active && u.id !== id) || this.state.users[0];
      if (fallback) {
        this.setActiveUser(fallback.id);
      }
    }
    return true;
  }

  // ==========================================
  // MULTI-SHOP / BRANCH LOCATIONS (Super Admin)
  // ==========================================

  public getAllShopsRaw(): ShopBranch[] {
    let deletedIds = new Set<string>();
    try {
      const delRaw = localStorage.getItem('quickline_deleted_shops_v1');
      if (delRaw) deletedIds = new Set(JSON.parse(delRaw));
    } catch {}
    if (Array.isArray(this.state.deleted_markers)) {
      for (const m of this.state.deleted_markers) {
        if (m?.collection === 'branches' && m?.id) {
          deletedIds.add(m.id);
        }
      }
    }

    if (!Array.isArray(this.state.branches) || this.state.branches.length === 0) {
      try {
        const saved = localStorage.getItem('quickline_shop_branches_v1');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            this.state.branches = parsed;
          }
        }
      } catch {}
    }
    if (!Array.isArray(this.state.branches) || this.state.branches.length === 0) {
      this.state.branches = [
        {
          id: 'branch_1',
          name: this.state.settings.shopName || this.state.settings.storeName || 'Quick Line Phone - Sitra Main Branch',
          location: this.state.settings.address || this.state.settings.location || 'Sitra Industrial Area / Commercial Avenue, Bahrain',
          phone: this.state.settings.phone || '+973 3458 6629',
          crNumber: this.state.settings.crNumber || '154823-1',
          vatNumber: this.state.settings.vatNumber || '200014582300002',
          email: this.state.settings.email || '',
          logo: this.state.settings.logoUrl || this.state.settings.logo || '',
          logoUrl: this.state.settings.logoUrl || this.state.settings.logo || '',
          adminEmail: 'gdrasel04@gmail.com',
          isMain: true,
          active: true,
          createdAt: '2024-01-01',
        },
      ];
    }
    if (deletedIds.size > 0) {
      this.state.branches = this.state.branches.filter((b) => !deletedIds.has(b.id));
    }
    try {
      const statusMapRaw = localStorage.getItem('quickline_shop_status_map_v1');
      const statusMap = statusMapRaw ? JSON.parse(statusMapRaw) : null;
      this.state.branches = this.state.branches.map((b) => {
        let active = b.active !== false;
        let updatedAt = b.updatedAt;
        if (statusMap && b.id && statusMap[b.id] && statusMap[b.id].active !== undefined) {
          active = statusMap[b.id].active === true;
          updatedAt = statusMap[b.id].updatedAt || b.updatedAt;
        }

        let bSettings = b.settings || {};
        try {
          const dedicated = localStorage.getItem(`quickline_shop_settings_${b.id}_v1`);
          if (dedicated) {
            bSettings = { ...bSettings, ...JSON.parse(dedicated) };
          }
        } catch {}

        const resolvedName = bSettings.shopName || bSettings.storeName || b.name;
        const resolvedLocation = bSettings.address || bSettings.location || b.location;
        const resolvedPhone = bSettings.phone !== undefined ? bSettings.phone : b.phone;
        const resolvedEmail = bSettings.email !== undefined ? bSettings.email : b.email;
        const resolvedCr = bSettings.crNumber !== undefined ? bSettings.crNumber : b.crNumber;
        const resolvedVat = bSettings.vatNumber !== undefined ? bSettings.vatNumber : b.vatNumber;
        const resolvedLogo =
          bSettings.logoUrl ||
          bSettings.logo ||
          b.logo ||
          b.logoUrl ||
          (b.id === 'branch_1' ? (this.state.settings.logoUrl || this.state.settings.logo) : '') ||
          '';

        const assignedAdmin = (this.state.users || []).find((u) => {
          const uShop = u.shopId || 'branch_1';
          return (uShop === b.id || (b.isMain && uShop === 'all')) && (u.role === 'admin' || u.role === 'manager');
        });
        const resolvedAdminEmail = b.adminEmail || assignedAdmin?.email || (b.isMain ? 'gdrasel04@gmail.com' : undefined);
        const resolvedAdminName = b.adminName || assignedAdmin?.name || (b.isMain ? 'Super Admin' : undefined);

        return {
          ...b,
          name: resolvedName,
          location: resolvedLocation,
          phone: resolvedPhone,
          email: resolvedEmail,
          crNumber: resolvedCr,
          vatNumber: resolvedVat,
          logo: resolvedLogo,
          logoUrl: resolvedLogo,
          adminEmail: resolvedAdminEmail,
          adminName: resolvedAdminName,
          active,
          updatedAt,
          settings: {
            ...bSettings,
            logoUrl: resolvedLogo,
            logo: resolvedLogo,
          },
        };
      });
    } catch {}
    return this.state.branches;
  }

  public getShops(): ShopBranch[] {
    const raw = this.getAllShopsRaw();
    const isSuper = this.isSuperAdmin();
    if (!isSuper) {
      const activeShopId = this.getActiveShopId();
      return raw.filter((b) => b.id === activeShopId);
    }
    return raw;
  }

  public addShop(shop: Omit<ShopBranch, 'id' | 'createdAt'>): ShopBranch | null {
    if (!this.isSuperAdmin()) return null;
    const current = this.getAllShopsRaw();
    const newShopId = `branch_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const nowIso = new Date().toISOString();
    const newShop: ShopBranch = {
      ...shop,
      id: newShopId,
      createdAt: nowIso.split('T')[0],
      updatedAt: nowIso,
      isMain: false, // Newly created shops are always clean branches and never inherit main demo data
      active: shop.active !== undefined ? shop.active : true,
      settings: {
        storeName: shop.name,
        shopName: shop.name,
        address: shop.location || '',
        location: shop.location || '',
        phone: shop.phone || '',
        email: shop.email || '',
        crNumber: shop.crNumber || '',
        vatNumber: shop.vatNumber || '',
        cashOpeningBalance: 0,
        bankOpeningBalance: 0,
        // Clean, professional default thermal print settings for newly created shops:
        thermalWidth: '80mm',
        thermalLogoSize: 'medium',
        thermalLogoCustomWidthMm: 44,
        thermalLogoCustomHeightMm: 18,
        qrCodeSize: 'medium',
        thermalQrSize: 'medium',
        thermalQrCustomSizeMm: 24,
        thermalLogoDarkness: 100,
        thermalQrDarkness: 100,
        thermalTextDarkness: 100,
        thermalPrinterName: 'Gainscha GA-E200I',
        barcodePrinterName: 'Zebra ZD220 / GK420t Label Printer',
        a4PrinterName: 'Standard A4 Laser / Inkjet Printer',
        directThermalPrint: true,
        directBarcodePrint: true,
        invoiceTheme: 'green',
        autoPrintReceipt: true,
        ...(shop.settings || {}),
      },
    };

    // Guarantee fresh, empty state for new shop: purge any hypothetical records matching newShopId
    this.state.products = (this.state.products || []).filter((p) => p.shopId !== newShopId);
    this.state.product_imei = (this.state.product_imei || []).filter((i) => i.shopId !== newShopId);
    this.state.accessories = (this.state.accessories || []).filter((a) => a.shopId !== newShopId);
    this.state.customers = (this.state.customers || []).filter((c) => c.shopId !== newShopId);
    this.state.suppliers = (this.state.suppliers || []).filter((s) => s.shopId !== newShopId);
    this.state.sales = (this.state.sales || []).filter((s) => s.shopId !== newShopId);
    this.state.sale_items = (this.state.sale_items || []).filter((si) => si.shopId !== newShopId);
    this.state.purchases = (this.state.purchases || []).filter((p) => p.shopId !== newShopId);
    this.state.purchase_items = (this.state.purchase_items || []).filter((pi) => pi.shopId !== newShopId);
    this.state.repairs = (this.state.repairs || []).filter((r) => r.shopId !== newShopId);
    this.state.repair_parts = (this.state.repair_parts || []).filter((rp) => rp.shopId !== newShopId);
    this.state.expenses = (this.state.expenses || []).filter((e) => e.shopId !== newShopId);
    this.state.payments = (this.state.payments || []).filter((p) => p.shopId !== newShopId);
    this.state.invoices = (this.state.invoices || []).filter((inv) => inv.shopId !== newShopId);
    this.state.stock_movements = (this.state.stock_movements || []).filter((m) => m.shopId !== newShopId);
    this.state.consignment_stocks = (this.state.consignment_stocks || []).filter((cs) => cs.shopId !== newShopId);
    this.state.consignment_sales = (this.state.consignment_sales || []).filter((cs) => cs.shopId !== newShopId);
    this.state.consignment_settlements = (this.state.consignment_settlements || []).filter((cs) => cs.shopId !== newShopId);
    this.state.consignment_logs = (this.state.consignment_logs || []).filter((cl) => cl.shopId !== newShopId);
    this.state.heldCarts = (this.state.heldCarts || []).filter((hc) => hc.shopId !== newShopId);
    this.state.held_sales = (this.state.held_sales || []).filter((hc) => hc.shopId !== newShopId);
    this.state.salesmen = (this.state.salesmen || []).filter((sm) => sm.shopId !== newShopId);

    this.state.branches = [...current, newShop];
    try {
      localStorage.setItem('quickline_shop_branches_v1', JSON.stringify(this.state.branches));
      localStorage.setItem(`quickline_shop_settings_${newShopId}_v1`, JSON.stringify(newShop.settings));
      const statusMapRaw = localStorage.getItem('quickline_shop_status_map_v1');
      const statusMap = statusMapRaw ? JSON.parse(statusMapRaw) : {};
      statusMap[newShopId] = { active: newShop.active, updatedAt: nowIso };
      localStorage.setItem('quickline_shop_status_map_v1', JSON.stringify(statusMap));
    } catch {}
    this.persist();

    // If an Admin email is assigned during shop creation, automatically create or link the Admin account
    if (shop.adminEmail) {
      const cleanEmail = shop.adminEmail.trim().toLowerCase();
      if (cleanEmail === 'gdrasel04@gmail.com') {
        // gdrasel04@gmail.com is permanently locked as global Super Admin; cannot be made a branch admin
        return newShop;
      }
      const cleanAdminName = (shop.adminName || '').trim() || `${newShop.name} Admin`;
      const cleanPassword = shop.adminPassword || '123456';
      const existingUser = this.state.users.find(
        (u) => (u.email || '').trim().toLowerCase() === cleanEmail
      );
      const derivedUsername =
        cleanEmail.split('@')[0]?.replace(/[^a-z0-9_.-]/gi, '').toLowerCase() ||
        `admin_${Date.now()}`;

      if (existingUser) {
        this.updateStaff(existingUser.id, {
          name: cleanAdminName,
          role: 'admin',
          shopId: newShop.id,
          password: cleanPassword || existingUser.password,
          active: true,
        });
      } else {
        const newAdminUser: UserStaff = {
          id: generateStableUniqueId('usr', cleanEmail),
          name: cleanAdminName,
          username: derivedUsername,
          email: cleanEmail,
          role: 'admin',
          password: cleanPassword,
          shopId: newShop.id,
          phone: newShop.phone || '',
          active: true,
          avatarColor: 'bg-purple-600',
          createdAt: new Date().toISOString().split('T')[0],
        };
        this.state.users = [...this.state.users, newAdminUser];
        this.state.staff = this.state.users;
        this.persist();
      }
    }

    return newShop;
  }

  public createShop(shop: Omit<ShopBranch, 'id' | 'createdAt'>): ShopBranch | null {
    return this.addShop(shop);
  }

  public createShopWithAdmin(
    shop: Omit<ShopBranch, 'id' | 'createdAt'>,
    admin?: { email: string; password?: string; name?: string }
  ): ShopBranch | null {
    return this.addShop({
      ...shop,
      adminEmail: admin?.email || shop.adminEmail,
      adminName: admin?.name || shop.adminName,
      adminPassword: admin?.password || shop.adminPassword,
    });
  }

  public updateShop(id: string, updates: Partial<ShopBranch>): boolean {
    if (!this.isSuperAdmin()) return false;
    const current = this.getAllShopsRaw();
    if (updates.isMain) {
      current.forEach((b) => {
        if (b.id !== id) b.isMain = false;
      });
    }
    const nowIso = new Date().toISOString();
    this.state.branches = current.map((b) => {
      if (b.id !== id) return b;
      const updated = {
        ...b,
        ...updates,
        active: updates.active !== undefined ? (updates.active === true) : (b.active !== false),
        updatedAt: nowIso,
      };
      if (updates.name || updates.location || updates.phone !== undefined || updates.email !== undefined || updates.crNumber !== undefined || updates.vatNumber !== undefined) {
        const bSettings = { ...(b.settings || {}) };
        if (updates.name) {
          bSettings.shopName = updates.name.trim();
          bSettings.storeName = updates.name.trim();
        }
        if (updates.location) {
          bSettings.address = updates.location.trim();
          bSettings.location = updates.location.trim();
        }
        if (updates.phone !== undefined) bSettings.phone = updates.phone.trim();
        if (updates.email !== undefined) bSettings.email = updates.email.trim();
        if (updates.crNumber !== undefined) bSettings.crNumber = updates.crNumber.trim();
        if (updates.vatNumber !== undefined) bSettings.vatNumber = updates.vatNumber.trim();
        updated.settings = bSettings;
        try {
          localStorage.setItem(`quickline_shop_settings_${id}_v1`, JSON.stringify(bSettings));
        } catch {}
      }
      return updated;
    });

    if (updates.active !== undefined) {
      try {
        const statusMapRaw = localStorage.getItem('quickline_shop_status_map_v1');
        const statusMap = statusMapRaw ? JSON.parse(statusMapRaw) : {};
        statusMap[id] = {
          active: updates.active === true,
          updatedAt: nowIso,
        };
        localStorage.setItem('quickline_shop_status_map_v1', JSON.stringify(statusMap));
      } catch {}
    }

    try {
      localStorage.setItem('quickline_shop_branches_v1', JSON.stringify(this.state.branches));
    } catch {}
    this.persist();
    return true;
  }

  public toggleShopStatus(id: string): boolean {
    if (!this.isSuperAdmin()) return false;
    const current = this.getAllShopsRaw();
    const target = current.find((b) => b.id === id);
    if (!target || target.isMain) return false;
    const nextStatus = target.active === false; // If currently false, activate; else deactivate
    const nowIso = new Date().toISOString();
    this.updateShop(id, { active: nextStatus });

    if (nextStatus) {
      // Reactivate all associated Admin and Staff accounts for this shop so they can log in normally
      this.state.users = (this.state.users || []).map((u) => {
        const uEmail = (u.email || '').trim().toLowerCase();
        const isAdminOfShop = target.adminEmail && uEmail === target.adminEmail.trim().toLowerCase();
        const isStaffOfShop = u.shopId === id;
        if (isAdminOfShop || isStaffOfShop) {
          return { ...u, active: true, updatedAt: nowIso };
        }
        return u;
      });

      // If shop has an adminEmail configured, guarantee admin record exists and is active
      if (target.adminEmail) {
        const cleanEmail = target.adminEmail.trim().toLowerCase();
        const existingAdmin = (this.state.users || []).find(
          (u) => (u.email || '').trim().toLowerCase() === cleanEmail
        );
        if (!existingAdmin) {
          const cleanAdminName = (target.adminName || '').trim() || `${target.name} Admin`;
          const cleanPassword = target.adminPassword || '123456';
          const derivedUsername =
            cleanEmail.split('@')[0]?.replace(/[^a-z0-9_.-]/gi, '').toLowerCase() ||
            `admin_${Date.now()}`;
          const newAdminUser: UserStaff = {
            id: generateStableUniqueId('usr', cleanEmail),
            name: cleanAdminName,
            username: derivedUsername,
            email: cleanEmail,
            role: 'admin',
            password: cleanPassword,
            shopId: target.id,
            phone: target.phone || '',
            active: true,
            avatarColor: 'bg-purple-600',
            createdAt: nowIso.split('T')[0],
            updatedAt: nowIso,
          };
          this.state.users = [...this.state.users, newAdminUser];
        }
      }

      this.state.staff = this.state.users;
      this.persist();
      // NOTE: All previous shop data (products, customers, suppliers, sales, purchases, invoices, repairs, settings, opening balances, reports) remains intact and unchanged. No demo data is created.
    }

    if (!nextStatus && this.state.activeShopId === id) {
      const remainingMain = this.state.branches.find((b) => b.isMain && b.active !== false) || this.state.branches[0];
      if (remainingMain) {
        this.setActiveShop(remainingMain.id);
      }
    }
    return true;
  }

  public getShopDetails(id: string) {
    const isSuper = this.isSuperAdmin();
    const activeShopId = this.getActiveShopId();
    if (!isSuper && id !== activeShopId) {
      return null;
    }
    const shops = this.getAllShopsRaw();
    const shop = shops.find((s) => s.id === id);
    if (!shop) return null;
    const stats = this.getShopStats(id);
    const assignedUsers = (this.state.users || []).filter((u) => {
      const uEmail = (u.email || '').trim().toLowerCase();
      if (!isSuper && (u.role === 'super_admin' || uEmail === 'gdrasel04@gmail.com' || u.shopId === 'all')) {
        return false;
      }
      return u.shopId === id || (id === 'branch_1' && (!u.shopId || u.shopId === 'all'));
    });
    return {
      shop,
      stats,
      assignedUsers,
    };
  }

  public deleteShop(id: string): boolean {
    if (!this.isSuperAdmin()) return false;
    const current = this.getAllShopsRaw();
    const target = current.find((b) => b.id === id);
    if (!target || target.isMain || current.length <= 1) return false;

    // 1. Permanently remove the shop from branches
    this.recordDeletion({
      id: target.id,
      collection: 'branches',
      shopId: 'all',
      secondaryKey: target.name ? target.name.trim().toLowerCase() : undefined,
    });
    this.state.branches = current.filter((b) => b.id !== id);

    // 2. Remove its shop-scoped users/accounts (protecting Super Admin)
    const targetAdminEmail = (target.adminEmail || '').trim().toLowerCase();
    this.state.users = (this.state.users || []).filter((u) => {
      const uEmail = (u.email || '').trim().toLowerCase();
      const isSuper =
        u.role === 'super_admin' ||
        uEmail === 'gdrasel04@gmail.com' ||
        u.shopId === 'all' ||
        u.id === 'usr_1';
      if (isSuper) return true;
      if (u.shopId === id) return false;
      if (targetAdminEmail && uEmail === targetAdminEmail) return false;
      return true;
    });
    this.state.staff = this.state.users;

    // If the active user was one of the removed shop users, reset to super admin
    if (!this.state.users.some((u) => u.id === this.state.activeUserId)) {
      const superUser = this.state.users.find((u) => u.id === 'usr_1') || this.state.users[0];
      if (superUser) {
        this.state.activeUserId = superUser.id;
      }
    }

    // 3. Remove its shop-scoped business data according to the existing deletion architecture
    this.state.products = (this.state.products || []).filter((p) => p.shopId !== id);
    this.state.product_imei = (this.state.product_imei || []).filter((i) => i.shopId !== id);
    this.state.imeiPhones = (this.state.imeiPhones || []).filter((i) => i.shopId !== id);
    this.state.accessories = (this.state.accessories || []).filter((a) => a.shopId !== id);
    this.state.customers = (this.state.customers || []).filter((c) => c.shopId !== id);
    this.state.suppliers = (this.state.suppliers || []).filter((s) => s.shopId !== id);
    this.state.sales = (this.state.sales || []).filter((s) => s.shopId !== id);
    this.state.sale_items = (this.state.sale_items || []).filter((si) => si.shopId !== id);
    this.state.purchases = (this.state.purchases || []).filter((p) => p.shopId !== id);
    this.state.purchase_items = (this.state.purchase_items || []).filter((pi) => pi.shopId !== id);
    this.state.repairs = (this.state.repairs || []).filter((r) => r.shopId !== id);
    this.state.repairTickets = (this.state.repairTickets || []).filter((r) => r.shopId !== id);
    this.state.repair_parts = (this.state.repair_parts || []).filter((rp) => rp.shopId !== id);
    this.state.expenses = (this.state.expenses || []).filter((e) => e.shopId !== id);
    this.state.payments = (this.state.payments || []).filter((p) => p.shopId !== id);
    this.state.invoices = (this.state.invoices || []).filter((inv) => inv.shopId !== id);
    this.state.stock_movements = (this.state.stock_movements || []).filter((m) => m.shopId !== id);
    this.state.consignment_stocks = (this.state.consignment_stocks || []).filter((cs) => cs.shopId !== id);
    this.state.consignment_sales = (this.state.consignment_sales || []).filter((cs) => cs.shopId !== id);
    this.state.consignment_settlements = (this.state.consignment_settlements || []).filter((cs) => cs.shopId !== id);
    this.state.consignment_logs = (this.state.consignment_logs || []).filter((cl) => cl.shopId !== id);
    this.state.heldCarts = (this.state.heldCarts || []).filter((hc) => hc.shopId !== id);
    this.state.held_sales = (this.state.held_sales || []).filter((hc) => hc.shopId !== id);
    this.state.salesmen = (this.state.salesmen || []).filter((sm) => sm.shopId !== id);

    // 4. Reset activeShopId if the deleted shop was active
    if (this.state.activeShopId === id) {
      const remainingMain = this.state.branches.find((b) => b.isMain) || this.state.branches[0];
      this.state.activeShopId = remainingMain ? remainingMain.id : 'branch_1';
      try {
        localStorage.setItem('quickline_active_shop_id_v1', this.state.activeShopId);
      } catch {}
    }

    // 5. Clean up localStorage settings and permanently record deleted shop id
    try {
      localStorage.removeItem(`quickline_shop_settings_${id}_v1`);
      localStorage.setItem('quickline_shop_branches_v1', JSON.stringify(this.state.branches));
      const deletedRaw = localStorage.getItem('quickline_deleted_shops_v1');
      const deletedSet = new Set(deletedRaw ? JSON.parse(deletedRaw) : []);
      deletedSet.add(id);
      localStorage.setItem('quickline_deleted_shops_v1', JSON.stringify(Array.from(deletedSet)));
      const statusMapRaw = localStorage.getItem('quickline_shop_status_map_v1');
      if (statusMapRaw) {
        const statusMap = JSON.parse(statusMapRaw);
        delete statusMap[id];
        localStorage.setItem('quickline_shop_status_map_v1', JSON.stringify(statusMap));
      }
    } catch {}

    this.persist();
    return true;
  }

  /**
   * Identifies and permanently removes confirmed demo/sample data:
   * 1. Safely archives pre-cleanup backup to localStorage (quickline_pre_cleanup_backup_v1).
   * 2. Permanently removes confirmed demo users (DEMO_USER_EMAILS, DEMO_USERNAMES, DEMO_USER_NAMES).
   * 3. Permanently removes confirmed demo shops (non-main shops matching /demo|sample|test\s*branch|test\s*shop/i).
   * 4. Preserves all genuine business records:
   *    - Super Admin: gdrasel04@gmail.com
   *    - Primary Branch: branch_1 (Quick Line Phone - Sitra Main Branch)
   *    - Genuine customers, suppliers, inventory products, IMEI records, sales, and invoices.
   * 5. Records deletion markers for removed demo records to prevent cloud resurrecting.
   */
  public purgeConfirmedDemoData(): {
    backupCreated: boolean;
    purgedUsers: string[];
    purgedShops: string[];
    preservedUsers: string[];
    preservedShops: string[];
  } {
    // 1. Create safety backup before any deletion
    let backupCreated = false;
    try {
      const backupJSON = this.exportData();
      localStorage.setItem('quickline_pre_cleanup_backup_v1', backupJSON);
      localStorage.setItem('quickline_backup_before_demo_cleanup', new Date().toISOString());
      backupCreated = true;
    } catch (e) {
      console.warn('Backup before cleanup note:', e);
    }

    const purgedUsers: string[] = [];
    const purgedShops: string[] = [];
    const preservedUsers: string[] = [];
    const preservedShops: string[] = [];

    // 2. Identify confirmed demo staff users
    const allUsers = [...(this.state.users || [])];
    const demoUsersToRemove = allUsers.filter((u) => {
      if (!u) return false;
      const email = (u.email || '').trim().toLowerCase();
      const username = (u.username || '').trim().toLowerCase();
      const name = (u.name || '').trim().toLowerCase();

      // Permanent Super Admin protection
      if (email === 'gdrasel04@gmail.com' || u.id === 'usr_1') {
        preservedUsers.push(`${u.name} (${u.email}) [Super Admin]`);
        return false;
      }

      const isDemo =
        DEMO_USER_EMAILS.has(email) ||
        DEMO_USERNAMES.has(username) ||
        DEMO_USER_NAMES.has(name) ||
        (email.endsWith('@quicklinephone.com') && email !== 'sitra@quicklinephone.com');

      if (isDemo) {
        purgedUsers.push(`${u.name || username} (${u.email || u.id})`);
        return true;
      } else {
        preservedUsers.push(`${u.name || username} (${u.email || u.id})`);
        return false;
      }
    });

    if (demoUsersToRemove.length > 0) {
      for (const du of demoUsersToRemove) {
        this.recordDeletion({
          id: du.id,
          collection: 'users',
          shopId: du.shopId || 'all',
          secondaryKey: du.email ? du.email.trim().toLowerCase() : undefined,
        });
      }
      this.state.users = allUsers.filter((u) => !demoUsersToRemove.some((du) => du.id === u.id));
      this.state.users = sanitizeUsersList(this.state.users);
      this.state.staff = this.state.users;
      try {
        localStorage.setItem('quickline_users_v1', JSON.stringify(this.state.users));
      } catch {}
    }

    // 3. Identify confirmed demo shops
    const allShops = this.getAllShopsRaw();
    const demoShopsToRemove = allShops.filter((s) => {
      if (!s) return false;
      if (s.isMain || s.id === 'branch_1') {
        preservedShops.push(`${s.name} (${s.id}) [Headquarters Main Branch]`);
        return false;
      }
      const sName = (s.name || '').trim().toLowerCase();
      const sId = (s.id || '').trim().toLowerCase();
      const adminEmail = (s.adminEmail || '').trim().toLowerCase();

      const isConfirmedDemoShop =
        /^(demo|test|sample)\b/i.test(sName) ||
        /\b(demo\s*shop|test\s*branch|sample\s*store|test\s*shop)\b/i.test(sName) ||
        sId.startsWith('demo_') ||
        sId.startsWith('test_') ||
        DEMO_USER_EMAILS.has(adminEmail);

      if (isConfirmedDemoShop) {
        purgedShops.push(`${s.name} (${s.id})`);
        return true;
      } else {
        preservedShops.push(`${s.name} (${s.id})`);
        return false;
      }
    });

    for (const ds of demoShopsToRemove) {
      this.deleteShop(ds.id);
    }

    try {
      localStorage.setItem('quickline_demo_cleanup_done_v1', new Date().toISOString());
    } catch {}

    this.persist();

    return {
      backupCreated,
      purgedUsers,
      purgedShops,
      preservedUsers,
      preservedShops,
    };
  }

  // ==========================================
  // TABLE 18: SETTINGS
  // ==========================================

  public getShopSettings(targetShopId?: string): StoreSettings {
    const activeShopId = targetShopId || this.getActiveShopId();
    const shops = this.getAllShopsRaw();
    const fallbackShop: ShopBranch = {
      id: 'branch_1',
      name: 'Quick Line Phone - Sitra Main Branch',
      location: 'Sitra Industrial Area / Commercial Avenue, Bahrain',
      phone: '+973 3458 6629',
      crNumber: '154823-1',
      vatNumber: '200014582300002',
      active: true,
      isMain: true,
    };
    const mainShop: ShopBranch = shops.find((s) => s.isMain) || shops[0] || fallbackShop;
    const currentShop: ShopBranch =
      activeShopId === 'all'
        ? mainShop
        : (shops.find((s) => s.id === activeShopId) || mainShop);

    const isMainShop = currentShop.id === 'branch_1';
    let bSettings = currentShop.settings || {};

    // Check if per-shop local storage has saved settings
    try {
      const localShopSaved = localStorage.getItem(`quickline_shop_settings_${currentShop.id}_v1`);
      if (localShopSaved) {
        bSettings = { ...bSettings, ...JSON.parse(localShopSaved) };
      }
    } catch {}

    if (isMainShop) {
      const logoUrl =
        bSettings.logoUrl !== undefined
          ? bSettings.logoUrl
          : bSettings.logo !== undefined
          ? bSettings.logo
          : (this.state.settings?.logoUrl || this.state.settings?.logo || '');
      const qrCodeUrl =
        bSettings.qrCodeUrl !== undefined
          ? bSettings.qrCodeUrl
          : bSettings.qrCode !== undefined
          ? bSettings.qrCode
          : (this.state.settings?.qrCodeUrl || this.state.settings?.qrCode || '');

      const thermalWidth = bSettings.thermalWidth || this.state.settings?.thermalWidth || '80mm';
      const thermalLogoSize = bSettings.thermalLogoSize || this.state.settings?.thermalLogoSize || 'medium';
      const thermalLogoCustomWidthMm =
        typeof bSettings.thermalLogoCustomWidthMm === 'number'
          ? bSettings.thermalLogoCustomWidthMm
          : (typeof this.state.settings?.thermalLogoCustomWidthMm === 'number'
          ? this.state.settings.thermalLogoCustomWidthMm
          : 44);
      const thermalLogoCustomHeightMm =
        typeof bSettings.thermalLogoCustomHeightMm === 'number'
          ? bSettings.thermalLogoCustomHeightMm
          : (typeof this.state.settings?.thermalLogoCustomHeightMm === 'number'
          ? this.state.settings.thermalLogoCustomHeightMm
          : 18);
      const qrCodeSize =
        bSettings.qrCodeSize ||
        bSettings.thermalQrSize ||
        this.state.settings?.qrCodeSize ||
        this.state.settings?.thermalQrSize ||
        'medium';
      const thermalQrSize =
        bSettings.thermalQrSize ||
        bSettings.qrCodeSize ||
        this.state.settings?.thermalQrSize ||
        this.state.settings?.qrCodeSize ||
        'medium';
      const thermalQrCustomSizeMm =
        typeof bSettings.thermalQrCustomSizeMm === 'number'
          ? bSettings.thermalQrCustomSizeMm
          : (typeof this.state.settings?.thermalQrCustomSizeMm === 'number'
          ? this.state.settings.thermalQrCustomSizeMm
          : 24);
      const thermalLogoDarkness =
        typeof bSettings.thermalLogoDarkness === 'number'
          ? bSettings.thermalLogoDarkness
          : (typeof this.state.settings?.thermalLogoDarkness === 'number'
          ? this.state.settings.thermalLogoDarkness
          : 100);
      const thermalQrDarkness =
        typeof bSettings.thermalQrDarkness === 'number'
          ? bSettings.thermalQrDarkness
          : (typeof this.state.settings?.thermalQrDarkness === 'number'
          ? this.state.settings.thermalQrDarkness
          : 100);
      const thermalTextDarkness =
        typeof bSettings.thermalTextDarkness === 'number'
          ? bSettings.thermalTextDarkness
          : (typeof this.state.settings?.thermalTextDarkness === 'number'
          ? this.state.settings.thermalTextDarkness
          : 100);
      const thermalPrinterName =
        bSettings.thermalPrinterName || this.state.settings?.thermalPrinterName || 'Gainscha GA-E200I';
      const barcodePrinterName =
        bSettings.barcodePrinterName || this.state.settings?.barcodePrinterName || 'Zebra ZD220 / GK420t Label Printer';
      const directThermalPrint =
        bSettings.directThermalPrint !== undefined
          ? bSettings.directThermalPrint
          : (this.state.settings?.directThermalPrint ?? true);
      const directBarcodePrint =
        bSettings.directBarcodePrint !== undefined
          ? bSettings.directBarcodePrint
          : (this.state.settings?.directBarcodePrint ?? true);

      return {
        ...initialStoreSettings,
        ...this.state.settings,
        storeName: bSettings.storeName || bSettings.shopName || currentShop.name || this.state.settings.storeName,
        shopName: bSettings.shopName || bSettings.storeName || currentShop.name || this.state.settings.shopName,
        address: bSettings.address || bSettings.location || currentShop.location || this.state.settings.address,
        location: bSettings.location || bSettings.address || currentShop.location || this.state.settings.location,
        phone: bSettings.phone !== undefined ? bSettings.phone : (currentShop.phone || this.state.settings.phone),
        email: bSettings.email !== undefined ? bSettings.email : (currentShop.email || this.state.settings.email),
        crNumber: bSettings.crNumber !== undefined ? bSettings.crNumber : (currentShop.crNumber || this.state.settings.crNumber),
        vatNumber: bSettings.vatNumber !== undefined ? bSettings.vatNumber : (currentShop.vatNumber || this.state.settings.vatNumber),
        ...bSettings,
        thermalWidth,
        thermalLogoSize,
        thermalLogoCustomWidthMm,
        thermalLogoCustomHeightMm,
        qrCodeSize,
        thermalQrSize,
        thermalQrCustomSizeMm,
        thermalLogoDarkness,
        thermalQrDarkness,
        thermalTextDarkness,
        thermalPrinterName,
        barcodePrinterName,
        directThermalPrint,
        directBarcodePrint,
        cardFeeEnabled:
          typeof bSettings.cardFeeEnabled === 'boolean'
            ? bSettings.cardFeeEnabled
            : (typeof this.state.settings?.cardFeeEnabled === 'boolean' ? this.state.settings.cardFeeEnabled : false),
        cardFeePercentage:
          typeof bSettings.cardFeePercentage === 'number' && !isNaN(bSettings.cardFeePercentage)
            ? bSettings.cardFeePercentage
            : (typeof this.state.settings?.cardFeePercentage === 'number' ? this.state.settings.cardFeePercentage : 2.5),
        logoUrl,
        logo: logoUrl,
        qrCodeUrl,
        qrCode: qrCodeUrl,
      };
    }

    // Isolated shop-scoped settings for all other branches:
    // Strictly isolate branding, address, phone, email, CR/VAT, logo, payment QR, and invoice settings to this shop!
    const shopName = bSettings.shopName || bSettings.storeName || currentShop.name || '';
    const address = bSettings.address || bSettings.location || currentShop.location || '';
    const phone = bSettings.phone !== undefined ? bSettings.phone : (currentShop.phone || '');
    const email = bSettings.email !== undefined ? bSettings.email : (currentShop.email || '');
    const crNumber = bSettings.crNumber !== undefined ? bSettings.crNumber : (currentShop.crNumber || '');
    const vatNumber = bSettings.vatNumber !== undefined ? bSettings.vatNumber : (currentShop.vatNumber || '');
    const logoUrl = bSettings.logoUrl !== undefined ? bSettings.logoUrl : (bSettings.logo || '');
    const qrCodeUrl = bSettings.qrCodeUrl !== undefined ? bSettings.qrCodeUrl : (bSettings.qrCode || '');
    const invoiceFooter = bSettings.invoiceFooter !== undefined ? bSettings.invoiceFooter : (bSettings.receiptFooterText || '');
    const invoiceTermsAndConditions = bSettings.invoiceTermsAndConditions !== undefined ? bSettings.invoiceTermsAndConditions : '';
    const benefitPayIban = bSettings.benefitPayIban !== undefined ? bSettings.benefitPayIban : '';
    const vatEnabled = bSettings.vatEnabled !== undefined ? bSettings.vatEnabled : (bSettings.enableVat !== undefined ? bSettings.enableVat : true);
    const taxRate = typeof bSettings.taxRate === 'number' ? bSettings.taxRate : 10;
    const pricesIncludeTax = bSettings.pricesIncludeTax ?? true;
    const invoiceTheme = (bSettings.invoiceTheme as any) || 'green';
    const thermalWidth = (bSettings.thermalWidth as any) || '80mm';
    const thermalLogoSize = (bSettings.thermalLogoSize as any) || 'medium';
    const thermalLogoCustomWidthMm = typeof bSettings.thermalLogoCustomWidthMm === 'number' ? bSettings.thermalLogoCustomWidthMm : 44;
    const thermalLogoCustomHeightMm = typeof bSettings.thermalLogoCustomHeightMm === 'number' ? bSettings.thermalLogoCustomHeightMm : 18;
    const qrCodeSize = (bSettings.qrCodeSize as any) || (bSettings.thermalQrSize as any) || 'medium';
    const thermalQrSize = (bSettings.thermalQrSize as any) || (bSettings.qrCodeSize as any) || 'medium';
    const thermalQrCustomSizeMm = typeof bSettings.thermalQrCustomSizeMm === 'number' ? bSettings.thermalQrCustomSizeMm : 24;
    const thermalLogoDarkness = typeof bSettings.thermalLogoDarkness === 'number' ? bSettings.thermalLogoDarkness : 100;
    const thermalQrDarkness = typeof bSettings.thermalQrDarkness === 'number' ? bSettings.thermalQrDarkness : 100;
    const thermalTextDarkness = typeof bSettings.thermalTextDarkness === 'number' ? bSettings.thermalTextDarkness : 100;
    const thermalPrinterName = bSettings.thermalPrinterName || 'Gainscha GA-E200I';
    const barcodePrinterName = bSettings.barcodePrinterName || 'Zebra ZD220 / GK420t Label Printer';
    const a4PrinterName = bSettings.a4PrinterName || 'Standard A4 Laser / Inkjet Printer';
    const directThermalPrint = bSettings.directThermalPrint ?? true;
    const directBarcodePrint = bSettings.directBarcodePrint ?? true;
    const whatsappBusinessPhone = bSettings.whatsappBusinessPhone !== undefined ? bSettings.whatsappBusinessPhone : (phone || '');
    const whatsappCustomMessage = bSettings.whatsappCustomMessage !== undefined ? bSettings.whatsappCustomMessage : '';
    const whatsappApiEnabled = bSettings.whatsappApiEnabled ?? false;
    const whatsappPhoneNumberId = bSettings.whatsappPhoneNumberId || '';
    const whatsappBusinessAccountId = bSettings.whatsappBusinessAccountId || '';
    const whatsappAccessToken = bSettings.whatsappAccessToken || '';
    const whatsappAutoDownloadPdf = bSettings.whatsappAutoDownloadPdf ?? true;
    const whatsappCopyImageToClipboard = bSettings.whatsappCopyImageToClipboard ?? true;
    const autoPrintReceipt = bSettings.autoPrintReceipt ?? true;
    const lowStockAlertThreshold = typeof bSettings.lowStockAlertThreshold === 'number' ? bSettings.lowStockAlertThreshold : 5;
    const enableSound = bSettings.enableSound ?? true;
    const tagline = bSettings.tagline !== undefined ? bSettings.tagline : '';

    return {
      ...initialStoreSettings,
      currency: 'BHD',
      currencySymbol: 'BD',
      autoPrintReceipt,
      lowStockAlertThreshold,
      enableSound,
      ...bSettings,
      thermalWidth,
      thermalPrinterName,
      barcodePrinterName,
      a4PrinterName,
      directThermalPrint,
      directBarcodePrint,
      storeName: shopName,
      shopName,
      tagline,
      address,
      location: address,
      phone,
      email,
      crNumber,
      vatNumber,
      vatEnabled,
      enableVat: vatEnabled,
      logoUrl,
      logo: logoUrl,
      qrCodeUrl,
      qrCode: qrCodeUrl,
      qrCodeSize,
      thermalQrSize,
      thermalQrCustomSizeMm,
      thermalLogoSize,
      thermalLogoCustomWidthMm,
      thermalLogoCustomHeightMm,
      thermalLogoDarkness,
      thermalQrDarkness,
      thermalTextDarkness,
      taxRate,
      pricesIncludeTax,
      receiptFooterText: invoiceFooter,
      invoiceFooter,
      invoiceTermsAndConditions,
      benefitPayIban,
      whatsappBusinessPhone,
      whatsappApiEnabled,
      whatsappPhoneNumberId,
      whatsappBusinessAccountId,
      whatsappAccessToken,
      whatsappAutoDownloadPdf,
      whatsappCopyImageToClipboard,
      whatsappCustomMessage,
      invoiceTheme,
      cardFeeEnabled: typeof bSettings.cardFeeEnabled === 'boolean' ? bSettings.cardFeeEnabled : false,
      cardFeePercentage:
        typeof bSettings.cardFeePercentage === 'number' && !isNaN(bSettings.cardFeePercentage)
          ? bSettings.cardFeePercentage
          : 2.5,
    };
  }

  public getSettings(): StoreSettings {
    return this.getShopSettings();
  }

  public updateSettings(settings: Partial<StoreSettings>, targetShopId?: string) {
    const rawTargetShopId = targetShopId || this.getActiveShopId();
    const shops = this.getAllShopsRaw();
    const fallbackShop: ShopBranch = {
      id: 'branch_1',
      name: 'Quick Line Phone - Sitra Main Branch',
      location: 'Sitra Industrial Area / Commercial Avenue, Bahrain',
      phone: '+973 3458 6629',
      crNumber: '154823-1',
      vatNumber: '200014582300002',
      active: true,
      isMain: true,
    };
    const mainShop: ShopBranch = shops.find((s) => s.isMain) || shops[0] || fallbackShop;
    const resolvedShopId = (rawTargetShopId === 'all' || !rawTargetShopId) ? mainShop.id : rawTargetShopId;

    let targetShop = shops.find((s) => s.id === resolvedShopId);
    if (!targetShop) {
      targetShop = {
        id: resolvedShopId,
        name: settings.shopName || settings.storeName || `Shop ${resolvedShopId}`,
        location: settings.address || settings.location || 'Branch Location',
        phone: settings.phone || '',
        email: settings.email || '',
        crNumber: settings.crNumber || '',
        vatNumber: settings.vatNumber || '',
        active: true,
        isMain: resolvedShopId === 'branch_1',
      };
      shops.push(targetShop);
    }
    const shopId = targetShop.id;
    const isMainShop = shopId === 'branch_1';

    // 1. Fetch complete existing settings for this shop (resolves defaults + dedicated localStorage + branch)
    const existingSettings = this.getShopSettings(shopId);

    // 2. Identity fields resolution: only overwrite if explicitly provided and not undefined
    const cleanShopName =
      settings.shopName !== undefined
        ? settings.shopName.trim()
        : settings.storeName !== undefined
        ? settings.storeName.trim()
        : (existingSettings.shopName || existingSettings.storeName || targetShop.name || '');

    const cleanAddress =
      settings.address !== undefined
        ? settings.address.trim()
        : settings.location !== undefined
        ? settings.location.trim()
        : (existingSettings.address || existingSettings.location || targetShop.location || '');

    const cleanPhone =
      settings.phone !== undefined
        ? settings.phone.trim()
        : (existingSettings.phone !== undefined ? existingSettings.phone : (targetShop.phone || ''));

    const cleanEmail =
      settings.email !== undefined
        ? settings.email.trim()
        : (existingSettings.email !== undefined ? existingSettings.email : (targetShop.email || ''));

    const cleanCrNumber =
      settings.crNumber !== undefined
        ? settings.crNumber.trim()
        : (existingSettings.crNumber !== undefined ? existingSettings.crNumber : (targetShop.crNumber || ''));

    const cleanVatNumber =
      settings.vatNumber !== undefined
        ? settings.vatNumber.trim()
        : (existingSettings.vatNumber !== undefined ? existingSettings.vatNumber : (targetShop.vatNumber || ''));

    const cleanTagline =
      settings.tagline !== undefined
        ? settings.tagline.trim()
        : (existingSettings.tagline !== undefined ? existingSettings.tagline : '');

    // 3. Logo and Payment QR resolution: preserve existing if undefined
    const cleanLogoUrl =
      settings.logoUrl !== undefined
        ? settings.logoUrl
        : settings.logo !== undefined
        ? settings.logo
        : (existingSettings.logoUrl !== undefined ? existingSettings.logoUrl : (existingSettings.logo || ''));

    const cleanQrCodeUrl =
      settings.qrCodeUrl !== undefined
        ? settings.qrCodeUrl
        : settings.qrCode !== undefined
        ? settings.qrCode
        : (existingSettings.qrCodeUrl !== undefined ? existingSettings.qrCodeUrl : (existingSettings.qrCode || ''));

    // 4. Receipt / Invoice footer, terms & BenefitPay
    const cleanReceiptFooter =
      settings.invoiceFooter !== undefined
        ? settings.invoiceFooter
        : settings.receiptFooterText !== undefined
        ? settings.receiptFooterText
        : (existingSettings.invoiceFooter ?? existingSettings.receiptFooterText ?? '');

    const cleanTerms =
      settings.invoiceTermsAndConditions !== undefined
        ? settings.invoiceTermsAndConditions
        : (existingSettings.invoiceTermsAndConditions ?? '');

    const cleanBenefitPayIban =
      settings.benefitPayIban !== undefined
        ? settings.benefitPayIban.trim()
        : (existingSettings.benefitPayIban || '');

    // 5. VAT config
    const cleanVatEnabled =
      typeof settings.vatEnabled === 'boolean'
        ? settings.vatEnabled
        : typeof settings.enableVat === 'boolean'
        ? settings.enableVat
        : (existingSettings.vatEnabled ?? existingSettings.enableVat ?? true);

    const cleanTaxRate =
      typeof settings.taxRate === 'number'
        ? settings.taxRate
        : (typeof existingSettings.taxRate === 'number' ? existingSettings.taxRate : 10);

    const cleanPricesIncludeTax =
      typeof settings.pricesIncludeTax === 'boolean'
        ? settings.pricesIncludeTax
        : (existingSettings.pricesIncludeTax ?? true);

    // Card POS Surcharge Fee
    const cleanCardFeeEnabled =
      typeof settings.cardFeeEnabled === 'boolean'
        ? settings.cardFeeEnabled
        : (existingSettings.cardFeeEnabled ?? false);

    const cleanCardFeePercentage =
      typeof settings.cardFeePercentage === 'number' && !isNaN(settings.cardFeePercentage) && settings.cardFeePercentage >= 0
        ? settings.cardFeePercentage
        : (typeof existingSettings.cardFeePercentage === 'number' ? existingSettings.cardFeePercentage : 2.5);

    // 6. Update ShopBranch identity
    targetShop.name = cleanShopName;
    targetShop.location = cleanAddress;
    targetShop.phone = cleanPhone;
    targetShop.email = cleanEmail;
    targetShop.crNumber = cleanCrNumber;
    targetShop.vatNumber = cleanVatNumber;
    targetShop.logo = cleanLogoUrl;
    targetShop.logoUrl = cleanLogoUrl;
    targetShop.updatedAt = new Date().toISOString();

    // 7. Assemble updated settings
    const updatedShopSettings: StoreSettings = {
      ...existingSettings,
      ...settings,
      storeName: cleanShopName,
      shopName: cleanShopName,
      tagline: cleanTagline,
      address: cleanAddress,
      location: cleanAddress,
      phone: cleanPhone,
      email: cleanEmail,
      crNumber: cleanCrNumber,
      vatNumber: cleanVatNumber,
      vatEnabled: cleanVatEnabled,
      enableVat: cleanVatEnabled,
      taxRate: cleanTaxRate,
      pricesIncludeTax: cleanPricesIncludeTax,
      logoUrl: cleanLogoUrl,
      logo: cleanLogoUrl,
      qrCodeUrl: cleanQrCodeUrl,
      qrCode: cleanQrCodeUrl,
      receiptFooterText: cleanReceiptFooter,
      invoiceFooter: cleanReceiptFooter,
      invoiceTermsAndConditions: cleanTerms,
      benefitPayIban: cleanBenefitPayIban,
      cardFeeEnabled: cleanCardFeeEnabled,
      cardFeePercentage: cleanCardFeePercentage,
      updatedAt: new Date().toISOString(),
    };

    targetShop.settings = updatedShopSettings;

    // 8. Update branches array in state
    this.state.branches = shops.map((s) => (s.id === targetShop.id ? { ...targetShop, settings: updatedShopSettings } : s));
    if (!this.state.branches.some((s) => s.id === targetShop.id)) {
      this.state.branches.push({ ...targetShop, settings: updatedShopSettings });
    }

    // 9. Persist to localStorage
    try {
      localStorage.setItem('quickline_shop_branches_v1', JSON.stringify(this.state.branches));
      localStorage.setItem(`quickline_shop_settings_${shopId}_v1`, JSON.stringify(updatedShopSettings));

      if (isMainShop) {
        this.state.settings = {
          ...this.state.settings,
          ...updatedShopSettings,
        };
        localStorage.setItem('quickline_phone_settings_v1', JSON.stringify(this.state.settings));
        if (settings.whatsappBusinessPhone !== undefined) {
          localStorage.setItem('quickline_whatsapp_test_phone_v1', updatedShopSettings.whatsappBusinessPhone || '');
        }
        if (settings.invoiceFooter !== undefined || settings.receiptFooterText !== undefined) {
          localStorage.setItem('quickline_invoice_footer_v1', cleanReceiptFooter);
        }
        if (settings.invoiceTermsAndConditions !== undefined) {
          localStorage.setItem('quickline_invoice_terms_v1', cleanTerms);
        }
        if (settings.qrCodeUrl !== undefined || settings.qrCode !== undefined) {
          localStorage.setItem('quickline_qr_code_url_v1', cleanQrCodeUrl);
        }
        if (settings.cardFeeEnabled !== undefined) {
          localStorage.setItem('quickline_card_fee_enabled_v1', String(cleanCardFeeEnabled));
        }
        if (settings.cardFeePercentage !== undefined) {
          localStorage.setItem('quickline_card_fee_percentage_v1', String(cleanCardFeePercentage));
        }
      }
    } catch (err) {
      console.error('Error saving shop-scoped settings', err);
    }

    this.persist();
  }

  // ==========================================
  // ACCESSORIES (Compatibility module)
  // ==========================================

  public getAccessories(): AccessoryItem[] {
    return this.getState().accessories;
  }

  public addAccessory(acc: Omit<AccessoryItem, 'id' | 'createdAt'>): AccessoryItem {
    const cleanBarcode = (acc.barcode || '').trim() || this.generateUniqueBarcode();
    const cleanWarranty = acc.warranty !== undefined ? acc.warranty.trim() || undefined : undefined;
    const assignedShopId = this.isSuperAdmin()
      ? (acc.shopId || this.resolveNewItemShopId())
      : this.getActiveShopId();
    const nowIso = new Date().toISOString();
    const newAcc: AccessoryItem = {
      ...acc,
      barcode: cleanBarcode,
      warranty: cleanWarranty,
      shopId: assignedShopId,
      id: generateStableUniqueId('acc', cleanBarcode),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.state.accessories = [newAcc, ...this.state.accessories];

    // Mirror to general products table without creating duplicate products
    const existingProd = this.state.products.find(
      (p) =>
        (p.barcode && p.barcode.trim().toLowerCase() === cleanBarcode.toLowerCase()) ||
        (p.sku && p.sku.trim().toLowerCase() === cleanBarcode.toLowerCase()) ||
        p.name.trim().toLowerCase() === acc.name.trim().toLowerCase()
    );

    if (existingProd) {
      this.updateProduct(existingProd.id, {
        barcode: existingProd.barcode || cleanBarcode,
        purchasePrice: acc.costPrice,
        costPrice: acc.costPrice,
        sellingPrice: acc.retailPrice,
        quantity: (existingProd.stock || 0) + (acc.stockQty || 0),
        stock: (existingProd.stock || 0) + (acc.stockQty || 0),
        location: acc.shelfLocation || existingProd.location,
        ...(cleanWarranty !== undefined ? { warranty: cleanWarranty } : {}),
      });
      newAcc.productId = existingProd.id;
    } else {
      const createdProd = this.addProduct({
        sku: cleanBarcode,
        code: cleanBarcode,
        barcode: cleanBarcode,
        name: acc.name,
        category: 'accessories',
        brand: acc.brand,
        purchasePrice: acc.costPrice,
        costPrice: acc.costPrice,
        sellingPrice: acc.retailPrice,
        wholesalePrice: acc.wholesalePrice ?? acc.retailPrice * 0.85,
        quantity: acc.stockQty,
        stock: acc.stockQty,
        minimumStock: acc.reorderLevel,
        reorderLevel: acc.reorderLevel,
        warranty: cleanWarranty,
        unit: 'pcs',
        hasImei: false,
        productType: 'accessory',
        location: acc.shelfLocation,
      });
      newAcc.productId = createdProd.id;
    }

    this.persist();
    return newAcc;
  }

  public updateAccessory(id: string, updates: Partial<AccessoryItem>) {
    const existing = this.state.accessories.find((a) => a.id === id);
    if (!existing || !this.isItemAccessible(existing.shopId)) return;
    if (!this.isSuperAdmin()) delete updates.shopId;

    let targetAcc: AccessoryItem | undefined;
    this.state.accessories = this.state.accessories.map((a) => {
      if (a.id !== id) return a;
      const next: AccessoryItem = {
        ...a,
        ...updates,
        ...(updates.warranty !== undefined ? { warranty: updates.warranty.trim() || undefined } : {}),
        updatedAt: new Date().toISOString(),
      };
      targetAcc = next;
      return next;
    });

    if (targetAcc) {
      const linkedProd = this.state.products.find(
        (p) =>
          (targetAcc!.productId && p.id === targetAcc!.productId) ||
          (p.barcode && p.barcode.trim().toLowerCase() === targetAcc!.barcode.trim().toLowerCase()) ||
          p.name.trim().toLowerCase() === targetAcc!.name.trim().toLowerCase()
      );
      if (linkedProd) {
        const prodUpdates: Partial<Product> = {};
        if (updates.name !== undefined) prodUpdates.name = targetAcc.name;
        if (updates.brand !== undefined) prodUpdates.brand = targetAcc.brand;
        if (updates.barcode !== undefined) prodUpdates.barcode = targetAcc.barcode;
        if (updates.costPrice !== undefined) {
          prodUpdates.costPrice = targetAcc.costPrice;
          prodUpdates.purchasePrice = targetAcc.costPrice;
        }
        if (updates.retailPrice !== undefined) prodUpdates.sellingPrice = targetAcc.retailPrice;
        if (updates.stockQty !== undefined) {
          prodUpdates.stock = targetAcc.stockQty;
          prodUpdates.quantity = targetAcc.stockQty;
        }
        if (updates.shelfLocation !== undefined) prodUpdates.location = targetAcc.shelfLocation;
        if (updates.warranty !== undefined) prodUpdates.warranty = targetAcc.warranty;
        if (Object.keys(prodUpdates).length > 0) {
          this.updateProduct(linkedProd.id, prodUpdates);
        }
      }
    }
    this.persist();
  }

  public deleteAccessory(id: string) {
    const existing = this.state.accessories.find((a) => a.id === id);
    if (!existing || !this.isItemAccessible(existing.shopId)) return;
    const accShopId = existing.shopId || this.getActiveShopId() || 'branch_1';
    this.recordDeletion({
      id: existing.id,
      collection: 'accessories',
      shopId: accShopId,
      secondaryKey: existing.barcode || (existing.name ? existing.name.trim().toLowerCase() : undefined),
    });
    this.state.accessories = this.state.accessories.filter((a) => a.id !== id);
    this.persist();
  }

  public restockAccessory(id: string, qtyToAdd: number) {
    const existing = this.state.accessories.find((a) => a.id === id);
    if (!existing || !this.isItemAccessible(existing.shopId)) return;
    this.state.accessories = this.state.accessories.map((a) =>
      a.id === id ? { ...a, stockQty: a.stockQty + qtyToAdd } : a
    );
    this.persist();
  }

  // Cloud and backup helpers
  public updateCloudConfig(config: Partial<CloudDatabaseConfig>) {
    this.state.cloudConfig = { ...this.state.cloudConfig, ...config };
    this.persist();
  }

  public exportFullBackupJSON(): string {
    const backupStr = this.isSuperAdmin()
      ? JSON.stringify(this.state, null, 2)
      : JSON.stringify(this.getState(), null, 2);
    try {
      localStorage.setItem('quickline_latest_backup_recovery_v1', JSON.stringify(this.state, null, 2));
    } catch {
      // ignore
    }
    return backupStr;
  }

  public exportData(): string {
    return this.exportFullBackupJSON();
  }

  public importFullBackupJSON(jsonStr: string): boolean {
    if (!this.isAdmin() && !this.isSuperAdmin()) {
      return false;
    }
    try {
      const parsed = JSON.parse(jsonStr);
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Invalid Quick Line Phone backup schema');
      }

      if (this.isSuperAdmin()) {
        if (!parsed.products || !parsed.sales || !parsed.settings) {
          throw new Error('Invalid Quick Line Phone backup schema');
        }
        const imeiList = parsed.product_imei || parsed.imeiPhones || [];
        const repList = parsed.repairs || parsed.repairTickets || [];
        const userList = sanitizeUsersList(parsed.users || parsed.staff || initialStaff);
        const validActiveUserId = userList.some((u) => u.id === parsed.activeUserId)
          ? parsed.activeUserId
          : (userList[0]?.id || 'usr_1');

        this.state = {
          products: parsed.products,
          product_categories: parsed.product_categories || initialCategories,
          product_brands: parsed.product_brands || initialBrands,
          product_imei: imeiList,
          purchases: parsed.purchases || [],
          purchase_items: parsed.purchase_items || [],
          sales: parsed.sales || [],
          sale_items: parsed.sale_items || [],
          customers: parsed.customers || [],
          suppliers: parsed.suppliers || [],
          repairs: repList,
          repair_parts: parsed.repair_parts || [],
          expenses: parsed.expenses || [],
          payments: parsed.payments || [],
          invoices: parsed.invoices || [],
          users: userList,
          stock_movements: parsed.stock_movements || [],
          settings: parsed.settings || initialStoreSettings,
          salesmen: parsed.salesmen || [],
          cashOpeningBalance: parsed.cashOpeningBalance || 0,
          bankOpeningBalance: parsed.bankOpeningBalance || 0,
          cashOpeningBalanceSetBy: parsed.cashOpeningBalanceSetBy || '',
          bankOpeningBalanceSetBy: parsed.bankOpeningBalanceSetBy || '',
          cashOpeningBalanceDate: parsed.cashOpeningBalanceDate || '',
          bankOpeningBalanceDate: parsed.bankOpeningBalanceDate || '',

          imeiPhones: imeiList,
          repairTickets: repList,
          staff: userList,
          accessories: parsed.accessories || [],
          cloudConfig: parsed.cloudConfig || initialCloudConfig,
          activeUserId: validActiveUserId,
          heldCarts: Array.isArray(parsed.heldCarts)
            ? parsed.heldCarts
            : Array.isArray(parsed.held_sales)
            ? parsed.held_sales
            : [],
          held_sales: Array.isArray(parsed.heldCarts)
            ? parsed.heldCarts
            : Array.isArray(parsed.held_sales)
            ? parsed.held_sales
            : [],
          consignment_stocks: Array.isArray(parsed.consignment_stocks) ? parsed.consignment_stocks : [],
          consignment_sales: Array.isArray(parsed.consignment_sales) ? parsed.consignment_sales : [],
          consignment_settlements: Array.isArray(parsed.consignment_settlements) ? parsed.consignment_settlements : [],
          consignment_logs: Array.isArray(parsed.consignment_logs) ? parsed.consignment_logs : [],
        };
        this.persist();
        try {
          localStorage.setItem('quickline_latest_backup_recovery_v1', jsonStr);
        } catch {
          // ignore
        }
        return true;
      }

      // Shop Admin Restore: restores their assigned shop's records without touching other shops' data
      const shopId = this.getActiveShopId();
      const filterOther = <T extends { shopId?: string }>(arr: T[] | undefined): T[] =>
        (arr || []).filter((item) => item.shopId && item.shopId !== shopId);
      const tagShop = (arr: any[] | undefined): any[] =>
        (arr || []).map((item) => ({ ...item, shopId }));

      const imeiList = parsed.product_imei || parsed.imeiPhones || [];
      const repList = parsed.repairs || parsed.repairTickets || [];

      if (Array.isArray(parsed.products)) {
        this.state.products = [...filterOther(this.state.products), ...tagShop(parsed.products)] as Product[];
      }
      if (Array.isArray(imeiList)) {
        this.state.product_imei = [...filterOther(this.state.product_imei), ...tagShop(imeiList)] as ProductIMEI[];
        this.state.imeiPhones = this.state.product_imei;
      }
      if (Array.isArray(parsed.purchases)) {
        this.state.purchases = [...filterOther(this.state.purchases), ...tagShop(parsed.purchases)] as PurchaseOrder[];
      }
      if (Array.isArray(parsed.purchase_items)) {
        this.state.purchase_items = [...filterOther(this.state.purchase_items), ...tagShop(parsed.purchase_items)] as PurchaseItem[];
      }
      if (Array.isArray(parsed.sales)) {
        this.state.sales = [...filterOther(this.state.sales), ...tagShop(parsed.sales)] as Sale[];
      }
      if (Array.isArray(parsed.sale_items)) {
        this.state.sale_items = [...filterOther(this.state.sale_items), ...tagShop(parsed.sale_items)] as SaleItemRecord[];
      }
      if (Array.isArray(parsed.customers)) {
        this.state.customers = [...filterOther(this.state.customers), ...tagShop(parsed.customers)] as Customer[];
      }
      if (Array.isArray(parsed.suppliers)) {
        this.state.suppliers = [...filterOther(this.state.suppliers), ...tagShop(parsed.suppliers)] as Supplier[];
      }
      if (Array.isArray(repList)) {
        this.state.repairs = [...filterOther(this.state.repairs), ...tagShop(repList)] as RepairTicket[];
        this.state.repairTickets = this.state.repairs;
      }
      if (Array.isArray(parsed.repair_parts)) {
        this.state.repair_parts = [...filterOther(this.state.repair_parts), ...tagShop(parsed.repair_parts)] as RepairPartRecord[];
      }
      if (Array.isArray(parsed.expenses)) {
        this.state.expenses = [...filterOther(this.state.expenses), ...tagShop(parsed.expenses)] as Expense[];
      }
      if (Array.isArray(parsed.payments)) {
        this.state.payments = [...filterOther(this.state.payments), ...tagShop(parsed.payments)] as PaymentTransaction[];
      }
      if (Array.isArray(parsed.invoices)) {
        this.state.invoices = [...filterOther(this.state.invoices), ...tagShop(parsed.invoices)] as InvoiceRecord[];
      }
      if (Array.isArray(parsed.accessories)) {
        this.state.accessories = [...filterOther(this.state.accessories), ...tagShop(parsed.accessories)] as AccessoryItem[];
      }
      if (Array.isArray(parsed.stock_movements)) {
        this.state.stock_movements = [...filterOther(this.state.stock_movements), ...tagShop(parsed.stock_movements)] as StockMovement[];
      }
      if (Array.isArray(parsed.salesmen)) {
        this.state.salesmen = [...filterOther(this.state.salesmen), ...tagShop(parsed.salesmen)] as Salesman[];
      }
      if (parsed.settings && typeof parsed.settings === 'object') {
        this.updateSettings(parsed.settings, shopId);
      }
      this.persist();
      try {
        localStorage.setItem('quickline_latest_backup_recovery_v1', JSON.stringify(this.state, null, 2));
      } catch {
        // ignore
      }
      return true;
    } catch (err) {
      console.error('Import backup failed:', err);
      return false;
    }
  }

  public importData(jsonStr: string): boolean {
    return this.importFullBackupJSON(jsonStr);
  }

  public resetToDefaultSeed() {
    return this.resetToFactory();
  }

  public resetToFactory(): boolean {
    const activeUser = this.getActiveUser();
    const email = (activeUser?.email || '').trim().toLowerCase();
    if (email !== 'gdrasel04@gmail.com') {
      console.warn('Unauthorized: Factory Reset is available only to gdrasel04@gmail.com');
      return false;
    }

    // Retrieve the latest valid backup or valid state as the recovery source
    let recoveryState: any = null;
    try {
      const savedBackup = localStorage.getItem('quickline_latest_backup_recovery_v1');
      if (savedBackup) {
        recoveryState = JSON.parse(savedBackup);
      }
    } catch {
      recoveryState = null;
    }

    if (!recoveryState || typeof recoveryState !== 'object') {
      try {
        const savedState = localStorage.getItem(STORAGE_KEY);
        if (savedState) {
          recoveryState = JSON.parse(savedState);
        }
      } catch {
        recoveryState = null;
      }
    }

    if (!recoveryState || typeof recoveryState !== 'object') {
      recoveryState = this.state;
    }

    // Preserve the latest backup as the permanent recovery source in localStorage
    if (recoveryState) {
      try {
        localStorage.setItem('quickline_latest_backup_recovery_v1', JSON.stringify(recoveryState, null, 2));
      } catch {
        // ignore
      }
    }

    // Restore the latest valid backup/state without demo/seed data
    // Do NOT restore demo/seed data (initialProducts, initialCustomers, initialSuppliers, initialIMEIPhones, etc.)
    const imeiList = Array.isArray(recoveryState.product_imei)
      ? recoveryState.product_imei
      : Array.isArray(recoveryState.imeiPhones)
      ? recoveryState.imeiPhones
      : [];

    const repList = Array.isArray(recoveryState.repairs)
      ? recoveryState.repairs
      : Array.isArray(recoveryState.repairTickets)
      ? recoveryState.repairTickets
      : [];

    const existingUsers = Array.isArray(recoveryState.users)
      ? recoveryState.users
      : Array.isArray(recoveryState.staff)
      ? recoveryState.staff
      : Array.isArray(this.state.users)
      ? this.state.users
      : [];

    const sanitizedUsers = sanitizeUsersList(existingUsers);
    if (!sanitizedUsers.some((u) => (u.email || '').trim().toLowerCase() === 'gdrasel04@gmail.com')) {
      sanitizedUsers.unshift({
        id: 'usr_1',
        name: 'Super Admin',
        username: 'rasel',
        email: 'gdrasel04@gmail.com',
        phone: '+973 3998 7412',
        role: 'super_admin',
        active: true,
        createdAt: '2024-01-01',
      });
    }

    const branchesList = Array.isArray(recoveryState.branches) && recoveryState.branches.length > 0
      ? recoveryState.branches
      : Array.isArray(this.state.branches) && this.state.branches.length > 0
      ? this.state.branches
      : [
          {
            id: 'branch_1',
            name: 'Quick Line Phone - Sitra Main Branch',
            location: 'Sitra Industrial Area / Commercial Avenue, Bahrain',
            phone: '+973 3458 6629',
            crNumber: '154823-1',
            vatNumber: '200014582300002',
            isMain: true,
            active: true,
            createdAt: '2024-01-01',
          },
        ];

    this.state = {
      products: Array.isArray(recoveryState.products) ? recoveryState.products : [],
      product_categories: Array.isArray(recoveryState.product_categories) ? recoveryState.product_categories : [],
      product_brands: Array.isArray(recoveryState.product_brands) ? recoveryState.product_brands : [],
      product_imei: imeiList,
      purchases: Array.isArray(recoveryState.purchases) ? recoveryState.purchases : [],
      purchase_items: Array.isArray(recoveryState.purchase_items) ? recoveryState.purchase_items : [],
      sales: Array.isArray(recoveryState.sales) ? recoveryState.sales : [],
      sale_items: Array.isArray(recoveryState.sale_items) ? recoveryState.sale_items : [],
      customers: Array.isArray(recoveryState.customers) ? recoveryState.customers : [],
      suppliers: Array.isArray(recoveryState.suppliers) ? recoveryState.suppliers : [],
      repairs: repList,
      repair_parts: Array.isArray(recoveryState.repair_parts) ? recoveryState.repair_parts : [],
      expenses: Array.isArray(recoveryState.expenses) ? recoveryState.expenses : [],
      payments: Array.isArray(recoveryState.payments) ? recoveryState.payments : [],
      invoices: Array.isArray(recoveryState.invoices) ? recoveryState.invoices : [],
      users: sanitizedUsers,
      stock_movements: Array.isArray(recoveryState.stock_movements) ? recoveryState.stock_movements : [],
      settings: recoveryState.settings || this.state.settings || initialStoreSettings,
      salesmen: Array.isArray(recoveryState.salesmen) ? recoveryState.salesmen : [],
      cashOpeningBalance: recoveryState.cashOpeningBalance || 0,
      bankOpeningBalance: recoveryState.bankOpeningBalance || 0,
      cashOpeningBalanceSetBy: recoveryState.cashOpeningBalanceSetBy || '',
      bankOpeningBalanceSetBy: recoveryState.bankOpeningBalanceSetBy || '',
      cashOpeningBalanceDate: recoveryState.cashOpeningBalanceDate || '',
      bankOpeningBalanceDate: recoveryState.bankOpeningBalanceDate || '',

      imeiPhones: imeiList,
      repairTickets: repList,
      staff: sanitizedUsers,
      accessories: Array.isArray(recoveryState.accessories) ? recoveryState.accessories : [],
      cloudConfig: recoveryState.cloudConfig || this.state.cloudConfig || initialCloudConfig,
      activeUserId: 'usr_1',
      heldCarts: Array.isArray(recoveryState.heldCarts) ? recoveryState.heldCarts : [],
      held_sales: Array.isArray(recoveryState.held_sales) ? recoveryState.held_sales : [],
      consignment_stocks: Array.isArray(recoveryState.consignment_stocks) ? recoveryState.consignment_stocks : [],
      consignment_sales: Array.isArray(recoveryState.consignment_sales) ? recoveryState.consignment_sales : [],
      consignment_settlements: Array.isArray(recoveryState.consignment_settlements) ? recoveryState.consignment_settlements : [],
      consignment_logs: Array.isArray(recoveryState.consignment_logs) ? recoveryState.consignment_logs : [],
      branches: branchesList,
      activeShopId: recoveryState.activeShopId || this.state.activeShopId || 'branch_1',
    };

    this.persist();
    return true;
  }

  // Compatibility method aliases for existing modules
  public recordCustomerPayment(
    customerId: string,
    amount: number,
    paymentMethod: string,
    notesOrOptions?: string | { invoiceNumber?: string; notes?: string },
    options?: { invoiceNumber?: string }
  ) {
    if (typeof notesOrOptions === 'object' && notesOrOptions !== null) {
      return this.settleCustomerDue(
        customerId,
        amount,
        paymentMethod,
        notesOrOptions.notes,
        notesOrOptions.invoiceNumber ? { invoiceNumber: notesOrOptions.invoiceNumber } : undefined
      );
    }
    const notesStr = typeof notesOrOptions === 'string' ? notesOrOptions : undefined;
    return this.settleCustomerDue(customerId, amount, paymentMethod, notesStr, options);
  }

  public recordSupplierPayment(supplierId: string, amount: number, paymentMethod: string, notes?: string) {
    return this.settleSupplierDue(supplierId, amount, paymentMethod, notes);
  }

  public addRepairJob(ticket: any) {
    return this.addRepairTicket(ticket);
  }

  public updateRepairStatus(id: string, status: any, updates?: any) {
    this.updateRepairTicket(id, { status, ...(updates || {}) });
  }

  public addUser(user: any) {
    return this.addStaff(user);
  }

  // ==========================================
  // DASHBOARD AGGREGATES & METRICS
  // ==========================================

  public getPeriodBounds(dateFilter?: {
    preset?: 'today' | 'yesterday' | 'this_week' | 'week' | 'this_month' | 'month' | 'this_year' | 'year' | 'all' | 'custom';
    startDate?: string;
    endDate?: string;
  }) {
    const now = new Date();
    const formatLocalDate = (d: Date): string => {
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };

    const todayStr = formatLocalDate(now);
    const yesterdayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const yesterdayStr = formatLocalDate(yesterdayDate);

    // Week: Sunday to Saturday (same as ReportsView and InvoicesView)
    const startOfWeekDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
    const startOfWeekStr = formatLocalDate(startOfWeekDate);
    const endOfWeekDate = new Date(
      startOfWeekDate.getFullYear(),
      startOfWeekDate.getMonth(),
      startOfWeekDate.getDate() + 6
    );
    const endOfWeekStr = formatLocalDate(endOfWeekDate);

    const thisMonthStr = todayStr.slice(0, 7);
    const thisYearStr = todayStr.slice(0, 4);

    const preset = dateFilter?.preset || 'today';

    let periodLabel = `Today (${todayStr})`;
    if (preset === 'today') {
      periodLabel = `Today (${todayStr})`;
    } else if (preset === 'yesterday') {
      periodLabel = `Yesterday (${yesterdayStr})`;
    } else if (preset === 'this_week' || preset === 'week') {
      periodLabel = `This Week (${startOfWeekStr} to ${endOfWeekStr})`;
    } else if (preset === 'this_month' || preset === 'month') {
      const monthName = now.toLocaleString('default', { month: 'long', year: 'numeric' });
      periodLabel = `This Month (${monthName})`;
    } else if (preset === 'this_year' || preset === 'year') {
      periodLabel = `This Year (${thisYearStr})`;
    } else if (preset === 'all') {
      periodLabel = 'All Time';
    } else if (preset === 'custom') {
      if (dateFilter?.startDate && dateFilter?.endDate) {
        periodLabel = `Custom Range (${dateFilter.startDate} to ${dateFilter.endDate})`;
      } else if (dateFilter?.startDate) {
        periodLabel = `Custom Range (From ${dateFilter.startDate})`;
      } else if (dateFilter?.endDate) {
        periodLabel = `Custom Range (Up to ${dateFilter.endDate})`;
      } else {
        periodLabel = 'Custom Date Range';
      }
    }

    const matchesDateFilter = (rawDateStr?: string): boolean => {
      if (!rawDateStr) return false;
      const datePart = rawDateStr.trim().split('T')[0].split(' ')[0].slice(0, 10);
      if (!datePart) return false;

      if (preset === 'all') return true;
      if (preset === 'today') {
        return datePart === todayStr;
      }
      if (preset === 'yesterday') {
        return datePart === yesterdayStr;
      }
      if (preset === 'this_week' || preset === 'week') {
        return datePart >= startOfWeekStr && datePart <= endOfWeekStr;
      }
      if (preset === 'this_month' || preset === 'month') {
        return datePart.startsWith(thisMonthStr);
      }
      if (preset === 'this_year' || preset === 'year') {
        return datePart.startsWith(thisYearStr);
      }
      if (preset === 'custom') {
        if (dateFilter?.startDate && datePart < dateFilter.startDate) return false;
        if (dateFilter?.endDate && datePart > dateFilter.endDate) return false;
        return true;
      }
      return datePart === todayStr;
    };

    return {
      preset,
      todayStr,
      yesterdayStr,
      startOfWeekStr,
      endOfWeekStr,
      thisMonthStr,
      thisYearStr,
      periodLabel,
      matchesDateFilter,
    };
  }

  public getDashboardMetrics(dateFilter?: {
    preset?: 'today' | 'yesterday' | 'this_week' | 'week' | 'this_month' | 'month' | 'this_year' | 'year' | 'all' | 'custom';
    startDate?: string;
    endDate?: string;
  }) {
    const {
      preset,
      thisMonthStr,
      periodLabel,
      matchesDateFilter,
    } = this.getPeriodBounds(dateFilter);

    const parseSortTimestamp = (dStr?: string): number => {
      if (!dStr) return 0;
      const norm = dStr.trim().includes('T') ? dStr.trim() : dStr.trim().replace(' ', 'T');
      const ts = new Date(norm).getTime();
      return isNaN(ts) ? 0 : ts;
    };

    const currentData = this.getState();

    // 1. Deduplicated Non-Refunded Sales (same source as Reports and Invoice Page)
    const seenSaleKeys = new Set<string>();
    const activeSales = (currentData.sales || []).filter((s) => {
      if (!s || s.status === 'refunded') return false;
      const key = s.invoiceNumber || s.id;
      if (!key || seenSaleKeys.has(key)) return false;
      seenSaleKeys.add(key);
      return true;
    });

    // Financial reporting attribution: Card sales attribute to settlementDate; non-card sales attribute to actual transaction date (s.date)
    const salesToday = activeSales
      .filter((s) => matchesDateFilter(getSaleAttributionDate(s)))
      .sort((a, b) => parseSortTimestamp(b.date || b.createdAt) - parseSortTimestamp(a.date || a.createdAt));

    // Main Shop Total Sales includes full normal sales + ONLY consignment profit (never full consignment sale amount)
    const todayProductSalesAmount = Number(
      salesToday.reduce((sum, s) => sum + getSaleRevenue(s), 0).toFixed(3)
    );
    const todayProductSalesCount = salesToday.length;

    // Product Cost of Goods Sold (COGS) & Product Gross Profit (excludes consignment supplier cost)
    const todayProductCostAmount = Number(
      salesToday.reduce((sum, s) => sum + getSaleCost(s), 0).toFixed(3)
    );
    const todayProductProfitAmount = Number(
      (todayProductSalesAmount - todayProductCostAmount).toFixed(3)
    );

    // Paid & Due amounts from Sales in the selected period (matches Invoice Page summaryMetrics)
    const todaySalesPaidAmount = Number(
      salesToday.reduce((sum, s) => sum + (s.paidAmount || 0), 0).toFixed(3)
    );
    const todaySalesDueAmount = Number(
      salesToday.reduce((sum, s) => sum + (s.dueAmount || 0), 0).toFixed(3)
    );

    // 2. Deduplicated Repair Tickets
    const seenRepairIds = new Set<string>();
    const uniqueRepairs = (currentData.repairs || []).filter((r) => {
      if (!r || !r.id || seenRepairIds.has(r.id)) return false;
      seenRepairIds.add(r.id);
      return true;
    });

    // Completed & Handed-over ("Received") Repairs filtered by actual completion/handover date
    const completedReceivedRepairs = uniqueRepairs.filter((r) => isRepairRevenueRecognized(r));
    const repairsCompletedInPeriod = completedReceivedRepairs
      .filter((r) => matchesDateFilter(getRepairCompletionDate(r)))
      .sort(
        (a, b) =>
          parseSortTimestamp(getRepairCompletionDate(b)) -
          parseSortTimestamp(getRepairCompletionDate(a))
      );

    const todayRepairRevenue = Number(
      repairsCompletedInPeriod.reduce((sum, r) => sum + getRepairFinancials(r).repairRevenue, 0).toFixed(3)
    );
    const todayRepairCost = Number(
      repairsCompletedInPeriod.reduce((sum, r) => sum + getRepairFinancials(r).repairCost, 0).toFixed(3)
    );
    const todayRepairProfit = Number((todayRepairRevenue - todayRepairCost).toFixed(3));
    const todayRepairPaidAmount = Number(
      repairsCompletedInPeriod.reduce((sum, r) => sum + getRepairFinancials(r).paidAmount, 0).toFixed(3)
    );
    const todayRepairCompletedCount = repairsCompletedInPeriod.length;

    // Repairs received/active in selected period
    const repairsInPeriod = uniqueRepairs
      .filter(
        (r) =>
          matchesDateFilter(getRepairCompletionDate(r)) ||
          matchesDateFilter(r.receivedDate || r.createdAt)
      )
      .sort(
        (a, b) =>
          parseSortTimestamp(getRepairCompletionDate(b) || b.receivedDate || b.createdAt) -
          parseSortTimestamp(getRepairCompletionDate(a) || a.receivedDate || a.createdAt)
      );

    // Lifetime / All-time Repair financial totals
    const totalRepairRevenue = Number(
      completedReceivedRepairs.reduce((sum, r) => sum + getRepairFinancials(r).repairRevenue, 0).toFixed(3)
    );
    const totalRepairCost = Number(
      completedReceivedRepairs.reduce((sum, r) => sum + getRepairFinancials(r).repairCost, 0).toFixed(3)
    );
    const totalRepairProfit = Number((totalRepairRevenue - totalRepairCost).toFixed(3));

    // 3. Combined Total Sales / Revenue, Total COGS / Cost, and Gross Profit for selected period
    const todaySalesAmount = Number((todayProductSalesAmount + todayRepairRevenue).toFixed(3));
    const todaySalesCount = todayProductSalesCount + todayRepairCompletedCount;
    const todayCostAmount = Number((todayProductCostAmount + todayRepairCost).toFixed(3));
    const grossProfit = Number((todaySalesAmount - todayCostAmount).toFixed(3));

    // 4. Purchases in selected period (using actual saved po.date || po.createdAt)
    const seenPurchaseIds = new Set<string>();
    const uniquePurchases = (currentData.purchases || []).filter((p) => {
      if (!p || !p.id || seenPurchaseIds.has(p.id)) return false;
      seenPurchaseIds.add(p.id);
      return true;
    });
    const purchasesToday = uniquePurchases
      .filter((p) => matchesDateFilter(p.date || p.createdAt))
      .sort((a, b) => parseSortTimestamp(b.date || b.createdAt) - parseSortTimestamp(a.date || a.createdAt));

    const todayPurchasesAmount = Number(
      purchasesToday.reduce((sum, p) => sum + (p.grandTotal || 0), 0).toFixed(3)
    );
    const todayPurchasesPaidAmount = Number(
      purchasesToday.reduce((sum, p) => sum + (p.paidAmount || 0), 0).toFixed(3)
    );
    const todayPurchasesDueAmount = Number(
      purchasesToday.reduce((sum, p) => sum + (p.dueAmount || 0), 0).toFixed(3)
    );
    const todayPurchasesCount = purchasesToday.length;

    // 5. Expenses in selected period (using actual saved e.date || e.createdAt)
    const seenExpenseIds = new Set<string>();
    const uniqueExpenses = (currentData.expenses || []).filter((e) => {
      if (!e || !e.id || seenExpenseIds.has(e.id)) return false;
      seenExpenseIds.add(e.id);
      return true;
    });
    const expensesToday = uniqueExpenses
      .filter((e) => matchesDateFilter(e.date || e.createdAt))
      .sort((a, b) => parseSortTimestamp(b.date || b.createdAt) - parseSortTimestamp(a.date || a.createdAt));

    const todayExpensesAmount = Number(
      expensesToday.reduce((sum, e) => sum + (e.amount || 0), 0).toFixed(3)
    );
    const todayExpensesCount = expensesToday.length;

    const monthExpenses = uniqueExpenses.filter((e) =>
      (e.date || e.createdAt || '').trim().startsWith(thisMonthStr)
    );
    const monthExpensesAmount = Number(
      monthExpenses.reduce((sum, e) => sum + (e.amount || 0), 0).toFixed(3)
    );

    // 6. Net Profit = Gross Profit - Expenses (of the exact same selected period)
    const netProfit = Number((grossProfit - todayExpensesAmount).toFixed(3));

    // 7. Total Paid / Cash & Bank Collection in selected period
    const todayPaidAmount = Number((todaySalesPaidAmount + todayRepairPaidAmount).toFixed(3));

    // Standalone customer due settlements collected in selected period
    const dueSettlementPaymentsInPeriod = (currentData.payments || []).filter(
      (p) =>
        p.type === 'customer_receipt' &&
        p.referenceType === 'account_settlement' &&
        matchesDateFilter(p.date)
    );
    const todayDueCollectionsAmount = Number(
      dueSettlementPaymentsInPeriod.reduce((sum, p) => sum + (p.amount || 0), 0).toFixed(3)
    );

    // Payment method breakdown for period sales & repairs
    let periodCashSalesPaid = 0;
    let periodBenefitPaySalesPaid = 0;
    let periodCardSalesPaid = 0;
    let periodCreditDueAmount = todaySalesDueAmount;

    salesToday.forEach((s) => {
      if (s.paymentMethod === 'split' && s.splitDetails) {
        periodCashSalesPaid += s.splitDetails.cash || 0;
        periodBenefitPaySalesPaid += s.splitDetails.benefitPay || 0;
        periodCardSalesPaid += s.splitDetails.card || 0;
      } else if (s.paymentMethod === 'cash') {
        periodCashSalesPaid += s.paidAmount || 0;
      } else if (s.paymentMethod === 'benefit_pay') {
        periodBenefitPaySalesPaid += s.paidAmount || 0;
      } else if (s.paymentMethod === 'card') {
        periodCardSalesPaid += s.paidAmount || 0;
      } else {
        // customer_credit with partial paid amount
        periodCashSalesPaid += s.paidAmount || 0;
      }
    });

    const todayCashCollected = Number(
      (periodCashSalesPaid + todayRepairPaidAmount).toFixed(3)
    );
    const todayBankCollected = Number(
      (periodBenefitPaySalesPaid + periodCardSalesPaid).toFixed(3)
    );

    const paymentBreakdown = {
      cash: Number(periodCashSalesPaid.toFixed(3)),
      benefit_pay: Number(periodBenefitPaySalesPaid.toFixed(3)),
      card: Number(periodCardSalesPaid.toFixed(3)),
      customer_credit: Number(periodCreditDueAmount.toFixed(3)),
      repairs_paid: todayRepairPaidAmount,
      due_collections: todayDueCollectionsAmount,
    };

    // Category revenue breakdown for selected period (same logic as ReportsView)
    const categoryBreakdown: Record<string, { count: number; revenue: number }> = {
      phones: { count: 0, revenue: 0 },
      accessories: { count: 0, revenue: 0 },
      spare_parts: { count: 0, revenue: 0 },
      services: { count: 0, revenue: 0 },
    };
    salesToday.forEach((s) => {
      (s.items || []).forEach((it) => {
        const cat = it.category || 'accessories';
        if (!categoryBreakdown[cat]) {
          categoryBreakdown[cat] = { count: 0, revenue: 0 };
        }
        const qty = it.quantity || 1;
        const isCons = it.stockType === 'consignment' || Boolean(it.consignmentStockId);
        const itemRecognizedRevenue = isCons
          ? Math.max(0, (it.total || 0) - (it.unitCost || 0) * qty)
          : it.total || 0;
        categoryBreakdown[cat].count += qty;
        categoryBreakdown[cat].revenue = Number(
          (categoryBreakdown[cat].revenue + itemRecognizedRevenue).toFixed(3)
        );
      });
    });
    repairsCompletedInPeriod.forEach((r) => {
      const fin = getRepairFinancials(r);
      categoryBreakdown.services.count += 1;
      categoryBreakdown.services.revenue = Number(
        (categoryBreakdown.services.revenue + fin.repairRevenue).toFixed(3)
      );
    });

    // 8. Customer Due (existing correct due logic from real unpaid invoices + period due)
    const outstandingDueRecords = this.getOutstandingCustomerDueRecords();
    const totalCustomerDue = Number(
      outstandingDueRecords.reduce((sum, r) => sum + r.dueAmount, 0).toFixed(3)
    );
    const periodOutstandingDueRecords = outstandingDueRecords.filter((r) =>
      matchesDateFilter(r.invoiceDate)
    );
    const periodCustomerDue = Number(
      periodOutstandingDueRecords.reduce((sum, r) => sum + r.dueAmount, 0).toFixed(3)
    );
    const pendingCustomerDues = currentData.customers
      .filter((c) => (c.dueBalance || c.balanceDue || 0) > 0)
      .sort((a, b) => (b.dueBalance || b.balanceDue || 0) - (a.dueBalance || a.balanceDue || 0));

    // 9. Supplier Due (Total payables across all suppliers + period purchase due)
    const totalSupplierDue = Number(
      currentData.suppliers.reduce((sum, s) => sum + (s.dueBalance || s.balanceDue || 0), 0).toFixed(3)
    );
    const pendingSupplierDues = currentData.suppliers
      .filter((s) => (s.dueBalance || s.balanceDue || 0) > 0)
      .sort((a, b) => (b.dueBalance || b.balanceDue || 0) - (a.dueBalance || a.balanceDue || 0));

    // 10. Salesman Sales / Profit / Collection Statistics for the selected period (Requirement 12)
    const salesmenStats = (currentData.salesmen || []).map((sm) =>
      this.getSalesmanStats(sm.id, dateFilter)
    );
    const periodSalesmanSales = Number(
      salesmenStats.reduce((sum, st) => sum + st.totalSales, 0).toFixed(3)
    );
    const periodSalesmanCost = Number(
      salesmenStats.reduce((sum, st) => sum + st.totalCost, 0).toFixed(3)
    );
    const periodSalesmanProfit = Number(
      salesmenStats.reduce((sum, st) => sum + st.grossProfit, 0).toFixed(3)
    );
    const periodSalesmanCashCollected = Number(
      salesmenStats.reduce((sum, st) => sum + st.cashCollected, 0).toFixed(3)
    );
    const periodSalesmanPaidCollected = Number(
      salesmenStats.reduce((sum, st) => sum + st.paidCollected, 0).toFixed(3)
    );
    const periodSalesmanDue = Number(
      salesmenStats.reduce((sum, st) => sum + st.dueBalance, 0).toFixed(3)
    );
    const periodSalesmanHandovers = Number(
      salesmenStats.reduce((sum, st) => sum + st.totalHandovers, 0).toFixed(3)
    );
    const periodSalesmanInvoicesCount = salesmenStats.reduce(
      (sum, st) => sum + st.totalInvoices,
      0
    );

    // 11. Stock Valuation & Low Stock
    const totalStockValue = Number(
      currentData.products
        .reduce((sum, p) => sum + (p.costPrice || p.purchasePrice || 0) * (p.stock || 0), 0)
        .toFixed(3)
    );
    const totalStockRetailValue = Number(
      currentData.products
        .reduce((sum, p) => sum + (p.sellingPrice || 0) * (p.stock || 0), 0)
        .toFixed(3)
    );
    const numberOfProducts = currentData.products.length;
    const lowStockProducts = currentData.products.filter(
      (p) => p.stock <= (p.minimumStock ?? p.reorderLevel ?? 0) && p.category !== 'services'
    );

    // 12. Date-Dependent Recent Lists (strictly following the selected date range - Req 13 & 14)
    const recentSales = salesToday.slice(0, 5);
    const recentPurchases = purchasesToday.slice(0, 5);
    const recentRepairs = repairsInPeriod.slice(0, 5);

    // Active repair counts
    const activeRepairsCount = uniqueRepairs.filter(
      (r) => r.status !== 'delivered' && r.status !== 'cancelled' && !isRepairRevenueRecognized(r)
    ).length;

    return {
      preset,
      periodLabel,
      todaySalesAmount,
      todaySalesCount,
      todayProductSalesAmount,
      todayProductSalesCount,
      todayProductCostAmount,
      todayProductProfitAmount,
      todaySalesPaidAmount,
      todaySalesDueAmount,
      todayPaidAmount,
      todayDueCollectionsAmount,
      todayCashCollected,
      todayBankCollected,
      paymentBreakdown,
      categoryBreakdown,
      todayRepairRevenue,
      todayRepairCost,
      todayRepairProfit,
      todayRepairPaidAmount,
      todayRepairCompletedCount,
      totalRepairRevenue,
      totalRepairCost,
      totalRepairProfit,
      completedRepairsCount: completedReceivedRepairs.length,
      todayCostAmount,
      todayPurchasesAmount,
      todayPurchasesPaidAmount,
      todayPurchasesDueAmount,
      todayPurchasesCount,
      grossProfit,
      netProfit,
      todayExpensesAmount,
      todayExpensesCount,
      monthExpensesAmount,
      totalCustomerDue,
      periodCustomerDue,
      periodOutstandingDueRecords,
      pendingCustomerDues,
      totalSupplierDue,
      pendingSupplierDues,
      salesmenStats,
      periodSalesmanSales,
      periodSalesmanCost,
      periodSalesmanProfit,
      periodSalesmanCashCollected,
      periodSalesmanPaidCollected,
      periodSalesmanDue,
      periodSalesmanHandovers,
      periodSalesmanInvoicesCount,
      totalStockValue,
      totalStockRetailValue,
      numberOfProducts,
      lowStockProducts,
      periodSales: salesToday,
      periodPurchases: purchasesToday,
      periodExpenses: expensesToday,
      repairsCompletedInPeriod,
      repairsInPeriod,
      recentSales,
      recentPurchases,
      recentRepairs,
      activeRepairsCount,
    };
  }

  // ==========================================
  // FIELD SALES / SALESMEN MANAGEMENT
  // ==========================================

  public getSalesmen(): Salesman[] {
    return this.getState().salesmen || [];
  }

  public getSalesman(id: string): Salesman | undefined {
    return (this.getState().salesmen || []).find((s) => s.id === id);
  }

  public addSalesman(data: Omit<Salesman, 'id' | 'createdAt'>): Salesman {
    const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
    const assignedShopId = this.isSuperAdmin()
      ? (data.shopId || this.resolveNewItemShopId())
      : this.getActiveShopId();
    const cleanPhone = (data.phone || '').replace(/\D/g, '');
    const cleanName = (data.name || '').toLowerCase().trim();
    const existing = (this.state.salesmen || []).find((s) => (cleanPhone && (s.phone || '').replace(/\D/g, '') === cleanPhone) || (cleanName && s.name.toLowerCase().trim() === cleanName));
    if (existing) {
      return existing;
    }
    const newSalesman: Salesman = {
      ...data,
      id: generateStableUniqueId('sm', cleanPhone || cleanName),
      shopId: assignedShopId,
      active: data.active !== undefined ? data.active : true,
      openingBalance: typeof data.openingBalance === 'number' ? data.openingBalance : 0,
      handovers: [],
      remittances: [],
      createdAt: nowStr,
    };
    this.state.salesmen = [...(this.state.salesmen || []), newSalesman];
    this.persist();
    return newSalesman;
  }

  public updateSalesman(id: string, updates: Partial<Salesman>): Salesman {
    const list = this.state.salesmen || [];
    const idx = list.findIndex((s) => s.id === id);
    if (idx === -1) {
      throw new Error(`Salesman ${id} not found`);
    }
    if (!this.isItemAccessible(list[idx].shopId)) {
      throw new Error('Forbidden: Access denied to salesman from another shop');
    }
    if (!this.isSuperAdmin()) {
      delete updates.shopId;
    }
    const updated: Salesman = {
      ...list[idx],
      ...updates,
      updatedAt: new Date().toISOString().replace('T', ' ').slice(0, 16),
    };
    this.state.salesmen = [...list.slice(0, idx), updated, ...list.slice(idx + 1)];
    this.persist();
    return updated;
  }

  public toggleSalesmanStatus(id: string): Salesman {
    const salesman = this.getSalesman(id);
    if (!salesman) throw new Error('Salesman not found');
    return this.updateSalesman(id, { active: !salesman.active });
  }

  public deleteSalesman(id: string): { success: boolean; error?: string } {
    const salesman = this.getSalesman(id);
    if (!salesman) {
      return { success: false, error: 'Salesman not found' };
    }
    if (!this.isItemAccessible(salesman.shopId)) {
      return { success: false, error: 'Forbidden: Access denied to salesman from another shop' };
    }

    // Safety check: verify if historical sales exist with this salesman
    const hasSales = this.state.sales.some(
      (s) => s.salesmanId === id || (s.salesmanName && s.salesmanName.toLowerCase() === salesman.name.toLowerCase())
    );

    if (hasSales) {
      return {
        success: false,
        error: `Cannot delete "${salesman.name}" because historical sales invoices are linked to this salesman. Deactivate the salesman instead to preserve accounting and audit records.`,
      };
    }

    const smShopId = salesman.shopId || this.getActiveShopId() || 'branch_1';
    const cleanPhone = salesman.phone ? salesman.phone.replace(/\D/g, '') : undefined;
    this.recordDeletion({
      id: salesman.id,
      collection: 'salesmen',
      shopId: smShopId,
      secondaryKey: cleanPhone ? `${smShopId}_${cleanPhone}` : (salesman.name ? `${smShopId}_${salesman.name.trim().toLowerCase()}` : undefined),
    });

    this.state.salesmen = (this.state.salesmen || []).filter((s) => s.id !== id);
    this.persist();
    return { success: true };
  }

  public addCashHandover(
    salesmanId: string,
    data: { amount: number; receivedBy?: string; notes?: string; date?: string }
  ): CashHandover {
    const salesman = this.getSalesman(salesmanId);
    if (!salesman) throw new Error('Salesman not found');
    if (!this.isItemAccessible(salesman.shopId)) {
      throw new Error('Forbidden: Access denied to salesman from another shop');
    }

    const nowStr = data.date || new Date().toISOString().replace('T', ' ').slice(0, 16);
    const handover: CashHandover = {
      id: `hand_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      salesmanId,
      salesmanName: salesman.name,
      amount: Number(Number(data.amount).toFixed(3)),
      date: nowStr,
      receivedBy: data.receivedBy || 'Shop Admin',
      notes: data.notes,
      shopId: salesman.shopId || this.getActiveShopId(),
      createdAt: nowStr,
    };

    const currentHandovers = salesman.handovers || salesman.remittances || [];
    const updatedHandovers = [handover, ...currentHandovers];
    this.updateSalesman(salesmanId, {
      handovers: updatedHandovers,
      remittances: updatedHandovers,
    });

    return handover;
  }

  public updateCashHandover(
    salesmanId: string,
    handoverId: string,
    updates: { amount?: number; receivedBy?: string; notes?: string; date?: string }
  ): CashHandover {
    const salesman = this.getSalesman(salesmanId);
    if (!salesman) throw new Error('Salesman not found');

    const currentHandovers = salesman.handovers || salesman.remittances || [];
    const idx = currentHandovers.findIndex((h) => h.id === handoverId);
    if (idx === -1) throw new Error('Cash handover record not found');

    const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
    const existing = currentHandovers[idx];
    const updated: CashHandover = {
      ...existing,
      amount: updates.amount !== undefined ? Number(Number(updates.amount).toFixed(3)) : existing.amount,
      date: updates.date || existing.date,
      receivedBy: updates.receivedBy || existing.receivedBy,
      notes: updates.notes !== undefined ? updates.notes : existing.notes,
      updatedAt: nowStr,
    };

    const nextHandovers = [...currentHandovers.slice(0, idx), updated, ...currentHandovers.slice(idx + 1)];
    this.updateSalesman(salesmanId, {
      handovers: nextHandovers,
      remittances: nextHandovers,
    });

    return updated;
  }

  public deleteCashHandover(salesmanId: string, handoverId: string): { success: boolean } {
    const salesman = this.getSalesman(salesmanId);
    if (!salesman) throw new Error('Salesman not found');

    const currentHandovers = salesman.handovers || salesman.remittances || [];
    const nextHandovers = currentHandovers.filter((h) => h.id !== handoverId);
    this.updateSalesman(salesmanId, {
      handovers: nextHandovers,
      remittances: nextHandovers,
    });

    return { success: true };
  }

  public addSalesmanRemittance(
    salesmanId: string,
    data: { amount: number; receivedBy?: string; notes?: string; date?: string }
  ): CashHandover {
    return this.addCashHandover(salesmanId, data);
  }

  public getSalesmanStats(
    salesmanId: string,
    dateFilter?: {
      preset?: 'today' | 'yesterday' | 'this_week' | 'week' | 'this_month' | 'month' | 'this_year' | 'year' | 'all' | 'custom';
      startDate?: string;
      endDate?: string;
    }
  ) {
    const salesman = this.getSalesman(salesmanId);
    if (!salesman) {
      return {
        salesman: null,
        sales: [] as Sale[],
        totalInvoices: 0,
        totalSales: 0,
        cashSales: 0,
        dueSales: 0,
        partialSales: 0,
        openingHandCash: 0,
        cashCollected: 0,
        paidCollected: 0,
        dueBalance: 0,
        totalHandovers: 0,
        remittedCash: 0,
        currentHandCash: 0,
        handovers: [] as CashHandover[],
        totalCost: 0,
        grossProfit: 0,
      };
    }

    const nameLower = salesman.name.trim().toLowerCase();
    const allSalesmanSales = this.getState().sales.filter(
      (s) =>
        s.status !== 'refunded' &&
        (s.salesmanId === salesmanId ||
          (s.salesmanName && s.salesmanName.trim().toLowerCase() === nameLower))
    );

    const matchesPeriod = dateFilter
      ? this.getPeriodBounds(dateFilter).matchesDateFilter
      : () => true;

    const sales = dateFilter
      ? allSalesmanSales.filter((s) => matchesPeriod(s.date || s.createdAt))
      : allSalesmanSales;

    const totalInvoices = sales.length;
    const totalSales = Number(sales.reduce((sum, s) => sum + (s.grandTotal || 0), 0).toFixed(3));

    // Cash sales (fully settled in cash without remaining dues)
    const cashSales = Number(
      sales
        .filter((s) => s.paymentMethod === 'cash' && (!s.dueAmount || s.dueAmount === 0))
        .reduce((sum, s) => sum + (s.grandTotal || 0), 0)
        .toFixed(3)
    );

    // Due sales (credit sales or fully unpaid)
    const dueSales = Number(
      sales
        .filter((s) => s.paymentMethod === 'customer_credit' || (s.dueAmount > 0 && s.paidAmount === 0))
        .reduce((sum, s) => sum + (s.grandTotal || 0), 0)
        .toFixed(3)
    );

    // Partial sales (sales with both paid and due amounts)
    const partialSales = Number(
      sales
        .filter((s) => s.dueAmount > 0 && s.paidAmount > 0)
        .reduce((sum, s) => sum + (s.grandTotal || 0), 0)
        .toFixed(3)
    );

    // Total paid amount and due balance on salesman's sales in period
    const paidCollected = Number(
      sales.reduce((sum, s) => sum + (s.paidAmount || 0), 0).toFixed(3)
    );
    const dueBalance = Number(
      sales.reduce((sum, s) => sum + (s.dueAmount || 0), 0).toFixed(3)
    );

    // Hand Cash increases ONLY from actual cash collected by that Salesman
    const cashCollected = Number(
      sales.reduce((sum, s) => {
        if (s.paymentMethod === 'cash') {
          return sum + (s.paidAmount || 0);
        }
        if (s.paymentMethod === 'split' && s.splitDetails?.cash) {
          return sum + (s.splitDetails.cash || 0);
        }
        return sum;
      }, 0).toFixed(3)
    );

    // All-time cash collected & handovers for currentHandCash balance
    const allTimeCashCollected = Number(
      allSalesmanSales.reduce((sum, s) => {
        if (s.paymentMethod === 'cash') {
          return sum + (s.paidAmount || 0);
        }
        if (s.paymentMethod === 'split' && s.splitDetails?.cash) {
          return sum + (s.splitDetails.cash || 0);
        }
        return sum;
      }, 0).toFixed(3)
    );

    const openingHandCash = Number((salesman.openingBalance || 0).toFixed(3));
    const allHandoversList: CashHandover[] = salesman.handovers || salesman.remittances || [];
    const handoversList = dateFilter
      ? allHandoversList.filter((h) => matchesPeriod(h.date || h.createdAt))
      : allHandoversList;

    const totalHandovers = Number(
      handoversList.reduce((sum, r) => sum + (r.amount || 0), 0).toFixed(3)
    );
    const allTimeHandovers = Number(
      allHandoversList.reduce((sum, r) => sum + (r.amount || 0), 0).toFixed(3)
    );

    // Current Hand Cash = Opening + All-Time Cash Collected - All-Time Handovers
    const currentHandCash = Number(
      Math.max(0, openingHandCash + allTimeCashCollected - allTimeHandovers).toFixed(3)
    );

    const totalCost = Number(
      sales.reduce((sum, s) => sum + getSaleCost(s), 0).toFixed(3)
    );

    const grossProfit = Number(
      sales.reduce((sum, s) => sum + getSaleProfit(s), 0).toFixed(3)
    );

    return {
      salesman,
      sales,
      totalInvoices,
      totalSales,
      cashSales,
      dueSales,
      partialSales,
      openingHandCash,
      cashCollected,
      paidCollected,
      dueBalance,
      totalHandovers,
      remittedCash: totalHandovers,
      currentHandCash,
      handovers: handoversList,
      totalCost,
      grossProfit,
    };
  }

  // ==========================================
  // CASH & BANK MANAGEMENT ENGINE
  // ==========================================

  public setOpeningBalances(cash: number, bank: number, adminName?: string) {
    const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
    const activeShopId = this.getActiveShopId();
    if (activeShopId !== 'branch_1' && activeShopId !== 'all') {
      const shop = this.getAllShopsRaw().find((b) => b.id === activeShopId);
      if (shop) {
        shop.settings = {
          ...(shop.settings || {}),
          cashOpeningBalance: Math.max(0, Number(cash.toFixed(3))),
          bankOpeningBalance: Math.max(0, Number(bank.toFixed(3))),
          cashOpeningBalanceSetBy: adminName || this.getActiveUser().name,
          bankOpeningBalanceSetBy: adminName || this.getActiveUser().name,
          cashOpeningBalanceDate: nowStr,
          bankOpeningBalanceDate: nowStr,
        };
        this.updateShop(shop.id, { settings: shop.settings });
      }
      return;
    }
    this.state.cashOpeningBalance = Math.max(0, Number(cash.toFixed(3)));
    this.state.bankOpeningBalance = Math.max(0, Number(bank.toFixed(3)));
    this.state.cashOpeningBalanceSetBy = adminName || this.getActiveUser().name;
    this.state.bankOpeningBalanceSetBy = adminName || this.getActiveUser().name;
    this.state.cashOpeningBalanceDate = nowStr;
    this.state.bankOpeningBalanceDate = nowStr;
    this.persist();
  }

  public getCashOpeningBalance(): { amount: number; setBy: string; date: string } {
    const activeShopId = this.getActiveShopId();
    if (activeShopId !== 'branch_1' && activeShopId !== 'all') {
      const shop = this.getAllShopsRaw().find((b) => b.id === activeShopId);
      return {
        amount: shop?.settings?.cashOpeningBalance || 0,
        setBy: shop?.settings?.cashOpeningBalanceSetBy || 'System Admin',
        date: shop?.settings?.cashOpeningBalanceDate || '',
      };
    }
    return {
      amount: this.state.cashOpeningBalance || 0,
      setBy: this.state.cashOpeningBalanceSetBy || 'System Admin',
      date: this.state.cashOpeningBalanceDate || '',
    };
  }

  public getBankOpeningBalance(): { amount: number; setBy: string; date: string } {
    const activeShopId = this.getActiveShopId();
    if (activeShopId !== 'branch_1' && activeShopId !== 'all') {
      const shop = this.getAllShopsRaw().find((b) => b.id === activeShopId);
      return {
        amount: shop?.settings?.bankOpeningBalance || 0,
        setBy: shop?.settings?.bankOpeningBalanceSetBy || 'System Admin',
        date: shop?.settings?.bankOpeningBalanceDate || '',
      };
    }
    return {
      amount: this.state.bankOpeningBalance || 0,
      setBy: this.state.bankOpeningBalanceSetBy || 'System Admin',
      date: this.state.bankOpeningBalanceDate || '',
    };
  }

  public getCashAndBankTransactions(): CashBankTransaction[] {
    const txs: CashBankTransaction[] = [];
    const scoped = this.getState();
    const activeShopId = this.getActiveShopId();
    const isMainShop = activeShopId === 'branch_1' || activeShopId === 'all';
    const currentShop = this.getAllShopsRaw().find((b) => b.id === activeShopId);
    const shopCashOpening = isMainShop
      ? (this.state.cashOpeningBalance || 0)
      : (currentShop?.settings?.cashOpeningBalance || 0);
    const shopCashOpeningDate = isMainShop
      ? this.state.cashOpeningBalanceDate
      : currentShop?.settings?.cashOpeningBalanceDate;
    const shopCashOpeningSetBy = isMainShop
      ? this.state.cashOpeningBalanceSetBy
      : currentShop?.settings?.cashOpeningBalanceSetBy;
    const shopBankOpening = isMainShop
      ? (this.state.bankOpeningBalance || 0)
      : (currentShop?.settings?.bankOpeningBalance || 0);
    const shopBankOpeningDate = isMainShop
      ? this.state.bankOpeningBalanceDate
      : currentShop?.settings?.bankOpeningBalanceDate;
    const shopBankOpeningSetBy = isMainShop
      ? this.state.bankOpeningBalanceSetBy
      : currentShop?.settings?.bankOpeningBalanceSetBy;

    const parseDateTime = (dStr?: string) => {
      if (!dStr) {
        const n = new Date();
        const d = n.toISOString().slice(0, 10);
        const h24 = n.getHours();
        const m = String(n.getMinutes()).padStart(2, '0');
        const ampm = h24 >= 12 ? 'PM' : 'AM';
        const h12 = h24 % 12 || 12;
        const t12 = `${h12}:${m} ${ampm}`;
        return { date: d, time: t12, dateTime: `${d} ${t12}`, timestamp: n.getTime() };
      }
      let d = '';
      let rawT = '12:00';
      if (dStr.includes('T')) {
        const parts = dStr.split('T');
        d = parts[0];
        rawT = parts[1].slice(0, 5);
      } else if (dStr.includes(' ')) {
        const parts = dStr.split(' ');
        d = parts[0];
        rawT = parts.slice(1).join(' ').trim() || '12:00';
      } else {
        d = dStr;
        rawT = '12:00';
      }
      const timeMatch = rawT.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM|am|pm)?/);
      let h24 = 12;
      let mStr = '00';
      if (timeMatch) {
        let parsedH = parseInt(timeMatch[1], 10);
        mStr = timeMatch[2];
        const mer = timeMatch[4]?.toUpperCase();
        if (mer === 'PM' && parsedH < 12) parsedH += 12;
        if (mer === 'AM' && parsedH === 12) parsedH = 0;
        if (!isNaN(parsedH) && parsedH >= 0 && parsedH <= 23) h24 = parsedH;
      }
      const ampm = h24 >= 12 ? 'PM' : 'AM';
      const h12 = h24 % 12 || 12;
      const t12 = `${h12}:${mStr} ${ampm}`;
      const isoT = `${String(h24).padStart(2, '0')}:${mStr}:00`;
      const ts = new Date(`${d}T${isoT}`).getTime();
      return { date: d, time: t12, dateTime: `${d} ${t12}`, timestamp: isNaN(ts) ? 0 : ts };
    };

    // 1. Admin Opening Balances
    if (shopCashOpening > 0) {
      const dt = parseDateTime(shopCashOpeningDate);
      txs.push({
        id: 'op_bal_cash',
        date: dt.date,
        time: dt.time,
        dateTime: dt.dateTime,
        timestamp: dt.timestamp - 10000000,
        type: 'opening_balance',
        typeLabel: 'Opening Cash Balance',
        direction: 'in',
        amount: shopCashOpening,
        paymentMethod: 'cash',
        source: 'cash',
        reference: 'OPENING-CASH',
        sourceModule: 'settings',
        partyName: 'Admin Vault',
        notes: `Initial Till Balance set by ${shopCashOpeningSetBy || 'Admin'}`,
      });
    }

    if (shopBankOpening > 0) {
      const dt = parseDateTime(shopBankOpeningDate);
      txs.push({
        id: 'op_bal_bank',
        date: dt.date,
        time: dt.time,
        dateTime: dt.dateTime,
        timestamp: dt.timestamp - 10000000,
        type: 'opening_balance',
        typeLabel: 'Opening Bank Balance',
        direction: 'in',
        amount: shopBankOpening,
        paymentMethod: 'bank_transfer',
        source: 'bank',
        reference: 'OPENING-BANK',
        sourceModule: 'settings',
        partyName: 'Corporate Bank Account',
        notes: `Initial Bank Balance set by ${shopBankOpeningSetBy || 'Admin'}`,
      });
    }

    // Map subsequent due settlements on sales to prevent counting settled dues twice
    const subsequentSettlementsByInvoice = new Map<string, number>();
    (scoped.payments || []).forEach((p) => {
      if (p.type === 'customer_receipt' && p.referenceType === 'account_settlement' && p.referenceInvoice) {
        const cur = subsequentSettlementsByInvoice.get(p.referenceInvoice) || 0;
        subsequentSettlementsByInvoice.set(p.referenceInvoice, cur + (p.amount || 0));
      }
    });

    // 2. Sales Transactions
    (scoped.sales || []).forEach((s) => {
      const dt = parseDateTime(s.date || s.createdAt);
      const isField = Boolean(s.isFieldSale || s.salesmanId);
      const subsequentPaid = subsequentSettlementsByInvoice.get(s.invoiceNumber) || 0;
      const checkoutPaid = Math.max(0, Number(((s.paidAmount || 0) - subsequentPaid).toFixed(3)));

      if (s.paymentMethod === 'split' && s.splitDetails) {
        if ((s.splitDetails.cash || 0) > 0) {
          if (!isField) {
            txs.push({
              id: `sale_cash_${s.id}`,
              date: dt.date,
              time: dt.time,
              dateTime: dt.dateTime,
              timestamp: dt.timestamp,
              type: 'cash_sale',
              typeLabel: 'Counter Sale (Split Cash)',
              direction: 'in',
              amount: s.splitDetails.cash || 0,
              paymentMethod: 'cash',
              source: 'cash',
              reference: s.invoiceNumber,
              sourceModule: 'sales',
              partyName: s.customerName,
              notes: `Split payment cash receipt for invoice ${s.invoiceNumber}`,
            });
          }
        }
        if ((s.splitDetails.benefitPay || 0) > 0) {
          txs.push({
            id: `sale_bp_${s.id}`,
            date: dt.date,
            time: dt.time,
            dateTime: dt.dateTime,
            timestamp: dt.timestamp,
            type: 'bank_sale',
            typeLabel: isField ? 'Field Sale (BenefitPay)' : 'Counter Sale (BenefitPay)',
            direction: 'in',
            amount: s.splitDetails.benefitPay || 0,
            paymentMethod: 'benefit_pay',
            source: 'bank',
            reference: s.invoiceNumber,
            sourceModule: 'sales',
            partyName: s.customerName,
            notes: `Split payment BenefitPay for invoice ${s.invoiceNumber}`,
          });
        }
        if ((s.splitDetails.card || 0) > 0) {
          const cardEffectiveDateStr = s.settlementDate || dt.date;
          const dtCard = parseDateTime(cardEffectiveDateStr);
          txs.push({
            id: `sale_card_${s.id}`,
            date: dtCard.date,
            time: dtCard.time,
            dateTime: dtCard.dateTime,
            timestamp: dtCard.timestamp,
            type: 'bank_sale',
            typeLabel: isField ? 'Field Sale (Card POS)' : 'Counter Sale (Card POS)',
            direction: 'in',
            amount: s.splitDetails.card || 0,
            paymentMethod: 'card',
            source: 'bank',
            reference: s.invoiceNumber,
            sourceModule: 'sales',
            partyName: s.customerName,
            notes: `Split payment Card for invoice ${s.invoiceNumber} (Settlement Date: ${cardEffectiveDateStr})`,
          });
        }
      } else if (checkoutPaid > 0) {
        if (s.paymentMethod === 'cash') {
          if (!isField) {
            txs.push({
              id: `sale_cash_${s.id}`,
              date: dt.date,
              time: dt.time,
              dateTime: dt.dateTime,
              timestamp: dt.timestamp,
              type: 'cash_sale',
              typeLabel: 'Cash Sale (Counter POS)',
              direction: 'in',
              amount: checkoutPaid,
              paymentMethod: 'cash',
              source: 'cash',
              reference: s.invoiceNumber,
              sourceModule: 'sales',
              partyName: s.customerName,
              notes: `Cash collected at checkout for invoice ${s.invoiceNumber}${s.dueAmount > 0 ? ` (Partial: Due ${s.dueAmount.toFixed(3)} BD)` : ''}`,
            });
          }
        } else if (s.paymentMethod === 'benefit_pay' || s.paymentMethod === 'card') {
          const isCard = s.paymentMethod === 'card';
          const cardEffectiveDateStr = isCard && s.settlementDate ? s.settlementDate : dt.date;
          const dtBank = isCard && s.settlementDate ? parseDateTime(cardEffectiveDateStr) : dt;
          txs.push({
            id: `sale_bank_${s.id}`,
            date: dtBank.date,
            time: dtBank.time,
            dateTime: dtBank.dateTime,
            timestamp: dtBank.timestamp,
            type: 'bank_sale',
            typeLabel: isField
              ? `Field Sale (${isCard ? 'Card POS' : 'BenefitPay'})`
              : `Bank Sale (${isCard ? 'Card POS' : 'BenefitPay'})`,
            direction: 'in',
            amount: isCard ? (s.expectedSettlementAmount ?? checkoutPaid) : checkoutPaid,
            paymentMethod: s.paymentMethod,
            source: 'bank',
            reference: s.invoiceNumber,
            sourceModule: 'sales',
            partyName: s.customerName,
            notes: `${isCard ? `Card settlement payout (Settlement Date: ${cardEffectiveDateStr})` : 'BenefitPay confirmation'} for invoice ${s.invoiceNumber}${s.dueAmount > 0 ? ` (Partial: Due ${s.dueAmount.toFixed(3)} BD)` : ''}`,
          });
        }
      }
    });

    // 3. Customer Due Collections & Standalone Receipts (Table 14: payments)
    (scoped.payments || []).forEach((p) => {
      const dt = parseDateTime(p.date);
      const isRepairPayment =
        p.type === 'repair_payment' ||
        Boolean(p.referenceInvoice && p.referenceInvoice.startsWith('REP-'));

      const isCheckoutPayment =
        p.notes?.includes('POS checkout') ||
        p.notes?.includes('Split Payment') ||
        (p.referenceType !== 'account_settlement' && p.referenceInvoice?.startsWith('QLP-INV-') && !p.voucherNo?.startsWith('CR-DUE-'));

      if (isRepairPayment) {
        const isCash = p.paymentMethod === 'cash';
        txs.push({
          id: p.id,
          date: dt.date,
          time: dt.time,
          dateTime: dt.dateTime,
          timestamp: dt.timestamp,
          type: 'repair_payment',
          typeLabel: isCash ? 'Repair Payment (Cash)' : `Repair Payment (${p.paymentMethod === 'benefit_pay' ? 'BenefitPay' : 'Bank'})`,
          direction: 'in',
          amount: p.amount,
          paymentMethod: p.paymentMethod,
          source: isCash ? 'cash' : 'bank',
          reference: p.voucherNo + (p.referenceInvoice ? ` [${p.referenceInvoice}]` : ''),
          sourceModule: 'repairs',
          partyName: p.partyName,
          notes: p.notes || `Repair ticket service payment from ${p.partyName}`,
        });
      } else if (p.type === 'customer_receipt' && !isCheckoutPayment) {
        const isCash = p.paymentMethod === 'cash';
        txs.push({
          id: p.id,
          date: dt.date,
          time: dt.time,
          dateTime: dt.dateTime,
          timestamp: dt.timestamp,
          type: 'customer_due_collection',
          typeLabel: isCash ? 'Customer Due Collection (Cash)' : `Customer Due Collection (${p.paymentMethod === 'benefit_pay' ? 'BenefitPay' : 'Bank'})`,
          direction: 'in',
          amount: p.amount,
          paymentMethod: p.paymentMethod,
          source: isCash ? 'cash' : 'bank',
          reference: p.voucherNo + (p.referenceInvoice ? ` [${p.referenceInvoice}]` : ''),
          sourceModule: 'payments',
          partyName: p.partyName,
          notes: p.notes || `Customer debt collection from ${p.partyName}`,
        });
      }
    });

    // 4. Salesman Cash Handovers (Table: salesmen.handovers)
    (scoped.salesmen || []).forEach((sm) => {
      const list = sm.handovers || sm.remittances || [];
      list.forEach((h) => {
        const dt = parseDateTime(h.date);
        txs.push({
          id: h.id,
          date: dt.date,
          time: dt.time,
          dateTime: dt.dateTime,
          timestamp: dt.timestamp,
          type: 'salesman_handover',
          typeLabel: 'Salesman Cash Handover',
          direction: 'in',
          amount: h.amount,
          paymentMethod: 'cash',
          source: 'cash',
          reference: `HO-${h.id.slice(-6).toUpperCase()}`,
          sourceModule: 'salesmen',
          partyName: sm.name,
          notes: `${h.notes || 'Hand cash handed over'} (Received by: ${h.receivedBy || 'Counter Cashier'})`,
        });
      });
    });

    // 5. Purchases (Table 5: purchases)
    (scoped.purchases || []).forEach((po) => {
      const dt = parseDateTime(po.date || po.createdAt);
      if ((po.paidAmount || 0) > 0) {
        const isCash = po.paymentMethod === 'cash';
        txs.push({
          id: `po_${po.id}`,
          date: dt.date,
          time: dt.time,
          dateTime: dt.dateTime,
          timestamp: dt.timestamp,
          type: isCash ? 'cash_purchase' : 'bank_purchase',
          typeLabel: isCash ? 'Cash Purchase' : `Bank Purchase (${po.paymentMethod === 'benefit_pay' ? 'BenefitPay' : 'Bank Transfer'})`,
          direction: 'out',
          amount: po.paidAmount,
          paymentMethod: po.paymentMethod,
          source: isCash ? 'cash' : 'bank',
          reference: po.purchaseNumber,
          sourceModule: 'purchases',
          partyName: po.supplierName,
          notes: po.notes || `Purchase Order ${po.purchaseNumber} (${po.supplierInvoiceNo || 'No supplier inv'})`,
        });
      }
    });

    // 6. Supplier Due Payments (Table 14: payments where type === 'supplier_payment')
    const purchaseNumbersWithPaid = new Set(
      (scoped.purchases || []).filter((p) => (p.paidAmount || 0) > 0).map((p) => p.purchaseNumber)
    );

    (scoped.payments || []).forEach((p) => {
      if (p.type === 'supplier_payment') {
        if (p.referenceInvoice && purchaseNumbersWithPaid.has(p.referenceInvoice)) {
          return;
        }
        const dt = parseDateTime(p.date);
        const isCash = p.paymentMethod === 'cash';
        txs.push({
          id: p.id,
          date: dt.date,
          time: dt.time,
          dateTime: dt.dateTime,
          timestamp: dt.timestamp,
          type: 'supplier_due_payment',
          typeLabel: isCash ? 'Supplier Due Payment (Cash)' : `Supplier Due Payment (${p.paymentMethod === 'benefit_pay' ? 'BenefitPay' : 'Bank'})`,
          direction: 'out',
          amount: p.amount,
          paymentMethod: p.paymentMethod,
          source: isCash ? 'cash' : 'bank',
          reference: p.voucherNo + (p.referenceInvoice ? ` [${p.referenceInvoice}]` : ''),
          sourceModule: 'payments',
          partyName: p.partyName,
          notes: p.notes || `Supplier debt payment to ${p.partyName}`,
        });
      }
    });

    // 7. Expenses (Table 13: expenses)
    (scoped.expenses || []).forEach((e) => {
      const dt = parseDateTime(e.date || e.createdAt);
      const isCash = e.paymentMethod === 'cash';
      txs.push({
        id: e.id,
        date: dt.date,
        time: dt.time,
        dateTime: dt.dateTime,
        timestamp: dt.timestamp,
        type: isCash ? 'cash_expense' : 'bank_expense',
        typeLabel: isCash ? `Cash Expense (${e.category})` : `Bank Expense (${e.category})`,
        direction: 'out',
        amount: e.amount,
        paymentMethod: e.paymentMethod,
        source: isCash ? 'cash' : 'bank',
        reference: e.referenceNo || `EXP-${e.id.slice(-5)}`,
        sourceModule: 'expenses',
        partyName: e.category,
        notes: e.title + (e.notes ? ` - ${e.notes}` : ''),
      });
    });

    // Sort newest first
    return txs.sort((a, b) => b.timestamp - a.timestamp);
  }

  public getCashAndBankSummary(): CashBankSummary {
    const transactions = this.getCashAndBankTransactions();
    const activeShopId = this.getActiveShopId();
    const isMainShop = activeShopId === 'branch_1' || activeShopId === 'all';
    const currentShop = this.getAllShopsRaw().find((b) => b.id === activeShopId);

    const cashOpeningBalance = isMainShop
      ? (this.state.cashOpeningBalance || 0)
      : (currentShop?.settings?.cashOpeningBalance || 0);
    const bankOpeningBalance = isMainShop
      ? (this.state.bankOpeningBalance || 0)
      : (currentShop?.settings?.bankOpeningBalance || 0);

    let cashSalesIn = 0;
    let customerDueCashIn = 0;
    let salesmanHandoversIn = 0;
    let repairCashIn = 0;
    let otherCashIn = 0;

    let cashPurchasesOut = 0;
    let cashExpensesOut = 0;
    let supplierDueCashOut = 0;
    let otherCashOut = 0;

    let bankSalesIn = 0;
    let customerDueBankIn = 0;
    let repairBankIn = 0;
    let otherBankIn = 0;

    let bankPurchasesOut = 0;
    let bankExpensesOut = 0;
    let supplierDueBankOut = 0;
    let otherBankOut = 0;

    transactions.forEach((tx) => {
      if (tx.type === 'opening_balance') return;

      if (tx.source === 'cash') {
        if (tx.direction === 'in') {
          if (tx.type === 'cash_sale') cashSalesIn += tx.amount;
          else if (tx.type === 'customer_due_collection') customerDueCashIn += tx.amount;
          else if (tx.type === 'salesman_handover') salesmanHandoversIn += tx.amount;
          else if (tx.type === 'repair_payment') repairCashIn += tx.amount;
          else otherCashIn += tx.amount;
        } else {
          if (tx.type === 'cash_purchase') cashPurchasesOut += tx.amount;
          else if (tx.type === 'cash_expense') cashExpensesOut += tx.amount;
          else if (tx.type === 'supplier_due_payment') supplierDueCashOut += tx.amount;
          else otherCashOut += tx.amount;
        }
      } else {
        // Bank
        if (tx.direction === 'in') {
          if (tx.type === 'bank_sale') bankSalesIn += tx.amount;
          else if (tx.type === 'customer_due_collection') customerDueBankIn += tx.amount;
          else if (tx.type === 'repair_payment') repairBankIn += tx.amount;
          else otherBankIn += tx.amount;
        } else {
          if (tx.type === 'bank_purchase') bankPurchasesOut += tx.amount;
          else if (tx.type === 'bank_expense') bankExpensesOut += tx.amount;
          else if (tx.type === 'supplier_due_payment') supplierDueBankOut += tx.amount;
          else otherBankOut += tx.amount;
        }
      }
    });

    const totalCashIn = Number((cashSalesIn + customerDueCashIn + salesmanHandoversIn + repairCashIn + otherCashIn).toFixed(3));
    const totalCashOut = Number((cashPurchasesOut + cashExpensesOut + supplierDueCashOut + otherCashOut).toFixed(3));
    const mainShopCashBalance = Number((cashOpeningBalance + totalCashIn - totalCashOut).toFixed(3));

    const totalBankIn = Number((bankSalesIn + customerDueBankIn + repairBankIn + otherBankIn).toFixed(3));
    const totalBankOut = Number((bankPurchasesOut + bankExpensesOut + supplierDueBankOut + otherBankOut).toFixed(3));
    const bankBalance = Number((bankOpeningBalance + totalBankIn - totalBankOut).toFixed(3));

    let salesmanHandCashTotal = 0;
    (this.getState().salesmen || []).forEach((sm) => {
      const stats = this.getSalesmanStats(sm.id);
      salesmanHandCashTotal += stats.currentHandCash;
    });
    salesmanHandCashTotal = Number(salesmanHandCashTotal.toFixed(3));

    const totalCashAvailable = Number((mainShopCashBalance + bankBalance + salesmanHandCashTotal).toFixed(3));

    return {
      mainShopCashBalance,
      bankBalance,
      salesmanHandCashTotal,
      totalCashAvailable,
      cashOpeningBalance,
      bankOpeningBalance,
      totalCashIn,
      totalCashOut,
      totalBankIn,
      totalBankOut,
      cashSalesIn: Number(cashSalesIn.toFixed(3)),
      customerDueCashIn: Number(customerDueCashIn.toFixed(3)),
      salesmanHandoversIn: Number(salesmanHandoversIn.toFixed(3)),
      repairCashIn: Number(repairCashIn.toFixed(3)),
      cashPurchasesOut: Number(cashPurchasesOut.toFixed(3)),
      cashExpensesOut: Number(cashExpensesOut.toFixed(3)),
      supplierDueCashOut: Number(supplierDueCashOut.toFixed(3)),
      bankSalesIn: Number(bankSalesIn.toFixed(3)),
      customerDueBankIn: Number(customerDueBankIn.toFixed(3)),
      repairBankIn: Number(repairBankIn.toFixed(3)),
      bankPurchasesOut: Number(bankPurchasesOut.toFixed(3)),
      bankExpensesOut: Number(bankExpensesOut.toFixed(3)),
      supplierDueBankOut: Number(supplierDueBankOut.toFixed(3)),
    };
  }

  public getMainShopCash(): {
    counterCashSales: number;
    handoversReceived: number;
    cashCustomerDueCollected: number;
    cashExpensesPaid: number;
    cashSupplierPaymentsPaid: number;
    cashPurchasesPaid: number;
    cashOpeningBalance: number;
    mainShopCash: number;
    totalSalesmenHandCash: number;
    totalSystemCash: number;
  } {
    const summary = this.getCashAndBankSummary();
    return {
      counterCashSales: summary.cashSalesIn,
      handoversReceived: summary.salesmanHandoversIn,
      cashCustomerDueCollected: summary.customerDueCashIn,
      cashExpensesPaid: summary.cashExpensesOut,
      cashSupplierPaymentsPaid: summary.supplierDueCashOut,
      cashPurchasesPaid: summary.cashPurchasesOut,
      cashOpeningBalance: summary.cashOpeningBalance,
      mainShopCash: summary.mainShopCashBalance,
      totalSalesmenHandCash: summary.salesmanHandCashTotal,
      totalSystemCash: summary.totalCashAvailable,
    };
  }

  /**
   * Admin-Only: Deletes a Cash & Bank transaction and cleanly reverses all linked balances.
   * - Invoice Payment: Reduces Paid amount, increases Customer Due, decreases Bank/Cash balance, keeps Sale & Profit unchanged.
   * - Salesman Handover: Decreases Main Cash, increases Salesman Hand Cash, keeps Sales/Profit unchanged.
   * - Expense: Deletes the expense, restores Cash/Bank balance, recalculates Net Profit.
   * - Purchase/Supplier: Reverses supplier payment/purchase paid amount, restores Cash/Bank, increases Supplier Due.
   * - Opening Balance: Resets the corresponding opening balance to 0.
   */
  public deleteCashBankTransaction(transactionId: string): {
    success: boolean;
    message: string;
    reversedAmount?: number;
    affectedAccount?: 'cash' | 'bank';
    error?: string;
  } {
    const activeShopId = this.getActiveShopId();
    const isMainShop = activeShopId === 'branch_1' || activeShopId === 'all' || this.isSuperAdmin();

    // 1. Opening Balances
    if (transactionId === 'op_bal_cash') {
      if (!isMainShop) return { success: false, message: 'Forbidden: Access restricted.', error: 'Forbidden' };
      const prev = this.state.cashOpeningBalance || 0;
      this.state.cashOpeningBalance = 0;
      this.state.cashOpeningBalanceDate = '';
      this.persist();
      return {
        success: true,
        message: `Cash Opening Balance of ${formatBHD(prev)} has been deleted/reset to 0.000 BHD.`,
        reversedAmount: prev,
        affectedAccount: 'cash',
      };
    }

    if (transactionId === 'op_bal_bank') {
      if (!isMainShop) return { success: false, message: 'Forbidden: Access restricted.', error: 'Forbidden' };
      const prev = this.state.bankOpeningBalance || 0;
      this.state.bankOpeningBalance = 0;
      this.state.bankOpeningBalanceDate = '';
      this.persist();
      return {
        success: true,
        message: `Bank Opening Balance of ${formatBHD(prev)} has been deleted/reset to 0.000 BHD.`,
        reversedAmount: prev,
        affectedAccount: 'bank',
      };
    }

    // 2. Sales Invoices Payments (IDs: sale_cash_*, sale_bank_*, sale_bp_*, sale_card_*)
    if (
      transactionId.startsWith('sale_cash_') ||
      transactionId.startsWith('sale_bank_') ||
      transactionId.startsWith('sale_bp_') ||
      transactionId.startsWith('sale_card_')
    ) {
      const saleId = transactionId.replace(/^(sale_cash_|sale_bank_|sale_bp_|sale_card_)/, '');
      const sale = this.state.sales.find((s) => s.id === saleId);
      if (!sale) {
        return { success: false, message: 'Sale record not found for this transaction.', error: 'Sale not found' };
      }
      if (!this.isItemAccessible(sale.shopId)) {
        return { success: false, message: 'Forbidden: Access denied to sale from another shop.', error: 'Forbidden' };
      }

      let amountToReverse = 0;
      let account: 'cash' | 'bank' = transactionId.startsWith('sale_cash_') ? 'cash' : 'bank';

      if (sale.paymentMethod === 'split' && sale.splitDetails) {
        if (transactionId.startsWith('sale_cash_')) {
          amountToReverse = sale.splitDetails.cash || 0;
          sale.splitDetails.cash = 0;
        } else if (transactionId.startsWith('sale_bp_')) {
          amountToReverse = sale.splitDetails.benefitPay || 0;
          sale.splitDetails.benefitPay = 0;
        } else if (transactionId.startsWith('sale_card_')) {
          amountToReverse = sale.splitDetails.card || 0;
          sale.splitDetails.card = 0;
        }
      } else {
        amountToReverse = sale.paidAmount || 0;
        account = sale.paymentMethod === 'cash' ? 'cash' : 'bank';
      }

      if (amountToReverse <= 0) {
        amountToReverse = sale.paidAmount || 0;
      }

      // Requirement 5:
      // - Reduce Paid amount
      // - Increase Customer Due
      // - Reduce Bank/Cash
      // - Keep original Sale and Profit unchanged
      const newPaid = Math.max(0, Number(((sale.paidAmount || 0) - amountToReverse).toFixed(3)));
      const grandTotal = sale.grandTotal || 0;
      const newDue = Math.max(0, Number((grandTotal - newPaid).toFixed(3)));

      sale.paidAmount = newPaid;
      sale.dueAmount = newDue;
      if (newPaid <= 0) {
        sale.paymentMethod = 'customer_credit';
      }
      sale.status = newDue > 0.0001 ? (newPaid > 0 ? 'partial_due' : 'completed') : 'completed';

      // Synchronize matching invoice
      const inv = this.state.invoices.find((i) => i.invoiceNumber === sale.invoiceNumber);
      if (inv) {
        inv.paidAmount = newPaid;
        inv.dueAmount = newDue;
        inv.paymentStatus = newDue <= 0.0001 ? 'paid' : (newPaid > 0 ? 'partial' : 'unpaid');
        inv.status = newDue <= 0.0001 ? 'paid' : 'partial';
      }

      // Reconcile customer dues across real invoices
      this.reconcileCustomerDues();
      this.persist();

      return {
        success: true,
        message: `Sale invoice ${sale.invoiceNumber} payment reversed: Paid amount reduced by ${formatBHD(amountToReverse)}, Customer Due increased to ${formatBHD(newDue)}, and ${account === 'cash' ? 'Cash' : 'Bank'} balance reduced. Sale revenue and profit remain unchanged.`,
        reversedAmount: amountToReverse,
        affectedAccount: account,
      };
    }

    // 3. Customer Due Collections & Standalone Receipts (Table 14: payments)
    const paymentIdx = (this.state.payments || []).findIndex((p) => p.id === transactionId);
    if (paymentIdx !== -1) {
      const p = this.state.payments[paymentIdx];
      if (!this.isItemAccessible(p.shopId)) {
        return { success: false, message: 'Forbidden: Access denied to payment from another shop.', error: 'Forbidden' };
      }
      const pAmount = p.amount || 0;
      const account: 'cash' | 'bank' = p.paymentMethod === 'cash' ? 'cash' : 'bank';
      const payShopId = p.shopId || this.getActiveShopId() || 'branch_1';
      this.recordDeletion({
        id: p.id,
        collection: 'payments',
        shopId: payShopId,
        secondaryKey: p.voucherNo ? `${payShopId}_${p.voucherNo}` : undefined,
      });

      // If it's a customer due collection linked to an invoice
      if (p.type === 'customer_receipt') {
        if (p.referenceInvoice) {
          const inv = this.state.invoices.find((i) => i.invoiceNumber === p.referenceInvoice);
          if (inv) {
            const newPaid = Math.max(0, Number(((inv.paidAmount || 0) - pAmount).toFixed(3)));
            const newDue = Math.max(0, Number(((inv.grandTotal || 0) - newPaid).toFixed(3)));
            inv.paidAmount = newPaid;
            inv.dueAmount = newDue;
            inv.paymentStatus = newDue <= 0.0001 ? 'paid' : (newPaid > 0 ? 'partial' : 'unpaid');
            inv.status = newDue <= 0.0001 ? 'paid' : 'partial';
          }

          const sale = this.state.sales.find((s) => s.invoiceNumber === p.referenceInvoice);
          if (sale) {
            const newPaid = Math.max(0, Number(((sale.paidAmount || 0) - pAmount).toFixed(3)));
            const newDue = Math.max(0, Number(((sale.grandTotal || 0) - newPaid).toFixed(3)));
            sale.paidAmount = newPaid;
            sale.dueAmount = newDue;
            sale.status = newDue <= 0.0001 ? 'completed' : 'partial_due';
          }
        }

        // Remove from payments list
        this.state.payments = this.state.payments.filter((_, idx) => idx !== paymentIdx);
        this.reconcileCustomerDues();
        this.persist();

        return {
          success: true,
          message: `Customer due collection of ${formatBHD(pAmount)} reversed: Customer Due balance increased by ${formatBHD(pAmount)}, and ${account === 'cash' ? 'Cash' : 'Bank'} balance reduced.`,
          reversedAmount: pAmount,
          affectedAccount: account,
        };
      }

      // If it's a supplier due payment
      if (p.type === 'supplier_payment' && p.referenceType !== 'consignment_settlement') {
        const sup = this.state.suppliers.find(
          (s) => s.id === p.partyId || (p.partyName && s.companyName.toLowerCase() === p.partyName.toLowerCase())
        );
        if (sup) {
          const newDue = Number(((sup.dueBalance || sup.balanceDue || 0) + pAmount).toFixed(3));
          this.updateSupplier(sup.id, { dueBalance: newDue, balanceDue: newDue });
        }

        this.state.payments = this.state.payments.filter((_, idx) => idx !== paymentIdx);
        this.persist();

        return {
          success: true,
          message: `Supplier payment of ${formatBHD(pAmount)} reversed: Supplier Due balance restored by +${formatBHD(pAmount)}, and ${account === 'cash' ? 'Cash' : 'Bank'} balance restored.`,
          reversedAmount: pAmount,
          affectedAccount: account,
        };
      }

      // Repair payment or other payment
      this.state.payments = this.state.payments.filter((_, idx) => idx !== paymentIdx);
      this.persist();
      return {
        success: true,
        message: `Payment of ${formatBHD(pAmount)} successfully reversed from ${account === 'cash' ? 'Cash' : 'Bank'}.`,
        reversedAmount: pAmount,
        affectedAccount: account,
      };
    }

    // 4. Salesman Cash Handovers (Table: salesmen.handovers)
    for (const sm of this.state.salesmen || []) {
      const list = sm.handovers || sm.remittances || [];
      const found = list.find((h) => h.id === transactionId);
      if (found) {
        if (!this.isItemAccessible(sm.shopId)) {
          return { success: false, message: 'Forbidden: Access denied to salesman from another shop.', error: 'Forbidden' };
        }
        const hAmount = found.amount || 0;
        this.deleteCashHandover(sm.id, found.id);
        this.persist();
        return {
          success: true,
          message: `Salesman cash handover of ${formatBHD(hAmount)} from ${sm.name} has been deleted: Main Cash decreased by ${formatBHD(hAmount)}, and Salesman's Hand Cash increased by ${formatBHD(hAmount)}. Sales and profit remain unchanged.`,
          reversedAmount: hAmount,
          affectedAccount: 'cash',
        };
      }
    }

    // 5. Expenses (Table: expenses)
    const expense = (this.state.expenses || []).find((e) => e.id === transactionId);
    if (expense) {
      if (!this.isItemAccessible(expense.shopId)) {
        return { success: false, message: 'Forbidden: Access denied to expense from another shop.', error: 'Forbidden' };
      }
      const eAmount = expense.amount || 0;
      const account: 'cash' | 'bank' = expense.paymentMethod === 'cash' ? 'cash' : 'bank';
      this.deleteExpense(expense.id);
      this.persist();
      return {
        success: true,
        message: `Expense "${expense.title}" of ${formatBHD(eAmount)} reversed: ${account === 'cash' ? 'Cash' : 'Bank'} balance restored by +${formatBHD(eAmount)}. Net Profit automatically recalculated.`,
        reversedAmount: eAmount,
        affectedAccount: account,
      };
    }

    // 6. Purchases (Table: purchases)
    if (transactionId.startsWith('po_') || (this.state.purchases || []).some((po) => po.id === transactionId)) {
      const poId = transactionId.replace(/^po_/, '');
      const po = this.state.purchases.find((p) => p.id === poId);
      if (po) {
        if (!this.isItemAccessible(po.shopId)) {
          return { success: false, message: 'Forbidden: Access denied to purchase from another shop.', error: 'Forbidden' };
        }
        const poPaid = po.paidAmount || 0;
        const account: 'cash' | 'bank' = po.paymentMethod === 'cash' ? 'cash' : 'bank';

        po.paidAmount = 0;
        po.dueAmount = po.grandTotal;

        if (po.supplierId) {
          const sup = this.state.suppliers.find((s) => s.id === po.supplierId);
          if (sup) {
            const newDue = Number(((sup.dueBalance || sup.balanceDue || 0) + poPaid).toFixed(3));
            this.updateSupplier(sup.id, { dueBalance: newDue, balanceDue: newDue });
          }
        }

        this.persist();
        return {
          success: true,
          message: `Purchase payment of ${formatBHD(poPaid)} for PO ${po.purchaseNumber} reversed: ${account === 'cash' ? 'Cash' : 'Bank'} balance restored by +${formatBHD(poPaid)}, and Supplier Due increased.`,
          reversedAmount: poPaid,
          affectedAccount: account,
        };
      }
    }

    return {
      success: false,
      message: 'Transaction not found or could not be identified for deletion.',
      error: 'Not found',
    };
  }

  /**
   * Admin-Only: Edits a Cash & Bank transaction and updates all affected account balances correctly.
   */
  public editCashBankTransaction(
    transactionId: string,
    updates: {
      amount?: number;
      source?: 'cash' | 'bank';
      paymentMethod?: string;
      date?: string;
      notes?: string;
      partyName?: string;
    }
  ): {
    success: boolean;
    message: string;
    error?: string;
  } {
    const activeShopId = this.getActiveShopId();
    const isMainShop = activeShopId === 'branch_1' || activeShopId === 'all' || this.isSuperAdmin();

    // 1. Opening Balances
    if (transactionId === 'op_bal_cash') {
      if (!isMainShop) return { success: false, message: 'Forbidden: Access restricted.', error: 'Forbidden' };
      if (updates.amount !== undefined && !isNaN(updates.amount)) {
        this.state.cashOpeningBalance = Math.max(0, Number(updates.amount.toFixed(3)));
      }
      if (updates.date) this.state.cashOpeningBalanceDate = updates.date;
      this.persist();
      return { success: true, message: `Cash Opening Balance updated to ${formatBHD(this.state.cashOpeningBalance)}.` };
    }

    if (transactionId === 'op_bal_bank') {
      if (!isMainShop) return { success: false, message: 'Forbidden: Access restricted.', error: 'Forbidden' };
      if (updates.amount !== undefined && !isNaN(updates.amount)) {
        this.state.bankOpeningBalance = Math.max(0, Number(updates.amount.toFixed(3)));
      }
      if (updates.date) this.state.bankOpeningBalanceDate = updates.date;
      this.persist();
      return { success: true, message: `Bank Opening Balance updated to ${formatBHD(this.state.bankOpeningBalance)}.` };
    }

    // 2. Sales Transactions
    if (
      transactionId.startsWith('sale_cash_') ||
      transactionId.startsWith('sale_bank_') ||
      transactionId.startsWith('sale_bp_') ||
      transactionId.startsWith('sale_card_')
    ) {
      const saleId = transactionId.replace(/^(sale_cash_|sale_bank_|sale_bp_|sale_card_)/, '');
      const sale = this.state.sales.find((s) => s.id === saleId);
      if (!sale) return { success: false, message: 'Sale not found', error: 'Sale not found' };
      if (!this.isItemAccessible(sale.shopId)) return { success: false, message: 'Forbidden: Access denied to sale from another shop.', error: 'Forbidden' };

      const oldAmount = sale.paidAmount || 0;
      const newAmount = updates.amount !== undefined && !isNaN(updates.amount) ? Math.max(0, updates.amount) : oldAmount;
      const diff = Number((newAmount - oldAmount).toFixed(3));

      const newPaid = Math.min(sale.grandTotal, Math.max(0, Number(((sale.paidAmount || 0) + diff).toFixed(3))));
      const newDue = Math.max(0, Number(((sale.grandTotal || 0) - newPaid).toFixed(3)));

      sale.paidAmount = newPaid;
      sale.dueAmount = newDue;

      if (sale.paymentMethod === 'split' && sale.splitDetails) {
        if (transactionId.startsWith('sale_cash_')) sale.splitDetails.cash = newAmount;
        else if (transactionId.startsWith('sale_bp_')) sale.splitDetails.benefitPay = newAmount;
        else if (transactionId.startsWith('sale_card_')) sale.splitDetails.card = newAmount;
      } else if (updates.paymentMethod) {
        sale.paymentMethod = updates.paymentMethod as any;
      } else if (updates.source) {
        sale.paymentMethod = updates.source === 'cash' ? 'cash' : 'benefit_pay';
      }

      if (updates.date) sale.date = updates.date;
      if (updates.notes !== undefined) sale.notes = updates.notes;

      // Sync invoice
      const inv = this.state.invoices.find((i) => i.invoiceNumber === sale.invoiceNumber);
      if (inv) {
        inv.paidAmount = newPaid;
        inv.dueAmount = newDue;
        inv.paymentStatus = newDue <= 0.0001 ? 'paid' : (newPaid > 0 ? 'partial' : 'unpaid');
        inv.status = newDue <= 0.0001 ? 'paid' : 'partial';
      }

      this.reconcileCustomerDues();
      this.persist();

      return {
        success: true,
        message: `Sale invoice ${sale.invoiceNumber} transaction updated to ${formatBHD(newAmount)}. Balances refreshed.`,
      };
    }

    // 3. Customer Due Collections & Standalone Payments
    const payment = (this.state.payments || []).find((p) => p.id === transactionId);
    if (payment) {
      if (!this.isItemAccessible(payment.shopId)) {
        return { success: false, message: 'Forbidden: Access denied to payment from another shop.', error: 'Forbidden' };
      }
      const oldAmount = payment.amount || 0;
      const newAmount = updates.amount !== undefined && !isNaN(updates.amount) ? Math.max(0, updates.amount) : oldAmount;
      const diff = Number((newAmount - oldAmount).toFixed(3));

      payment.amount = newAmount;
      if (updates.paymentMethod) payment.paymentMethod = updates.paymentMethod as any;
      if (updates.date) payment.date = updates.date;
      if (updates.notes !== undefined) payment.notes = updates.notes;
      if (updates.partyName) payment.partyName = updates.partyName;

      // If customer receipt linked to invoice
      if (payment.type === 'customer_receipt' && payment.referenceInvoice) {
        const inv = this.state.invoices.find((i) => i.invoiceNumber === payment.referenceInvoice);
        if (inv) {
          const newPaid = Math.min(inv.grandTotal, Math.max(0, Number(((inv.paidAmount || 0) + diff).toFixed(3))));
          const newDue = Math.max(0, Number(((inv.grandTotal || 0) - newPaid).toFixed(3)));
          inv.paidAmount = newPaid;
          inv.dueAmount = newDue;
          inv.paymentStatus = newDue <= 0.0001 ? 'paid' : (newPaid > 0 ? 'partial' : 'unpaid');
        }
        const sale = this.state.sales.find((s) => s.invoiceNumber === payment.referenceInvoice);
        if (sale) {
          const newPaid = Math.min(sale.grandTotal, Math.max(0, Number(((sale.paidAmount || 0) + diff).toFixed(3))));
          const newDue = Math.max(0, Number(((sale.grandTotal || 0) - newPaid).toFixed(3)));
          sale.paidAmount = newPaid;
          sale.dueAmount = newDue;
        }
        this.reconcileCustomerDues();
      }

      // If supplier payment
      if (payment.type === 'supplier_payment' && payment.referenceType !== 'consignment_settlement') {
        const sup = this.state.suppliers.find(
          (s) => s.id === payment.partyId || (payment.partyName && s.companyName.toLowerCase() === payment.partyName.toLowerCase())
        );
        if (sup) {
          const newDue = Math.max(0, Number(((sup.dueBalance || sup.balanceDue || 0) - diff).toFixed(3)));
          this.updateSupplier(sup.id, { dueBalance: newDue, balanceDue: newDue });
        }
      }

      this.persist();
      return { success: true, message: `Payment record updated to ${formatBHD(newAmount)}. Balances refreshed.` };
    }

    // 4. Salesman Handover
    for (const sm of this.state.salesmen || []) {
      const list = sm.handovers || sm.remittances || [];
      const found = list.find((h) => h.id === transactionId);
      if (found) {
        if (!this.isItemAccessible(sm.shopId)) {
          return { success: false, message: 'Forbidden: Access denied to salesman from another shop.', error: 'Forbidden' };
        }
        this.updateCashHandover(sm.id, found.id, {
          amount: updates.amount,
          date: updates.date,
          notes: updates.notes,
          receivedBy: updates.partyName,
        });
        this.persist();
        return { success: true, message: `Salesman handover updated successfully. Cash balances refreshed.` };
      }
    }

    // 5. Expenses
    const expense = (this.state.expenses || []).find((e) => e.id === transactionId);
    if (expense) {
      if (!this.isItemAccessible(expense.shopId)) {
        return { success: false, message: 'Forbidden: Access denied to expense from another shop.', error: 'Forbidden' };
      }
      this.updateExpense(expense.id, {
        amount: updates.amount !== undefined ? updates.amount : expense.amount,
        paymentMethod: (updates.paymentMethod || (updates.source === 'bank' ? 'benefit_pay' : 'cash')) as any,
        date: updates.date || expense.date,
        notes: updates.notes !== undefined ? updates.notes : expense.notes,
      });
      this.persist();
      return { success: true, message: `Expense record updated. Net Profit and Balances refreshed.` };
    }

    // 6. Purchases
    if (transactionId.startsWith('po_') || (this.state.purchases || []).some((po) => po.id === transactionId)) {
      const poId = transactionId.replace(/^po_/, '');
      const po = this.state.purchases.find((p) => p.id === poId);
      if (po) {
        if (!this.isItemAccessible(po.shopId)) {
          return { success: false, message: 'Forbidden: Access denied to purchase from another shop.', error: 'Forbidden' };
        }
        const oldPaid = po.paidAmount || 0;
        const newPaid = updates.amount !== undefined && !isNaN(updates.amount) ? Math.min(po.grandTotal, Math.max(0, updates.amount)) : oldPaid;
        const diff = Number((newPaid - oldPaid).toFixed(3));

        po.paidAmount = newPaid;
        po.dueAmount = Math.max(0, Number((po.grandTotal - newPaid).toFixed(3)));
        if (updates.paymentMethod) po.paymentMethod = updates.paymentMethod as any;
        if (updates.date) po.date = updates.date;

        if (po.supplierId) {
          const sup = this.state.suppliers.find((s) => s.id === po.supplierId);
          if (sup) {
            const newDue = Math.max(0, Number(((sup.dueBalance || sup.balanceDue || 0) - diff).toFixed(3)));
            this.updateSupplier(sup.id, { dueBalance: newDue, balanceDue: newDue });
          }
        }

        this.persist();
        return { success: true, message: `Purchase transaction updated. Balances refreshed.` };
      }
    }

    return { success: false, message: 'Transaction could not be found to update.', error: 'Not found' };
  }

  // ==========================================
  // CONSIGNMENT STOCK & SETTLEMENT ENGINE
  // ==========================================

  private lastConsignmentSubmissionKey: string = '';

  public getConsignmentStocks(): ConsignmentStockItem[] {
    return this.getState().consignment_stocks || [];
  }

  public getConsignmentSales(): ConsignmentSaleLink[] {
    return this.getState().consignment_sales || [];
  }

  public getConsignmentSettlements(): ConsignmentSettlement[] {
    return this.getState().consignment_settlements || [];
  }

  public getConsignmentLogs(): ConsignmentStockLog[] {
    return this.getState().consignment_logs || [];
  }

  public getConsignmentStocksForProduct(productId: string, onlyAvailable: boolean = true): ConsignmentStockItem[] {
    const list = (this.getState().consignment_stocks || []).filter((cs) => cs.productId === productId);
    return onlyAvailable ? list.filter((cs) => cs.remainingQuantity > 0) : list;
  }

  public createOrFindConsignmentProduct(params: {
    name: string;
    sku?: string;
    barcode?: string;
    category?: Product['category'];
    brand?: string;
    model?: string;
    description?: string;
    warranty?: string;
    unit?: string;
    minimumStock?: number;
    hasImei?: boolean;
    supplierCost: number;
    sellingPrice: number;
    supplierId?: string;
    supplierName?: string;
  }): { product: Product; isExisting: boolean } {
    const cleanName = (params.name || '').trim();
    const cleanSku = (params.sku || '').trim();
    const cleanBarcode = (params.barcode || '').trim();
    const cleanBrand = (params.brand || '').trim();
    const cleanModel = (params.model || params.description || '').trim();
    const cleanWarranty = params.warranty !== undefined ? params.warranty.trim() : undefined;

    // Prevent duplicate Item records: reuse existing Inventory item if Name, SKU/Code, or Barcode matches
    const existing = (this.state.products || []).find((p) => {
      if (cleanName && p.name.trim().toLowerCase() === cleanName.toLowerCase()) return true;
      if (
        cleanSku &&
        ((p.sku && p.sku.trim().toLowerCase() === cleanSku.toLowerCase()) ||
          (p.code && p.code.trim().toLowerCase() === cleanSku.toLowerCase()))
      ) {
        return true;
      }
      if (cleanBarcode && p.barcode && p.barcode.trim().toLowerCase() === cleanBarcode.toLowerCase()) {
        return true;
      }
      return false;
    });

    if (existing) {
      const updates: Partial<Product> = {};
      if (cleanWarranty !== undefined && cleanWarranty !== '') {
        updates.warranty = cleanWarranty;
      }
      if (!existing.barcode && cleanBarcode && this.isBarcodeUnique(cleanBarcode, existing.id)) {
        updates.barcode = cleanBarcode;
      }
      if (!existing.sku && cleanSku) {
        updates.sku = cleanSku;
        updates.code = cleanSku;
      }
      if (cleanBrand && (!existing.brand || existing.brand === 'General')) {
        updates.brand = cleanBrand;
      }
      if (cleanModel && !existing.model) {
        updates.model = cleanModel;
      }
      if (Object.keys(updates).length > 0) {
        this.updateProduct(existing.id, updates);
        const refreshed = this.state.products.find((p) => p.id === existing.id) || existing;
        return { product: refreshed, isExisting: true };
      }
      return { product: existing, isExisting: true };
    }

    const generatedSku =
      cleanSku || `CONS-${Date.now().toString().slice(-6)}`;
    const generatedBarcode =
      cleanBarcode && this.isBarcodeUnique(cleanBarcode)
        ? cleanBarcode
        : this.generateUniqueBarcode();
    const cost = Number(Math.max(0, Number(params.supplierCost) || 0).toFixed(3));
    const price = Number(Math.max(0, Number(params.sellingPrice) || 0).toFixed(3));

    // Create catalog item with Shop-Owned stock = 0 so Shop-Owned and Consignment stock stay 100% separate
    const newProduct = this.addProduct({
      name: cleanName,
      sku: generatedSku,
      code: generatedSku,
      barcode: generatedBarcode,
      category: params.category || 'accessories',
      brand: cleanBrand || 'General',
      model: cleanModel || undefined,
      warranty: cleanWarranty || undefined,
      purchasePrice: cost,
      costPrice: cost,
      sellingPrice: price,
      wholesalePrice: price,
      quantity: 0,
      stock: 0,
      minimumStock: params.minimumStock ?? 0,
      reorderLevel: params.minimumStock ?? 0,
      supplierId: params.supplierId,
      supplierName: params.supplierName,
      supplier: params.supplierName,
      unit: params.unit || 'pcs',
      hasImei: Boolean(params.hasImei),
      productType:
        params.category === 'phones'
          ? 'phone'
          : params.category === 'spare_parts'
          ? 'spare_part'
          : 'accessory',
    });

    return { product: newProduct, isExisting: false };
  }

  public addOrReplenishConsignmentStock(params: {
    supplierId: string;
    supplierName?: string;
    date?: string;
    notes?: string;
    submissionKey?: string;
    items: Array<{
      productId: string;
      quantity: number;
      supplierCost: number;
      sellingPrice: number;
      warranty?: string;
      sku?: string;
      barcode?: string;
      brand?: string;
      model?: string;
      description?: string;
      notes?: string;
    }>;
  }): { success: boolean; message: string; records: ConsignmentStockItem[] } {
    if (params.submissionKey && this.lastConsignmentSubmissionKey === params.submissionKey) {
      return {
        success: false,
        message: 'Duplicate consignment delivery prevented.',
        records: [],
      };
    }
    if (params.submissionKey) {
      this.lastConsignmentSubmissionKey = params.submissionKey;
    }

    const supplier = (this.state.suppliers || []).find(
      (s) =>
        s.id === params.supplierId ||
        (params.supplierName && s.companyName.trim().toLowerCase() === params.supplierName.trim().toLowerCase())
    );
    if (!supplier) {
      return {
        success: false,
        message: 'Selected Supplier not found.',
        records: [],
      };
    }
    if (!this.isItemAccessible(supplier.shopId)) {
      return {
        success: false,
        message: 'Forbidden: Access denied to supplier from another shop.',
        records: [],
      };
    }

    const targetShopId = this.isSuperAdmin()
      ? (supplier.shopId || this.resolveNewItemShopId())
      : this.getActiveShopId();

    const validItems = (params.items || []).filter(
      (it) => it.productId && Number(it.quantity) > 0 && Number(it.supplierCost) >= 0 && Number(it.sellingPrice) >= 0
    );
    if (validItems.length === 0) {
      return {
        success: false,
        message: 'Please add at least one valid inventory item with quantity > 0.',
        records: [],
      };
    }

    const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 16);
    const dateStr = (params.date || nowIso).split(' ')[0].split('T')[0];
    const periodMonth = dateStr.slice(0, 7);
    const updatedRecords: ConsignmentStockItem[] = [];

    if (!Array.isArray(this.state.consignment_stocks)) this.state.consignment_stocks = [];
    if (!Array.isArray(this.state.consignment_logs)) this.state.consignment_logs = [];

    validItems.forEach((entry, idx) => {
      const product = this.state.products.find((p) => p.id === entry.productId);
      if (!product) return;

      const qty = Math.max(1, Math.round(Number(entry.quantity) || 0));
      const supplierCost = Number(Math.max(0, Number(entry.supplierCost) || 0).toFixed(3));
      const sellingPrice = Number(Math.max(0, Number(entry.sellingPrice) || 0).toFixed(3));
      const entryWarranty =
        entry.warranty !== undefined ? entry.warranty.trim() : undefined;

      // Sync warranty/sku/barcode to product catalog if provided and non-conflicting
      const prodUpdates: Partial<Product> = {};
      if (entryWarranty !== undefined) {
        prodUpdates.warranty = entryWarranty || undefined;
      }
      if (entry.sku?.trim() && !product.sku) {
        prodUpdates.sku = entry.sku.trim();
        prodUpdates.code = entry.sku.trim();
      }
      if (
        entry.barcode?.trim() &&
        !product.barcode &&
        this.isBarcodeUnique(entry.barcode.trim(), product.id)
      ) {
        prodUpdates.barcode = entry.barcode.trim();
      }
      if (Object.keys(prodUpdates).length > 0) {
        Object.assign(product, prodUpdates);
      }

      const existingIdx = this.state.consignment_stocks.findIndex(
        (cs) => cs.supplierId === supplier.id && cs.productId === product.id
      );

      if (existingIdx >= 0) {
        const existing = this.state.consignment_stocks[existingIdx];
        if (!this.isItemAccessible(existing.shopId)) return;
        const newReceived = existing.receivedQuantity + qty;
        const newRemaining = Math.max(0, newReceived - existing.soldQuantity);
        const resolvedWarranty =
          entryWarranty !== undefined
            ? entryWarranty || undefined
            : existing.warranty ?? product.warranty;
        const updatedItem: ConsignmentStockItem = {
          ...existing,
          supplierName: supplier.companyName,
          productName: product.name,
          sku: entry.sku?.trim() || product.sku || product.code || existing.sku,
          barcode: entry.barcode?.trim() || product.barcode || existing.barcode,
          category: product.category || existing.category,
          brand: entry.brand?.trim() || product.brand || existing.brand,
          model: entry.model?.trim() || entry.description?.trim() || product.model || existing.model,
          description:
            entry.description?.trim() || entry.model?.trim() || existing.description || product.model,
          warranty: resolvedWarranty,
          stockType: 'consignment',
          receivedQuantity: newReceived,
          remainingQuantity: newRemaining,
          supplierCost,
          sellingPrice,
          receivedDate: dateStr,
          periodMonth,
          shopId: existing.shopId || targetShopId,
          notes: entry.notes || params.notes || existing.notes,
          updatedAt: nowIso,
        };
        this.state.consignment_stocks[existingIdx] = updatedItem;
        updatedRecords.push(updatedItem);

        const logEntry: ConsignmentStockLog = {
          id: `csl_${Date.now()}_${idx}_${Math.floor(Math.random() * 1000)}`,
          consignmentStockId: updatedItem.id,
          supplierId: supplier.id,
          supplierName: supplier.companyName,
          productId: product.id,
          productName: product.name,
          sku: product.sku || product.code,
          type: 'replenished',
          quantity: qty,
          supplierCost,
          sellingPrice,
          referenceNo: `REPL-${dateStr.replace(/-/g, '')}`,
          date: dateStr,
          periodMonth,
          shopId: updatedItem.shopId || targetShopId,
          notes: entry.notes || params.notes || `Replenished +${qty} pcs (Available: ${newRemaining} pcs)`,
          createdAt: nowIso,
        };
        this.state.consignment_logs = [logEntry, ...this.state.consignment_logs];
      } else {
        const resolvedWarranty =
          entryWarranty !== undefined ? entryWarranty || undefined : product.warranty;
        const newStock: ConsignmentStockItem = {
          id: `cstock_${Date.now()}_${idx}_${Math.floor(Math.random() * 1000)}`,
          supplierId: supplier.id,
          supplierName: supplier.companyName,
          productId: product.id,
          productName: product.name,
          sku: entry.sku?.trim() || product.sku || product.code,
          barcode: entry.barcode?.trim() || product.barcode,
          category: product.category,
          brand: entry.brand?.trim() || product.brand,
          model: entry.model?.trim() || entry.description?.trim() || product.model,
          description: entry.description?.trim() || entry.model?.trim() || product.model,
          warranty: resolvedWarranty,
          stockType: 'consignment',
          receivedQuantity: qty,
          soldQuantity: 0,
          remainingQuantity: qty,
          settledQuantity: 0,
          supplierCost,
          sellingPrice,
          soldCostTotal: 0,
          salesTotal: 0,
          consignmentProfit: 0,
          settledAmountTotal: 0,
          supplierPayable: 0,
          receivedDate: dateStr,
          periodMonth,
          shopId: targetShopId,
          notes: entry.notes || params.notes,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        this.state.consignment_stocks = [newStock, ...this.state.consignment_stocks];
        updatedRecords.push(newStock);

        const logEntry: ConsignmentStockLog = {
          id: `csl_${Date.now()}_${idx}_${Math.floor(Math.random() * 1000)}`,
          consignmentStockId: newStock.id,
          supplierId: supplier.id,
          supplierName: supplier.companyName,
          productId: product.id,
          productName: product.name,
          sku: product.sku || product.code,
          type: 'received',
          quantity: qty,
          supplierCost,
          sellingPrice,
          referenceNo: `CONS-${dateStr.replace(/-/g, '')}`,
          date: dateStr,
          periodMonth,
          shopId: targetShopId,
          notes: entry.notes || params.notes || `Initial consignment delivery: ${qty} pcs`,
          createdAt: nowIso,
        };
        this.state.consignment_logs = [logEntry, ...this.state.consignment_logs];
      }
    });

    this.persist();
    return {
      success: true,
      message: `Saved ${updatedRecords.length} consignment item(s) for ${supplier.companyName}. Shop-Owned inventory and normal Purchases were not affected.`,
      records: updatedRecords,
    };
  }

  public updateConsignmentStockItem(
    id: string,
    updates: {
      receivedQuantity?: number;
      supplierCost?: number;
      sellingPrice?: number;
      receivedDate?: string;
      warranty?: string;
      sku?: string;
      barcode?: string;
      brand?: string;
      model?: string;
      description?: string;
      notes?: string;
    }
  ): { success: boolean; message: string; updated?: ConsignmentStockItem } {
    const list = this.state.consignment_stocks || [];
    const idx = list.findIndex((cs) => cs.id === id);
    if (idx === -1) {
      return { success: false, message: 'Consignment stock item not found.' };
    }

    const existing = list[idx];
    if (!this.isItemAccessible(existing.shopId)) {
      return { success: false, message: 'Forbidden: Access denied to consignment item from another shop.' };
    }
    const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 16);
    const newReceived =
      updates.receivedQuantity !== undefined
        ? Math.max(existing.soldQuantity, Math.round(Number(updates.receivedQuantity) || 0))
        : existing.receivedQuantity;
    const newRemaining = Math.max(0, newReceived - existing.soldQuantity);
    const newSupplierCost =
      updates.supplierCost !== undefined
        ? Number(Math.max(0, Number(updates.supplierCost) || 0).toFixed(3))
        : existing.supplierCost;
    const newSellingPrice =
      updates.sellingPrice !== undefined
        ? Number(Math.max(0, Number(updates.sellingPrice) || 0).toFixed(3))
        : existing.sellingPrice;
    const newDate = updates.receivedDate ? updates.receivedDate.split('T')[0].split(' ')[0] : existing.receivedDate;
    const newWarranty =
      updates.warranty !== undefined ? updates.warranty.trim() || undefined : existing.warranty;

    // Sync warranty/sku/barcode to linked Product if edited
    if (existing.productId) {
      const prod = this.state.products.find((p) => p.id === existing.productId);
      if (prod) {
        if (updates.warranty !== undefined) {
          prod.warranty = newWarranty;
        }
        if (updates.sku !== undefined && updates.sku.trim()) {
          prod.sku = updates.sku.trim();
          prod.code = updates.sku.trim();
        }
        if (
          updates.barcode !== undefined &&
          updates.barcode.trim() &&
          this.isBarcodeUnique(updates.barcode.trim(), prod.id)
        ) {
          prod.barcode = updates.barcode.trim();
        }
      }
    }

    // If supplierCost was edited and there are unsettled sales, recalculate unsettled cost & payable accurately
    let newSoldCostTotal = existing.soldCostTotal;
    if (updates.supplierCost !== undefined && existing.soldQuantity > existing.settledQuantity) {
      const unsettledUnits = existing.soldQuantity - existing.settledQuantity;
      newSoldCostTotal = Number((existing.settledAmountTotal + unsettledUnits * newSupplierCost).toFixed(3));
    }
    const newProfit = Number((existing.salesTotal - newSoldCostTotal).toFixed(3));
    const newPayable = Math.max(0, Number((newSoldCostTotal - existing.settledAmountTotal).toFixed(3)));

    const updatedItem: ConsignmentStockItem = {
      ...existing,
      receivedQuantity: newReceived,
      remainingQuantity: newRemaining,
      supplierCost: newSupplierCost,
      sellingPrice: newSellingPrice,
      soldCostTotal: newSoldCostTotal,
      consignmentProfit: newProfit,
      supplierPayable: newPayable,
      receivedDate: newDate,
      periodMonth: newDate.slice(0, 7),
      warranty: newWarranty,
      sku: updates.sku !== undefined ? updates.sku.trim() || existing.sku : existing.sku,
      barcode:
        updates.barcode !== undefined ? updates.barcode.trim() || existing.barcode : existing.barcode,
      brand: updates.brand !== undefined ? updates.brand.trim() || existing.brand : existing.brand,
      model: updates.model !== undefined ? updates.model.trim() || existing.model : existing.model,
      description:
        updates.description !== undefined
          ? updates.description.trim() || existing.description
          : existing.description,
      notes: updates.notes !== undefined ? updates.notes : existing.notes,
      updatedAt: nowIso,
    };

    this.state.consignment_stocks = [...list.slice(0, idx), updatedItem, ...list.slice(idx + 1)];

    // Update unsettled sale links for this consignment stock if supplierCost changed
    if (updates.supplierCost !== undefined) {
      this.state.consignment_sales = (this.state.consignment_sales || []).map((link) => {
        if (link.consignmentStockId !== id || link.isSettled) return link;
        const linkCostTotal = Number((newSupplierCost * link.quantity).toFixed(3));
        return {
          ...link,
          supplierCost: newSupplierCost,
          soldCostTotal: linkCostTotal,
          consignmentProfit: Number((link.salesTotal - linkCostTotal).toFixed(3)),
        };
      });
    }

    const logEntry: ConsignmentStockLog = {
      id: `csl_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      consignmentStockId: updatedItem.id,
      supplierId: updatedItem.supplierId,
      supplierName: updatedItem.supplierName,
      productId: updatedItem.productId,
      productName: updatedItem.productName,
      sku: updatedItem.sku,
      type: 'adjusted',
      quantity: newReceived - existing.receivedQuantity,
      supplierCost: newSupplierCost,
      sellingPrice: newSellingPrice,
      date: newDate,
      periodMonth: newDate.slice(0, 7),
      notes: `Updated consignment item (Received: ${newReceived}, Remaining: ${newRemaining}, Cost: ${formatBHD(newSupplierCost)})`,
      createdAt: nowIso,
    };
    this.state.consignment_logs = [logEntry, ...(this.state.consignment_logs || [])];

    this.persist();
    return {
      success: true,
      message: `Consignment item "${updatedItem.productName}" updated.`,
      updated: updatedItem,
    };
  }

  public deleteConsignmentStockItem(id: string): { success: boolean; message: string } {
    const existing = (this.state.consignment_stocks || []).find((cs) => cs.id === id);
    if (!existing) {
      return { success: false, message: 'Consignment stock record not found.' };
    }
    if (!this.isItemAccessible(existing.shopId)) {
      return { success: false, message: 'Forbidden: Access denied to consignment item from another shop.' };
    }

    const csShopId = existing.shopId || this.getActiveShopId() || 'branch_1';
    const removedLinks = (this.state.consignment_sales || []).filter((link) => link.consignmentStockId === id);
    const removedLogs = (this.state.consignment_logs || []).filter((log) => log.consignmentStockId === id);
    const markers: Array<{ id: string; collection: string; shopId?: string; secondaryKey?: string }> = [
      {
        id: existing.id,
        collection: 'consignment_stocks',
        shopId: csShopId,
        secondaryKey: existing.supplierId && existing.productId ? `${csShopId}_${existing.supplierId}_${existing.productId}` : `${csShopId}_${existing.id}`,
      },
    ];
    for (const link of removedLinks) {
      markers.push({
        id: link.id,
        collection: 'consignment_sales',
        shopId: link.shopId || csShopId,
        secondaryKey: link.saleId && link.consignmentStockId ? `${link.shopId || csShopId}_${link.saleId}_${link.consignmentStockId}` : `${link.shopId || csShopId}_${link.id}`,
      });
    }
    for (const log of removedLogs) {
      markers.push({
        id: log.id,
        collection: 'consignment_logs',
        shopId: log.shopId || csShopId,
      });
    }
    this.recordDeletions(markers);

    // Remove only this consignment item and its consignment linkages; never touch normal sales/purchases/inventory
    this.state.consignment_stocks = (this.state.consignment_stocks || []).filter((cs) => cs.id !== id);
    this.state.consignment_sales = (this.state.consignment_sales || []).filter(
      (link) => link.consignmentStockId !== id
    );
    this.state.consignment_logs = (this.state.consignment_logs || []).filter(
      (log) => log.consignmentStockId !== id
    );

    this.persist();
    return {
      success: true,
      message: `Removed consignment record for "${existing.productName}" (${existing.supplierName}). Shop-owned inventory and historical sales/purchases remain untouched.`,
    };
  }

  public recordConsignmentSaleFromInvoice(sale: Sale, item: SaleItem): void {
    if (!Array.isArray(this.state.consignment_stocks)) this.state.consignment_stocks = [];
    if (!Array.isArray(this.state.consignment_sales)) this.state.consignment_sales = [];
    if (!Array.isArray(this.state.consignment_logs)) this.state.consignment_logs = [];

    const targetIdx = this.state.consignment_stocks.findIndex(
      (cs) =>
        cs.id === item.consignmentStockId ||
        (item.consignmentSupplierId &&
          cs.supplierId === item.consignmentSupplierId &&
          cs.productId === item.productId)
    );
    if (targetIdx === -1) return;

    const target = this.state.consignment_stocks[targetIdx];

    // Duplicate prevention: ensure same invoice + consignmentStockId never deducts stock or adds payable twice
    const alreadyRecorded = this.state.consignment_sales.some(
      (link) =>
        (link.saleId === sale.id || link.invoiceNumber === sale.invoiceNumber) &&
        link.consignmentStockId === target.id &&
        link.productId === item.productId
    );
    if (alreadyRecorded) return;

    const qty = Math.max(1, Number(item.quantity) || 1);
    const unitSupplierCost = Number((item.unitCost ?? target.supplierCost ?? 0).toFixed(3));
    const lineSoldCost = Number((unitSupplierCost * qty).toFixed(3));
    const lineSalesTotal = Number((item.total ?? (item.unitPrice || target.sellingPrice) * qty).toFixed(3));
    const lineProfit = Number((lineSalesTotal - lineSoldCost).toFixed(3));

    const newSoldQty = target.soldQuantity + qty;
    const newRemainingQty = Math.max(0, target.receivedQuantity - newSoldQty);
    const newSoldCostTotal = Number((target.soldCostTotal + lineSoldCost).toFixed(3));
    const newSalesTotal = Number((target.salesTotal + lineSalesTotal).toFixed(3));
    const newProfitTotal = Number((newSalesTotal - newSoldCostTotal).toFixed(3));
    const newSupplierPayable = Math.max(0, Number((newSoldCostTotal - target.settledAmountTotal).toFixed(3)));

    const saleDateStr = (sale.date || sale.createdAt || new Date().toISOString()).split('T')[0].split(' ')[0];
    const periodMonth = saleDateStr.slice(0, 7);
    const nowIso = sale.date || sale.createdAt || new Date().toISOString().replace('T', ' ').slice(0, 16);

    const updatedStock: ConsignmentStockItem = {
      ...target,
      soldQuantity: newSoldQty,
      remainingQuantity: newRemainingQty,
      soldCostTotal: newSoldCostTotal,
      salesTotal: newSalesTotal,
      consignmentProfit: newProfitTotal,
      supplierPayable: newSupplierPayable,
      updatedAt: nowIso,
    };

    this.state.consignment_stocks[targetIdx] = updatedStock;

    const saleLink: ConsignmentSaleLink = {
      id: `csale_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      consignmentStockId: target.id,
      saleId: sale.id,
      invoiceNumber: sale.invoiceNumber,
      supplierId: target.supplierId,
      supplierName: target.supplierName,
      productId: target.productId,
      productName: target.productName,
      sku: target.sku,
      quantity: qty,
      supplierCost: unitSupplierCost,
      sellingPrice: Number((lineSalesTotal / qty).toFixed(3)),
      soldCostTotal: lineSoldCost,
      salesTotal: lineSalesTotal,
      consignmentProfit: lineProfit,
      settledQuantity: 0,
      settledAmount: 0,
      isSettled: false,
      date: saleDateStr,
      periodMonth,
      shopId: sale.shopId || target.shopId || this.getActiveShopId(),
      createdAt: nowIso,
    };
    this.state.consignment_sales = [saleLink, ...this.state.consignment_sales];

    const logEntry: ConsignmentStockLog = {
      id: `csl_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      consignmentStockId: target.id,
      supplierId: target.supplierId,
      supplierName: target.supplierName,
      productId: target.productId,
      productName: target.productName,
      sku: target.sku,
      type: 'sold',
      quantity: -qty,
      supplierCost: unitSupplierCost,
      sellingPrice: Number((lineSalesTotal / qty).toFixed(3)),
      referenceNo: sale.invoiceNumber,
      date: saleDateStr,
      periodMonth,
      shopId: sale.shopId || target.shopId || this.getActiveShopId(),
      notes: `Sold ${qty} pcs on Invoice ${sale.invoiceNumber} (Payable: +${formatBHD(lineSoldCost)}, Profit: +${formatBHD(lineProfit)})`,
      createdAt: nowIso,
    };
    this.state.consignment_logs = [logEntry, ...this.state.consignment_logs];
  }

  public reverseConsignmentSalesForInvoice(saleId: string, invoiceNumber?: string): void {
    if (!Array.isArray(this.state.consignment_sales) || this.state.consignment_sales.length === 0) return;

    const matchingLinks = this.state.consignment_sales.filter(
      (link) => link.saleId === saleId || (invoiceNumber && link.invoiceNumber === invoiceNumber)
    );
    if (matchingLinks.length === 0) return;

    const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 16);
    const dateStr = nowIso.split(' ')[0];

    matchingLinks.forEach((link) => {
      const idx = (this.state.consignment_stocks || []).findIndex((cs) => cs.id === link.consignmentStockId);
      if (idx !== -1) {
        const target = this.state.consignment_stocks[idx];
        const newSoldQty = Math.max(0, target.soldQuantity - link.quantity);
        const newRemainingQty = Math.max(0, target.receivedQuantity - newSoldQty);
        const newSoldCost = Math.max(0, Number((target.soldCostTotal - link.soldCostTotal).toFixed(3)));
        const newSalesTotal = Math.max(0, Number((target.salesTotal - link.salesTotal).toFixed(3)));
        const newProfit = Number((newSalesTotal - newSoldCost).toFixed(3));
        const newSettledQty = Math.max(0, target.settledQuantity - (link.settledQuantity || 0));
        const newSettledAmt = Math.max(
          0,
          Number((target.settledAmountTotal - (link.settledAmount || 0)).toFixed(3))
        );
        const newPayable = Math.max(0, Number((newSoldCost - newSettledAmt).toFixed(3)));

        this.state.consignment_stocks[idx] = {
          ...target,
          soldQuantity: newSoldQty,
          remainingQuantity: newRemainingQty,
          soldCostTotal: newSoldCost,
          salesTotal: newSalesTotal,
          consignmentProfit: newProfit,
          settledQuantity: newSettledQty,
          settledAmountTotal: newSettledAmt,
          supplierPayable: newPayable,
          updatedAt: nowIso,
        };

        const logEntry: ConsignmentStockLog = {
          id: `csl_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
          consignmentStockId: target.id,
          supplierId: target.supplierId,
          supplierName: target.supplierName,
          productId: target.productId,
          productName: target.productName,
          sku: target.sku,
          type: 'sale_reversed',
          quantity: link.quantity,
          supplierCost: link.supplierCost,
          sellingPrice: link.sellingPrice,
          referenceNo: link.invoiceNumber,
          date: dateStr,
          periodMonth: dateStr.slice(0, 7),
          shopId: target.shopId || link.shopId || this.getActiveShopId(),
          notes: `Reversed ${link.quantity} pcs from Invoice ${link.invoiceNumber}`,
          createdAt: nowIso,
        };
        this.state.consignment_logs = [logEntry, ...(this.state.consignment_logs || [])];
      }
    });

    const markers: Array<{ id: string; collection: string; shopId?: string; secondaryKey?: string }> = matchingLinks.map((link) => ({
      id: link.id,
      collection: 'consignment_sales',
      shopId: link.shopId || this.getActiveShopId() || 'branch_1',
      secondaryKey: link.saleId && link.consignmentStockId ? `${link.shopId || 'branch_1'}_${link.saleId}_${link.consignmentStockId}` : undefined,
    }));
    this.recordDeletions(markers);

    this.state.consignment_sales = this.state.consignment_sales.filter(
      (link) => !(link.saleId === saleId || (invoiceNumber && link.invoiceNumber === invoiceNumber))
    );
  }

  public settleConsignmentSupplier(params: {
    supplierId: string;
    paymentMethod: 'cash' | 'benefit_pay' | 'card' | 'bank_transfer';
    amountToPay?: number;
    consignmentStockIds?: string[];
    periodMonth?: string;
    date?: string;
    referenceNo?: string;
    notes?: string;
  }): {
    success: boolean;
    message: string;
    settlement?: ConsignmentSettlement;
  } {
    const supplier = (this.state.suppliers || []).find((s) => s.id === params.supplierId);
    if (!supplier) {
      return { success: false, message: 'Supplier not found.' };
    }
    if (!this.isItemAccessible(supplier.shopId)) {
      return { success: false, message: 'Forbidden: Access denied to supplier from another shop.' };
    }

    const filterIds =
      Array.isArray(params.consignmentStockIds) && params.consignmentStockIds.length > 0
        ? new Set(params.consignmentStockIds)
        : null;

    const payableStocks = (this.state.consignment_stocks || []).filter(
      (cs) =>
        cs.supplierId === supplier.id &&
        this.isItemAccessible(cs.shopId) &&
        cs.supplierPayable > 0.0001 &&
        (!filterIds || filterIds.has(cs.id))
    );

    if (payableStocks.length === 0) {
      return {
        success: false,
        message: `No unpaid consignment payable found for ${supplier.companyName}. Already settled.`,
      };
    }

    const totalUnsettledPayable = Number(
      payableStocks.reduce((sum, cs) => sum + cs.supplierPayable, 0).toFixed(3)
    );
    const requestedPay =
      params.amountToPay !== undefined && !isNaN(Number(params.amountToPay))
        ? Number(params.amountToPay)
        : totalUnsettledPayable;
    const actualPayAmount = Number(Math.min(totalUnsettledPayable, Math.max(0, requestedPay)).toFixed(3));

    if (actualPayAmount <= 0) {
      return {
        success: false,
        message: 'Settlement payment amount must be greater than 0.000 BHD.',
      };
    }

    const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 16);
    const dateStr = (params.date || nowIso).split('T')[0].split(' ')[0];
    const periodMonth = params.periodMonth || dateStr.slice(0, 7);
    const year = new Date().getFullYear();
    const seq = (this.state.consignment_settlements || []).length + 1;
    const settlementNumber = `CS-${year}-${String(seq).padStart(4, '0')}`;
    const settlementShopId = this.isSuperAdmin()
      ? (supplier.shopId || this.resolveNewItemShopId())
      : this.getActiveShopId();

    let remainingBudget = actualPayAmount;
    let totalUnitsSettled = 0;
    const settledItemsSummary: ConsignmentSettlementItem[] = [];

    this.state.consignment_stocks = (this.state.consignment_stocks || []).map((cs) => {
      if (cs.supplierId !== supplier.id || cs.supplierPayable <= 0.0001) return cs;
      if (filterIds && !filterIds.has(cs.id)) return cs;
      if (remainingBudget <= 0.0001) return cs;

      const payForThisItem = Number(Math.min(cs.supplierPayable, remainingBudget).toFixed(3));
      remainingBudget = Number(Math.max(0, remainingBudget - payForThisItem).toFixed(3));

      const unsettledUnitsForThisItem = Math.max(0, cs.soldQuantity - cs.settledQuantity);
      const isItemFullySettled = Math.abs(payForThisItem - cs.supplierPayable) <= 0.001;
      const unitsSettledNow = isItemFullySettled
        ? unsettledUnitsForThisItem
        : cs.supplierCost > 0
        ? Number((payForThisItem / cs.supplierCost).toFixed(2))
        : unsettledUnitsForThisItem;

      totalUnitsSettled += unitsSettledNow;

      const newSettledQty = isItemFullySettled
        ? cs.soldQuantity
        : Math.min(cs.soldQuantity, Number((cs.settledQuantity + unitsSettledNow).toFixed(2)));
      const newSettledAmount = Number((cs.settledAmountTotal + payForThisItem).toFixed(3));
      const newPayable = Math.max(0, Number((cs.soldCostTotal - newSettledAmount).toFixed(3)));

      settledItemsSummary.push({
        consignmentStockId: cs.id,
        productId: cs.productId,
        productName: cs.productName,
        sku: cs.sku,
        quantitySettled: unitsSettledNow,
        supplierCost: cs.supplierCost,
        payableAmount: payForThisItem,
        remainingStockAfter: cs.remainingQuantity, // Unsold quantity remains in Consignment Stock!
      });

      // Update corresponding consignment sale links
      let itemBudgetForLinks = payForThisItem;
      this.state.consignment_sales = (this.state.consignment_sales || []).map((link) => {
        if (link.consignmentStockId !== cs.id || link.isSettled || itemBudgetForLinks <= 0.0001) {
          return link;
        }
        const linkUnsettledAmt = Math.max(0, Number((link.soldCostTotal - (link.settledAmount || 0)).toFixed(3)));
        if (linkUnsettledAmt <= 0.0001) {
          return { ...link, isSettled: true, settledQuantity: link.quantity, settledAmount: link.soldCostTotal };
        }
        const applyAmt = Number(Math.min(linkUnsettledAmt, itemBudgetForLinks).toFixed(3));
        itemBudgetForLinks = Number(Math.max(0, itemBudgetForLinks - applyAmt).toFixed(3));
        const nextSettledAmt = Number(((link.settledAmount || 0) + applyAmt).toFixed(3));
        const fullyPaidLink = Math.abs(nextSettledAmt - link.soldCostTotal) <= 0.001;
        return {
          ...link,
          settledAmount: nextSettledAmt,
          settledQuantity: fullyPaidLink
            ? link.quantity
            : link.supplierCost > 0
            ? Number((nextSettledAmt / link.supplierCost).toFixed(2))
            : link.quantity,
          isSettled: fullyPaidLink,
          settlementIds: [...(link.settlementIds || []), settlementNumber],
        };
      });

      const logEntry: ConsignmentStockLog = {
        id: `csl_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        consignmentStockId: cs.id,
        supplierId: cs.supplierId,
        supplierName: cs.supplierName,
        productId: cs.productId,
        productName: cs.productName,
        sku: cs.sku,
        type: 'settled',
        quantity: unitsSettledNow,
        supplierCost: cs.supplierCost,
        sellingPrice: cs.sellingPrice,
        referenceNo: settlementNumber,
        date: dateStr,
        periodMonth,
        shopId: cs.shopId || settlementShopId,
        notes: `Settled ${unitsSettledNow} sold pcs (${formatBHD(payForThisItem)}). Remaining unsold consignment stock: ${cs.remainingQuantity} pcs.`,
        createdAt: nowIso,
      };
      this.state.consignment_logs = [logEntry, ...(this.state.consignment_logs || [])];

      return {
        ...cs,
        settledQuantity: newSettledQty,
        settledAmountTotal: newSettledAmount,
        supplierPayable: newPayable,
        updatedAt: nowIso,
      };
    });

    const newSettlement: ConsignmentSettlement = {
      id: `cset_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      settlementNumber,
      supplierId: supplier.id,
      supplierName: supplier.companyName,
      periodMonth,
      date: dateStr,
      items: settledItemsSummary,
      totalSoldUnitsSettled: Number(totalUnitsSettled.toFixed(2)),
      totalPayableAmount: totalUnsettledPayable,
      paidAmount: actualPayAmount,
      paymentMethod: params.paymentMethod,
      status: Math.abs(actualPayAmount - totalUnsettledPayable) <= 0.001 ? 'paid' : 'partial',
      referenceNo: params.referenceNo,
      shopId: settlementShopId,
      notes:
        params.notes ||
        `Consignment settlement ${settlementNumber} for ${ settledItemsSummary.map((i) => `${i.productName} (${i.quantitySettled} pcs)`).join(', ') }`,
      processedBy: this.getActiveUser().name,
      createdAt: nowIso,
    };

    this.state.consignment_settlements = [
      newSettlement,
      ...(this.state.consignment_settlements || []),
    ];

    // Record the actual payment once in payments table (linked to Consignment Supplier Settlement)
    this.addPaymentTransaction({
      voucherNo: settlementNumber,
      type: 'supplier_payment',
      partyId: supplier.id,
      partyName: supplier.companyName,
      amount: actualPayAmount,
      paymentMethod: params.paymentMethod,
      referenceInvoice: settlementNumber,
      referenceType: 'consignment_settlement',
      shopId: settlementShopId,
      date: `${dateStr} ${nowIso.split(' ')[1] || '12:00'}`,
      previousBalance: totalUnsettledPayable,
      newBalance: Math.max(0, Number((totalUnsettledPayable - actualPayAmount).toFixed(3))),
      processedBy: this.getActiveUser().name,
      notes: `Consignment Supplier Settlement (${settlementNumber}) — ${settledItemsSummary
        .map((i) => `${i.productName}: ${i.quantitySettled} sold pcs`)
        .join(', ')}`,
    });

    this.persist();
    return {
      success: true,
      message: `Consignment settlement ${settlementNumber} recorded (${formatBHD(actualPayAmount)} paid to ${supplier.companyName}). Unsold consignment stock remains in inventory.`,
      settlement: newSettlement,
    };
  }
}

export const storage = new StorageRepository();
