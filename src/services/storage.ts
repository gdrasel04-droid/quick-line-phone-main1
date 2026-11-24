import {
  Product,
  ProductCategoryItem,
  ProductBrand,
  ProductIMEI,
  IMEIPhone,
  AccessoryItem,
  Customer,
  CustomerAdvanceTransaction,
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
  StaffCommissionType,
  StaffCommissionResult,
  StaffCommissionPayment,
  SalesmanRemittance,
  CashHandover,
  CashBankTransaction,
  CashBankSummary,
  CashBankSource,
  CashBankDirection,
  CashBankTransactionType,
  ConsignmentStockItem,
  ConsignmentBatch,
  ConsignmentVatModeType,
  ConsignmentSaleLink,
  ConsignmentSettlement,
  ConsignmentSettlementItem,
  ConsignmentStockLog,
  ShopBranch,
  ShopLicenseType,
  SubscriptionPlan,
  ShopFeatureOverrideEntry,
  ShopFeatureOverrideMode,
  ModuleId,
  OwnerHandoverPurchase,
  OwnerHandoverExpense,
  OwnerHandoverRecord,
  CreditNote,
  CreditNoteItem,
  BusinessPaymentTransaction,
  BusinessPaymentDirection,
  BusinessPaymentDestinationSource,
  BusinessOrderDocument,
  BusinessOrderItem,
  BusinessDocType,
  BusinessDocStatus,
  StockBatch,
  StockBatchAllocation,
  StaffLimitType,
  StaffRolePresetId,
  RoleCrudPermissions,
  RoleSpecialPermissions,
  CustomRole,
  ReminderCustomTemplate,
  ReminderTemplateCategory,
  WarrantyReplacementRecord,
  DefectiveUnitDisposition,
  StaffAssignmentType,
  StaffAssignmentHistoryEntry,
  StaffItemCommissionRate,
  StaffCommissionRule,
  SaleItemCommissionSnapshot,
  SaleCommissionSnapshot,
  StaffCommissionAdjustment,
  EmployeeProfitItemRow,
  EmployeeProfitInvoiceRow,
  EmployeeProfitReportEntry,
  CombinedEmployeeProfitSummary,
  BankAccount,
  BankAccountBalanceSummary,
  ChequeDirection,
  ChequeStatus,
  ChequePartyType,
  ChequeRecord,
  ChequeSummaryStats,
} from '../types';
import {
  calculateOriginalWarrantySchedule,
  formatDisplayDateDMY,
  parseCanonicalIsoDate,
} from '../utils/warrantyReplacementService';
import { createRandomPublicQrCredentials } from '../utils/publicInvoiceLinks';
import { publishPublicInvoiceForSale } from './publicInvoiceService';
import {
  computeConsignmentPurchaseVat,
  computeConsignmentSellingVat,
  computeSaleLineVat,
  normalizeVatRatePercent,
  roundBHD,
} from '../utils/consignmentVat';
import {
  calculateSaleItemAmounts,
  computeSaleInvoiceTotals,
  resolveSaleVatPresentation,
} from '../utils/invoiceDiscountSummary';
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
import { doc, runTransaction, setDoc } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { sanitizeForFirestore } from '../utils/firestoreSanitizer';
import { idbStorage } from './idbStorage';
import {
  formatDateTime12h,
  getBahrainNowDate,
  getBahrainNowDateTime,
  parseBahrainTimestampMs,
} from '../utils/dateUtils';
import {
  ResolvedShopLicenseInfo,
  buildExtendedLicensePatch,
  buildRenewedLicensePatch,
  calculateLicenseConfig,
  getTrustedNowMs,
  resolveShopLicenseInfo,
} from '../utils/shopLicense';
import {
  ResolvedFeatureAccess,
  ShopOverrideSummary,
  buildDefaultSubscriptionPlans,
  buildOverrideEntry,
  getShopOverrideSummary as computeShopOverrideSummary,
  isSystemPlanId,
  normalizePlanPercentage,
  resolveEffectiveFeatureAccess,
  resolveEffectiveModuleAccess,
  sanitizeSubscriptionPlansList,
} from '../utils/subscriptionPlans';
import {
  STAFF_LIMIT_EXCEEDED_MESSAGE,
  ResolvedShopStaffLimitInfo,
  calculateStaffLimitConfig,
  isStaffAllowanceConsumer,
  isSuperAdminIdentityEmail,
  resolveShopStaffLimitInfo,
} from '../utils/staffLimits';
import {
  MODULE_CATALOG_FOR_ROLES,
  getDefaultPresetIdForLegacyRole,
  getPresetDefinition,
  inferLegacyRoleFromCustomPermissions,
  sanitizeCustomRole,
} from '../utils/customRoles';

let fifoBatchMonotonicSeq = 0;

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
  // Customer advance deposits & deductions ledger
  customer_advances?: CustomerAdvanceTransaction[];
  // Business Transactions: Credit Notes ledger
  credit_notes?: CreditNote[];
  // Business Transactions: Payment In & Payment Out ledger
  business_payments?: BusinessPaymentTransaction[];
  // Business Transactions: Sale Orders & Proforma Invoices ledger
  business_orders?: BusinessOrderDocument[];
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
  subscription_plans?: SubscriptionPlan[];
  custom_roles?: CustomRole[];
  reminder_templates?: ReminderCustomTemplate[];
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
  consignment_batches?: ConsignmentBatch[];
  consignment_sales: ConsignmentSaleLink[];
  consignment_settlements: ConsignmentSettlement[];
  consignment_logs: ConsignmentStockLog[];

  // Owner Handover Module Collections (Completely isolated from normal purchases and accounting)
  owner_handover_purchases?: OwnerHandoverPurchase[];
  owner_handover_expenses?: OwnerHandoverExpense[];
  owner_handover_records?: OwnerHandoverRecord[];

  // Staff Profit Commission Settlements & Adjustments
  staff_commission_payments?: StaffCommissionPayment[];
  staff_commission_adjustments?: StaffCommissionAdjustment[];

  // Warranty Replacement Tracking & History
  warranty_replacements?: WarrantyReplacementRecord[];

  // Post-Sale Staff Assignment Audit History
  staff_assignment_logs?: StaffAssignmentHistoryEntry[];

  // Multiple Bank Accounts & Cheque / PDC Management
  bank_accounts?: BankAccount[];
  cheques?: ChequeRecord[];

  // Permanent Deletion Tombstone Tracking
  deleted_markers?: DeletionMarker[];
}

const STORAGE_KEY = 'quick_line_phone_db_v2';
const DELETED_MARKERS_KEY = 'quickline_deleted_markers_v1';
const SUBSCRIPTION_PLANS_KEY = 'quickline_subscription_plans_v1';
const CUSTOM_ROLES_KEY = 'quickline_custom_roles_v1';
const REMINDER_TEMPLATES_KEY = 'quickline_reminder_templates_v1';
const WARRANTY_REPLACEMENTS_KEY = 'quickline_warranty_replacements_v1';
const STAFF_ASSIGNMENT_LOGS_KEY = 'quickline_staff_assignment_logs_v1';

const VALID_REMINDER_CATEGORIES: ReadonlySet<string> = new Set([
  'due_partial',
  'repair_ready',
  'invoice_thank_you',
  'promo_stock',
  'greetings',
  'custom',
]);

export function sanitizeReminderTemplate(raw: any): ReminderCustomTemplate | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').trim();
  const name = String(raw.name || '').trim();
  const body = String(raw.body || '');
  if (!id || !name || !body.trim()) return null;
  const rawCat = String(raw.category || 'custom').trim();
  const category = (
    VALID_REMINDER_CATEGORIES.has(rawCat) ? rawCat : 'custom'
  ) as ReminderTemplateCategory;
  const nowIso = new Date().toISOString();
  return {
    id,
    shopId: String(raw.shopId || 'branch_1').trim() || 'branch_1',
    name,
    category,
    body,
    description: typeof raw.description === 'string' ? raw.description : '',
    createdAt: String(raw.createdAt || nowIso),
    updatedAt: String(raw.updatedAt || raw.createdAt || nowIso),
    createdBy: typeof raw.createdBy === 'string' ? raw.createdBy : undefined,
    updatedBy: typeof raw.updatedBy === 'string' ? raw.updatedBy : undefined,
  };
}

/**
 * Safely writes a key-value pair to localStorage with automatic quota management,
 * garbage collection of obsolete logs, and graceful quota recovery.
 */
export function safeLocalStorageSet(key: string, value: string): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;

  try {
    localStorage.setItem(key, value);
    return true;
  } catch (err: any) {
    const isQuotaError =
      err &&
      (err.name === 'QuotaExceededError' ||
        err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
        err.code === 22 ||
        err.code === 1014);

    if (!isQuotaError) {
      console.warn(`[Storage] Storage write warning for ${key}:`, err?.message || err);
      return false;
    }

    // Free up space by purging expendable cache keys and compacting audit logs
    try {
      // 1. Purge heavy temporary & duplicate keys
      localStorage.removeItem('qlp_last_whatsapp_dispatch_v1');
      localStorage.removeItem('quickline_latest_backup_recovery_v1');

      // 2. Compact audit logs to the latest 50 entries
      const rawAudit = localStorage.getItem('qlp_audit_logs_v1');
      if (rawAudit) {
        try {
          const parsed = JSON.parse(rawAudit);
          if (Array.isArray(parsed) && parsed.length > 50) {
            localStorage.setItem('qlp_audit_logs_v1', JSON.stringify(parsed.slice(0, 50)));
          }
        } catch {
          localStorage.removeItem('qlp_audit_logs_v1');
        }
      }

      // 3. Compact deleted markers if oversized
      const rawMarkers = localStorage.getItem(DELETED_MARKERS_KEY);
      if (rawMarkers) {
        try {
          const markers = JSON.parse(rawMarkers);
          if (Array.isArray(markers) && markers.length > 150) {
            localStorage.setItem(DELETED_MARKERS_KEY, JSON.stringify(markers.slice(-150)));
          }
        } catch {
          // ignore
        }
      }

      // 4. Clean up any temporary or debug keys
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('temp_') || k.includes('_cache_') || k.startsWith('test_'))) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    } catch {
      // ignore cleanup errors
    }

    // Retry setting the item after garbage collection
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (retryErr) {
      // If still failing, check if value has heavy base64 images that can be trimmed in auxiliary caches
      try {
        if (value.includes('data:image/')) {
          const parsed = JSON.parse(value);
          let modified = false;
          const stripHeavy = (obj: any) => {
            if (!obj || typeof obj !== 'object') return;
            for (const prop of Object.keys(obj)) {
              if (
                typeof obj[prop] === 'string' &&
                obj[prop].startsWith('data:image/') &&
                obj[prop].length > 10000
              ) {
                obj[prop] = '';
                modified = true;
              } else if (typeof obj[prop] === 'object') {
                stripHeavy(obj[prop]);
              }
            }
          };
          stripHeavy(parsed);
          if (modified) {
            localStorage.setItem(key, JSON.stringify(parsed));
            return true;
          }
        }
      } catch {
        // ignore
      }

      console.warn(`[Storage] Storage quota managed for key: ${key}. Primary state retained in memory.`);
      return false;
    }
  }
}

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
      const lineCost =
        typeof it.totalCost === 'number' && !isNaN(it.totalCost) && it.totalCost >= 0
          ? it.totalCost
          : uCost * qty;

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
    return Number(
      sale.items
        .reduce((sum, it) => {
          if (typeof it.totalCost === 'number' && !isNaN(it.totalCost) && it.totalCost >= 0) {
            return sum + it.totalCost;
          }
          const uCost = typeof it.unitCost === 'number' ? it.unitCost : (typeof (it as any).purchasePrice === 'number' ? (it as any).purchasePrice : 0);
          return sum + uCost * (it.quantity || 1);
        }, 0)
        .toFixed(3)
    );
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
    cashierId: existingInv?.createdById || ticket.technicianId || 'staff_repair',
    cashierName: existingInv?.cashierName || ticket.technicianName || 'Technician',
    salesmanId: existingInv?.salesmanId,
    salesmanName: existingInv?.salesmanName,
    isFieldSale: existingInv?.isFieldSale,
    shopId: ticket.shopId || existingInv?.shopId || 'branch_1',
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
  roleLabel: string;
  summary: string;
  isSuperAdmin: boolean;
  isAdmin: boolean;
  isCustomRole?: boolean;
  customRoleId?: string;
  presetId?: StaffRolePresetId;
  canManageUsers: boolean;
  canManageRoles: boolean;
  canManageShops: boolean;
  canManageSettings: boolean;
  canDeleteRecords: boolean;
  canEditInvoices: boolean;
  canAssignInvoiceStaff: boolean;
  canManageStockAndPurchases: boolean;
  canProcessPOS: boolean;
  canManageRepairs: boolean;
  canAccessFieldSales: boolean;
  canBackup: boolean;
  canFactoryReset: boolean;
  canViewProfitAndCost: boolean;
  canEditProductPricesAndStock: boolean;
  actions: RoleCrudPermissions;
  special: RoleSpecialPermissions;
}

const DEFAULT_CRUD_VIEW_ONLY: RoleCrudPermissions = {
  view: true,
  create: false,
  edit: false,
  delete: false,
};

function resolveAssignedCustomRole(user?: UserStaff | null): CustomRole | undefined {
  if (!user || !user.customRoleId) return undefined;
  try {
    if (typeof storage !== 'undefined' && storage) {
      const targetShopId =
        user.shopId && user.shopId !== 'all' ? user.shopId : storage.getActiveShopId();
      return storage.getCustomRoleByIdForShop(user.customRoleId, targetShopId);
    }
  } catch {
    // Ignore during initial module bootstrap before storage instance is constructed
  }
  return undefined;
}

export function getRolePermissionsForUser(user?: UserStaff | null): RolePermissionSet {
  const role = normalizeUserRole(user?.role);
  const email = (user?.email || '').trim().toLowerCase();
  const isSuperAdmin = isSuperAdminIdentityEmail(email);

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
      canAssignInvoiceStaff: true,
      canManageStockAndPurchases: true,
      canProcessPOS: true,
      canManageRepairs: true,
      canAccessFieldSales: true,
      canBackup: true,
      canFactoryReset: email === 'gdrasel04@gmail.com',
      canViewProfitAndCost: true,
      canEditProductPricesAndStock: true,
      actions: { view: true, create: true, edit: true, delete: true },
      special: {
        viewProfitAndCost: true,
        editProductPricesAndStock: true,
        deleteInvoicesOrRecords: true,
        modifyShopSettings: true,
        exportRestoreBackups: true,
      },
    };
  }

  if (role === 'admin') {
    return {
      roleLabel: 'Admin',
      summary:
        'Store administrator with operational access to staff accounts, custom shop roles, reports, inventory, sales, customer ledgers, and day-to-day settings.',
      isSuperAdmin: false,
      isAdmin: true,
      canManageUsers: true,
      canManageRoles: true,
      canManageShops: false,
      canManageSettings: true,
      canDeleteRecords: true,
      canEditInvoices: true,
      canAssignInvoiceStaff: true,
      canManageStockAndPurchases: true,
      canProcessPOS: true,
      canManageRepairs: true,
      canAccessFieldSales: true,
      canBackup: true,
      canFactoryReset: false,
      canViewProfitAndCost: true,
      canEditProductPricesAndStock: true,
      actions: { view: true, create: true, edit: true, delete: true },
      special: {
        viewProfitAndCost: true,
        editProductPricesAndStock: true,
        deleteInvoicesOrRecords: true,
        modifyShopSettings: true,
        exportRestoreBackups: true,
      },
    };
  }

  // Layer 3 Custom Role Resolution (strictly scoped by user's shopId)
  const customRole = resolveAssignedCustomRole(user);
  if (customRole) {
    const mods = new Set(customRole.allowedModules || []);
    const actions: RoleCrudPermissions = {
      view: customRole.actions?.view !== false,
      create: Boolean(customRole.actions?.create),
      edit: Boolean(customRole.actions?.edit),
      delete: Boolean(customRole.actions?.delete),
    };
    const special: RoleSpecialPermissions = {
      viewProfitAndCost: Boolean(customRole.special?.viewProfitAndCost),
      editProductPricesAndStock: Boolean(customRole.special?.editProductPricesAndStock),
      deleteInvoicesOrRecords: Boolean(customRole.special?.deleteInvoicesOrRecords),
      modifyShopSettings: Boolean(customRole.special?.modifyShopSettings),
      exportRestoreBackups: Boolean(customRole.special?.exportRestoreBackups),
    };
    return {
      roleLabel: customRole.name,
      summary:
        customRole.description ||
        `Custom role (${customRole.allowedModules.length} modules permitted)`,
      isSuperAdmin: false,
      isAdmin: false,
      isCustomRole: true,
      customRoleId: customRole.id,
      presetId: 'custom',
      canManageUsers: mods.has('users') && (actions.create || actions.edit),
      canManageRoles: false,
      canManageShops: false,
      canManageSettings: mods.has('settings') && special.modifyShopSettings,
      canDeleteRecords: Boolean(actions.delete && special.deleteInvoicesOrRecords),
      canEditInvoices: mods.has('invoices') && actions.edit,
      canAssignInvoiceStaff: mods.has('invoices') && actions.edit,
      canManageStockAndPurchases:
        (mods.has('inventory') ||
          mods.has('purchases') ||
          mods.has('quick_purchase') ||
          mods.has('accessories') ||
          mods.has('imei') ||
          mods.has('item_history_adjustment')) &&
        (actions.create || actions.edit || special.editProductPricesAndStock),
      canProcessPOS: mods.has('pos') && (actions.view || actions.create),
      canManageRepairs: mods.has('repairs') && (actions.create || actions.edit),
      canAccessFieldSales: mods.has('salesmen'),
      canBackup: mods.has('backup') && special.exportRestoreBackups,
      canFactoryReset: false,
      canViewProfitAndCost: special.viewProfitAndCost,
      canEditProductPricesAndStock: special.editProductPricesAndStock,
      actions,
      special,
    };
  }

  // Layer 3 Built-in Preset Resolution (for extended presets like inventory_purchase_clerk / accounts_audit)
  const preset =
    user?.rolePresetId && user.rolePresetId !== 'custom'
      ? getPresetDefinition(user.rolePresetId)
      : undefined;
  if (preset) {
    const mods = new Set(preset.allowedModules);
    return {
      roleLabel: preset.name,
      summary: preset.description,
      isSuperAdmin: false,
      isAdmin: false,
      isCustomRole: false,
      presetId: preset.presetId,
      canManageUsers: false,
      canManageRoles: false,
      canManageShops: false,
      canManageSettings: mods.has('settings') && preset.special.modifyShopSettings,
      canDeleteRecords: Boolean(preset.actions.delete && preset.special.deleteInvoicesOrRecords),
      canEditInvoices: mods.has('invoices') && preset.actions.edit,
      canAssignInvoiceStaff: mods.has('invoices') && preset.actions.edit,
      canManageStockAndPurchases:
        (mods.has('inventory') || mods.has('purchases') || mods.has('quick_purchase') || mods.has('item_history_adjustment')) &&
        (preset.actions.create || preset.actions.edit || preset.special.editProductPricesAndStock),
      canProcessPOS: mods.has('pos'),
      canManageRepairs: mods.has('repairs') && (preset.actions.create || preset.actions.edit),
      canAccessFieldSales: mods.has('salesmen'),
      canBackup: mods.has('backup') && preset.special.exportRestoreBackups,
      canFactoryReset: false,
      canViewProfitAndCost: preset.special.viewProfitAndCost,
      canEditProductPricesAndStock: preset.special.editProductPricesAndStock,
      actions: { ...preset.actions },
      special: { ...preset.special },
    };
  }

  switch (role) {
    case 'manager':
      return {
        roleLabel: 'Manager',
        summary:
          'Manages stock adjustments, supplier purchases, customer dues collection, invoice editing/voiding, and daily sales auditing.',
        isSuperAdmin: false,
        isAdmin: false,
        presetId: 'shop_manager',
        canManageUsers: false,
        canManageRoles: false,
        canManageShops: false,
        canManageSettings: false,
        canDeleteRecords: false,
        canEditInvoices: true,
        canAssignInvoiceStaff: true,
        canManageStockAndPurchases: true,
        canProcessPOS: true,
        canManageRepairs: true,
        canAccessFieldSales: true,
        canBackup: false,
        canFactoryReset: false,
        canViewProfitAndCost: true,
        canEditProductPricesAndStock: true,
        actions: { view: true, create: true, edit: true, delete: false },
        special: {
          viewProfitAndCost: true,
          editProductPricesAndStock: true,
          deleteInvoicesOrRecords: false,
          modifyShopSettings: false,
          exportRestoreBackups: false,
        },
      };
    case 'technician':
      return {
        roleLabel: 'Technical',
        summary:
          'Access to repair job tickets, device diagnostics, passcode reference, spare parts usage, and claim slips.',
        isSuperAdmin: false,
        isAdmin: false,
        presetId: 'repair_technician',
        canManageUsers: false,
        canManageRoles: false,
        canManageShops: false,
        canManageSettings: false,
        canDeleteRecords: false,
        canEditInvoices: false,
        canAssignInvoiceStaff: false,
        canManageStockAndPurchases: false,
        canProcessPOS: false,
        canManageRepairs: true,
        canAccessFieldSales: false,
        canBackup: false,
        canFactoryReset: false,
        canViewProfitAndCost: false,
        canEditProductPricesAndStock: false,
        actions: { view: true, create: true, edit: true, delete: false },
        special: {
          viewProfitAndCost: false,
          editProductPricesAndStock: false,
          deleteInvoicesOrRecords: false,
          modifyShopSettings: false,
          exportRestoreBackups: false,
        },
      };
    case 'salesman':
      return {
        roleLabel: 'Salesman',
        summary:
          'Access to POS & field sales invoicing, customer order handling, and salesman cash handover tracking.',
        isSuperAdmin: false,
        isAdmin: false,
        presetId: 'salesman_field',
        canManageUsers: false,
        canManageRoles: false,
        canManageShops: false,
        canManageSettings: false,
        canDeleteRecords: false,
        canEditInvoices: false,
        canAssignInvoiceStaff: false,
        canManageStockAndPurchases: false,
        canProcessPOS: true,
        canManageRepairs: false,
        canAccessFieldSales: true,
        canBackup: false,
        canFactoryReset: false,
        canViewProfitAndCost: false,
        canEditProductPricesAndStock: false,
        actions: { view: true, create: true, edit: false, delete: false },
        special: {
          viewProfitAndCost: false,
          editProductPricesAndStock: false,
          deleteInvoicesOrRecords: false,
          modifyShopSettings: false,
          exportRestoreBackups: false,
        },
      };
    case 'cashier':
    default:
      return {
        roleLabel: 'Cashier',
        summary:
          'Access to front-counter POS checkout, thermal receipt printing, BenefitPay collection, and customer registration.',
        isSuperAdmin: false,
        isAdmin: false,
        presetId: 'cashier_pos',
        canManageUsers: false,
        canManageRoles: false,
        canManageShops: false,
        canManageSettings: false,
        canDeleteRecords: false,
        canEditInvoices: false,
        canAssignInvoiceStaff: false,
        canManageStockAndPurchases: false,
        canProcessPOS: true,
        canManageRepairs: false,
        canAccessFieldSales: false,
        canBackup: false,
        canFactoryReset: false,
        canViewProfitAndCost: false,
        canEditProductPricesAndStock: false,
        actions: { ...DEFAULT_CRUD_VIEW_ONLY, create: true },
        special: {
          viewProfitAndCost: false,
          editProductPricesAndStock: false,
          deleteInvoicesOrRecords: false,
          modifyShopSettings: false,
          exportRestoreBackups: false,
        },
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
  const isSuper = isSuperAdminIdentityEmail(email);

  if (isSuper) {
    return true; // Super Admin has access to all modules
  }

  let roleAllowed = false;
  if (role === 'admin') {
    // Admin has full role access to all shop modules, bounded by shop license + subscription plan & overrides
    roleAllowed = true;
  } else {
    const customRole = resolveAssignedCustomRole(user);
    if (customRole) {
      roleAllowed = customRole.allowedModules.includes(moduleId);
    } else {
      const preset =
        user.rolePresetId && user.rolePresetId !== 'custom'
          ? getPresetDefinition(user.rolePresetId)
          : undefined;
      if (preset) {
        roleAllowed = preset.allowedModules.includes(moduleId);
      } else {
        switch (role) {
          case 'manager':
            roleAllowed =
              moduleId === 'dashboard' ||
              moduleId === 'pos' ||
              moduleId === 'salesmen' ||
              moduleId === 'inventory' ||
              moduleId === 'imei' ||
              moduleId === 'accessories' ||
              moduleId === 'purchases' ||
              moduleId === 'quick_purchase' ||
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
              moduleId === 'audit_log' ||
              moduleId === 'owner_handover' ||
              moduleId === 'reminder_hub';
            break;

          case 'cashier':
            roleAllowed =
              moduleId === 'dashboard' ||
              moduleId === 'pos' ||
              moduleId === 'customers' ||
              moduleId === 'warranty_lookup' ||
              moduleId === 'price_stock_checker' ||
              moduleId === 'invoices' ||
              moduleId === 'reminder_hub';
            break;

          case 'salesman':
            roleAllowed =
              moduleId === 'dashboard' ||
              moduleId === 'salesmen' ||
              moduleId === 'pos' ||
              moduleId === 'customers' ||
              moduleId === 'warranty_lookup' ||
              moduleId === 'price_stock_checker' ||
              moduleId === 'invoices' ||
              moduleId === 'reminder_hub';
            break;

          case 'technician':
            roleAllowed =
              moduleId === 'dashboard' ||
              moduleId === 'repairs' ||
              moduleId === 'warranty_lookup' ||
              moduleId === 'price_stock_checker' ||
              moduleId === 'customers' ||
              moduleId === 'reminder_hub';
            break;

          default:
            roleAllowed = moduleId === 'dashboard' || moduleId === 'pos';
            break;
        }
      }
    }
  }

  if (!roleAllowed) return false;

  // Enforce Layer 1 (Active Shop License) + Layer 2 (Subscription Plan + Individual Shop Overrides).
  // Staff role permissions (including Custom Roles) can NEVER bypass license or shop plan/override restrictions.
  try {
    if (typeof storage !== 'undefined' && storage) {
      const blockedLicense = storage.getBlockedShopLicenseForUser(user);
      if (blockedLicense) {
        return false;
      }
      const targetShopId =
        user.shopId && user.shopId !== 'all' ? user.shopId : storage.getActiveShopId();
      return storage.hasModuleFeatureAccess(moduleId, targetShopId);
    }
  } catch {
    // During initial module bootstrap before storage instance finishes constructing
  }
  return true;
}

export function isTabAllowedForUser(
  user: UserStaff | null | undefined,
  moduleId: ModuleId,
  tabId: string
): boolean {
  if (!user) return false;
  if (!isModuleAllowedForUser(user, moduleId)) return false;

  const email = (user.email || '').trim().toLowerCase();
  if (isSuperAdminIdentityEmail(email)) return true;
  if (normalizeUserRole(user.role) === 'admin') return true;

  const customRole = resolveAssignedCustomRole(user);
  if (customRole) {
    const allowedTabs = customRole.allowedTabs?.[moduleId];
    if (Array.isArray(allowedTabs) && allowedTabs.length > 0) {
      return allowedTabs.includes(tabId);
    }
    return true;
  }

  const preset =
    user.rolePresetId && user.rolePresetId !== 'custom'
      ? getPresetDefinition(user.rolePresetId)
      : undefined;
  if (preset) {
    const allowedTabs = preset.allowedTabs?.[moduleId];
    if (Array.isArray(allowedTabs) && allowedTabs.length > 0) {
      return allowedTabs.includes(tabId);
    }
  }

  return true;
}

export function hasSpecialPermissionForUser(
  user: UserStaff | null | undefined,
  permKey: keyof RoleSpecialPermissions
): boolean {
  if (!user) return false;
  const perms = getRolePermissionsForUser(user);
  if (perms.isSuperAdmin || perms.isAdmin) return true;
  return Boolean(perms.special?.[permKey]);
}

export function hasCrudPermissionForUser(
  user: UserStaff | null | undefined,
  action: keyof RoleCrudPermissions
): boolean {
  if (!user) return false;
  const perms = getRolePermissionsForUser(user);
  if (perms.isSuperAdmin || perms.isAdmin) return true;
  return Boolean(perms.actions?.[action]);
}

export function getDefaultModuleForUser(user: UserStaff | null | undefined): ModuleId {
  if (!user) return 'dashboard';
  const customRole = resolveAssignedCustomRole(user);
  if (customRole && customRole.allowedModules.length > 0) {
    for (const mod of customRole.allowedModules) {
      if (isModuleAllowedForUser(user, mod)) {
        return mod;
      }
    }
  }

  const preset =
    user.rolePresetId && user.rolePresetId !== 'custom'
      ? getPresetDefinition(user.rolePresetId)
      : undefined;
  if (preset && preset.allowedModules.length > 0) {
    for (const mod of preset.allowedModules) {
      if (isModuleAllowedForUser(user, mod)) {
        return mod;
      }
    }
  }

  const role = normalizeUserRole(user.role);
  const candidates: ModuleId[] =
    role === 'technician'
      ? ['repairs', 'warranty_lookup', 'price_stock_checker', 'customers', 'dashboard']
      : role === 'cashier'
      ? ['pos', 'dashboard', 'invoices', 'customers', 'warranty_lookup', 'price_stock_checker']
      : role === 'salesman'
      ? ['salesmen', 'pos', 'dashboard', 'customers', 'invoices', 'warranty_lookup']
      : [
          'dashboard',
          'pos',
          'invoices',
          'inventory',
          'repairs',
          'customers',
          'purchases',
          'quick_purchase',
          'cash_bank',
          'expenses',
          'payments',
          'reports',
          'settings',
        ];

  for (const mod of candidates) {
    if (isModuleAllowedForUser(user, mod)) {
      return mod;
    }
  }
  return candidates[0];
}

function sanitizeUsersList(rawUsers?: UserStaff[]): UserStaff[] {
  const superAdminDefault: UserStaff = {
    id: 'usr_1',
    name: 'Rasel',
    username: 'rasel',
    role: 'super_admin',
    phone: '',
    email: 'gdrasel04@gmail.com',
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

export function extractEmployeeCommissionRule(
  entity?: Partial<Pick<
    Salesman,
    | 'commissionType'
    | 'commissionRate'
    | 'profitBlockSize'
    | 'commissionPerBlock'
    | 'fixedAmountPerItem'
    | 'eligibleCategories'
    | 'excludedProductIds'
    | 'itemRates'
  >> | null
): StaffCommissionRule {
  if (!entity) {
    return {
      commissionType: 'none',
      commissionRate: 0,
      profitBlockSize: 0,
      commissionPerBlock: 0,
      fixedAmountPerItem: 0,
    };
  }
  const type: StaffCommissionType =
    entity.commissionType ||
    (entity.commissionRate && entity.commissionRate > 0 ? 'percentage' : 'none');

  return {
    commissionType: type,
    commissionRate: typeof entity.commissionRate === 'number' && !isNaN(entity.commissionRate) ? entity.commissionRate : 0,
    profitBlockSize: typeof entity.profitBlockSize === 'number' && !isNaN(entity.profitBlockSize) ? entity.profitBlockSize : 0,
    commissionPerBlock: typeof entity.commissionPerBlock === 'number' && !isNaN(entity.commissionPerBlock) ? entity.commissionPerBlock : 0,
    fixedAmountPerItem: typeof entity.fixedAmountPerItem === 'number' && !isNaN(entity.fixedAmountPerItem) ? entity.fixedAmountPerItem : 0,
    eligibleCategories: Array.isArray(entity.eligibleCategories) && entity.eligibleCategories.length > 0
      ? [...entity.eligibleCategories]
      : undefined,
    excludedProductIds: Array.isArray(entity.excludedProductIds) && entity.excludedProductIds.length > 0
      ? [...entity.excludedProductIds]
      : undefined,
    itemRates: entity.itemRates && Object.keys(entity.itemRates).length > 0
      ? { ...entity.itemRates }
      : undefined,
  };
}

/**
 * Calculates staff commission across all 5 supported models:
 * 1. Percentage of actual gross profit ('percentage')
 * 2. Percentage of net sales ('sales_percentage')
 * 3. Fixed amount per sold item ('fixed_per_item')
 * 4. Fixed commission per profit block ('fixed_block', e.g. every 5 BHD profit = 0.500 BHD)
 * 5. None ('none')
 */
export function calculateStaffProfitCommission(
  salesman: Pick<
    Salesman,
    | 'commissionType'
    | 'commissionRate'
    | 'profitBlockSize'
    | 'commissionPerBlock'
    | 'fixedAmountPerItem'
    | 'monthlySalary'
  >,
  actualGrossProfit: number,
  totalSalesRevenue: number = 0,
  totalItemQty: number = 0
): StaffCommissionResult {
  const profit = Math.max(0, Number(actualGrossProfit || 0));
  const netSales = Math.max(0, Number(totalSalesRevenue || 0));
  const salary =
    typeof salesman.monthlySalary === 'number' && salesman.monthlySalary > 0
      ? Number(salesman.monthlySalary.toFixed(3))
      : 0;

  const type: StaffCommissionType =
    salesman.commissionType || (salesman.commissionRate && salesman.commissionRate > 0 ? 'percentage' : 'none');

  if (type === 'percentage') {
    const rate = typeof salesman.commissionRate === 'number' ? salesman.commissionRate : 0;
    if (rate > 0 && profit > 0) {
      const earned = Number(((profit * rate) / 100).toFixed(3));
      return {
        commissionType: 'percentage',
        actualGrossProfit: profit,
        earnedCommission: earned,
        monthlySalary: salary,
        description: `${rate}% of profit (${profit.toFixed(3)} BHD)`,
      };
    }
    return {
      commissionType: 'percentage',
      actualGrossProfit: profit,
      earnedCommission: 0,
      monthlySalary: salary,
      description: rate > 0 ? `${rate}% of profit (0.000 BHD earned)` : 'No percentage set',
    };
  }

  if (type === 'sales_percentage') {
    const rate = typeof salesman.commissionRate === 'number' ? salesman.commissionRate : 0;
    if (rate > 0 && netSales > 0) {
      const earned = Number(((netSales * rate) / 100).toFixed(3));
      return {
        commissionType: 'sales_percentage',
        actualGrossProfit: profit,
        earnedCommission: earned,
        monthlySalary: salary,
        description: `${rate}% of sales (${netSales.toFixed(3)} BHD)`,
      };
    }
    return {
      commissionType: 'sales_percentage',
      actualGrossProfit: profit,
      earnedCommission: 0,
      monthlySalary: salary,
      description: rate > 0 ? `${rate}% of sales (0.000 BHD earned)` : 'No sales % set',
    };
  }

  if (type === 'fixed_per_item') {
    const perItem =
      typeof salesman.fixedAmountPerItem === 'number' && salesman.fixedAmountPerItem > 0
        ? salesman.fixedAmountPerItem
        : typeof salesman.commissionRate === 'number' && salesman.commissionRate > 0
        ? salesman.commissionRate
        : 0;
    if (perItem > 0 && totalItemQty > 0) {
      const earned = Number((totalItemQty * perItem).toFixed(3));
      return {
        commissionType: 'fixed_per_item',
        actualGrossProfit: profit,
        earnedCommission: earned,
        monthlySalary: salary,
        description: `${perItem.toFixed(3)} BHD/item × ${totalItemQty} = ${earned.toFixed(3)} BHD`,
      };
    }
    return {
      commissionType: 'fixed_per_item',
      actualGrossProfit: profit,
      earnedCommission: 0,
      monthlySalary: salary,
      description: perItem > 0 ? `${perItem.toFixed(3)} BHD per item` : 'Per-item rate not set',
    };
  }

  if (type === 'fixed_block') {
    const blockSize =
      typeof salesman.profitBlockSize === 'number' && salesman.profitBlockSize > 0
        ? salesman.profitBlockSize
        : 0;
    const perBlock =
      typeof salesman.commissionPerBlock === 'number' && salesman.commissionPerBlock > 0
        ? salesman.commissionPerBlock
        : 0;

    if (blockSize > 0 && perBlock > 0 && profit > 0) {
      const earned = Number(((profit / blockSize) * perBlock).toFixed(3));
      const blocksCount = Number((profit / blockSize).toFixed(3));
      return {
        commissionType: 'fixed_block',
        actualGrossProfit: profit,
        earnedCommission: earned,
        monthlySalary: salary,
        blocksCount,
        description: `Every ${blockSize} BHD profit = ${perBlock} BHD (${earned.toFixed(3)} BHD earned)`,
      };
    }
    return {
      commissionType: 'fixed_block',
      actualGrossProfit: profit,
      earnedCommission: 0,
      monthlySalary: salary,
      blocksCount: 0,
      description:
        blockSize > 0
          ? `Every ${blockSize} BHD profit = ${perBlock} BHD (0.000 BHD earned)`
          : 'Block size not set',
    };
  }

  return {
    commissionType: 'none',
    actualGrossProfit: profit,
    earnedCommission: 0,
    monthlySalary: salary,
    description: 'No commission configured',
  };
}

/**
 * Computes and freezes a deterministic per-item & invoice commission snapshot
 * supporting category/product eligibility filters and per-item/category overrides.
 */
export function computeSaleCommissionSnapshot(
  sale: Sale,
  assignee: {
    type: 'staff' | 'field_agent' | 'owner_admin' | 'none';
    id: string;
    name: string;
    rule: StaffCommissionRule;
    statusOverride?: 'active' | 'refunded' | 'unassigned';
  }
): SaleCommissionSnapshot {
  const nowIso = new Date().toISOString();
  const saleNetTotal = Number(Math.max(0, sale.grandTotal || 0).toFixed(3));
  const saleTotalCost = Number(Math.max(0, getSaleCost(sale)).toFixed(3));
  const saleGrossProfit = Number(Math.max(0, getSaleProfit(sale)).toFixed(3));

  const resolvedStatus: 'active' | 'refunded' | 'unassigned' =
    assignee.statusOverride ||
    (sale.status === 'refunded'
      ? 'refunded'
      : assignee.type === 'none' || assignee.type === 'owner_admin'
      ? 'unassigned'
      : 'active');

  const items = Array.isArray(sale.items) ? sale.items : [];
  const rawWeights = items.map((it) => {
    const lineGross = Number(
      Math.max(0, it.total ?? (it.unitPrice || 0) * (it.quantity || 1) - (it.discount || 0)).toFixed(3)
    );
    return lineGross;
  });
  const totalRawWeight = rawWeights.reduce((sum, w) => sum + w, 0);

  // Compute actual per-item net revenue & true per-item profit (netRevenue - cost),
  // scaled cleanly to saleGrossProfit when invoice-level adjustments (e.g. card fees) apply.
  const preliminaryItems = items.map((it, idx) => {
    const qty = Math.max(0, Number(it.quantity || 0));
    const cost = Number(
      (typeof it.totalCost === 'number' && !isNaN(it.totalCost)
        ? it.totalCost
        : (it.unitCost ?? it.purchasePrice ?? 0) * qty
      ).toFixed(3)
    );
    const weight = rawWeights[idx] || 0;
    const share =
      totalRawWeight > 0
        ? weight / totalRawWeight
        : items.length > 0
        ? 1 / items.length
        : 0;
    const netRevenue = Number((saleNetTotal * share).toFixed(3));
    const rawProfit = Math.max(0, netRevenue - cost);
    return { item: it, qty, cost, netRevenue, share, rawProfit };
  });

  const totalRawProfit = preliminaryItems.reduce((sum, x) => sum + x.rawProfit, 0);
  const itemFinancials = preliminaryItems.map((x) => {
    const profit =
      totalRawProfit > 0
        ? Number(Math.max(0, saleGrossProfit * (x.rawProfit / totalRawProfit)).toFixed(3))
        : Number(Math.max(0, saleGrossProfit * x.share).toFixed(3));
    return { item: x.item, qty: x.qty, cost: x.cost, netRevenue: x.netRevenue, profit };
  });

  if (resolvedStatus !== 'active') {
    return {
      assigneeType: assignee.type,
      assigneeId: assignee.id,
      assigneeName: assignee.name,
      status: resolvedStatus,
      ruleSnapshot: assignee.rule,
      grossProfitUsed: resolvedStatus === 'refunded' ? 0 : saleGrossProfit,
      netSalesUsed: resolvedStatus === 'refunded' ? 0 : saleNetTotal,
      earnedCommission: 0,
      blocksCount: 0,
      description: resolvedStatus === 'refunded' ? 'Refunded (0.000 BHD)' : 'Unassigned / Owner',
      itemBreakdown: itemFinancials.map(({ item, qty, netRevenue, cost, profit }) => ({
        productId: item.productId || '',
        productName: item.productName || 'Item',
        category: String(item.category || 'General'),
        quantity: qty,
        netRevenue: resolvedStatus === 'refunded' ? 0 : netRevenue,
        cost: resolvedStatus === 'refunded' ? 0 : cost,
        profit: resolvedStatus === 'refunded' ? 0 : profit,
        eligible: false,
        ruleApplied: 'none',
        rateApplied: 0,
        earnedCommission: 0,
        source: 'none',
      })),
      snapshotAt: nowIso,
    };
  }

  const rule = assignee.rule;
  const eligibleCats = (rule.eligibleCategories || []).map((c) => c.trim().toLowerCase()).filter(Boolean);
  const excludedIds = new Set((rule.excludedProductIds || []).filter(Boolean));
  const itemRates = rule.itemRates || {};

  const hasOverridesOrFilters =
    eligibleCats.length > 0 || excludedIds.size > 0 || Object.keys(itemRates).length > 0;

  // Fast exact parity path when default invoice-level rule applies uniformly to all items
  if (!hasOverridesOrFilters && items.length > 0) {
    const totalQty = itemFinancials.reduce((sum, x) => sum + x.qty, 0);
    const calc = calculateStaffProfitCommission(rule, saleGrossProfit, saleNetTotal, totalQty);
    const baseCommission = Number(Math.max(0, calc.earnedCommission).toFixed(3));

    const itemBreakdown: SaleItemCommissionSnapshot[] = itemFinancials.map(({ item, qty, netRevenue, cost, profit }) => {
      let itemShare = 0;
      if (rule.commissionType === 'fixed_per_item') {
        itemShare = totalQty > 0 ? qty / totalQty : 0;
      } else if (rule.commissionType === 'sales_percentage') {
        itemShare = saleNetTotal > 0 ? netRevenue / saleNetTotal : itemFinancials.length > 0 ? 1 / itemFinancials.length : 0;
      } else {
        itemShare = saleGrossProfit > 0 ? profit / saleGrossProfit : itemFinancials.length > 0 ? 1 / itemFinancials.length : 0;
      }
      const itemComm = Number((baseCommission * itemShare).toFixed(3));
      return {
        productId: item.productId || '',
        productName: item.productName || 'Item',
        category: String(item.category || 'General'),
        quantity: qty,
        netRevenue,
        cost,
        profit,
        eligible: rule.commissionType !== 'none',
        ruleApplied: rule.commissionType,
        rateApplied:
          rule.commissionType === 'fixed_per_item'
            ? rule.fixedAmountPerItem
            : rule.commissionType === 'fixed_block'
            ? rule.commissionPerBlock
            : rule.commissionRate,
        earnedCommission: itemComm,
        source: 'default_rule',
      };
    });

    // Reconcile 0.001 rounding diff onto last eligible item so sum(itemBreakdown) === baseCommission
    if (itemBreakdown.length > 0 && baseCommission > 0) {
      const summed = Number(itemBreakdown.reduce((s, r) => s + r.earnedCommission, 0).toFixed(3));
      const diff = Number((baseCommission - summed).toFixed(3));
      if (Math.abs(diff) > 0 && Math.abs(diff) <= 0.05) {
        const lastIdx = itemBreakdown.length - 1;
        itemBreakdown[lastIdx].earnedCommission = Number(
          Math.max(0, itemBreakdown[lastIdx].earnedCommission + diff).toFixed(3)
        );
      }
    }

    return {
      assigneeType: assignee.type,
      assigneeId: assignee.id,
      assigneeName: assignee.name,
      status: 'active',
      ruleSnapshot: rule,
      grossProfitUsed: saleGrossProfit,
      netSalesUsed: saleNetTotal,
      earnedCommission: baseCommission,
      blocksCount: calc.blocksCount,
      description: calc.description,
      itemBreakdown,
      snapshotAt: nowIso,
    };
  }

  // Per-item resolution with category/product eligibility and overrides
  const itemBreakdown: SaleItemCommissionSnapshot[] = [];
  let fixedBlockPoolProfit = 0;
  const fixedBlockIndices: number[] = [];

  itemFinancials.forEach(({ item, qty, netRevenue, cost, profit }) => {
    const pid = item.productId || '';
    const rawCat = String(item.category || 'General');
    const normCat = rawCat.trim().toLowerCase();

    if (pid && excludedIds.has(pid)) {
      itemBreakdown.push({
        productId: pid,
        productName: item.productName || 'Item',
        category: rawCat,
        quantity: qty,
        netRevenue,
        cost,
        profit,
        eligible: false,
        ruleApplied: 'none',
        rateApplied: 0,
        earnedCommission: 0,
        source: 'excluded',
      });
      return;
    }

    const productOverride = pid ? itemRates[`product:${pid}`] : undefined;
    const categoryOverride =
      itemRates[`category:${rawCat}`] ||
      itemRates[`category:${normCat}`] ||
      Object.entries(itemRates).find(([k]) => k.toLowerCase() === `category:${normCat}`)?.[1];

    const categoryAllowed =
      eligibleCats.length === 0 ||
      eligibleCats.includes(normCat) ||
      Boolean(productOverride) ||
      Boolean(categoryOverride);

    if (!categoryAllowed) {
      itemBreakdown.push({
        productId: pid,
        productName: item.productName || 'Item',
        category: rawCat,
        quantity: qty,
        netRevenue,
        cost,
        profit,
        eligible: false,
        ruleApplied: 'none',
        rateApplied: 0,
        earnedCommission: 0,
        source: 'excluded',
      });
      return;
    }

    const appliedSource: SaleItemCommissionSnapshot['source'] = productOverride
      ? 'override_product'
      : categoryOverride
      ? 'override_category'
      : 'default_rule';

    const effType: StaffCommissionType = productOverride
      ? productOverride.commissionType
      : categoryOverride
      ? categoryOverride.commissionType
      : rule.commissionType;

    const effRate = productOverride
      ? productOverride.rate
      : categoryOverride
      ? categoryOverride.rate
      : effType === 'fixed_per_item'
      ? rule.fixedAmountPerItem
      : effType === 'fixed_block'
      ? rule.commissionPerBlock
      : rule.commissionRate;

    if (effType === 'none') {
      itemBreakdown.push({
        productId: pid,
        productName: item.productName || 'Item',
        category: rawCat,
        quantity: qty,
        netRevenue,
        cost,
        profit,
        eligible: false,
        ruleApplied: 'none',
        rateApplied: 0,
        earnedCommission: 0,
        source: appliedSource,
      });
      return;
    }

    if (effType === 'percentage') {
      const earned = effRate > 0 && profit > 0 ? Number(((profit * effRate) / 100).toFixed(3)) : 0;
      itemBreakdown.push({
        productId: pid,
        productName: item.productName || 'Item',
        category: rawCat,
        quantity: qty,
        netRevenue,
        cost,
        profit,
        eligible: true,
        ruleApplied: 'percentage',
        rateApplied: effRate,
        earnedCommission: earned,
        source: appliedSource,
      });
      return;
    }

    if (effType === 'sales_percentage') {
      const earned = effRate > 0 && netRevenue > 0 ? Number(((netRevenue * effRate) / 100).toFixed(3)) : 0;
      itemBreakdown.push({
        productId: pid,
        productName: item.productName || 'Item',
        category: rawCat,
        quantity: qty,
        netRevenue,
        cost,
        profit,
        eligible: true,
        ruleApplied: 'sales_percentage',
        rateApplied: effRate,
        earnedCommission: earned,
        source: appliedSource,
      });
      return;
    }

    if (effType === 'fixed_per_item') {
      const earned = effRate > 0 && qty > 0 ? Number((effRate * qty).toFixed(3)) : 0;
      itemBreakdown.push({
        productId: pid,
        productName: item.productName || 'Item',
        category: rawCat,
        quantity: qty,
        netRevenue,
        cost,
        profit,
        eligible: true,
        ruleApplied: 'fixed_per_item',
        rateApplied: effRate,
        earnedCommission: earned,
        source: appliedSource,
      });
      return;
    }

    // fixed_block pools eligible items across the invoice
    const bSize = productOverride?.blockSize ?? categoryOverride?.blockSize ?? rule.profitBlockSize;
    const perBlk = productOverride?.commissionPerBlock ?? categoryOverride?.commissionPerBlock ?? effRate ?? rule.commissionPerBlock;
    if (appliedSource === 'default_rule') {
      fixedBlockIndices.push(itemBreakdown.length);
      fixedBlockPoolProfit += profit;
      itemBreakdown.push({
        productId: pid,
        productName: item.productName || 'Item',
        category: rawCat,
        quantity: qty,
        netRevenue,
        cost,
        profit,
        eligible: true,
        ruleApplied: 'fixed_block',
        rateApplied: perBlk,
        earnedCommission: 0,
        source: appliedSource,
      });
    } else {
      const earned = bSize > 0 && perBlk > 0 && profit > 0 ? Number(((profit / bSize) * perBlk).toFixed(3)) : 0;
      itemBreakdown.push({
        productId: pid,
        productName: item.productName || 'Item',
        category: rawCat,
        quantity: qty,
        netRevenue,
        cost,
        profit,
        eligible: true,
        ruleApplied: 'fixed_block',
        rateApplied: perBlk,
        earnedCommission: earned,
        source: appliedSource,
      });
    }
  });

  let blocksCountTotal = 0;
  if (fixedBlockIndices.length > 0 && rule.profitBlockSize > 0 && rule.commissionPerBlock > 0 && fixedBlockPoolProfit > 0) {
    const poolComm = Number(((fixedBlockPoolProfit / rule.profitBlockSize) * rule.commissionPerBlock).toFixed(3));
    blocksCountTotal = Number((fixedBlockPoolProfit / rule.profitBlockSize).toFixed(3));
    fixedBlockIndices.forEach((idx, pos) => {
      const share = fixedBlockPoolProfit > 0 ? itemBreakdown[idx].profit / fixedBlockPoolProfit : 0;
      itemBreakdown[idx].earnedCommission = Number((poolComm * share).toFixed(3));
      if (pos === fixedBlockIndices.length - 1) {
        const sub = fixedBlockIndices.reduce((s, i) => s + itemBreakdown[i].earnedCommission, 0);
        const d = Number((poolComm - sub).toFixed(3));
        if (Math.abs(d) > 0 && Math.abs(d) <= 0.05) {
          itemBreakdown[idx].earnedCommission = Number(Math.max(0, itemBreakdown[idx].earnedCommission + d).toFixed(3));
        }
      }
    });
  }

  const totalEarned = Number(itemBreakdown.reduce((sum, row) => sum + row.earnedCommission, 0).toFixed(3));
  return {
    assigneeType: assignee.type,
    assigneeId: assignee.id,
    assigneeName: assignee.name,
    status: 'active',
    ruleSnapshot: rule,
    grossProfitUsed: saleGrossProfit,
    netSalesUsed: saleNetTotal,
    earnedCommission: totalEarned,
    blocksCount: blocksCountTotal || undefined,
    description: `${rule.commissionType} (Item-evaluated)`,
    itemBreakdown,
    snapshotAt: nowIso,
  };
}

export class StorageRepository {
  private state: DatabaseState;
  private listeners: Set<() => void> = new Set();
  private localRevision: number = 0;
  private idbPersistTimer: any = null;
  private idbHydrated: boolean = false;
  private internalHydrationActive: boolean = false;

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
      localStorage.removeItem('quickline_latest_backup_recovery_v1');
    } catch {
      // ignore
    }
    if (typeof window !== 'undefined') {
      void this.initIndexedDBPersistence();
    }
  }

  public getLocalRevision(): number {
    return this.localRevision;
  }

  public isInternalHydrationActive(): boolean {
    return this.internalHydrationActive;
  }

  public isIndexedDBHydrated(): boolean {
    return this.idbHydrated;
  }

  public buildAllShopPartitions(): Array<Record<string, any> & { shopId: string }> {
    const branches = Array.isArray(this.state?.branches) ? this.state.branches : [];
    const seen = new Set<string>();
    const partitions: Array<Record<string, any> & { shopId: string }> = [];

    for (const b of branches) {
      const sId = (b?.id || '').trim();
      if (!sId || sId === 'all' || seen.has(sId)) continue;
      seen.add(sId);
      partitions.push({
        ...(this.getShopDataForSync(sId) as Record<string, any>),
        shopId: sId,
      });
    }

    if (!seen.has('branch_1')) {
      partitions.push({
        ...(this.getShopDataForSync('branch_1') as Record<string, any>),
        shopId: 'branch_1',
      });
    }
    return partitions;
  }

  public async flushIndexedDB(): Promise<boolean> {
    if (this.idbPersistTimer) {
      clearTimeout(this.idbPersistTimer);
      this.idbPersistTimer = null;
    }
    try {
      return await idbStorage.saveFullStateSnapshot({
        state: this.state,
        shopPartitions: this.buildAllShopPartitions(),
        deletedMarkers: this.getDeletedMarkers().slice(-5000),
      });
    } catch {
      return false;
    }
  }

  private scheduleIdbPersist(immediate: boolean = false) {
    if (!idbStorage.isSupported()) return;
    if (immediate) {
      void this.flushIndexedDB();
      return;
    }
    if (this.idbPersistTimer) {
      clearTimeout(this.idbPersistTimer);
    }
    this.idbPersistTimer = setTimeout(() => {
      this.idbPersistTimer = null;
      void this.flushIndexedDB();
    }, 25);
  }

  public async initIndexedDBPersistence(): Promise<void> {
    try {
      const dbInstance = await idbStorage.openDatabase();
      if (!dbInstance) {
        this.idbHydrated = true;
        return;
      }

      const idbSnapshot = await idbStorage.loadFullStateSnapshot();
      const hasLocalStoragePrimary = (() => {
        try {
          return Boolean(localStorage.getItem(STORAGE_KEY));
        } catch {
          return false;
        }
      })();

      this.internalHydrationActive = true;
      try {
        // Restore full tombstone set (IndexedDB keeps up to 5000 vs localStorage's 200 cap)
        if (Array.isArray(idbSnapshot.deletedMarkers) && idbSnapshot.deletedMarkers.length > 0) {
          this.recordDeletions(idbSnapshot.deletedMarkers);
        }

        if (idbSnapshot.state && typeof idbSnapshot.state === 'object') {
          if (!hasLocalStoragePrimary) {
            // Browser cleared localStorage (or storage quota prevented write) -> recover completely from IndexedDB
            this.state = {
              ...this.state,
              ...idbSnapshot.state,
              subscription_plans: sanitizeSubscriptionPlansList(idbSnapshot.state.subscription_plans),
            };
            this.reconcileIMEIInventory();
            this.reconcileRepairsData();
            this.reconcileCustomerDues();
            this.persist();
          } else {
            // Non-destructively merge any overflow records persisted only in IndexedDB
            this.mergeFromCloud(idbSnapshot.state, {
              protectLocalSettings: true,
              hasPendingLocalChanges: true,
            });
          }
        }
      } finally {
        this.internalHydrationActive = false;
      }

      this.idbHydrated = true;
      await this.flushIndexedDB();
    } catch (err) {
      this.idbHydrated = true;
      console.warn('IndexedDB initialization note:', err);
    }
  }

  private loadFromStorage(): DatabaseState {
    try {
      const serialized = localStorage.getItem(STORAGE_KEY);
      if (serialized) {
        const parsed = JSON.parse(serialized);
        const imeiList = parsed.product_imei || parsed.imeiPhones || [];
        const repList = parsed.repairs || parsed.repairTickets || [];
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
              name: '',
              location: '',
              phone: '',
              email: '',
              crNumber: '',
              vatNumber: '',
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

          const resolvedName =
            bSettings.shopName !== undefined
              ? bSettings.shopName
              : bSettings.storeName !== undefined
              ? bSettings.storeName
              : b.name;
          const resolvedLocation =
            bSettings.address !== undefined
              ? bSettings.address
              : bSettings.location !== undefined
              ? bSettings.location
              : b.location;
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
          products: (parsed.products || [])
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
          purchases: (parsed.purchases || [])
            .filter((p: PurchaseOrder) => !isDeleted(p.id, 'purchases', p.purchaseNumber, p.shopId))
            .map((p: PurchaseOrder) => ({
              ...p,
              shopId: p.shopId || defaultShopId,
            })),
          purchase_items: (parsed.purchase_items || [])
            .filter((pi: PurchaseItem) => !isDeleted(pi.id, 'purchase_items', undefined, pi.shopId))
            .map((pi: PurchaseItem) => ({
              ...pi,
              shopId: pi.shopId || defaultShopId,
            })),
          sales: (parsed.sales || [])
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
          sale_items: (parsed.sale_items || [])
            .filter((si: SaleItemRecord) => !isDeleted(si.id, 'sale_items', undefined, si.shopId))
            .map((si: SaleItemRecord) => ({
              ...si,
              shopId: si.shopId || defaultShopId,
            })),
          customers: (parsed.customers || [])
            .filter((c: any) => !isDeleted(c.id, 'customers', c.phone ? c.phone.replace(/\D/g, '') : undefined, c.shopId))
            .map((c: any) => ({
              ...c,
              shopId: c.shopId || defaultShopId,
              advanceBalance: typeof c.advanceBalance === 'number' ? Math.max(0, c.advanceBalance) : 0,
              totalPaid: typeof c.totalPaid === 'number' ? c.totalPaid : Math.max(0, (c.totalPurchases || 0) - (c.dueBalance ?? c.balanceDue ?? 0)),
            })),
          customer_advances: Array.isArray(parsed.customer_advances) ? parsed.customer_advances : [],
          suppliers: (parsed.suppliers || [])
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
          repair_parts: (parsed.repair_parts || [])
            .filter((rp: RepairPartRecord) => !isDeleted(rp.id, 'repair_parts', undefined, rp.shopId))
            .map((rp: RepairPartRecord) => ({
              ...rp,
              shopId: rp.shopId || defaultShopId,
            })),
          expenses: (parsed.expenses || [])
            .filter((e: Expense) => !isDeleted(e.id, 'expenses', (e as any).voucherNo || e.referenceNo, e.shopId))
            .map((e: Expense) => ({
              ...e,
              shopId: e.shopId || defaultShopId,
            })),
          payments: (parsed.payments || [])
            .filter((p: PaymentTransaction) => !isDeleted(p.id, 'payments', p.voucherNo, p.shopId))
            .map((p: PaymentTransaction) => ({
              ...p,
              shopId: p.shopId || defaultShopId,
            })),
          invoices: (parsed.invoices || [])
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
          stock_movements: (parsed.stock_movements || [])
            .filter((m: StockMovement) => !isDeleted(m.id, 'stock_movements', m.referenceNumber || m.referenceId, m.shopId))
            .map((m: StockMovement) => ({
              ...m,
              shopId: m.shopId || defaultShopId,
            })),
          branches: branchesList,
          subscription_plans: (() => {
            let savedPlans: SubscriptionPlan[] | undefined = Array.isArray(parsed.subscription_plans)
              ? parsed.subscription_plans
              : undefined;
            try {
              const dedicatedPlans = localStorage.getItem(SUBSCRIPTION_PLANS_KEY);
              if (dedicatedPlans) {
                const parsedPlans = JSON.parse(dedicatedPlans);
                if (Array.isArray(parsedPlans) && parsedPlans.length > 0) {
                  savedPlans = parsedPlans;
                }
              }
            } catch {}
            return sanitizeSubscriptionPlansList(
              (savedPlans || []).filter(
                (pl: SubscriptionPlan) =>
                  pl && (isSystemPlanId(pl.id) || !isDeleted(pl.id, 'subscription_plans', pl.name, 'all'))
              )
            );
          })(),
          custom_roles: (() => {
            let savedRoles: CustomRole[] = Array.isArray(parsed.custom_roles)
              ? parsed.custom_roles
              : [];
            try {
              const dedicatedRoles = localStorage.getItem(CUSTOM_ROLES_KEY);
              if (dedicatedRoles) {
                const parsedRoles = JSON.parse(dedicatedRoles);
                if (Array.isArray(parsedRoles) && parsedRoles.length > savedRoles.length) {
                  savedRoles = parsedRoles;
                }
              }
            } catch {}
            return savedRoles
              .map((cr) => sanitizeCustomRole(cr))
              .filter(
                (cr): cr is CustomRole =>
                  Boolean(cr) && !isDeleted(cr!.id, 'custom_roles', cr!.name.toLowerCase(), cr!.shopId)
              );
          })(),
          reminder_templates: (() => {
            let savedTemplates: ReminderCustomTemplate[] = Array.isArray(parsed.reminder_templates)
              ? parsed.reminder_templates
              : [];
            try {
              const dedicated = localStorage.getItem(REMINDER_TEMPLATES_KEY);
              if (dedicated) {
                const parsedDed = JSON.parse(dedicated);
                if (Array.isArray(parsedDed) && parsedDed.length > savedTemplates.length) {
                  savedTemplates = parsedDed;
                }
              }
            } catch {}
            return savedTemplates
              .map((rt) => sanitizeReminderTemplate(rt))
              .filter(
                (rt): rt is ReminderCustomTemplate =>
                  Boolean(rt) &&
                  !isDeleted(rt!.id, 'reminder_templates', rt!.name.toLowerCase(), rt!.shopId)
              );
          })(),
          warranty_replacements: (() => {
            let savedReplacements: WarrantyReplacementRecord[] = Array.isArray(parsed.warranty_replacements)
              ? parsed.warranty_replacements
              : [];
            try {
              const dedicated = localStorage.getItem(WARRANTY_REPLACEMENTS_KEY);
              if (dedicated) {
                const parsedDed = JSON.parse(dedicated);
                if (Array.isArray(parsedDed) && parsedDed.length > savedReplacements.length) {
                  savedReplacements = parsedDed;
                }
              }
            } catch {}
            return savedReplacements
              .filter((wr: any) => wr && wr.id && !isDeleted(wr.id, 'warranty_replacements', undefined, wr.shopId))
              .map((wr: any) => ({ ...wr, shopId: wr.shopId || defaultShopId }));
          })(),
          staff_assignment_logs: (() => {
            let savedLogs: StaffAssignmentHistoryEntry[] = Array.isArray(parsed.staff_assignment_logs)
              ? parsed.staff_assignment_logs
              : [];
            try {
              const dedicated = localStorage.getItem(STAFF_ASSIGNMENT_LOGS_KEY);
              if (dedicated) {
                const parsedDed = JSON.parse(dedicated);
                if (Array.isArray(parsedDed) && parsedDed.length > savedLogs.length) {
                  savedLogs = parsedDed;
                }
              }
            } catch {}
            return savedLogs
              .filter((sal: any) => sal && sal.id && !isDeleted(sal.id, 'staff_assignment_logs', undefined, sal.shopId))
              .map((sal: any) => ({ ...sal, shopId: sal.shopId || defaultShopId }));
          })(),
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
            const sName =
              loaded.shopName !== undefined
                ? loaded.shopName
                : loaded.storeName !== undefined
                ? loaded.storeName
                : initialStoreSettings.storeName;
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
            loaded.whatsappCustomMessage1 =
              typeof loaded.whatsappCustomMessage1 === 'string' ? loaded.whatsappCustomMessage1 : '';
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
          accessories: (parsed.accessories || [])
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
          consignment_batches: (Array.isArray(parsed.consignment_batches) ? parsed.consignment_batches : [])
            .filter((cb: any) => !isDeleted(cb.id, 'consignment_batches', undefined, cb.shopId))
            .map((cb: any) => ({ ...cb, shopId: cb.shopId || defaultShopId })),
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
          owner_handover_purchases: (Array.isArray(parsed.owner_handover_purchases)
            ? parsed.owner_handover_purchases
            : []
          )
            .filter((p: any) => !isDeleted(p.id, 'owner_handover_purchases', undefined, p.shopId))
            .map((p: any) => ({ ...p, shopId: p.shopId || defaultShopId })),
          owner_handover_expenses: (Array.isArray(parsed.owner_handover_expenses)
            ? parsed.owner_handover_expenses
            : []
          )
            .filter((e: any) => !isDeleted(e.id, 'owner_handover_expenses', undefined, e.shopId))
            .map((e: any) => ({ ...e, shopId: e.shopId || defaultShopId })),
          owner_handover_records: (Array.isArray(parsed.owner_handover_records)
            ? parsed.owner_handover_records
            : []
          )
            .filter((r: any) => !isDeleted(r.id, 'owner_handover_records', r.handoverNumber, r.shopId))
            .map((r: any) => ({ ...r, shopId: r.shopId || defaultShopId })),
          staff_commission_payments: (Array.isArray(parsed.staff_commission_payments)
            ? parsed.staff_commission_payments
            : []
          )
            .filter((cp: any) => !isDeleted(cp.id, 'staff_commission_payments', undefined, cp.shopId))
            .map((cp: any) => ({ ...cp, shopId: cp.shopId || defaultShopId })),
          staff_commission_adjustments: (Array.isArray(parsed.staff_commission_adjustments)
            ? parsed.staff_commission_adjustments
            : []
          )
            .filter((ca: any) => !isDeleted(ca.id, 'staff_commission_adjustments', undefined, ca.shopId))
            .map((ca: any) => ({ ...ca, shopId: ca.shopId || defaultShopId })),
          credit_notes: (Array.isArray(parsed.credit_notes)
            ? parsed.credit_notes
            : []
          )
            .filter((cn: any) => !isDeleted(cn.id, 'credit_notes', cn.creditNoteNumber, cn.shopId))
            .map((cn: any) => ({ ...cn, shopId: cn.shopId || defaultShopId })),
          business_payments: (Array.isArray(parsed.business_payments)
            ? parsed.business_payments
            : []
          )
            .filter((bp: any) => !isDeleted(bp.id, 'business_payments', bp.paymentNumber, bp.shopId))
            .map((bp: any) => ({ ...bp, shopId: bp.shopId || defaultShopId })),
          business_orders: (Array.isArray(parsed.business_orders)
            ? parsed.business_orders
            : []
          )
            .filter((bo: any) => !isDeleted(bo.id, 'business_orders', bo.docNumber, bo.shopId))
            .map((bo: any) => ({ ...bo, shopId: bo.shopId || defaultShopId })),
          bank_accounts: (Array.isArray(parsed.bank_accounts)
            ? parsed.bank_accounts
            : []
          )
            .filter((ba: any) => ba && ba.id && !ba.isDeleted && !isDeleted(ba.id, 'bank_accounts', undefined, ba.shopId))
            .map((ba: any) => ({ ...ba, shopId: ba.shopId || defaultShopId })),
          cheques: (Array.isArray(parsed.cheques)
            ? parsed.cheques
            : []
          )
            .filter((ch: any) => ch && ch.id && !ch.isDeleted && !isDeleted(ch.id, 'cheques', ch.chequeNumber, ch.shopId))
            .map((ch: any) => ({ ...ch, shopId: ch.shopId || defaultShopId })),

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
      customer_advances: [],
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
        const sName =
          loaded.shopName !== undefined
            ? loaded.shopName
            : loaded.storeName !== undefined
            ? loaded.storeName
            : initialStoreSettings.storeName;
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
      consignment_batches: [],
      consignment_sales: [],
      consignment_settlements: [],
      consignment_logs: [],
      owner_handover_purchases: [],
      owner_handover_expenses: [],
      owner_handover_records: [],
      staff_commission_payments: [],
      staff_commission_adjustments: [],
      credit_notes: [],
      business_payments: [],
      business_orders: [],
      bank_accounts: [],
      cheques: [],
      deleted_markers: fallbackMarkers,
      branches: [
        {
          id: 'branch_1',
          name: '',
          location: '',
          phone: '',
          email: '',
          crNumber: '',
          vatNumber: '',
          isMain: true,
          active: true,
          createdAt: '2024-01-01',
        },
      ],
      subscription_plans: (() => {
        try {
          const rawPlans = localStorage.getItem(SUBSCRIPTION_PLANS_KEY);
          if (rawPlans) {
            const parsedPlans = JSON.parse(rawPlans);
            if (Array.isArray(parsedPlans) && parsedPlans.length > 0) {
              return sanitizeSubscriptionPlansList(parsedPlans);
            }
          }
        } catch {}
        return buildDefaultSubscriptionPlans();
      })(),
      custom_roles: (() => {
        try {
          const rawRoles = localStorage.getItem(CUSTOM_ROLES_KEY);
          if (rawRoles) {
            const parsedRoles = JSON.parse(rawRoles);
            if (Array.isArray(parsedRoles)) {
              return parsedRoles
                .map((cr) => sanitizeCustomRole(cr))
                .filter(
                  (cr): cr is CustomRole =>
                    Boolean(cr) && !isFallbackDeleted(cr!.id, 'custom_roles', cr!.name.toLowerCase(), cr!.shopId)
                );
            }
          }
        } catch {}
        return [];
      })(),
      reminder_templates: (() => {
        try {
          const rawTpls = localStorage.getItem(REMINDER_TEMPLATES_KEY);
          if (rawTpls) {
            const parsedTpls = JSON.parse(rawTpls);
            if (Array.isArray(parsedTpls)) {
              return parsedTpls
                .map((rt) => sanitizeReminderTemplate(rt))
                .filter(
                  (rt): rt is ReminderCustomTemplate =>
                    Boolean(rt) &&
                    !isFallbackDeleted(rt!.id, 'reminder_templates', rt!.name.toLowerCase(), rt!.shopId)
                );
            }
          }
        } catch {}
        return [];
      })(),
      warranty_replacements: (() => {
        try {
          const rawWr = localStorage.getItem(WARRANTY_REPLACEMENTS_KEY);
          if (rawWr) {
            const parsedWr = JSON.parse(rawWr);
            if (Array.isArray(parsedWr)) {
              return parsedWr.filter(
                (wr: any) =>
                  wr &&
                  wr.id &&
                  !isFallbackDeleted(wr.id, 'warranty_replacements', undefined, wr.shopId)
              );
            }
          }
        } catch {}
        return [];
      })(),
      staff_assignment_logs: (() => {
        try {
          const rawSal = localStorage.getItem(STAFF_ASSIGNMENT_LOGS_KEY);
          if (rawSal) {
            const parsedSal = JSON.parse(rawSal);
            if (Array.isArray(parsedSal)) {
              return parsedSal.filter(
                (sal: any) =>
                  sal &&
                  sal.id &&
                  !isFallbackDeleted(sal.id, 'staff_assignment_logs', undefined, sal.shopId)
              );
            }
          }
        } catch {}
        return [];
      })(),
      activeShopId: 'branch_1',
    };
  }

  private persist() {
    // Keep compatibility aliases in sync
    this.state.imeiPhones = this.state.product_imei;
    this.state.repairTickets = this.state.repairs;
    this.state.staff = this.state.users;
    this.state.held_sales = this.state.heldCarts || [];
    this.localRevision += 1;

    try {
      safeLocalStorageSet(STORAGE_KEY, JSON.stringify(this.state));
      if (this.state.settings) {
        safeLocalStorageSet('quickline_phone_settings_v1', JSON.stringify(this.state.settings));
      }
      if (Array.isArray(this.state.users)) {
        safeLocalStorageSet('quickline_users_v1', JSON.stringify(this.state.users));
      }
      if (Array.isArray(this.state.branches)) {
        const leanBranches = this.state.branches.map((b) => {
          if (!b.settings) return b;
          const { logoUrl, logo, qrCodeUrl, qrCode, ...restSettings } = b.settings;
          return {
            ...b,
            settings: {
              ...restSettings,
              logoUrl: logoUrl && logoUrl.length < 500 ? logoUrl : '',
              logo: logo && logo.length < 500 ? logo : '',
              qrCodeUrl: qrCodeUrl && qrCodeUrl.length < 500 ? qrCodeUrl : '',
              qrCode: qrCode && qrCode.length < 500 ? qrCode : '',
            },
          };
        });
        safeLocalStorageSet('quickline_shop_branches_v1', JSON.stringify(leanBranches));
      }
      if (this.state.activeShopId) {
        safeLocalStorageSet('quickline_active_shop_id_v1', this.state.activeShopId);
      }
      safeLocalStorageSet(
        SUBSCRIPTION_PLANS_KEY,
        JSON.stringify(sanitizeSubscriptionPlansList(this.state.subscription_plans))
      );
      safeLocalStorageSet(
        CUSTOM_ROLES_KEY,
        JSON.stringify(this.state.custom_roles || [])
      );
      safeLocalStorageSet(
        REMINDER_TEMPLATES_KEY,
        JSON.stringify(this.state.reminder_templates || [])
      );
      safeLocalStorageSet(
        WARRANTY_REPLACEMENTS_KEY,
        JSON.stringify(this.state.warranty_replacements || [])
      );
      safeLocalStorageSet(
        STAFF_ASSIGNMENT_LOGS_KEY,
        JSON.stringify(this.state.staff_assignment_logs || [])
      );
      if (Array.isArray(this.state.deleted_markers)) {
        safeLocalStorageSet(DELETED_MARKERS_KEY, JSON.stringify(this.state.deleted_markers.slice(-200)));
      }
    } catch (err) {
      console.warn('Managed state persistence notice:', err);
    }

    // Mirror complete full-fidelity state & isolated shop_partitions into IndexedDB
    this.scheduleIdbPersist();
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

  public notify() {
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
      customer_advances: filterByShop(raw.customer_advances || []),
      suppliers: filterByShop(raw.suppliers),
      invoices: filterByShop(raw.invoices),
      payments: filterByShop(raw.payments),
      expenses: filterByShop(raw.expenses),
      stock_movements: filterByShop(raw.stock_movements),
      consignment_stocks: filterByShop(raw.consignment_stocks),
      consignment_batches: filterByShop(raw.consignment_batches || []),
      consignment_sales: filterByShop(raw.consignment_sales),
      consignment_settlements: filterByShop(raw.consignment_settlements),
      consignment_logs: filterByShop(raw.consignment_logs || []),
      owner_handover_purchases: filterByShop(raw.owner_handover_purchases || []),
      owner_handover_expenses: filterByShop(raw.owner_handover_expenses || []),
      owner_handover_records: filterByShop(raw.owner_handover_records || []),
      staff_commission_payments: filterByShop(raw.staff_commission_payments || []),
      staff_commission_adjustments: filterByShop(raw.staff_commission_adjustments || []),
      credit_notes: filterByShop(raw.credit_notes || []),
      business_payments: filterByShop(raw.business_payments || []),
      business_orders: filterByShop(raw.business_orders || []),
      heldCarts: filterByShop(raw.heldCarts || []),
      users: isAll ? raw.users : filterByShop(raw.users),
      branches: syncBranches,
      subscription_plans: sanitizeSubscriptionPlansList(raw.subscription_plans),
      custom_roles: isAll ? (raw.custom_roles || []) : filterByShop(raw.custom_roles || []),
      reminder_templates: isAll ? (raw.reminder_templates || []) : filterByShop(raw.reminder_templates || []),
      warranty_replacements: isAll
        ? (raw.warranty_replacements || [])
        : filterByShop(raw.warranty_replacements || []),
      staff_assignment_logs: isAll
        ? (raw.staff_assignment_logs || [])
        : filterByShop(raw.staff_assignment_logs || []),
      bank_accounts: filterByShop(raw.bank_accounts || []),
      cheques: filterByShop(raw.cheques || []),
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

  public mergeFromCloud(
    cloudData: any,
    options?: { protectLocalSettings?: boolean; hasPendingLocalChanges?: boolean }
  ): { updated: boolean; count: number } {
    if (!cloudData || typeof cloudData !== 'object') {
      return { updated: false, count: 0 };
    }

    const protectPending = Boolean(options?.hasPendingLocalChanges);
    const protectSettings = Boolean(options?.protectLocalSettings || options?.hasPendingLocalChanges);
    let updatedCount = 0;

    // 1. Ingest incoming cloud deleted markers/tombstones first
    if (Array.isArray(cloudData.deleted_markers) && cloudData.deleted_markers.length > 0) {
      this.recordDeletions(cloudData.deleted_markers);
    }

    // Helper for timestamp-aware settings merge so offline edits are never clobbered by stale cloud snapshots
    const mergeSettingsSafely = (localObj: any, cloudObj: any): Record<string, any> => {
      const localClean = localObj && typeof localObj === 'object' ? localObj : {};
      const cloudClean = cloudObj && typeof cloudObj === 'object' ? cloudObj : {};
      const lTime = typeof localClean.updatedAt === 'string' ? localClean.updatedAt : '';
      const cTime = typeof cloudClean.updatedAt === 'string' ? cloudClean.updatedAt : '';

      if (cTime && (!lTime || cTime > lTime)) {
        if (protectSettings && lTime && cTime <= lTime) {
          return { ...cloudClean, ...localClean };
        }
        return { ...localClean, ...cloudClean };
      }
      if (lTime && (!cTime || lTime >= cTime)) {
        return { ...cloudClean, ...localClean };
      }
      if (protectSettings && Object.keys(localClean).length > 0) {
        return { ...cloudClean, ...localClean };
      }
      return { ...localClean, ...cloudClean };
    };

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
          } else if (protectPending) {
            // Offline/pending local edits with equal or missing timestamp MUST be preserved over older/equal cloud pull
            map.set(existingId, existingItem);
          } else {
            // If timestamps match or are omitted and no pending local edits exist, sync remote differences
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
    if (cloudData.customer_advances) {
      this.state.customer_advances = mergeRecords(
        'customer_advances',
        this.state.customer_advances || [],
        cloudData.customer_advances,
        (ca) => `${shopPrefix(ca)}_${ca.id}`
      );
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

          // Preserve newer authoritative license fields without clobbering pending Super Admin edits
          const cloudLicTs = cloudBranch.licenseUpdatedAt || cloudBranch.updatedAt || '';
          const localLicTs = b.licenseUpdatedAt || '';
          const cloudHasLicense =
            cloudBranch.licenseType !== undefined ||
            cloudBranch.licenseExpiryDate !== undefined ||
            cloudBranch.licenseExpiresAtMs !== undefined ||
            cloudBranch.licenseStatusOverride !== undefined;
          const localHasLicense =
            b.licenseType !== undefined ||
            b.licenseExpiryDate !== undefined ||
            b.licenseExpiresAtMs !== undefined ||
            b.licenseStatusOverride !== undefined;
          if (cloudHasLicense && (!localHasLicense || !localLicTs || cloudLicTs >= localLicTs)) {
            b.licenseType = cloudBranch.licenseType;
            b.licenseStartDate = cloudBranch.licenseStartDate;
            b.licenseExpiryDate = cloudBranch.licenseExpiryDate;
            b.licenseDurationDays = cloudBranch.licenseDurationDays;
            b.licenseExpiresAtMs = cloudBranch.licenseExpiresAtMs;
            b.licenseStatusOverride = cloudBranch.licenseStatusOverride;
            b.licenseUpdatedAt = cloudBranch.licenseUpdatedAt;
            b.licenseUpdatedBy = cloudBranch.licenseUpdatedBy;
            b.licenseNotes = cloudBranch.licenseNotes;
          }

          // Preserve newer authoritative subscription plan & individual shop overrides without clobbering pending Super Admin edits
          const cloudSubTs = cloudBranch.subscriptionUpdatedAt || cloudBranch.updatedAt || '';
          const localSubTs = b.subscriptionUpdatedAt || '';
          const cloudHasSub =
            cloudBranch.subscriptionPlanId !== undefined ||
            cloudBranch.featureOverrides !== undefined;
          const localHasSub =
            b.subscriptionPlanId !== undefined ||
            (b.featureOverrides && Object.keys(b.featureOverrides).length > 0);
          if (cloudHasSub && (!localHasSub || !localSubTs || cloudSubTs >= localSubTs)) {
            if (cloudBranch.subscriptionPlanId !== undefined) {
              b.subscriptionPlanId = cloudBranch.subscriptionPlanId;
            }
            if (cloudBranch.featureOverrides !== undefined) {
              b.featureOverrides = cloudBranch.featureOverrides;
            }
            if (cloudBranch.subscriptionUpdatedAt !== undefined) {
              b.subscriptionUpdatedAt = cloudBranch.subscriptionUpdatedAt;
            }
            if (cloudBranch.subscriptionUpdatedBy !== undefined) {
              b.subscriptionUpdatedBy = cloudBranch.subscriptionUpdatedBy;
            }
          }

          // Preserve newer authoritative staff limit fields without clobbering pending Super Admin edits
          const cloudLimitTs = cloudBranch.staffLimitUpdatedAt || cloudBranch.updatedAt || '';
          const localLimitTs = b.staffLimitUpdatedAt || '';
          const cloudHasLimit =
            cloudBranch.staffLimitType !== undefined ||
            cloudBranch.maxStaffLimit !== undefined;
          const localHasLimit =
            b.staffLimitType !== undefined ||
            b.maxStaffLimit !== undefined;
          if (cloudHasLimit && (!localHasLimit || !localLimitTs || cloudLimitTs >= localLimitTs)) {
            if (cloudBranch.staffLimitType !== undefined) {
              b.staffLimitType = cloudBranch.staffLimitType;
            }
            if (cloudBranch.maxStaffLimit !== undefined) {
              b.maxStaffLimit = cloudBranch.maxStaffLimit;
            }
            if (cloudBranch.staffLimitUpdatedAt !== undefined) {
              b.staffLimitUpdatedAt = cloudBranch.staffLimitUpdatedAt;
            }
            if (cloudBranch.staffLimitUpdatedBy !== undefined) {
              b.staffLimitUpdatedBy = cloudBranch.staffLimitUpdatedBy;
            }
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
            bSettings = mergeSettingsSafely(JSON.parse(localSaved), bSettings);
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
          this.state.settings = mergeSettingsSafely(this.state.settings, bSettings) as StoreSettings;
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
    if (Array.isArray(cloudData.subscription_plans) && cloudData.subscription_plans.length > 0) {
      const mergedPlans = mergeRecords(
        'subscription_plans',
        sanitizeSubscriptionPlansList(this.state.subscription_plans),
        cloudData.subscription_plans,
        (pl) => pl.id
      );
      this.state.subscription_plans = sanitizeSubscriptionPlansList(mergedPlans);
      try {
        safeLocalStorageSet(SUBSCRIPTION_PLANS_KEY, JSON.stringify(this.state.subscription_plans));
      } catch {}
      updatedCount++;
    }
    if (Array.isArray(cloudData.custom_roles) && cloudData.custom_roles.length > 0) {
      const mergedRoles = mergeRecords(
        'custom_roles',
        this.state.custom_roles || [],
        cloudData.custom_roles
          .map((cr: any) => sanitizeCustomRole(cr))
          .filter((cr: CustomRole | null): cr is CustomRole => Boolean(cr)),
        (cr) => `${shopPrefix(cr)}_${cr.id}`
      );
      this.state.custom_roles = mergedRoles
        .map((cr) => sanitizeCustomRole(cr))
        .filter((cr): cr is CustomRole => Boolean(cr));
      try {
        safeLocalStorageSet(CUSTOM_ROLES_KEY, JSON.stringify(this.state.custom_roles));
      } catch {}
      updatedCount++;
    }
    if (Array.isArray(cloudData.reminder_templates) && cloudData.reminder_templates.length > 0) {
      const mergedTemplates = mergeRecords(
        'reminder_templates',
        this.state.reminder_templates || [],
        cloudData.reminder_templates
          .map((rt: any) => sanitizeReminderTemplate(rt))
          .filter((rt: ReminderCustomTemplate | null): rt is ReminderCustomTemplate => Boolean(rt)),
        (rt) => `${shopPrefix(rt)}_${rt.id}`
      );
      this.state.reminder_templates = mergedTemplates
        .map((rt) => sanitizeReminderTemplate(rt))
        .filter((rt): rt is ReminderCustomTemplate => Boolean(rt));
      try {
        safeLocalStorageSet(REMINDER_TEMPLATES_KEY, JSON.stringify(this.state.reminder_templates));
      } catch {}
      updatedCount++;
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

      const mergedBranchSettings = mergeSettingsSafely(targetBranch.settings || {}, s);
      targetBranch.settings = mergedBranchSettings as StoreSettings;
      if (mergedBranchSettings.storeName || mergedBranchSettings.shopName) {
        targetBranch.name = mergedBranchSettings.shopName || mergedBranchSettings.storeName;
      }
      if (mergedBranchSettings.address || mergedBranchSettings.location) {
        targetBranch.location = mergedBranchSettings.address || mergedBranchSettings.location;
      }
      if (mergedBranchSettings.phone !== undefined) targetBranch.phone = mergedBranchSettings.phone;
      if (mergedBranchSettings.email !== undefined) targetBranch.email = mergedBranchSettings.email;
      if (mergedBranchSettings.crNumber !== undefined) targetBranch.crNumber = mergedBranchSettings.crNumber;
      if (mergedBranchSettings.vatNumber !== undefined) targetBranch.vatNumber = mergedBranchSettings.vatNumber;
      try {
        localStorage.setItem(`quickline_shop_settings_${targetId}_v1`, JSON.stringify(targetBranch.settings));
        localStorage.setItem('quickline_shop_branches_v1', JSON.stringify(this.state.branches));
      } catch {}
      if (targetId === 'branch_1') {
        this.state.settings = mergeSettingsSafely(this.state.settings, mergedBranchSettings) as StoreSettings;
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
      this.state.salesmen = mergeRecords('salesmen', this.state.salesmen || [], cloudData.salesmen, (sm) => {
        const cleanPhone = sm.phone ? sm.phone.replace(/\D/g, '') : '';
        const keyPart = cleanPhone || (sm.name || sm.id || '').trim().toLowerCase();
        return `${shopPrefix(sm)}_${keyPart}`;
      });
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
    if (cloudData.consignment_batches) {
      this.state.consignment_batches = mergeRecords(
        'consignment_batches',
        this.state.consignment_batches || [],
        cloudData.consignment_batches,
        (cb) => `${shopPrefix(cb)}_${cb.id}`
      );
    }
    if (cloudData.consignment_sales) {
      this.state.consignment_sales = mergeRecords(
        'consignment_sales',
        this.state.consignment_sales || [],
        cloudData.consignment_sales,
        (csl) => {
          const lineSuffix = csl.saleLineIndex !== undefined ? `_${csl.saleLineIndex}` : '';
          if (csl.saleId && csl.consignmentStockId) {
            return `${shopPrefix(csl)}_${csl.saleId}_${csl.consignmentStockId}${lineSuffix}`;
          }
          if (csl.invoiceNumber && csl.consignmentStockId) {
            return `${shopPrefix(csl)}_${csl.invoiceNumber}_${csl.consignmentStockId}${lineSuffix}`;
          }
          return `${shopPrefix(csl)}_${csl.id}`;
        }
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
        (csl) => `${shopPrefix(csl)}_${csl.id}`
      );
    }
    if (cloudData.warranty_replacements) {
      this.state.warranty_replacements = mergeRecords(
        'warranty_replacements',
        this.state.warranty_replacements || [],
        cloudData.warranty_replacements,
        (wr) => `${shopPrefix(wr)}_${wr.id}`
      );
      try {
        safeLocalStorageSet(
          WARRANTY_REPLACEMENTS_KEY,
          JSON.stringify(this.state.warranty_replacements || [])
        );
      } catch {}
    }
    if (cloudData.staff_assignment_logs) {
      this.state.staff_assignment_logs = mergeRecords(
        'staff_assignment_logs',
        this.state.staff_assignment_logs || [],
        cloudData.staff_assignment_logs,
        (sal) => `${shopPrefix(sal)}_${sal.id}`
      );
      try {
        safeLocalStorageSet(
          STAFF_ASSIGNMENT_LOGS_KEY,
          JSON.stringify(this.state.staff_assignment_logs || [])
        );
      } catch {}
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
    if (cloudData.owner_handover_purchases) {
      this.state.owner_handover_purchases = mergeRecords(
        'owner_handover_purchases',
        this.state.owner_handover_purchases || [],
        cloudData.owner_handover_purchases,
        (ohp) => `${shopPrefix(ohp)}_${ohp.id}`
      );
    }
    if (cloudData.owner_handover_expenses) {
      this.state.owner_handover_expenses = mergeRecords(
        'owner_handover_expenses',
        this.state.owner_handover_expenses || [],
        cloudData.owner_handover_expenses,
        (ohe) => `${shopPrefix(ohe)}_${ohe.id}`
      );
    }
    if (cloudData.owner_handover_records) {
      this.state.owner_handover_records = mergeRecords(
        'owner_handover_records',
        this.state.owner_handover_records || [],
        cloudData.owner_handover_records,
        (ohr) => `${shopPrefix(ohr)}_${ohr.handoverNumber || ohr.id}`
      );
    }
    if (cloudData.staff_commission_payments) {
      this.state.staff_commission_payments = mergeRecords(
        'staff_commission_payments',
        this.state.staff_commission_payments || [],
        cloudData.staff_commission_payments,
        (scp) => `${shopPrefix(scp)}_${scp.id}`
      );
    }
    if (cloudData.staff_commission_adjustments) {
      this.state.staff_commission_adjustments = mergeRecords(
        'staff_commission_adjustments',
        this.state.staff_commission_adjustments || [],
        cloudData.staff_commission_adjustments,
        (sca) => `${shopPrefix(sca)}_${sca.id}`
      );
    }
    if (cloudData.credit_notes) {
      this.state.credit_notes = mergeRecords(
        'credit_notes',
        this.state.credit_notes || [],
        cloudData.credit_notes,
        (cn) => `${shopPrefix(cn)}_${cn.creditNoteNumber || cn.id}`
      );
    }
    if (cloudData.business_payments) {
      this.state.business_payments = mergeRecords(
        'business_payments',
        this.state.business_payments || [],
        cloudData.business_payments,
        (bp) => `${shopPrefix(bp)}_${bp.paymentNumber || bp.id}`
      );
    }
    if (cloudData.business_orders) {
      this.state.business_orders = mergeRecords(
        'business_orders',
        this.state.business_orders || [],
        cloudData.business_orders,
        (bo) => `${shopPrefix(bo)}_${bo.docNumber || bo.id}`
      );
    }
    if (cloudData.bank_accounts) {
      this.state.bank_accounts = mergeRecords(
        'bank_accounts',
        this.state.bank_accounts || [],
        cloudData.bank_accounts,
        (ba) => `${shopPrefix(ba)}_${ba.id}`
      );
    }
    if (cloudData.cheques) {
      this.state.cheques = mergeRecords(
        'cheques',
        this.state.cheques || [],
        cloudData.cheques,
        (ch) => `${shopPrefix(ch)}_${ch.chequeNumber || ch.id}`
      );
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
    const matches = (id?: string) => shopId === 'all' || id === shopId || (!id && shopId === 'branch_1');
    const shopProducts = (this.state.products || []).filter((p) => matches(p.shopId));
    const productsCount = shopProducts.length;
    const totalQuantity = shopProducts.reduce((sum, p) => sum + (Number(p.stock ?? p.quantity) || 0), 0);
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
      totalQuantity,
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
      name: '',
      location: '',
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
    const filteredConsignmentBatches = (this.state.consignment_batches || []).filter((c) => matchesShop(c.shopId));
    const filteredConsignmentSales = (this.state.consignment_sales || []).filter((c) => matchesShop(c.shopId));
    const filteredConsignmentSettlements = (this.state.consignment_settlements || []).filter((c) =>
      matchesShop(c.shopId)
    );
    const filteredConsignmentLogs = (this.state.consignment_logs || []).filter((c) => matchesShop(c.shopId));

    const filteredOwnerHandoverPurchases = (this.state.owner_handover_purchases || []).filter((p) =>
      matchesShop(p.shopId)
    );
    const filteredOwnerHandoverExpenses = (this.state.owner_handover_expenses || []).filter((e) =>
      matchesShop(e.shopId)
    );
    const filteredOwnerHandoverRecords = (this.state.owner_handover_records || []).filter((r) =>
      matchesShop(r.shopId)
    );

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
      consignment_batches: filteredConsignmentBatches,
      consignment_sales: filteredConsignmentSales,
      consignment_settlements: filteredConsignmentSettlements,
      consignment_logs: filteredConsignmentLogs,
      owner_handover_purchases: filteredOwnerHandoverPurchases,
      owner_handover_expenses: filteredOwnerHandoverExpenses,
      owner_handover_records: filteredOwnerHandoverRecords,
      staff_commission_payments: (this.state.staff_commission_payments || []).filter((cp) =>
        matchesShop(cp.shopId)
      ),
      staff_commission_adjustments: (this.state.staff_commission_adjustments || []).filter((ca) =>
        matchesShop(ca.shopId)
      ),
      heldCarts: filteredHeldCarts,
      held_sales: filteredHeldCarts,
      users: filteredUsers,
      staff: filteredUsers,
      custom_roles: (this.state.custom_roles || []).filter((r) => matchesShop(r.shopId)),
      reminder_templates: (this.state.reminder_templates || []).filter((t) => matchesShop(t.shopId)),
      warranty_replacements: (this.state.warranty_replacements || []).filter((wr) =>
        matchesShop(wr.shopId)
      ),
      staff_assignment_logs: (this.state.staff_assignment_logs || []).filter((sal) =>
        matchesShop(sal.shopId)
      ),
      bank_accounts: (this.state.bank_accounts || []).filter(
        (ba) => matchesShop(ba.shopId) && !ba.isDeleted
      ),
      cheques: (this.state.cheques || []).filter(
        (ch) => matchesShop(ch.shopId) && !ch.isDeleted
      ),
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
    const isSuperAdminAccount = email === 'gdrasel04@gmail.com' || email === 'vrsstar8767@gmail.com';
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

  /**
   * Resolves current license status for a given shop branch or active shop.
   * Pre-existing shops without license fields remain unlimited and active.
   */
  public getShopLicenseInfo(
    shopOrId?: ShopBranch | string | null,
    referenceNowMs?: number
  ): ResolvedShopLicenseInfo {
    const allShops = this.getAllShopsRaw();
    let targetShop: ShopBranch | undefined;
    if (typeof shopOrId === 'string') {
      targetShop = allShops.find((s) => s.id === shopOrId);
    } else if (shopOrId && typeof shopOrId === 'object') {
      targetShop = allShops.find((s) => s.id === shopOrId.id) || shopOrId;
    } else {
      targetShop = this.getActiveShop();
    }
    return resolveShopLicenseInfo(targetShop || allShops[0], referenceNowMs ?? getTrustedNowMs());
  }

  /**
   * Checks whether a user's assigned shop is blocked due to license expiration or suspension.
   * Super Admin is NEVER blocked regardless of any shop's license state.
   */
  public getBlockedShopLicenseForUser(
    userOrEmail?: UserStaff | string | null,
    referenceNowMs?: number
  ): ResolvedShopLicenseInfo | null {
    const target = userOrEmail ?? this.getActiveUser();
    if (!target) return null;

    let cleanEmail = '';
    let shopId = '';

    if (typeof target === 'string') {
      cleanEmail = target.trim().toLowerCase();
      if (cleanEmail === 'gdrasel04@gmail.com' || cleanEmail === 'vrsstar8767@gmail.com') {
        return null;
      }
      const found = (this.state.users || []).find(
        (u) =>
          (u.email || '').trim().toLowerCase() === cleanEmail ||
          (u.username || '').trim().toLowerCase() === cleanEmail
      );
      if (found) {
        if (this.isSuperAdmin(found) || found.role === 'super_admin' || found.shopId === 'all') {
          return null;
        }
        shopId = found.shopId || '';
      }
    } else {
      cleanEmail = (target.email || '').trim().toLowerCase();
      shopId = target.shopId || '';
      if (
        this.isSuperAdmin(target) ||
        cleanEmail === 'gdrasel04@gmail.com' ||
        cleanEmail === 'vrsstar8767@gmail.com' ||
        target.role === 'super_admin' ||
        shopId === 'all'
      ) {
        return null;
      }
    }

    const allShops = this.getAllShopsRaw();
    let assignedShop: ShopBranch | undefined;
    if (shopId && shopId !== 'all') {
      assignedShop = allShops.find((s) => s.id === shopId);
    }
    if (!assignedShop && cleanEmail) {
      assignedShop = allShops.find(
        (s) => (s.adminEmail || '').trim().toLowerCase() === cleanEmail
      );
    }
    if (!assignedShop) {
      const currentShopId = this.getActiveShopId();
      if (currentShopId && currentShopId !== 'all') {
        assignedShop = allShops.find((s) => s.id === currentShopId);
      }
    }
    if (!assignedShop) return null;

    const info = resolveShopLicenseInfo(assignedShop, referenceNowMs ?? getTrustedNowMs());
    return info.isBlocked ? info : null;
  }

  /**
   * Authoritatively applies an incoming /shops/{shopId} document from Firestore
   * (especially license updates, suspension, or renewal) without resetting business data
   * or enqueuing redundant local sync pushes.
   */
  public upsertShopFromCloud(cloudShop: Partial<ShopBranch> & { id: string }): void {
    if (!cloudShop || !cloudShop.id) return;
    const current = this.getAllShopsRaw();
    const existingIdx = current.findIndex((b) => b.id === cloudShop.id);
    const nowIso = new Date().toISOString();

    if (existingIdx >= 0) {
      const existing = current[existingIdx];
      const incomingSubTs = cloudShop.subscriptionUpdatedAt || cloudShop.updatedAt || '';
      const existingSubTs = existing.subscriptionUpdatedAt || '';
      const shouldTakeSubFromCloud =
        (cloudShop.subscriptionPlanId !== undefined || cloudShop.featureOverrides !== undefined) &&
        (!existingSubTs || !incomingSubTs || incomingSubTs >= existingSubTs);

      const incomingLimitTs = cloudShop.staffLimitUpdatedAt || cloudShop.updatedAt || '';
      const existingLimitTs = existing.staffLimitUpdatedAt || '';
      const shouldTakeLimitFromCloud =
        (cloudShop.staffLimitType !== undefined || cloudShop.maxStaffLimit !== undefined) &&
        (!existingLimitTs || !incomingLimitTs || incomingLimitTs >= existingLimitTs);

      const merged: ShopBranch = {
        ...existing,
        ...cloudShop,
        id: existing.id,
        subscriptionPlanId: shouldTakeSubFromCloud
          ? (cloudShop.subscriptionPlanId ?? existing.subscriptionPlanId)
          : existing.subscriptionPlanId,
        featureOverrides: shouldTakeSubFromCloud
          ? (cloudShop.featureOverrides ?? existing.featureOverrides)
          : existing.featureOverrides,
        subscriptionUpdatedAt: shouldTakeSubFromCloud
          ? (cloudShop.subscriptionUpdatedAt ?? existing.subscriptionUpdatedAt)
          : existing.subscriptionUpdatedAt,
        subscriptionUpdatedBy: shouldTakeSubFromCloud
          ? (cloudShop.subscriptionUpdatedBy ?? existing.subscriptionUpdatedBy)
          : existing.subscriptionUpdatedBy,
        staffLimitType: shouldTakeLimitFromCloud
          ? (cloudShop.staffLimitType ?? existing.staffLimitType)
          : existing.staffLimitType,
        maxStaffLimit: shouldTakeLimitFromCloud
          ? (cloudShop.maxStaffLimit !== undefined ? cloudShop.maxStaffLimit : existing.maxStaffLimit)
          : existing.maxStaffLimit,
        staffLimitUpdatedAt: shouldTakeLimitFromCloud
          ? (cloudShop.staffLimitUpdatedAt ?? existing.staffLimitUpdatedAt)
          : existing.staffLimitUpdatedAt,
        staffLimitUpdatedBy: shouldTakeLimitFromCloud
          ? (cloudShop.staffLimitUpdatedBy ?? existing.staffLimitUpdatedBy)
          : existing.staffLimitUpdatedBy,
        settings: existing.settings
          ? { ...existing.settings, ...(cloudShop.settings || {}) }
          : cloudShop.settings,
      };
      this.state.branches = current.map((b, idx) => (idx === existingIdx ? merged : b));
    } else {
      this.state.branches = [
        ...current,
        {
          id: cloudShop.id,
          name: cloudShop.name || `Shop ${cloudShop.id}`,
          location: cloudShop.location || '',
          active: cloudShop.active !== false,
          ...cloudShop,
        } as ShopBranch,
      ];
    }

    try {
      const statusMapRaw = localStorage.getItem('quickline_shop_status_map_v1');
      const statusMap = statusMapRaw ? JSON.parse(statusMapRaw) : {};
      const updatedTarget = this.state.branches.find((b) => b.id === cloudShop.id);
      if (updatedTarget) {
        statusMap[cloudShop.id] = {
          active: updatedTarget.active !== false,
          updatedAt: updatedTarget.updatedAt || nowIso,
        };
        localStorage.setItem('quickline_shop_status_map_v1', JSON.stringify(statusMap));
      }
      localStorage.setItem('quickline_shop_branches_v1', JSON.stringify(this.state.branches));
      safeLocalStorageSet(STORAGE_KEY, JSON.stringify(this.state));
    } catch {}

    this.scheduleIdbPersist();
    this.notify();
  }

  public isModuleAllowed(moduleId: ModuleId, user?: UserStaff | null): boolean {
    return isModuleAllowedForUser(user || this.getActiveUser(), moduleId);
  }

  public isTabAllowed(moduleId: ModuleId, tabId: string, user?: UserStaff | null): boolean {
    return isTabAllowedForUser(user || this.getActiveUser(), moduleId, tabId);
  }

  public hasSpecialPermission(
    permKey: keyof RoleSpecialPermissions,
    user?: UserStaff | null
  ): boolean {
    return hasSpecialPermissionForUser(user || this.getActiveUser(), permKey);
  }

  public hasCrudPermission(
    action: keyof RoleCrudPermissions,
    user?: UserStaff | null
  ): boolean {
    return hasCrudPermissionForUser(user || this.getActiveUser(), action);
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
    movement: Omit<StockMovement, 'id' | 'createdAt'> & {
      createdAt?: string;
      allowMultiple?: boolean;
    }
  ): StockMovement {
    const { allowMultiple, ...movementData } = movement;
    const nowStr = movementData.createdAt || getBahrainNowDateTime();
    const assignedShopId = this.isSuperAdmin()
      ? (movementData.shopId || this.resolveNewItemShopId())
      : this.getActiveShopId();
    fifoBatchMonotonicSeq += 1;
    const seed =
      !allowMultiple && movementData.referenceId
        ? `${movementData.referenceId}_${movementData.productId}_${movementData.movementType}`
        : undefined;
    const smId = generateStableUniqueId(
      'sm',
      seed || `mv_${movementData.productId}_${movementData.movementType}_${Date.now()}_${fifoBatchMonotonicSeq}`
    );
    if (seed) {
      const existing = (this.state.stock_movements || []).find((sm) => sm.id === smId);
      if (existing) {
        return existing;
      }
    }
    const newMovement: StockMovement = {
      ...movementData,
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
  // FIFO COST BATCH ENGINE HELPERS
  // ==========================================

  private roundQty(val: number): number {
    return Math.round(val * 1_000_000) / 1_000_000;
  }

  private sortBatchesFifo(batches: StockBatch[]): StockBatch[] {
    return [...batches].sort((a, b) => {
      const tA = parseBahrainTimestampMs(a.receivedAt || a.createdAt || '');
      const tB = parseBahrainTimestampMs(b.receivedAt || b.createdAt || '');
      if (tA !== tB) return tA - tB;
      const cA = new Date(a.createdAt || '').getTime() || parseBahrainTimestampMs(a.createdAt || '');
      const cB = new Date(b.createdAt || '').getTime() || parseBahrainTimestampMs(b.createdAt || '');
      return cA - cB;
    });
  }

  private cloneBatches(batches?: StockBatch[]): StockBatch[] {
    if (!Array.isArray(batches)) return [];
    return this.sortBatchesFifo(batches).map((b) => ({ ...b }));
  }

  private ensureBatchesForMutation(prod: Product): StockBatch[] {
    if (Array.isArray(prod.stockBatches)) {
      return this.cloneBatches(prod.stockBatches);
    }
    const existingQty = prod.stock ?? prod.quantity ?? 0;
    if (existingQty > 0) {
      const legacyCost = prod.purchasePrice ?? prod.costPrice;
      const hasKnownCost = typeof legacyCost === 'number' && !isNaN(legacyCost) && legacyCost >= 0;
      const openingBatch: StockBatch = {
        id: generateStableUniqueId('bat', `${prod.id}_opening`),
        productId: prod.id,
        shopId: prod.shopId,
        sourceType: 'opening',
        referenceNumber: 'OPENING-STOCK',
        unitCost: hasKnownCost ? legacyCost : 0,
        sellingPrice: prod.sellingPrice,
        initialQuantity: existingQty,
        remainingQuantity: existingQty,
        receivedAt: prod.createdAt || getBahrainNowDateTime(),
        notes: 'Existing inventory stock batch prior to FIFO batch ledger',
        createdAt: prod.createdAt || new Date().toISOString(),
      };
      return [openingBatch];
    }
    return [];
  }

  public getProductBatches(productId: string): StockBatch[] {
    const prod =
      this.getState().products.find((p) => p.id === productId) ||
      this.state.products.find((p) => p.id === productId);
    if (!prod) return [];
    if (Array.isArray(prod.stockBatches)) {
      return this.cloneBatches(prod.stockBatches);
    }
    const existingQty = prod.stock ?? prod.quantity ?? 0;
    if (existingQty > 0) {
      const legacyCost = prod.purchasePrice ?? prod.costPrice ?? 0;
      return [
        {
          id: `opening_${prod.id}`,
          productId: prod.id,
          shopId: prod.shopId,
          sourceType: 'opening',
          referenceNumber: 'OPENING-STOCK',
          unitCost: legacyCost,
          sellingPrice: prod.sellingPrice,
          initialQuantity: existingQty,
          remainingQuantity: existingQty,
          receivedAt: prod.createdAt || '',
          notes: 'Opening / prior stock',
          createdAt: prod.createdAt || '',
        },
      ];
    }
    return [];
  }

  private consumeBatchesFifoMut(
    prod: Product,
    qty: number,
    preferredRefOrBatchId?: string
  ): {
    updatedBatches: StockBatch[];
    allocations: StockBatchAllocation[];
    totalCost: number;
    averageUnitCost: number;
  } {
    const batches = this.ensureBatchesForMutation(prod);
    const safeQty = Math.max(0, qty);
    let remainingToTake = safeQty;
    const allocations: StockBatchAllocation[] = [];
    let totalCost = 0;
    const nowIso = new Date().toISOString();

    const takeFromBatch = (batch: StockBatch) => {
      if (remainingToTake <= 0 || batch.remainingQuantity <= 0) return;
      const take = this.roundQty(Math.min(batch.remainingQuantity, remainingToTake));
      if (take <= 0) return;
      batch.remainingQuantity = this.roundQty(Math.max(0, batch.remainingQuantity - take));
      batch.updatedAt = nowIso;
      const allocCost = Number((take * batch.unitCost).toFixed(3));
      allocations.push({
        batchId: batch.id,
        sourceType: batch.sourceType,
        referenceNumber: batch.referenceNumber,
        receivedAt: batch.receivedAt,
        quantity: take,
        unitCost: batch.unitCost,
        totalCost: allocCost,
      });
      totalCost += take * batch.unitCost;
      remainingToTake = this.roundQty(Math.max(0, remainingToTake - take));
    };

    // Optional targeted batch (for IMEI-matched purchase invoice or explicit batch reduction)
    if (preferredRefOrBatchId) {
      const prefLower = preferredRefOrBatchId.trim().toLowerCase();
      for (const batch of batches) {
        if (remainingToTake <= 0) break;
        if (
          batch.id === preferredRefOrBatchId ||
          (batch.referenceNumber && batch.referenceNumber.trim().toLowerCase() === prefLower)
        ) {
          takeFromBatch(batch);
        }
      }
    }

    // Standard chronological FIFO allocation across active batches
    for (const batch of batches) {
      if (remainingToTake <= 0) break;
      takeFromBatch(batch);
    }

    // Safety fallback if stock > total batch remaining (e.g. legacy unbatched discrepancy)
    if (remainingToTake > 0) {
      const fallbackCost = prod.purchasePrice ?? prod.costPrice ?? 0;
      const shortfallCost = Number((remainingToTake * fallbackCost).toFixed(3));
      allocations.push({
        batchId: 'unbatched_fallback',
        sourceType: 'opening',
        referenceNumber: 'STOCK-BALANCE',
        quantity: remainingToTake,
        unitCost: fallbackCost,
        totalCost: shortfallCost,
      });
      totalCost += remainingToTake * fallbackCost;
    }

    const roundedTotalCost = Number(totalCost.toFixed(3));
    const avgUnitCost = safeQty > 0 ? Number((roundedTotalCost / safeQty).toFixed(6)) : 0;

    return {
      updatedBatches: batches,
      allocations,
      totalCost: roundedTotalCost,
      averageUnitCost: avgUnitCost,
    };
  }

  private restoreBatchesMut(
    prod: Product,
    qtyToRestore: number,
    allocations?: StockBatchAllocation[],
    fallbackUnitCost?: number,
    returnMeta?: { referenceNumber?: string; sourceId?: string; notes?: string }
  ): StockBatch[] {
    const batches = Array.isArray(prod.stockBatches)
      ? this.cloneBatches(prod.stockBatches)
      : this.ensureBatchesForMutation(prod);
    let remainingToRestore = Math.max(0, qtyToRestore);
    if (remainingToRestore <= 0) return batches;

    const nowIso = new Date().toISOString();
    const nowStr = getBahrainNowDateTime();

    if (Array.isArray(allocations) && allocations.length > 0) {
      // Restore in reverse allocation order (LIFO of FIFO allocations)
      const reversed = [...allocations].reverse();
      for (const alloc of reversed) {
        if (remainingToRestore <= 0) break;
        const restoreAmt = this.roundQty(Math.min(remainingToRestore, Math.max(0, alloc.quantity || 0)));
        if (restoreAmt <= 0) continue;

        const targetBatch = batches.find((b) => b.id === alloc.batchId);
        if (targetBatch) {
          targetBatch.remainingQuantity = this.roundQty(targetBatch.remainingQuantity + restoreAmt);
          targetBatch.updatedAt = nowIso;
        } else {
          fifoBatchMonotonicSeq += 1;
          batches.push({
            id: generateStableUniqueId('bat', `ret_${prod.id}_${Date.now()}_${fifoBatchMonotonicSeq}`),
            productId: prod.id,
            shopId: prod.shopId,
            sourceType: 'return_in',
            sourceId: returnMeta?.sourceId,
            referenceNumber: returnMeta?.referenceNumber || alloc.referenceNumber || 'RETURN-IN',
            unitCost: typeof alloc.unitCost === 'number' ? alloc.unitCost : (fallbackUnitCost ?? prod.costPrice ?? 0),
            sellingPrice: prod.sellingPrice,
            initialQuantity: restoreAmt,
            remainingQuantity: restoreAmt,
            receivedAt: nowStr,
            notes: returnMeta?.notes || 'Returned stock batch restoration',
            createdAt: nowIso,
          });
        }
        remainingToRestore = this.roundQty(Math.max(0, remainingToRestore - restoreAmt));
      }
    }

    if (remainingToRestore > 0) {
      fifoBatchMonotonicSeq += 1;
      const unitCost =
        typeof fallbackUnitCost === 'number' && !isNaN(fallbackUnitCost) && fallbackUnitCost >= 0
          ? fallbackUnitCost
          : (prod.purchasePrice ?? prod.costPrice ?? 0);
      batches.push({
        id: generateStableUniqueId('bat', `ret_${prod.id}_${Date.now()}_${fifoBatchMonotonicSeq}`),
        productId: prod.id,
        shopId: prod.shopId,
        sourceType: 'return_in',
        sourceId: returnMeta?.sourceId,
        referenceNumber: returnMeta?.referenceNumber || 'RETURN-IN',
        unitCost,
        sellingPrice: prod.sellingPrice,
        initialQuantity: remainingToRestore,
        remainingQuantity: remainingToRestore,
        receivedAt: nowStr,
        notes: returnMeta?.notes || 'Returned stock added to inventory',
        createdAt: nowIso,
      });
    }

    return this.sortBatchesFifo(batches);
  }

  public previewFifoCost(
    productId: string,
    quantity: number
  ): {
    allocations: StockBatchAllocation[];
    totalCost: number;
    averageUnitCost: number;
  } {
    const prod =
      this.getState().products.find((p) => p.id === productId) ||
      this.state.products.find((p) => p.id === productId);
    if (!prod || quantity <= 0) {
      return { allocations: [], totalCost: 0, averageUnitCost: 0 };
    }
    const res = this.consumeBatchesFifoMut(prod, quantity);
    return {
      allocations: res.allocations,
      totalCost: res.totalCost,
      averageUnitCost: res.averageUnitCost,
    };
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
    const isMain = assignedShopId === 'branch_1';
    const matchesShop = (p: Product) => p.shopId === assignedShopId || (!p.shopId && isMain);
    const cleanBarcode = product.barcode ? product.barcode.trim() : '';
    if (cleanBarcode && !this.isBarcodeUnique(cleanBarcode, undefined, assignedShopId)) {
      throw new Error('This barcode already exists. Please enter a different barcode.');
    }

    const rawSeed = cleanBarcode || product.sku;
    const scopedSeed = rawSeed ? `${assignedShopId}_${rawSeed}` : undefined;
    const prodId = generateStableUniqueId('prod', scopedSeed);
    if (rawSeed) {
      const existing = (this.state.products || []).find(
        (p) =>
          matchesShop(p) &&
          (p.id === prodId ||
            (cleanBarcode && p.barcode && p.barcode.trim().toLowerCase() === cleanBarcode.toLowerCase()) ||
            (product.sku && p.sku === product.sku))
      );
      if (existing) {
        return existing;
      }
    }
    const nowStr = getBahrainNowDateTime();
    const resolvedCost = product.purchasePrice ?? product.costPrice ?? 0;
    const hasPrebuiltNonOpeningBatches =
      Array.isArray(product.stockBatches) &&
      product.stockBatches.length > 0 &&
      product.stockBatches.every((b) => b.sourceType !== 'opening');
    const initialBatches: StockBatch[] = Array.isArray(product.stockBatches)
      ? this.cloneBatches(product.stockBatches)
      : initialQty > 0
      ? [
          {
            id: generateStableUniqueId('bat', `${prodId}_init`),
            productId: prodId,
            shopId: assignedShopId,
            sourceType: 'opening',
            referenceNumber: 'INITIAL-STOCK',
            unitCost: resolvedCost,
            sellingPrice: product.sellingPrice || 0,
            initialQuantity: initialQty,
            remainingQuantity: initialQty,
            receivedAt: nowStr,
            notes: 'Initial catalog creation stock entry',
            createdAt: nowIso,
          },
        ]
      : [];

    const newProduct: Product = {
      ...product,
      id: prodId,
      shopId: assignedShopId,
      sku: product.sku || product.code || `SKU-${Date.now().toString().slice(-6)}`,
      code: product.code || product.sku || `SKU-${Date.now().toString().slice(-6)}`,
      quantity: initialQty,
      stock: initialQty,
      stockBatches: initialBatches,
      purchasePrice: resolvedCost,
      costPrice: resolvedCost,
      sellingPrice: product.sellingPrice || 0,
      wholesalePrice: product.wholesalePrice ?? product.sellingPrice ?? 0,
      minimumStock: product.minimumStock ?? product.reorderLevel ?? 2,
      reorderLevel: product.minimumStock ?? product.reorderLevel ?? 2,
      productType: product.productType || (product.hasImei ? 'phone' : 'accessory'),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.state.products = [newProduct, ...this.state.products];

    // Log INITIAL-STOCK adjustment movement ONLY for genuine initial/opening catalog stock (not PO creation)
    if (initialQty > 0 && !hasPrebuiltNonOpeningBatches) {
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
        batchAllocations: initialBatches.map((b) => ({
          batchId: b.id,
          sourceType: b.sourceType,
          referenceNumber: b.referenceNumber,
          receivedAt: b.receivedAt,
          quantity: b.initialQuantity,
          unitCost: b.unitCost,
          totalCost: Number((b.initialQuantity * b.unitCost).toFixed(3)),
        })),
        performedById: this.getActiveUser().id,
        performedByName: this.getActiveUser().name,
        notes: 'Initial catalog creation stock entry',
        createdAt: nowStr,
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

    const targetShopId = updates.shopId || prod.shopId || 'branch_1';
    if (updates.barcode !== undefined) {
      const cleanBarcode = (updates.barcode || '').trim();
      if (cleanBarcode && !this.isBarcodeUnique(cleanBarcode, id, targetShopId)) {
        throw new Error('This barcode already exists. Please enter a different barcode.');
      }
      updates = {
        ...updates,
        barcode: cleanBarcode || undefined,
      };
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

  public deleteProduct(id: string): boolean {
    const activeUser = this.getActiveUser();
    if (activeUser) {
      const perms = this.getUserPermissions(activeUser);
      if (!perms.isSuperAdmin && !perms.isAdmin && !perms.canDeleteRecords) {
        return false;
      }
    }
    const prod = this.state.products.find((p) => p.id === id);
    if (!prod || !this.isItemAccessible(prod.shopId)) return false;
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
   * Guarantees uniqueness against all existing products and any extra unsaved candidates.
   */
  public generateUniqueBarcode(
    prefix: string = '200',
    extraExcluded: string[] = [],
    shopId?: string
  ): string {
    const excludedSet = new Set(
      (extraExcluded || []).map((b) => (b || '').trim().toLowerCase()).filter(Boolean)
    );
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

      if (
        !excludedSet.has(barcode.toLowerCase()) &&
        this.isBarcodeUnique(barcode, undefined, shopId)
      ) {
        return barcode;
      }
    }
    let fallback = `${prefix}${Date.now().toString().slice(-9)}${Math.floor(Math.random() * 10)}`;
    while (
      excludedSet.has(fallback.toLowerCase()) ||
      !this.isBarcodeUnique(fallback, undefined, shopId)
    ) {
      fallback = `${prefix}${Math.floor(1000000000 + Math.random() * 9000000000)}`.slice(0, 13);
    }
    return fallback;
  }

  public isBarcodeUnique(
    barcode: string,
    excludeId?: string | string[],
    shopId?: string
  ): boolean {
    if (!barcode || !barcode.trim()) return true;
    const clean = barcode.trim().toLowerCase();
    const excludeSet = new Set(
      (Array.isArray(excludeId) ? excludeId : excludeId ? [excludeId] : []).filter(Boolean)
    );

    const targetShopId =
      shopId || this.resolveNewItemShopId() || this.getActiveShopId() || 'branch_1';
    const isSameShop = (recShopId?: string) => {
      if (targetShopId === 'all') {
        return this.isItemAccessible(recShopId);
      }
      return (recShopId || 'branch_1') === targetShopId;
    };

    const productConflict = (this.state.products || []).some(
      (p) =>
        isSameShop(p.shopId) &&
        !excludeSet.has(p.id) &&
        ((p.barcode && p.barcode.trim().toLowerCase() === clean) ||
          (p.code && p.code.trim().toLowerCase() === clean))
    );
    if (productConflict) return false;

    const accessoryConflict = (this.state.accessories || []).some(
      (a) =>
        isSameShop(a.shopId) &&
        !excludeSet.has(a.id) &&
        !(a.productId && excludeSet.has(a.productId)) &&
        a.barcode &&
        a.barcode.trim().toLowerCase() === clean
    );
    if (accessoryConflict) return false;

    const imeiConflict = (this.state.product_imei || []).some(
      (ph) =>
        isSameShop(ph.shopId) &&
        !excludeSet.has(ph.id) &&
        !(ph.productId && excludeSet.has(ph.productId)) &&
        ph.barcode &&
        ph.barcode.trim().toLowerCase() === clean
    );
    if (imeiConflict) return false;

    const repairConflict = (this.state.repairs || []).some(
      (r) =>
        isSameShop(r.shopId) &&
        !excludeSet.has(r.id) &&
        !excludeSet.has(r.ticketNumber) &&
        ((r.barcode && r.barcode.trim().toLowerCase() === clean) ||
          (r.ticketNumber && r.ticketNumber.trim().toLowerCase() === clean))
    );
    if (repairConflict) return false;

    const consignmentConflict = (this.state.consignment_stocks || []).some(
      (cs) =>
        isSameShop(cs.shopId) &&
        !excludeSet.has(cs.id) &&
        !(cs.productId && excludeSet.has(cs.productId)) &&
        cs.barcode &&
        cs.barcode.trim().toLowerCase() === clean
    );
    if (consignmentConflict) return false;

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
          batchId?: string;
        }
  ): {
    success: boolean;
    error?: string;
    previousStock?: number;
    newStock?: number;
    batchAllocations?: StockBatchAllocation[];
  } {
    const activeUser = this.getActiveUser();
    if (activeUser) {
      const perms = this.getUserPermissions(activeUser);
      if (
        !perms.isSuperAdmin &&
        !perms.isAdmin &&
        !perms.canEditProductPricesAndStock &&
        !perms.actions.edit
      ) {
        return {
          success: false,
          error: 'Access Denied: Stock adjustment permission is required.',
        };
      }
    }
    const prod = this.state.products.find((p) => p.id === id);
    if (!prod || !this.isItemAccessible(prod.shopId)) {
      return { success: false, error: 'Product not found or access denied.' };
    }

    const prevStock = prod.stock;
    if (newStock < 0) {
      return {
        success: false,
        error: `Cannot reduce stock below 0. Available stock is ${prevStock} ${prod.unit || 'pcs'}.`,
      };
    }

    const diff = this.roundQty(newStock - prevStock);
    if (diff === 0) {
      return { success: false, error: 'Adjustment change quantity cannot be 0.' };
    }

    const safeNewStock = this.roundQty(newStock);
    const isObj = typeof reasonOrOptions === 'object' && reasonOrOptions !== null;
    const reason = isObj ? reasonOrOptions.reason : (reasonOrOptions as string | undefined);
    const customDateTime = isObj ? reasonOrOptions.dateTime : undefined;
    const nowIso = new Date().toISOString();
    const resolvedDateTime = customDateTime || getBahrainNowDateTime();
    fifoBatchMonotonicSeq += 1;
    const baseAdjRef = `ADJ-${Date.now().toString().slice(-6)}`;
    const hasCollision = (ref: string) =>
      (prod.stockBatches || []).some((b) => b.referenceNumber === ref) ||
      (this.state.stock_movements || []).some((m) => m.referenceNumber === ref);
    const customRefNumber =
      isObj && reasonOrOptions.referenceNumber
        ? reasonOrOptions.referenceNumber
        : hasCollision(baseAdjRef)
        ? `${baseAdjRef}-${fifoBatchMonotonicSeq}`
        : baseAdjRef;
    const assignedShopId =
      isObj && reasonOrOptions.shopId ? reasonOrOptions.shopId : (prod.shopId || this.getActiveShopId());

    if (diff > 0) {
      // STOCK INCREASE (+): Always creates a completely separate cost batch (even at identical price)
      const addedQty = diff;
      const newCostPrice =
        isObj && typeof reasonOrOptions.costPrice === 'number' && !isNaN(reasonOrOptions.costPrice) && reasonOrOptions.costPrice >= 0
          ? reasonOrOptions.costPrice
          : (prod.purchasePrice ?? prod.costPrice ?? 0);
      const newSellingPrice =
        isObj && typeof reasonOrOptions.sellingPrice === 'number' && !isNaN(reasonOrOptions.sellingPrice) && reasonOrOptions.sellingPrice >= 0
          ? reasonOrOptions.sellingPrice
          : prod.sellingPrice;

      const existingBatches = this.ensureBatchesForMutation(prod);
      const maxExistingMs = existingBatches.reduce((maxMs, b) => {
        const ms = new Date(b.createdAt || 0).getTime();
        return !isNaN(ms) && ms > maxMs ? ms : maxMs;
      }, 0);
      const monotonicCreatedIso = new Date(Math.max(Date.now(), maxExistingMs + 1)).toISOString();
      const newBatch: StockBatch = {
        id: generateStableUniqueId('bat', `${prod.id}_adj_${customRefNumber}_${Date.now()}_${fifoBatchMonotonicSeq}`),
        productId: prod.id,
        shopId: assignedShopId,
        sourceType: 'adjustment_in',
        referenceNumber: customRefNumber,
        unitCost: newCostPrice,
        sellingPrice: newSellingPrice,
        initialQuantity: addedQty,
        remainingQuantity: addedQty,
        receivedAt: resolvedDateTime,
        notes: reason || `Stock Increase (+${addedQty})`,
        createdAt: monotonicCreatedIso,
      };
      const updatedBatches = this.sortBatchesFifo([...existingBatches, newBatch]);
      const batchAlloc: StockBatchAllocation[] = [
        {
          batchId: newBatch.id,
          sourceType: 'adjustment_in',
          referenceNumber: customRefNumber,
          receivedAt: resolvedDateTime,
          quantity: addedQty,
          unitCost: newCostPrice,
          totalCost: Number((addedQty * newCostPrice).toFixed(3)),
        },
      ];

      this.state.products = this.state.products.map((p) =>
        p.id === id
          ? {
              ...p,
              stock: safeNewStock,
              quantity: safeNewStock,
              stockBatches: updatedBatches,
              costPrice: newCostPrice,
              purchasePrice: newCostPrice,
              sellingPrice: newSellingPrice,
              updatedAt: nowIso,
            }
          : p
      );

      this.recordStockMovement({
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku || prod.code,
        shopId: assignedShopId,
        movementType: 'adjustment_in',
        quantity: addedQty,
        previousStock: prevStock,
        newStock: safeNewStock,
        referenceType: 'manual_adjustment',
        referenceNumber: customRefNumber,
        unitCost: newCostPrice,
        unitPrice: newSellingPrice,
        totalValue: Number((addedQty * newCostPrice).toFixed(3)),
        batchAllocations: batchAlloc,
        performedById: (isObj && reasonOrOptions.performedById) || this.getActiveUser().id,
        performedByName: (isObj && reasonOrOptions.performedByName) || this.getActiveUser().name,
        notes: reason || `Stock Added (+${addedQty})`,
        createdAt: resolvedDateTime,
      });

      this.persist();
      return {
        success: true,
        previousStock: prevStock,
        newStock: safeNewStock,
        batchAllocations: batchAlloc,
      };
    }

    // STOCK DECREASE (-): Removes quantity from batches using FIFO (or explicit batchId) without modifying historical purchase costs or past sale profits
    const reduceQty = Math.abs(diff);
    const targetBatchId = isObj ? reasonOrOptions.batchId : undefined;
    const fifoResult = this.consumeBatchesFifoMut(prod, reduceQty, targetBatchId);

    this.state.products = this.state.products.map((p) =>
      p.id === id
        ? {
            ...p,
            stock: safeNewStock,
            quantity: safeNewStock,
            stockBatches: fifoResult.updatedBatches,
            // Preserve product's existing costPrice / purchasePrice / sellingPrice on decrease
            updatedAt: nowIso,
          }
        : p
    );

    this.recordStockMovement({
      productId: prod.id,
      productName: prod.name,
      sku: prod.sku || prod.code,
      shopId: assignedShopId,
      movementType: 'adjustment_out',
      quantity: -reduceQty,
      previousStock: prevStock,
      newStock: safeNewStock,
      referenceType: 'manual_adjustment',
      referenceNumber: customRefNumber,
      unitCost: fifoResult.averageUnitCost,
      unitPrice: prod.sellingPrice,
      totalValue: fifoResult.totalCost,
      batchAllocations: fifoResult.allocations,
      performedById: (isObj && reasonOrOptions.performedById) || this.getActiveUser().id,
      performedByName: (isObj && reasonOrOptions.performedByName) || this.getActiveUser().name,
      notes: reason || `Stock Reduction (-${reduceQty})`,
      createdAt: resolvedDateTime,
    });

    this.persist();
    return {
      success: true,
      previousStock: prevStock,
      newStock: safeNewStock,
      batchAllocations: fifoResult.allocations,
    };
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
    const targetShopId =
      phone.shopId || (this.isSuperAdmin() ? this.resolveNewItemShopId() : this.getActiveShopId());
    const isMain = targetShopId === 'branch_1';
    const matchesShop = (p: Product) => {
      if (!targetShopId) return true;
      return p.shopId === targetShopId || (!p.shopId && isMain);
    };

    // 1. Direct productId match
    if (phone.productId) {
      const byId = this.state.products.find((p) => matchesShop(p) && p.id === phone.productId);
      if (byId) return byId;
    }

    // 2. SKU or Barcode match (if explicitly provided)
    if (phone.sku && phone.sku.trim()) {
      const skuClean = phone.sku.trim().toLowerCase();
      const bySku = this.state.products.find(
        (p) =>
          matchesShop(p) &&
          ((p.sku && p.sku.trim().toLowerCase() === skuClean) ||
            (p.code && p.code.trim().toLowerCase() === skuClean))
      );
      if (bySku) return bySku;
    }

    if (phone.barcode && phone.barcode.trim()) {
      const bcClean = phone.barcode.trim().toLowerCase();
      const byBc = this.state.products.find(
        (p) => matchesShop(p) && p.barcode && p.barcode.trim().toLowerCase() === bcClean
      );
      if (byBc) return byBc;
    }

    // 3. Name / Brand + Model match
    const canonicalName = this.buildPhoneProductName(phone).toLowerCase();
    const modelClean = (phone.model || '').trim().toLowerCase();
    const brandClean = (phone.brand || '').trim().toLowerCase();
    const storageClean = (phone.storage || '').trim().toLowerCase();

    const candidates = this.state.products.filter((p) => {
      if (!matchesShop(p)) return false;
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
    const assignedShopId = this.isSuperAdmin()
      ? (phone.shopId || this.resolveNewItemShopId())
      : this.getActiveShopId();

    // Requirement 5 & 8: If the same IMEI already exists, link it instead of creating a duplicate
    const existing = this.findIMEI(cleanImei1);
    if (existing) {
      const wasInStock = existing.status === 'in_stock';
      const willBeInStock = desiredStatus === 'in_stock';

      let linkedProd = this.findMatchingInventoryProductForPhone({
        ...existing,
        ...phone,
        shopId: assignedShopId,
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
          shopId: assignedShopId,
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
    // Do not match an unrelated catalog item solely by phone.barcode during new phone creation
    let matchingProd = this.findMatchingInventoryProductForPhone({ ...phone, barcode: undefined });
    const isInStock = desiredStatus === 'in_stock';
    const cleanPhoneBarcode = (phone.barcode || '').trim();

    if (cleanPhoneBarcode) {
      const canReuseMatchingProdBarcode =
        Boolean(matchingProd) &&
        Boolean(phone.productId) &&
        phone.productId === matchingProd!.id &&
        !(this.state.product_imei || []).some((ph) => ph.productId === matchingProd!.id);
      const excludeForCheck = canReuseMatchingProdBarcode ? [matchingProd!.id] : undefined;
      if (!this.isBarcodeUnique(cleanPhoneBarcode, excludeForCheck, assignedShopId)) {
        throw new Error('This barcode already exists. Please enter a different barcode.');
      }
    }

    if (matchingProd) {
      const previousStock = matchingProd.stock || 0;
      const newStock = isInStock ? previousStock + 1 : previousStock;
      const updatedBatches = isInStock
        ? this.sortBatchesFifo([
            ...this.ensureBatchesForMutation(matchingProd),
            {
              id: generateStableUniqueId('bat', `${matchingProd.id}_imei_${cleanImei1}`),
              productId: matchingProd.id,
              shopId: assignedShopId,
              sourceType: 'adjustment_in',
              referenceNumber: cleanImei1,
              unitCost: costPrice > 0 ? costPrice : (matchingProd.costPrice ?? 0),
              sellingPrice: sellingPrice > 0 ? sellingPrice : matchingProd.sellingPrice,
              initialQuantity: 1,
              remainingQuantity: 1,
              receivedAt: nowStr,
              notes: `IMEI phone added (${cleanImei1})`,
              createdAt: new Date().toISOString(),
            },
          ])
        : matchingProd.stockBatches;
      this.updateProduct(matchingProd.id, {
        brand: phone.brand || matchingProd.brand,
        model: phone.model || matchingProd.model,
        color: phone.color || matchingProd.color,
        storage: phone.storage || matchingProd.storage,
        costPrice: costPrice > 0 ? costPrice : matchingProd.costPrice,
        sellingPrice: sellingPrice > 0 ? sellingPrice : matchingProd.sellingPrice,
        barcode: matchingProd.barcode?.trim() ? matchingProd.barcode : cleanPhoneBarcode,
        hasImei: true,
        isImeiTracked: true,
        productType: 'phone',
        stock: newStock,
        quantity: newStock,
        ...(updatedBatches ? { stockBatches: updatedBatches } : {}),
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
        shopId: assignedShopId,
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
      shopId: assignedShopId,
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

    if (updates.barcode !== undefined) {
      const cleanBarcode = (updates.barcode || '').trim();
      const targetShopId = existing.shopId || this.getActiveShopId() || 'branch_1';
      if (cleanBarcode && cleanBarcode !== (existing.barcode || '').trim()) {
        const linkedProd = this.findMatchingInventoryProductForPhone(existing);
        const excludeIds =
          linkedProd && (linkedProd.barcode || '').trim().toLowerCase() === cleanBarcode.toLowerCase()
            ? [id, linkedProd.id]
            : [id, ...(existing.productId && existing.barcode === cleanBarcode ? [existing.productId] : [])];
        if (!this.isBarcodeUnique(cleanBarcode, excludeIds, targetShopId)) {
          throw new Error('This barcode already exists. Please enter a different barcode.');
        }
      }
      updates = {
        ...updates,
        barcode: cleanBarcode || undefined,
      };
    }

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
    const nowStr = purchase.date || getBahrainNowDateTime();
    const today = nowStr.split(' ')[0];

    const assignedShopId = this.isSuperAdmin()
      ? (purchase.shopId || this.resolveNewItemShopId())
      : this.getActiveShopId();

    // Validate barcode uniqueness across items in the same shop before mutating supplier balances or stock
    const batchBarcodes = new Set<string>();
    for (const item of purchase.items || []) {
      const itemBarcode = ((item as any).barcode || '').trim();
      if (!itemBarcode) continue;
      const cleanLower = itemBarcode.toLowerCase();
      const matchedProd = (this.state.products || []).find(
        (p) =>
          (p.shopId || 'branch_1') === assignedShopId &&
          (p.id === (item as any).productId ||
            (p.name || '').toLowerCase() === (item.name || (item as any).productName || '').toLowerCase() ||
            (p.sku && (item as any).sku && p.sku.toLowerCase() === (item as any).sku.toLowerCase()))
      );
      if (batchBarcodes.has(cleanLower)) {
        throw new Error('This barcode already exists. Please enter a different barcode.');
      }
      batchBarcodes.add(cleanLower);
      if (!this.isBarcodeUnique(itemBarcode, matchedProd ? [matchedProd.id] : undefined, assignedShopId)) {
        throw new Error('This barcode already exists. Please enter a different barcode.');
      }
    }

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

      // 1. Find product (strictly scoped by shop) or create if missing
      const itemBarcodeClean = ((item as any).barcode || '').trim().toLowerCase();
      let prod = this.state.products.find(
        (p) =>
          (p.shopId || 'branch_1') === assignedShopId &&
          (p.id === (item as any).productId ||
            (itemBarcodeClean && p.barcode && p.barcode.trim().toLowerCase() === itemBarcodeClean) ||
            p.name.toLowerCase() === item.name.toLowerCase() ||
            (p.sku && (item as any).sku && p.sku.toLowerCase() === (item as any).sku.toLowerCase()))
      );

      const previousStock = prod ? prod.stock : 0;
      const addedQty = item.quantity;
      const newStock = previousStock + addedQty;
      const allowZeroSelling = Boolean((item as any).allowZeroSellingPrice);
      const itemSellingPriceResolved =
        (item as any).sellingPrice && Number((item as any).sellingPrice) > 0
          ? Number((item as any).sellingPrice)
          : (prod?.sellingPrice ?? (allowZeroSelling ? 0 : Number((item.costPrice * 1.25).toFixed(3))));
      const itemWarrantyResolved =
        (item as any).warranty !== undefined
          ? String((item as any).warranty).trim()
          : (newPO.createdVia === 'quick_purchase' ? '' : '1 Year Official Warranty');
      const existingProdBatches = prod ? this.ensureBatchesForMutation(prod) : [];
      const maxPoBatchMs = existingProdBatches.reduce((maxMs, b) => {
        const ms = new Date(b.createdAt || 0).getTime();
        return !isNaN(ms) && ms > maxMs ? ms : maxMs;
      }, 0);
      fifoBatchMonotonicSeq += 1;
      const monotonicPoCreatedIso = new Date(Math.max(Date.now(), maxPoBatchMs + 1)).toISOString();
      const newBatch: StockBatch = {
        id: generateStableUniqueId('bat', `${newPO.id}_${itemIdx}_${prod?.id || 'new'}_${fifoBatchMonotonicSeq}`),
        productId: prod?.id || '',
        shopId: newPO.shopId,
        sourceType: 'purchase',
        sourceId: newPO.id,
        referenceNumber: newPO.purchaseNumber,
        unitCost: item.costPrice,
        sellingPrice: itemSellingPriceResolved,
        initialQuantity: addedQty,
        remainingQuantity: addedQty,
        receivedAt: nowStr,
        notes: `Purchase ${newPO.purchaseNumber} (${purchase.supplierName})`,
        createdAt: monotonicPoCreatedIso,
      };

      if (prod) {
        newBatch.productId = prod.id;
        const updatedBatches = this.sortBatchesFifo([...existingProdBatches, newBatch]);
        const updates: Partial<Product> = {
          stock: newStock,
          quantity: newStock,
          stockBatches: updatedBatches,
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
        const itemSellingPrice = itemSellingPriceResolved;

        // Pass pre-built PO batch so addProduct creates a clean PO batch without an INITIAL-STOCK movement
        prod = this.addProduct({
          shopId: newPO.shopId,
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
          stockBatches: [newBatch],
          minimumStock: 2,
          reorderLevel: 2,
          supplier: purchase.supplierName,
          supplierId: purchase.supplierId,
          supplierName: purchase.supplierName,
          warranty: itemWarrantyResolved,
          unit: (item as any).unit || 'pcs',
          hasImei: Boolean(item.imeis && item.imeis.length > 0),
          productType: item.category === 'phones' ? 'phone' : 'accessory',
        });
        newBatch.productId = prod.id;
        this.updateProduct(prod.id, {
          stockBatches: [{ ...newBatch, productId: prod.id }],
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
        batchNo: (item as any).batchNo,
        unit: (item as any).unit || prod.unit || 'pcs',
        category: prod.category,
        costPrice: item.costPrice,
        unitPrice: item.costPrice,
        sellingPrice:
          (typeof (item as any).sellingPrice === 'number' && (item as any).sellingPrice > 0)
            ? Number((item as any).sellingPrice)
            : prod.sellingPrice,
        lineDiscount: (item as any).lineDiscount,
        vatRate: (item as any).vatRate,
        quantity: item.quantity,
        receivedQuantity: item.quantity,
        total: item.total,
        imeis: item.imeis || [],
        warranty: itemWarrantyResolved,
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
              warranty: (item as any).warranty || (newPO.createdVia === 'quick_purchase' ? '' : '1 Year Warranty'),
              warrantyPeriod: (item as any).warranty || (newPO.createdVia === 'quick_purchase' ? '' : '1 Year Warranty'),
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
        batchAllocations: [
          {
            batchId: newBatch.id,
            sourceType: 'purchase',
            referenceNumber: newPO.purchaseNumber,
            receivedAt: newBatch.receivedAt,
            quantity: addedQty,
            unitCost: item.costPrice,
            totalCost: Number((item.costPrice * addedQty).toFixed(3)),
          },
        ],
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
    // 1. Role & Special Permission verification
    const activeUser = this.getActiveUser();
    const perms = activeUser ? this.getUserPermissions(activeUser) : null;
    const canDeletePO = !perms || perms.isSuperAdmin || perms.isAdmin || perms.canDeleteRecords;
    if (!canDeletePO) {
      return {
        success: false,
        message: 'Access Denied: Your assigned role does not have permission to delete purchase orders.',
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
        const fifoReversal = this.consumeBatchesFifoMut(prod, item.quantity, po.purchaseNumber);
        const cleanedBatches = fifoReversal.updatedBatches.filter(
          (b) => !(b.sourceId === po.id && b.remainingQuantity <= 0)
        );
        this.updateProduct(prod.id, {
          stock: newStock,
          quantity: newStock,
          stockBatches: cleanedBatches,
        });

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
   * Helper to parse integer sequence number from existing invoice numbers.
   * Supports formats like "1001", "1002", "QLP-INV-2026-0044" -> 44, "INV-1005" -> 1005, etc.
   */
  public parseInvoiceSequence(invStr?: string): number {
    if (!invStr) return 0;
    const trimmed = String(invStr).trim();
    if (/^\d+$/.test(trimmed)) {
      return parseInt(trimmed, 10) || 0;
    }
    const m = trimmed.match(/(?:QLP-INV-\d{4}-|INV-|\D+)(\d+)/i) || trimmed.match(/(\d+)/);
    if (m && m[1]) {
      return parseInt(m[1], 10) || 0;
    }
    return 0;
  }

  /**
   * Scans existing sales and invoices strictly belonging to the specified shop
   * and returns the highest numeric sequence number found.
   */
  public getHighestInvoiceNumberForShop(targetShopId?: string): number {
    const activeShopId = targetShopId || this.getActiveShopId() || 'branch_1';
    const cleanShopId = activeShopId.trim();

    const shopSales = (this.state.sales || []).filter(
      (s) => (s.shopId || 'branch_1').trim() === cleanShopId
    );
    const shopInvoices = (this.state.invoices || []).filter(
      (inv) => (inv.shopId || 'branch_1').trim() === cleanShopId
    );

    let maxNum = 0;
    for (const s of shopSales) {
      const num = this.parseInvoiceSequence(s.invoiceNumber);
      if (num > maxNum) maxNum = num;
    }
    for (const inv of shopInvoices) {
      const num = this.parseInvoiceSequence(inv.invoiceNumber);
      if (num > maxNum) maxNum = num;
    }

    return maxNum;
  }

  /**
   * Pure, read-only preview of what the next invoice number will be for a shop.
   * Strictly NO state mutation, NO localStorage writes, NO Firestore reservation.
   * Calling this multiple times will return the exact same value without consuming sequence.
   * Newly created shops start at 1001. Existing shops continue from max(1000, highestExisting) + 1.
   */
  public peekNextInvoiceNumber(targetShopId?: string): string {
    const activeShopId = targetShopId || this.getActiveShopId() || 'branch_1';
    const cleanShopId = activeShopId.trim();
    const safeShopDocId = cleanShopId.replace(/[^a-zA-Z0-9_\-]/g, '_') || 'branch_1';

    const maxExisting = this.getHighestInvoiceNumberForShop(cleanShopId);

    // Read stored sequence if present, but strictly do NOT write or increment
    const lastIssuedKey = `quickline_last_invoice_seq_${safeShopDocId}`;
    let savedSeq = 0;
    try {
      const raw = localStorage.getItem(lastIssuedKey);
      if (raw) savedSeq = parseInt(raw, 10) || 0;
    } catch {}

    const baseSeq = Math.max(1000, maxExisting, savedSeq);
    const nextSeq = baseSeq + 1;

    return String(nextSeq);
  }

  /**
   * Non-consuming preview alias for backwards compatibility.
   */
  public generateNextInvoiceNumberSync(targetShopId?: string): string {
    return this.peekNextInvoiceNumber(targetShopId);
  }

  /**
   * Concurrently-safe atomic invoice acquisition.
   * Called ONLY at the final moment of completing and saving a sale.
   * Uses Firestore atomic runTransaction when online to guarantee no two devices
   * in the same shop can get the same invoice number simultaneously.
   * Falls back gracefully to atomic local inspection when offline.
   */
  public async acquireNextInvoiceNumber(targetShopId?: string): Promise<string> {
    const activeShopId = targetShopId || this.getActiveShopId() || 'branch_1';
    const cleanShopId = activeShopId.trim();
    const safeShopDocId = cleanShopId.replace(/[^a-zA-Z0-9_\-]/g, '_') || 'branch_1';
    const lastIssuedKey = `quickline_last_invoice_seq_${safeShopDocId}`;

    const highestLocal = this.getHighestInvoiceNumberForShop(cleanShopId);
    let assignedNumber = 0;

    // Try Firestore atomic transaction if online and db is initialized (bounded by 3500ms timeout)
    if (typeof navigator !== 'undefined' && navigator.onLine && db) {
      try {
        const seqDocRef = doc(db, 'store_sequences', `invoice_${safeShopDocId}`);
        const txPromise = runTransaction(db, async (transaction) => {
          const seqSnap = await transaction.get(seqDocRef);
          let currentVal = 0;
          if (seqSnap.exists()) {
            const data = seqSnap.data();
            currentVal = Number(data?.lastSeq) || 0;
          }
          const base = Math.max(1000, highestLocal, currentVal);
          const nextVal = base + 1;

          const ownerId = auth.currentUser?.uid || `staff_${safeShopDocId}`;
          transaction.set(
            seqDocRef,
            sanitizeForFirestore({
              id: `invoice_${safeShopDocId}`,
              shopId: cleanShopId,
              ownerId: ownerId,
              lastSeq: nextVal,
              updatedAt: new Date().toISOString(),
            }),
            { merge: true }
          );
          return nextVal;
        });
        const timeoutPromise = new Promise<number>((_, reject) =>
          setTimeout(() => reject(new Error('sequence transaction timeout (>3500ms)')), 3500)
        );
        assignedNumber = await Promise.race([txPromise, timeoutPromise]);
      } catch (cloudErr) {
        console.warn('Firestore sequence transaction unavailable, using atomic local sequence fallback:', cloudErr);
      }
    }

    // Offline or fallback handling
    if (!assignedNumber || assignedNumber < 1001) {
      let savedSeq = 0;
      try {
        const raw = localStorage.getItem(lastIssuedKey);
        if (raw) savedSeq = parseInt(raw, 10) || 0;
      } catch {}

      const base = Math.max(1000, highestLocal, savedSeq);
      assignedNumber = base + 1;
    }

    // Verify against existing local sales/invoices in case of collision
    let candidate = assignedNumber;
    while (
      (this.state.sales || []).some(
        (s) => (s.shopId || 'branch_1').trim() === cleanShopId && s.invoiceNumber === String(candidate)
      ) ||
      (this.state.invoices || []).some(
        (inv) => (inv.shopId || 'branch_1').trim() === cleanShopId && inv.invoiceNumber === String(candidate)
      )
    ) {
      candidate++;
    }
    assignedNumber = candidate;

    // Persist to local sequence tracker
    try {
      localStorage.setItem(lastIssuedKey, String(assignedNumber));
    } catch {}

    return String(assignedNumber);
  }

  /**
   * Alias for acquireNextInvoiceNumber.
   */
  public async reserveNextInvoiceNumber(targetShopId?: string): Promise<string> {
    return this.acquireNextInvoiceNumber(targetShopId);
  }

  public completeSale(
    saleData: Omit<Sale, 'id' | 'invoiceNumber' | 'date'> & { date?: string; invoiceNumber?: string }
  ): Sale {
    const resolvedSaleShopId = (
      saleData.shopId ||
      (this.isSuperAdmin() ? this.resolveNewItemShopId() : this.getActiveShopId()) ||
      'branch_1'
    ).trim();
    const cleanShopId = resolvedSaleShopId.replace(/[^a-zA-Z0-9_\-]/g, '_') || 'branch_1';

    let invoiceNumber = saleData.invoiceNumber;
    if (invoiceNumber) {
      const existing = (this.state.sales || []).find(
        (s) => (s.shopId || 'branch_1').trim() === cleanShopId && s.invoiceNumber === invoiceNumber
      );
      if (existing) {
        // Idempotency: Return existing completed sale without duplicate stock deduction
        return existing;
      }
    } else {
      invoiceNumber = this.peekNextInvoiceNumber(cleanShopId);
    }

    // Ensure strictly unique invoice number for this specific shop
    let candidate = this.parseInvoiceSequence(invoiceNumber);
    if (candidate < 1001) candidate = 1001;
    while (
      (this.state.sales || []).some(
        (s) => (s.shopId || 'branch_1').trim() === cleanShopId && s.invoiceNumber === String(candidate)
      ) ||
      (this.state.invoices || []).some(
        (inv) => (inv.shopId || 'branch_1').trim() === cleanShopId && inv.invoiceNumber === String(candidate)
      )
    ) {
      candidate++;
    }
    invoiceNumber = String(candidate);

    // Keep internal document IDs separate from customer-visible invoice numbers (Requirement 10)
    const nowStr = saleData.date || getBahrainNowDateTime();
    const uniqueEntropy = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const saleId = generateStableUniqueId('sale', `${cleanShopId}_inv_${invoiceNumber}_${uniqueEntropy}`);

    // Update local shop sequence tracker
    try {
      const lastIssuedKey = `quickline_last_invoice_seq_${cleanShopId}`;
      localStorage.setItem(lastIssuedKey, String(candidate));
    } catch {}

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

    // Pre-validate consignment remaining stock across all lines so negative stock is prevented atomically
    const requestedConsignmentQtyByStock = new Map<string, { requested: number; name: string }>();
    for (const rawItem of saleData.items || []) {
      const isCons = rawItem.stockType === 'consignment' || Boolean(rawItem.consignmentStockId);
      if (!isCons) continue;
      const matchedCs = (this.state.consignment_stocks || []).find(
        (cs) =>
          (rawItem.consignmentStockId && cs.id === rawItem.consignmentStockId) ||
          (!rawItem.consignmentStockId &&
            rawItem.consignmentSupplierId &&
            cs.supplierId === rawItem.consignmentSupplierId &&
            cs.productId === rawItem.productId &&
            (cs.shopId || 'branch_1') === resolvedSaleShopId)
      );
      if (!matchedCs) {
        throw new Error(`Consignment stock record for "${rawItem.productName}" could not be found.`);
      }
      const prev = requestedConsignmentQtyByStock.get(matchedCs.id) || { requested: 0, name: matchedCs.productName };
      prev.requested += Math.max(1, Number(rawItem.quantity) || 1);
      requestedConsignmentQtyByStock.set(matchedCs.id, prev);
    }
    for (const [stockId, info] of requestedConsignmentQtyByStock.entries()) {
      const cs = (this.state.consignment_stocks || []).find((c) => c.id === stockId);
      const avail = cs ? cs.remainingQuantity : 0;
      if (info.requested > avail) {
        throw new Error(
          `Insufficient consignment stock for "${info.name}". Requested ${info.requested} pcs, available ${avail} pcs.`
        );
      }
    }

    // 2. AUTOMATIC PROFIT CALCULATION (Shop COGS uses FIFO Batches & excludes Consignment Supplier Cost; Shop Profit includes Consignment Profit)
    let totalSaleCost = 0;
    let consignmentSupplierCostOnSale = 0;
    const processedSaleItems: SaleItemRecord[] = [];
    const saleItems: SaleItem[] = (saleData.items || []).map((it) => ({ ...it }));
    const workingProdById = new Map<string, Product>();
    const shopVatConfig = this.getShopSettings(resolvedSaleShopId);
    const shopVatEnabled =
      shopVatConfig.vatEnabled !== false && shopVatConfig.enableVat !== false;
    const explicitInputRate =
      saleData.taxRate !== undefined ? normalizeVatRatePercent(saleData.taxRate) : undefined;
    const explicitSaleVatOff =
      !shopVatEnabled ||
      (explicitInputRate !== undefined &&
        explicitInputRate <= 0 &&
        (Number(saleData.taxAmount) || 0) <= 0.0001);
    const shopConfiguredRate = normalizeVatRatePercent(shopVatConfig.taxRate ?? 10) || 10;
    const defaultSaleTaxRate = explicitSaleVatOff
      ? 0
      : explicitInputRate !== undefined && explicitInputRate > 0
      ? explicitInputRate
      : shopConfiguredRate;

    // Normalize line prices, discounts, costs, stock links, and warranties first
    saleItems.forEach((item) => {
      // Find matching product (by productId, name, or linked IMEI phone)
      const matchedImeiPhone =
        item.imeiNumbers && item.imeiNumbers.length > 0 ? this.findIMEI(item.imeiNumbers[0]) : undefined;
      const baseProd =
        this.state.products.find(
          (p) =>
            p.id === item.productId ||
            (matchedImeiPhone?.productId && p.id === matchedImeiPhone.productId) ||
            p.name.toLowerCase() === item.productName.toLowerCase()
        ) || (matchedImeiPhone ? this.findMatchingInventoryProductForPhone(matchedImeiPhone) : undefined);

      if (baseProd && item.productId !== baseProd.id) {
        item.productId = baseProd.id;
      }

      const prod = baseProd ? (workingProdById.get(baseProd.id) || { ...baseProd }) : undefined;

      const isConsignmentItem = item.stockType === 'consignment' || Boolean(item.consignmentStockId);
      const matchedConsignmentStock = isConsignmentItem
        ? (this.state.consignment_stocks || []).find(
            (cs) =>
              cs.id === item.consignmentStockId ||
              (item.consignmentSupplierId &&
                cs.supplierId === item.consignmentSupplierId &&
                cs.productId === item.productId &&
                (cs.shopId || 'branch_1') === resolvedSaleShopId)
          )
        : undefined;

      const qty = Number.isFinite(Number(item.quantity)) ? Math.max(0, Number(item.quantity)) : 0;
      item.quantity = qty;
      item.unitPrice = roundBHD(Math.max(0, Number(item.unitPrice) || 0));

      let unitCost = 0;
      let lineCost = 0;

      if (isConsignmentItem) {
        unitCost = item.unitCost ?? matchedConsignmentStock?.unitCostExclVat ?? matchedConsignmentStock?.supplierCost ?? 0;
        lineCost = roundBHD(unitCost * qty);
        item.stockType = 'consignment';
        if (matchedConsignmentStock) {
          item.consignmentStockId = matchedConsignmentStock.id;
          item.consignmentSupplierId = matchedConsignmentStock.supplierId;
          item.consignmentSupplierName = matchedConsignmentStock.supplierName;
        }
      } else {
        item.stockType = 'shop_owned';
        const explicitImeiCost =
          matchedImeiPhone && (matchedImeiPhone.purchasePrice || matchedImeiPhone.purchaseCost)
            ? Number(matchedImeiPhone.purchasePrice || matchedImeiPhone.purchaseCost)
            : undefined;

        if (prod) {
          const hasBatchPool =
            Array.isArray(prod.stockBatches) ? prod.stockBatches.some((b) => b.remainingQuantity > 0) : prod.stock > 0;
          if (explicitImeiCost !== undefined && explicitImeiCost > 0) {
            unitCost = explicitImeiCost;
            lineCost = roundBHD(unitCost * qty);
            const syncFifo = this.consumeBatchesFifoMut(prod, qty, matchedImeiPhone?.purchaseInvoiceNo);
            item.batchAllocations = syncFifo.allocations;
            prod.stock = Math.max(0, prod.stock - qty);
            prod.quantity = prod.stock;
            prod.stockBatches = syncFifo.updatedBatches;
            workingProdById.set(prod.id, prod);
          } else if (hasBatchPool && qty > 0) {
            // Allocate FIFO across active cost batches
            const fifoResult = this.consumeBatchesFifoMut(prod, qty);
            unitCost = fifoResult.averageUnitCost;
            lineCost = fifoResult.totalCost;
            item.batchAllocations = fifoResult.allocations;
            prod.stock = Math.max(0, prod.stock - qty);
            prod.quantity = prod.stock;
            prod.stockBatches = fifoResult.updatedBatches;
            workingProdById.set(prod.id, prod);
          } else {
            unitCost = item.unitCost ?? prod.costPrice ?? 0;
            lineCost = roundBHD(unitCost * qty);
          }
        } else {
          unitCost = item.unitCost ?? explicitImeiCost ?? 0;
          lineCost = roundBHD(unitCost * qty);
        }
      }

      item.unitCost = unitCost;
      item.totalCost = lineCost;
      if (!item.category && prod?.category) {
        item.category = prod.category;
      }

      // Normalize per-item VAT defaults before authoritative invoice reconciliation
      const resolvedVatApplicable =
        !explicitSaleVatOff &&
        (item.vatApplicable !== undefined
          ? item.vatApplicable
          : isConsignmentItem && matchedConsignmentStock?.sellingVatApplicable !== undefined
          ? matchedConsignmentStock.sellingVatApplicable
          : defaultSaleTaxRate > 0);
      const resolvedTaxRate = !resolvedVatApplicable
        ? 0
        : item.taxRate !== undefined
        ? normalizeVatRatePercent(item.taxRate)
        : isConsignmentItem && matchedConsignmentStock?.sellingVatRate !== undefined
        ? normalizeVatRatePercent(matchedConsignmentStock.sellingVatRate)
        : defaultSaleTaxRate;

      item.vatApplicable = resolvedVatApplicable && resolvedTaxRate > 0;
      item.taxRate = item.vatApplicable ? resolvedTaxRate : 0;
      if (!item.sellingVatMode && matchedConsignmentStock?.sellingVatMode) {
        item.sellingVatMode = matchedConsignmentStock.sellingVatMode;
      }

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
    });

    // Authoritative invoice calculation across all lines, discounts, and Bahrain VAT
    const authoritativeTotals = computeSaleInvoiceTotals({
      items: saleItems,
      discountInput: Math.max(0, Number(saleData.discount) || 0),
      discountType: 'fixed',
      vatEnabled: !explicitSaleVatOff && defaultSaleTaxRate > 0,
      defaultTaxRatePercent: defaultSaleTaxRate,
    });

    const finalSubtotal = authoritativeTotals.subtotal;
    const finalDiscount = authoritativeTotals.discount;
    const finalTaxRate = authoritativeTotals.taxRate;
    const finalTaxAmount = authoritativeTotals.taxAmount;
    const finalGrandTotal = authoritativeTotals.grandTotal;
    const finalPaidAmount = roundBHD(
      Math.min(finalGrandTotal, Math.max(0, Number(saleData.paidAmount) || 0))
    );
    const finalDueAmount = roundBHD(Math.max(0, finalGrandTotal - finalPaidAmount));

    authoritativeTotals.items.forEach((reconciledItem, itemIdx) => {
      const targetItem = saleItems[itemIdx];
      Object.assign(targetItem, reconciledItem);
      const lineCost = roundBHD(Number(targetItem.totalCost) || 0);
      const lineNetRevenue =
        targetItem.taxableAmount !== undefined ? targetItem.taxableAmount : targetItem.total;
      const lineProfit = roundBHD(lineNetRevenue - lineCost);
      targetItem.profit = lineProfit;

      const prod = this.state.products.find((p) => p.id === targetItem.productId);
      const saleItemRecord: SaleItemRecord = {
        id: generateStableUniqueId('sli', `${saleId}_${itemIdx}_${targetItem.productId || 'item'}`),
        saleId,
        invoiceNumber,
        productId: targetItem.productId,
        productName: targetItem.productName,
        sku: prod?.sku || `SKU-${targetItem.productId}`,
        category: targetItem.category || prod?.category || 'general',
        unitCost: targetItem.unitCost,
        unitPrice: targetItem.unitPrice,
        quantity: targetItem.quantity,
        subtotal: targetItem.subtotal ?? roundBHD(targetItem.unitPrice * targetItem.quantity),
        discount: targetItem.discount ?? 0,
        discountType: targetItem.discountType,
        discountValue: targetItem.discountValue,
        discountPercent: targetItem.discountPercent ?? 0,
        vatApplicable: targetItem.vatApplicable,
        taxRate: targetItem.taxRate,
        taxableAmount: targetItem.taxableAmount,
        taxAmount: targetItem.taxAmount,
        totalInclVat: targetItem.totalInclVat,
        sellingVatMode: targetItem.sellingVatMode,
        total: targetItem.total,
        totalCost: lineCost,
        profit: lineProfit,
        imeiNumbers: targetItem.imeiNumbers || [],
        warranty: targetItem.warranty,
        stockType: targetItem.stockType,
        consignmentStockId: targetItem.consignmentStockId,
        consignmentSupplierId: targetItem.consignmentSupplierId,
        consignmentSupplierName: targetItem.consignmentSupplierName,
        batchAllocations: targetItem.batchAllocations,
        shopId: resolvedSaleShopId,
        createdAt: nowStr,
      };

      processedSaleItems.push(saleItemRecord);
    });
    totalSaleCost = roundBHD(totalSaleCost);
    consignmentSupplierCostOnSale = roundBHD(consignmentSupplierCostOnSale);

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
      ? Number(((finalGrandTotal * cardFeePercentage) / 100).toFixed(3))
      : undefined;
    const grossSaleAmount = finalGrandTotal;
    const netSalesAmount = cardFeeAmount !== undefined
      ? Number(Math.max(0, finalGrandTotal - cardFeeAmount).toFixed(3))
      : finalGrandTotal;

    const baseRecognizedSalesRevenue = Number(
      Math.max(0, finalGrandTotal - consignmentSupplierCostOnSale).toFixed(3)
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

    const matchedCustForBal = saleData.customerId
      ? this.state.customers.find((c) => c.id === saleData.customerId)
      : undefined;
    const isWalkInSale =
      !matchedCustForBal &&
      (!saleData.customerId || saleData.customerId === 'cust_walkin');
    const previousCustomerBalance =
      typeof saleData.previousCustomerBalance === 'number' && !Number.isNaN(saleData.previousCustomerBalance)
        ? Number(Math.max(0, saleData.previousCustomerBalance).toFixed(3))
        : isWalkInSale
        ? 0
        : Number(Math.max(0, matchedCustForBal?.dueBalance ?? matchedCustForBal?.balanceDue ?? 0).toFixed(3));
    const currentCustomerBalance =
      typeof saleData.currentCustomerBalance === 'number' && !Number.isNaN(saleData.currentCustomerBalance)
        ? Number(Math.max(0, saleData.currentCustomerBalance).toFixed(3))
        : Number(Math.max(0, previousCustomerBalance + finalDueAmount).toFixed(3));

    const nowIso = new Date().toISOString();
    const publicQrCreds = createRandomPublicQrCredentials(resolvedSaleShopId, saleId, invoiceNumber);
    const newSale: Sale = {
      ...saleData,
      items: saleItems,
      subtotal: finalSubtotal,
      discount: finalDiscount,
      taxRate: finalTaxRate,
      taxAmount: finalTaxAmount,
      grandTotal: finalGrandTotal,
      paidAmount: finalPaidAmount,
      dueAmount: finalDueAmount,
      id: saleId,
      shopId: resolvedSaleShopId,
      invoiceNumber,
      date: nowStr,
      createdAt: nowIso,
      updatedAt: nowIso,
      previousCustomerBalance,
      currentCustomerBalance,
      publicQrId: saleData.publicQrId || publicQrCreds.publicQrId,
      publicQrToken: saleData.publicQrToken || publicQrCreds.publicQrToken,
      salesmanId: saleData.salesmanId || undefined,
      salesmanName: saleData.salesmanName || undefined,
      assignedStaffId: saleData.assignedStaffId || undefined,
      assignedStaffName: saleData.assignedStaffName || undefined,
      assignmentMode:
        saleData.assignmentMode ||
        (saleData.isFieldSale || saleData.salesmanId
          ? 'field_agent'
          : saleData.cashierId === '__owner_admin__'
          ? 'owner_admin'
          : saleData.cashierId === '__not_assigned__'
          ? 'unassigned'
          : undefined),
      isFieldSale: saleData.assignmentMode === 'staff' ? false : !!saleData.isFieldSale,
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
      bankAccountId: saleData.bankAccountId || undefined,
      bankAccountName:
        saleData.bankAccountName ||
        (saleData.bankAccountId
          ? (() => {
              const acct = (this.state.bank_accounts || []).find((a) => a.id === saleData.bankAccountId);
              return acct ? `${acct.bankName} — ${acct.accountName}` : undefined;
            })()
          : undefined),
      bankName:
        saleData.bankName ||
        (saleData.bankAccountId
          ? (this.state.bank_accounts || []).find((a) => a.id === saleData.bankAccountId)?.bankName
          : undefined),
      notes: finalNotes,
    };

    // 3. INVENTORY DEDUCTION & STOCK MOVEMENT TRACEABILITY
    let updatedConsignmentCostTotal = 0;
    newSale.items.forEach((item, itemIdx) => {
      // If item is from Consignment Stock, deduct ONLY from Consignment Batches (FIFO) and NEVER from Shop-Owned stock
      if (item.stockType === 'consignment' || Boolean(item.consignmentStockId)) {
        const consResult = this.recordConsignmentSaleFromInvoice(newSale, item, itemIdx);
        if (consResult) {
          item.unitCost = consResult.averageUnitCost;
          item.totalCost = consResult.totalCostExclVat;
          item.consignmentSupplierPayable = consResult.totalPayableInclVat;
          item.batchAllocations = consResult.allocations;
          item.profit = roundBHD(
            (item.taxableAmount !== undefined ? item.taxableAmount : item.total) -
              consResult.totalCostExclVat
          );
          if (processedSaleItems[itemIdx]) {
            processedSaleItems[itemIdx].unitCost = item.unitCost;
            processedSaleItems[itemIdx].totalCost = item.totalCost;
            processedSaleItems[itemIdx].consignmentSupplierPayable = item.consignmentSupplierPayable;
            processedSaleItems[itemIdx].batchAllocations = item.batchAllocations;
            processedSaleItems[itemIdx].profit = item.profit;
          }
          updatedConsignmentCostTotal = roundBHD(updatedConsignmentCostTotal + consResult.totalCostExclVat);
        } else {
          updatedConsignmentCostTotal = roundBHD(updatedConsignmentCostTotal + (item.totalCost || 0));
        }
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
        const workingProd = workingProdById.get(prod.id);

        this.updateProduct(prod.id, {
          stock: newStock,
          quantity: newStock,
          ...(workingProd?.stockBatches ? { stockBatches: workingProd.stockBatches } : {}),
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
          unitCost: item.unitCost ?? prod.costPrice,
          unitPrice: item.unitPrice,
          totalValue: item.totalCost ?? Number(((item.unitCost ?? prod.costPrice) * item.quantity).toFixed(3)),
          batchAllocations: item.batchAllocations,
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

    // Sync FIFO consignment cost into Sale profit totals if consignment batches differed from placeholder unitCost
    if (updatedConsignmentCostTotal !== consignmentSupplierCostOnSale) {
      const updatedBaseRec = Number(
        Math.max(0, finalGrandTotal - updatedConsignmentCostTotal).toFixed(3)
      );
      const updatedShopRec = Number(
        Math.max(0, updatedBaseRec - (cardFeeAmount || 0)).toFixed(3)
      );
      const updatedGrossProfit = Number((updatedShopRec - totalSaleCost).toFixed(3));
      newSale.grossProfit = updatedGrossProfit;
      newSale.netProfit = updatedGrossProfit;
      newSale.profitMargin =
        updatedShopRec > 0 ? (updatedGrossProfit / updatedShopRec) * 100 : 0;
    }

    // Freeze historical commission snapshot based on active assignee rule at sale completion
    newSale.commissionSnapshot = this.buildSaleCommissionSnapshotForSale(newSale);

    // 5. STORE SALE ITEMS (Table 8)
    this.state.sale_items = [...processedSaleItems, ...this.state.sale_items];

    // 6. AUTO-CREATE OFFICIAL INVOICE (Table 15)
    const newInvoice: InvoiceRecord = {
      id: generateStableUniqueId('inv', `${cleanShopId}_inv_${invoiceNumber}_${uniqueEntropy}`),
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
      previousCustomerBalance: newSale.previousCustomerBalance,
      currentCustomerBalance: newSale.currentCustomerBalance,
      cardFeePercentage: newSale.cardFeePercentage,
      cardFeeAmount: newSale.cardFeeAmount,
      grossSaleAmount: newSale.grossSaleAmount,
      netSalesAmount: newSale.netSalesAmount,
      settlementDate: newSale.settlementDate,
      expectedSettlementAmount: newSale.expectedSettlementAmount,
      bankAccountId: newSale.bankAccountId,
      bankAccountName: newSale.bankAccountName,
      bankName: newSale.bankName,
      paymentStatus: newSale.dueAmount > 0 ? (newSale.paidAmount > 0 ? 'partial' : 'unpaid') : 'paid',
      paymentMethod: newSale.paymentMethod as any,
      cashierName: newSale.cashierName,
      salesmanId: newSale.salesmanId,
      salesmanName: newSale.salesmanName,
      assignedStaffId: newSale.assignedStaffId,
      assignedStaffName: newSale.assignedStaffName,
      assignmentMode: newSale.assignmentMode,
      isFieldSale: newSale.isFieldSale,
      commissionSnapshot: newSale.commissionSnapshot,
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

    // 7. CUSTOMER DUE & ADVANCE BALANCE UPDATE (Table 9)
    if (newSale.customerId) {
      const cust = this.state.customers.find((c) => c.id === newSale.customerId);
      if (cust) {
        const currentPaid = this.getCustomerTotalPaid(cust);
        let updatedAdvance = typeof cust.advanceBalance === 'number' ? cust.advanceBalance : 0;
        if (newSale.advanceAmountUsed && newSale.advanceAmountUsed > 0) {
          const advTxId = generateStableUniqueId('cadv', `${cust.id}_inv_${newSale.id}`);
          const alreadyDeducted = (this.state.customer_advances || []).some(
            (ca) =>
              ca.id === advTxId ||
              (ca.type === 'deduction' &&
                ((ca.invoiceId && ca.invoiceId === newSale.id) ||
                  (ca.invoiceNumber && ca.invoiceNumber === newSale.invoiceNumber)))
          );

          if (!alreadyDeducted) {
            const used = Math.min(newSale.advanceAmountUsed, updatedAdvance);
            const previousAdv = updatedAdvance;
            updatedAdvance = Number(Math.max(0, updatedAdvance - used).toFixed(3));
            // Record traceable advance deduction transaction
            const advTx: CustomerAdvanceTransaction = {
              id: advTxId,
              customerId: cust.id,
              customerName: cust.name,
              customerPhone: cust.phone,
              type: 'deduction',
              amount: used,
              previousBalance: previousAdv,
              balanceAfter: updatedAdvance,
              paymentMethod: 'customer_advance',
              invoiceNumber: newSale.invoiceNumber,
              invoiceId: newSale.id,
              notes: `Applied ${formatBHD(used)} advance deposit to Invoice ${newSale.invoiceNumber}`,
              cashierName: newSale.cashierName,
              cashierId: newSale.cashierId || this.getActiveUser().id,
              shopId: resolvedSaleShopId,
              date: nowStr,
              createdAt: nowIso,
            };
            if (!this.state.customer_advances) {
              this.state.customer_advances = [];
            }
            this.state.customer_advances = [advTx, ...this.state.customer_advances];
          }
        }

        this.updateCustomer(cust.id, {
          totalPurchases: cust.totalPurchases + newSale.grandTotal,
          totalPaid: currentPaid + (newSale.paidAmount || 0),
          dueBalance: cust.dueBalance + newSale.dueAmount,
          balanceDue: cust.dueBalance + newSale.dueAmount,
          advanceBalance: updatedAdvance,
          lastVisit: nowStr.split(' ')[0],
        });
      }
    }

    // 8. PAYMENT TRANSACTION RECORD (Table 14)
    // Direct cash/bank checkout receipts (exclude advance used so cash register doesn't duplicate advance deposit receipts)
    const advanceUsedOnSale = (newSale.advanceAmountUsed && newSale.advanceAmountUsed > 0)
      ? Math.min(newSale.advanceAmountUsed, newSale.paidAmount)
      : 0;
    const directPaidAmount = Math.max(0, Number((newSale.paidAmount - advanceUsedOnSale).toFixed(3)));

    if (directPaidAmount > 0) {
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
            bankAccountId: newSale.bankAccountId,
            bankAccountName: newSale.bankAccountName,
            bankName: newSale.bankName,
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
            bankAccountId: newSale.bankAccountId,
            bankAccountName: newSale.bankAccountName,
            bankName: newSale.bankName,
            referenceInvoice: invoiceNumber,
            date: nowStr,
            previousBalance: newSale.grandTotal,
            newBalance: newSale.dueAmount,
            processedBy: newSale.cashierName,
            notes: `Split Payment (Card) for Invoice ${invoiceNumber}`,
          });
        }
      } else {
        const isBankPay = newSale.paymentMethod !== 'cash' && newSale.paymentMethod !== 'customer_credit' && newSale.paymentMethod !== 'customer_advance';
        this.addPaymentTransaction({
          voucherNo: `CR-${invoiceSuffix}`,
          type: 'customer_receipt',
          shopId: resolvedSaleShopId,
          partyId: newSale.customerId || 'cust_walkin',
          partyName: newSale.customerName,
          amount: directPaidAmount,
          paymentMethod: newSale.paymentMethod as any,
          bankAccountId: isBankPay ? newSale.bankAccountId : undefined,
          bankAccountName: isBankPay ? newSale.bankAccountName : undefined,
          bankName: isBankPay ? newSale.bankName : undefined,
          referenceInvoice: invoiceNumber,
          date: nowStr,
          previousBalance: newSale.grandTotal,
          newBalance: newSale.dueAmount,
          processedBy: newSale.cashierName,
          notes: `POS Sale Invoice ${invoiceNumber}${advanceUsedOnSale > 0 ? ` (Advance Applied: ${formatBHD(advanceUsedOnSale)})` : ''}`,
        });
      }
    }

    this.state.sales = [newSale, ...this.state.sales];
    this.reconcileCustomerDues();
    this.persist();
    this.publishSalePublicInvoice(newSale);
    return newSale;
  }

  public publishSalePublicInvoice(sale: Sale, force: boolean = false): void {
    try {
      if (!sale || !sale.invoiceNumber) return;
      const targetShopId = sale.shopId || this.getActiveShopId() || 'branch_1';
      const settings = this.getShopSettings(targetShopId);
      const branch =
        (this.state.branches || []).find((b) => b.id === targetShopId) || null;
      publishPublicInvoiceForSale({
        sale,
        settings,
        branch,
        force,
      }).catch(() => {});
    } catch {
      // Non-blocking background publish
    }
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
        const restoredBatches = this.restoreBatchesMut(
          prod,
          item.quantity,
          item.batchAllocations,
          item.unitCost ?? prod.costPrice,
          {
            referenceNumber: sale.invoiceNumber,
            sourceId: sale.id,
            notes: `Returned items for refunded sale ${sale.invoiceNumber}`,
          }
        );
        this.updateProduct(prod.id, {
          stock: newStock,
          quantity: newStock,
          stockBatches: restoredBatches,
        });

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
          unitCost: item.unitCost ?? prod.costPrice,
          unitPrice: item.unitPrice,
          totalValue: item.totalCost ?? (item.unitCost ?? prod.costPrice) * item.quantity,
          batchAllocations: item.batchAllocations,
          performedById: this.getActiveUser().id,
          performedByName: this.getActiveUser().name,
          notes: `Returned items for refunded sale ${sale.invoiceNumber}`,
          createdAt: getBahrainNowDateTime(),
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
        date: getBahrainNowDateTime(),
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

    // If sale had used customer advance, restore the advance balance (preventing duplicate restoration)
    if (sale.advanceAmountUsed && sale.advanceAmountUsed > 0 && sale.customerId) {
      const cust = this.state.customers.find((c) => c.id === sale.customerId);
      if (cust) {
        const refTxId = generateStableUniqueId('cadv', `ref_${cust.id}_${sale.id}`);
        const alreadyRestored = (this.state.customer_advances || []).some(
          (ca) => ca.id === refTxId || (ca.type === 'refund' && ca.invoiceId === sale.id)
        );
        if (!alreadyRestored) {
          const prevAdv = cust.advanceBalance || 0;
          const restoredAdv = Number((prevAdv + sale.advanceAmountUsed).toFixed(3));
          this.updateCustomer(cust.id, { advanceBalance: restoredAdv });
          const refTx: CustomerAdvanceTransaction = {
            id: refTxId,
            customerId: cust.id,
            customerName: cust.name,
            customerPhone: cust.phone,
            type: 'refund',
            amount: sale.advanceAmountUsed,
            previousBalance: prevAdv,
            balanceAfter: restoredAdv,
            paymentMethod: 'customer_advance',
            invoiceNumber: sale.invoiceNumber,
            invoiceId: sale.id,
            notes: `Restored ${formatBHD(sale.advanceAmountUsed)} advance balance from refunded invoice ${sale.invoiceNumber}`,
            cashierName: this.getActiveUser().name,
            cashierId: this.getActiveUser().id,
            shopId: sale.shopId || this.getActiveShopId(),
            date: getBahrainNowDateTime(),
            createdAt: nowIso,
          };
          if (!this.state.customer_advances) {
            this.state.customer_advances = [];
          }
          this.state.customer_advances = [refTx, ...this.state.customer_advances];
        }
      }
    }

    this.reverseConsignmentSalesForInvoice(sale.id, sale.invoiceNumber, sale.shopId);

    let refundedSale: Sale | undefined;
    this.state.sales = this.state.sales.map((s) => {
      if (s.id === saleId) {
        const draftRefunded: Sale = { ...s, status: 'refunded' as const, updatedAt: nowIso };
        draftRefunded.commissionSnapshot = this.buildSaleCommissionSnapshotForSale(draftRefunded, {
          ruleOverride: s.commissionSnapshot?.ruleSnapshot,
          statusOverride: 'refunded',
        });
        refundedSale = draftRefunded;
        return refundedSale;
      }
      return s;
    });
    if (refundedSale?.commissionSnapshot) {
      const refundedSnap = refundedSale.commissionSnapshot;
      this.state.invoices = (this.state.invoices || []).map((inv) =>
        inv.invoiceNumber === sale.invoiceNumber
          ? { ...inv, commissionSnapshot: refundedSnap }
          : inv
      );
    }
    this.reconcileCustomerDues();
    this.persist();
    if (refundedSale) {
      this.publishSalePublicInvoice(refundedSale, true);
    }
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
    // 1. Role & Special Permission verification
    const activeUser = this.getActiveUser();
    const perms = activeUser ? this.getUserPermissions(activeUser) : null;
    const canDeleteSale = !perms || perms.isSuperAdmin || perms.isAdmin || perms.canDeleteRecords;
    if (!canDeleteSale) {
      return {
        success: false,
        message: 'Access Denied: Your assigned role does not have permission to delete or void sales invoices.',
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
    const consignmentCheckShopId = sale.shopId || 'branch_1';
    const matchingConsignmentSales = (this.state.consignment_sales || []).filter(
      (link) =>
        link.saleId === sale.id ||
        (sale.invoiceNumber &&
          link.invoiceNumber === sale.invoiceNumber &&
          (link.shopId || 'branch_1') === consignmentCheckShopId)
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
      this.reverseConsignmentSalesForInvoice(sale.id, sale.invoiceNumber, sale.shopId);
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
          const restoredBatches = this.restoreBatchesMut(
            prod,
            item.quantity,
            item.batchAllocations,
            item.unitCost ?? prod.costPrice,
            {
              referenceNumber: sale.invoiceNumber,
              sourceId: sale.id,
              notes: `Restocked items upon deleting/voiding sales invoice ${sale.invoiceNumber}`,
            }
          );
          this.updateProduct(prod.id, {
            stock: newStock,
            quantity: newStock,
            stockBatches: restoredBatches,
          });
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
            unitCost: item.unitCost ?? prod.costPrice,
            unitPrice: item.unitPrice,
            totalValue: item.totalCost ?? (item.unitCost ?? prod.costPrice) * item.quantity,
            batchAllocations: item.batchAllocations,
            performedById: this.getActiveUser().id,
            performedByName: this.getActiveUser().name,
            notes: `Restocked items upon deleting/voiding sales invoice ${sale.invoiceNumber}`,
          });
        }

        // Restock accessory if matched
        const acc = (this.state.accessories || []).find(
          (a) => a?.name && item.productName && a.name.toLowerCase() === item.productName.toLowerCase()
        );
        if (acc) {
          this.updateAccessory(acc.id, { stockQty: (acc.stockQty || 0) + item.quantity });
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

    // If deleted sale had advance applied, restore the customer's advance balance (ONLY if not already refunded!)
    if (sale.advanceAmountUsed && sale.advanceAmountUsed > 0 && sale.customerId && sale.status !== 'refunded') {
      const cust = this.state.customers.find((c) => c.id === sale.customerId);
      if (cust) {
        const prevAdv = cust.advanceBalance || 0;
        const restoredAdv = Number((prevAdv + sale.advanceAmountUsed).toFixed(3));
        this.updateCustomer(cust.id, { advanceBalance: restoredAdv });
      }
    }
    this.state.customer_advances = (this.state.customer_advances || []).filter(
      (ca) => ca.invoiceId !== sale.id && ca.invoiceNumber !== sale.invoiceNumber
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

    const reconciledLineCostByProd = new Map<
      string,
      {
        allocations: StockBatchAllocation[];
        unitCost: number;
        totalCost: number;
      }
    >();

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
        let updatedBatches = prod.stockBatches;
        const fallbackUnitCost = oldEntry?.item?.unitCost ?? refItem.unitCost ?? prod.costPrice ?? 0;
        let movementUnitCost = fallbackUnitCost;
        let movementTotalVal = Number((movementUnitCost * Math.abs(delta)).toFixed(3));
        let movementAllocs: StockBatchAllocation[] | undefined;

        if (delta > 0) {
          const oldAllocs = oldEntry?.item?.batchAllocations;
          updatedBatches = this.restoreBatchesMut(
            prod,
            delta,
            oldAllocs,
            fallbackUnitCost,
            {
              referenceNumber: sale.invoiceNumber,
              sourceId: sale.id,
              notes: `Returned ${delta} unit(s) to inventory from editing invoice ${sale.invoiceNumber}`,
            }
          );

          if (Array.isArray(oldAllocs) && oldAllocs.length > 0) {
            const workingKept = oldAllocs.map((a) => ({ ...a }));
            const returnedRev: StockBatchAllocation[] = [];
            let remReturn = delta;
            for (let i = workingKept.length - 1; i >= 0 && remReturn > 0; i--) {
              const alloc = workingKept[i];
              const take = this.roundQty(Math.min(remReturn, Math.max(0, alloc.quantity || 0)));
              if (take > 0) {
                returnedRev.push({
                  ...alloc,
                  quantity: take,
                  totalCost: Number((take * alloc.unitCost).toFixed(3)),
                });
                alloc.quantity = this.roundQty(Math.max(0, alloc.quantity - take));
                alloc.totalCost = Number((alloc.quantity * alloc.unitCost).toFixed(3));
                remReturn = this.roundQty(Math.max(0, remReturn - take));
              }
            }
            const returnedAllocs = returnedRev.reverse();
            if (remReturn > 0) {
              returnedAllocs.push({
                batchId: 'return_fallback',
                sourceType: 'opening',
                referenceNumber: 'STOCK-BALANCE',
                quantity: remReturn,
                unitCost: fallbackUnitCost,
                totalCost: Number((remReturn * fallbackUnitCost).toFixed(3)),
              });
            }
            movementAllocs = returnedAllocs;
            movementTotalVal = Number(
              returnedAllocs.reduce((sum, a) => sum + a.quantity * a.unitCost, 0).toFixed(3)
            );
            movementUnitCost = delta > 0 ? Number((movementTotalVal / delta).toFixed(6)) : fallbackUnitCost;

            const keptAllocs = workingKept.filter((a) => a.quantity > 0);
            const keptTotalCost = Number(
              keptAllocs.reduce((sum, a) => sum + a.quantity * a.unitCost, 0).toFixed(3)
            );
            const keptQty = keptAllocs.reduce((sum, a) => sum + a.quantity, 0);
            reconciledLineCostByProd.set(key, {
              allocations: keptAllocs,
              totalCost: keptTotalCost,
              unitCost: keptQty > 0 ? Number((keptTotalCost / keptQty).toFixed(6)) : fallbackUnitCost,
            });
          } else {
            movementUnitCost = fallbackUnitCost;
            movementTotalVal = Number((fallbackUnitCost * delta).toFixed(3));
          }
        } else {
          const fifoRes = this.consumeBatchesFifoMut(prod, Math.abs(delta));
          updatedBatches = fifoRes.updatedBatches;
          movementUnitCost = fifoRes.averageUnitCost;
          movementTotalVal = fifoRes.totalCost;
          movementAllocs = fifoRes.allocations;

          const combinedAllocs = [...(oldEntry?.item?.batchAllocations || []), ...fifoRes.allocations];
          if (combinedAllocs.length > 0 && newQty > 0) {
            const combinedTotalCost = Number(
              combinedAllocs.reduce((sum, a) => sum + a.quantity * a.unitCost, 0).toFixed(3)
            );
            const combinedQty = combinedAllocs.reduce((sum, a) => sum + a.quantity, 0);
            reconciledLineCostByProd.set(key, {
              allocations: combinedAllocs,
              totalCost: combinedTotalCost,
              unitCost: combinedQty > 0 ? Number((combinedTotalCost / combinedQty).toFixed(6)) : fifoRes.averageUnitCost,
            });
          }
        }

        this.updateProduct(prod.id, {
          stock: newStock,
          quantity: newStock,
          ...(updatedBatches ? { stockBatches: updatedBatches } : {}),
        });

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
          unitCost: movementUnitCost,
          unitPrice: refItem.unitPrice,
          totalValue: movementTotalVal,
          batchAllocations: movementAllocs,
          performedById: this.getActiveUser().id,
          performedByName: this.getActiveUser().name,
          notes:
            delta > 0
              ? `Returned ${delta} unit(s) to inventory from editing invoice ${sale.invoiceNumber}`
              : `Deducted ${Math.abs(delta)} unit(s) from inventory for edited invoice ${sale.invoiceNumber}`,
          createdAt: getBahrainNowDateTime(),
          allowMultiple: true,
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

    const shopConfig = this.getShopSettings(sale.shopId);
    const originalVat = resolveSaleVatPresentation(sale, shopConfig);
    const defaultEditTaxRate = originalVat.isVatApplied
      ? originalVat.taxRatePercent || normalizeVatRatePercent(shopConfig.taxRate ?? 10) || 10
      : 0;

    // 2. Recalculate Invoice Financials, COGS, Sales VAT & Gross Profit
    const prelimNormalized = safeUpdatedItems.map((it) => {
      const prod = resolveProduct(it);
      const itemKey = prod?.id || it.productId || it.productName.toLowerCase();
      const reconciledBatchInfo = reconciledLineCostByProd.get(itemKey);
      const matchedImeiPhone =
        it.imeiNumbers && it.imeiNumbers.length > 0 ? this.findIMEI(it.imeiNumbers[0]) : undefined;
      const qty = Math.max(1, Number(it.quantity) || 1);
      const price = roundBHD(Math.max(0, Number(it.unitPrice) || 0));
      const mode: 'fixed' | 'percent' = it.discountType === 'percent' ? 'percent' : 'fixed';
      const rawDiscVal =
        typeof it.discountValue === 'number' && !Number.isNaN(it.discountValue)
          ? Math.max(0, it.discountValue)
          : mode === 'percent'
          ? Math.max(0, Number(it.discountPercent || 0))
          : Math.max(0, Number(it.discount || 0));
      const calc = calculateSaleItemAmounts(qty, price, rawDiscVal, mode);

      const resolvedCost = reconciledBatchInfo
        ? reconciledBatchInfo.unitCost
        : Number(
            (it.unitCost !== undefined && it.unitCost > 0
              ? it.unitCost
              : matchedImeiPhone
              ? matchedImeiPhone.purchasePrice || matchedImeiPhone.purchaseCost
              : prod?.costPrice) || 0
          );
      const lineCost = reconciledBatchInfo
        ? reconciledBatchInfo.totalCost
        : roundBHD(resolvedCost * qty);

      const itemExplicitRate = normalizeVatRatePercent(it.taxRate);
      const itemVatApplicable =
        it.vatApplicable !== undefined
          ? it.vatApplicable
          : originalVat.isVatApplied;
      const itemTaxRate = !itemVatApplicable
        ? 0
        : itemExplicitRate > 0
        ? itemExplicitRate
        : defaultEditTaxRate;

      return {
        item: {
          ...it,
          productId: prod?.id || it.productId,
          category: it.category || prod?.category || 'accessories',
          quantity: qty,
          unitPrice: price,
          unitCost: resolvedCost,
          subtotal: calc.grossAmount,
          discount: calc.discount,
          discountType: mode,
          discountValue: rawDiscVal > 0 ? rawDiscVal : 0,
          discountPercent: calc.discount > 0 ? calc.discountPercent : 0,
          vatApplicable: itemVatApplicable && itemTaxRate > 0,
          taxRate: itemVatApplicable ? itemTaxRate : 0,
          total: calc.total,
          totalCost: lineCost,
          ...(reconciledBatchInfo ? { batchAllocations: reconciledBatchInfo.allocations } : {}),
        } as SaleItem,
        lineCost,
      };
    });

    const editTotals = computeSaleInvoiceTotals({
      items: prelimNormalized.map((p) => p.item),
      discountInput:
        options?.discount !== undefined ? Math.max(0, Number(options.discount) || 0) : Math.max(0, Number(sale.discount || 0)),
      discountType: 'fixed',
      vatEnabled:
        defaultEditTaxRate > 0 ||
        prelimNormalized.some((p) => p.item.vatApplicable === true && (Number(p.item.taxRate) || 0) > 0),
      defaultTaxRatePercent: defaultEditTaxRate > 0 ? defaultEditTaxRate : normalizeVatRatePercent(shopConfig.taxRate ?? 10) || 10,
    });

    const normalizedItems: SaleItem[] = editTotals.items.map((calcItem, idx) => {
      const lineCost = prelimNormalized[idx]?.lineCost ?? roundBHD(Number(calcItem.totalCost) || 0);
      const netRev = calcItem.taxableAmount !== undefined ? calcItem.taxableAmount : calcItem.total;
      return {
        ...calcItem,
        totalCost: lineCost,
        profit: roundBHD(netRev - lineCost),
      };
    });

    const newSubtotal = editTotals.subtotal;
    const newDiscount = editTotals.discount;
    const updatedSaleTaxRate = editTotals.taxRate;
    const newTaxAmount = editTotals.taxAmount;
    const newGrandTotal = editTotals.grandTotal;

    const newTotalCost = Number(
      normalizedItems
        .filter((it) => !(it.stockType === 'consignment' || Boolean(it.consignmentStockId)))
        .reduce((sum, it) => {
          const lineC =
            typeof it.totalCost === 'number' && !isNaN(it.totalCost) && it.totalCost >= 0
              ? it.totalCost
              : (Number(it.unitCost) || 0) * (Number(it.quantity) || 1);
          return sum + lineC;
        }, 0)
        .toFixed(3)
    );
    let updatedConsignmentCost = Number(
      normalizedItems
        .filter((it) => it.stockType === 'consignment' || Boolean(it.consignmentStockId))
        .reduce((sum, it) => sum + (Number(it.totalCost ?? (Number(it.unitCost) || 0) * (Number(it.quantity) || 1))), 0)
        .toFixed(3)
    );
    const isCard = sale.paymentMethod === 'card';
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
    let newGrossProfit = Number((updatedShopRevenue - newTotalCost).toFixed(3));
    let newProfitMargin =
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
      taxRate: updatedSaleTaxRate,
      taxAmount: newTaxAmount,
      grandTotal: newGrandTotal,
      paidAmount: newPaidAmount,
      dueAmount: newDueAmount,
      ...(typeof sale.previousCustomerBalance === 'number'
        ? {
            previousCustomerBalance: sale.previousCustomerBalance,
            currentCustomerBalance: Number(Math.max(0, sale.previousCustomerBalance + newDueAmount).toFixed(3)),
          }
        : {}),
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

    // Reconcile consignment items if any existed on old or updated sale
    const hadConsignment = sale.items.some((it) => it.stockType === 'consignment' || Boolean(it.consignmentStockId));
    const hasConsignmentNow = normalizedItems.some((it) => it.stockType === 'consignment' || Boolean(it.consignmentStockId));
    if (hadConsignment || hasConsignmentNow) {
      const saleShopResolved = sale.shopId || 'branch_1';
      // Capture prior settlement allocation per consignmentStockId so editing/partial-returning a settled invoice
      // does not erase settlement progress on the remaining consignment units.
      const priorSettledByStock = new Map<string, { remainingSettledAmt: number; settlementIds: string[] }>();
      (this.state.consignment_sales || [])
        .filter(
          (link) =>
            link.saleId === sale.id ||
            (sale.invoiceNumber &&
              link.invoiceNumber === sale.invoiceNumber &&
              (link.shopId || 'branch_1') === saleShopResolved)
        )
        .forEach((link) => {
          if ((link.settledAmount || 0) > 0 || (link.settlementIds && link.settlementIds.length > 0)) {
            const cur = priorSettledByStock.get(link.consignmentStockId) || {
              remainingSettledAmt: 0,
              settlementIds: [],
            };
            cur.remainingSettledAmt = Number((cur.remainingSettledAmt + (link.settledAmount || 0)).toFixed(3));
            (link.settlementIds || []).forEach((sid) => {
              if (!cur.settlementIds.includes(sid)) cur.settlementIds.push(sid);
            });
            priorSettledByStock.set(link.consignmentStockId, cur);
          }
        });

      const oldLinksForSale = (this.state.consignment_sales || []).filter(
        (link) =>
          link.saleId === sale.id ||
          (sale.invoiceNumber &&
            link.invoiceNumber === sale.invoiceNumber &&
            (link.shopId || 'branch_1') === saleShopResolved)
      );

      this.reverseConsignmentSalesForInvoice(sale.id, sale.invoiceNumber, sale.shopId, { skipDeletionMarkers: true });

      let recomputedConsCost = 0;
      normalizedItems.forEach((it, itemIdx) => {
        if (it.stockType === 'consignment' || Boolean(it.consignmentStockId)) {
          const consRes = this.recordConsignmentSaleFromInvoice(updatedSaleRecord, it, itemIdx);
          if (consRes) {
            it.unitCost = consRes.averageUnitCost;
            it.totalCost = consRes.totalCostExclVat;
            it.consignmentSupplierPayable = consRes.totalPayableInclVat;
            it.batchAllocations = consRes.allocations;
            it.profit = roundBHD(
              (it.taxableAmount !== undefined ? it.taxableAmount : it.total) -
                consRes.totalCostExclVat
            );
            recomputedConsCost = roundBHD(recomputedConsCost + consRes.totalCostExclVat);
          } else {
            recomputedConsCost = roundBHD(recomputedConsCost + (it.totalCost || 0));
          }
        }
      });

      if (recomputedConsCost !== updatedConsignmentCost) {
        updatedConsignmentCost = recomputedConsCost;
        const revBase = Number(Math.max(0, newGrandTotal - updatedConsignmentCost).toFixed(3));
        const revShop = Number(Math.max(0, revBase - (cardFeeAmount || 0)).toFixed(3));
        newGrossProfit = Number((revShop - newTotalCost).toFixed(3));
        newProfitMargin = revShop > 0 ? Number(((newGrossProfit / revShop) * 100).toFixed(2)) : 0;
        updatedSaleRecord.grossProfit = newGrossProfit;
        updatedSaleRecord.netProfit = newGrossProfit;
        updatedSaleRecord.profitMargin = newProfitMargin;
      }

      const rebuiltLinkIds = new Set(
        (this.state.consignment_sales || [])
          .filter((link) => link.saleId === sale.id)
          .map((link) => link.id)
      );
      const actuallyRemovedLinks = oldLinksForSale.filter((oldLink) => !rebuiltLinkIds.has(oldLink.id));
      if (actuallyRemovedLinks.length > 0) {
        this.recordDeletions(
          actuallyRemovedLinks.map((link) => {
            const linkShop = link.shopId || saleShopResolved;
            const lineSuffix = link.saleLineIndex !== undefined ? `_${link.saleLineIndex}` : '';
            return {
              id: link.id,
              collection: 'consignment_sales',
              shopId: linkShop,
              secondaryKey:
                link.saleId && link.consignmentStockId
                  ? `${linkShop}_${link.saleId}_${link.consignmentStockId}${lineSuffix}`
                  : undefined,
            };
          })
        );
      }

      // Re-apply captured settlement amounts to newly recreated consignment_sales links for this invoice
      if (priorSettledByStock.size > 0) {
        this.state.consignment_sales = (this.state.consignment_sales || []).map((link) => {
          if (link.saleId !== sale.id) return link;
          const bucket = priorSettledByStock.get(link.consignmentStockId);
          if (!bucket || bucket.remainingSettledAmt <= 0.0001) return link;
          const linkLiability = link.soldPayableTotal ?? link.soldCostTotal;
          const applyAmt = Number(Math.min(linkLiability, bucket.remainingSettledAmt).toFixed(3));
          bucket.remainingSettledAmt = Number(Math.max(0, bucket.remainingSettledAmt - applyAmt).toFixed(3));
          const fullySettled = Math.abs(applyAmt - linkLiability) <= 0.001;
          return {
            ...link,
            settledAmount: applyAmt,
            settledQuantity: fullySettled
              ? link.quantity
              : link.supplierCost > 0
              ? Number((applyAmt / link.supplierCost).toFixed(2))
              : link.quantity,
            isSettled: fullySettled,
            settlementIds: [...bucket.settlementIds],
          };
        });
      }
    }

    // Recompute commission snapshot on qty/item change or partial return using the sale's frozen rule
    updatedSaleRecord.commissionSnapshot = this.buildSaleCommissionSnapshotForSale(updatedSaleRecord, {
      ruleOverride: sale.commissionSnapshot?.ruleSnapshot,
    });

    this.state.sales = this.state.sales.map((s) =>
      s.id === saleId ? updatedSaleRecord : s
    );

    this.state.invoices = (this.state.invoices || []).map((inv) =>
      inv.invoiceNumber === sale.invoiceNumber || inv.referenceId === saleId
        ? {
            ...inv,
            date: newDate,
            originalDate,
            items: normalizedItems,
            subtotal: newSubtotal,
            discount: newDiscount,
            taxRate: updatedSaleTaxRate,
            taxAmount: newTaxAmount,
            grandTotal: newGrandTotal,
            paidAmount: newPaidAmount,
            dueAmount: newDueAmount,
            ...(typeof sale.previousCustomerBalance === 'number'
              ? {
                  previousCustomerBalance: sale.previousCustomerBalance,
                  currentCustomerBalance: Number(Math.max(0, sale.previousCustomerBalance + newDueAmount).toFixed(3)),
                }
              : {}),
            cardFeePercentage,
            cardFeeAmount,
            grossSaleAmount,
            netSalesAmount,
            settlementDate: rawSettlementDate,
            expectedSettlementAmount,
            paymentStatus: newDueAmount === 0 ? 'paid' : newPaidAmount > 0 ? 'partial' : 'unpaid',
            status: newDueAmount === 0 ? 'paid' : 'partial',
            commissionSnapshot: updatedSaleRecord.commissionSnapshot,
          }
        : inv
    );

    // Update sale_items table with customized date, VAT, and reconciled FIFO costs/allocations
    const saleItemShopId = sale.shopId || 'branch_1';
    const isMatchingSaleItem = (si: any) =>
      si.saleId === saleId ||
      (si.invoiceNumber === sale.invoiceNumber && ((si as any).shopId || 'branch_1') === saleItemShopId);
    const oldSaleItems = (this.state.sale_items || []).filter(isMatchingSaleItem);
    if (oldSaleItems.length > 0) {
      this.recordDeletions(
        oldSaleItems.map((si) => ({
          id: si.id,
          collection: 'sale_items',
          shopId: (si as any).shopId || saleItemShopId,
        }))
      );
    }
    const filteredSaleItems = (this.state.sale_items || []).filter((si) => !isMatchingSaleItem(si));
    const rebuiltSaleItems = normalizedItems.map((it, idx) => ({
      id: generateStableUniqueId('sli', `${sale.id}_${idx}_${it.productId || 'item'}`),
      saleId: sale.id,
      invoiceNumber: sale.invoiceNumber,
      productId: it.productId,
      productName: it.productName,
      category: it.category || 'accessories',
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      unitCost: it.unitCost || 0,
      subtotal: Number(((it.unitPrice || 0) * (it.quantity || 1)).toFixed(3)),
      discount: it.discount || 0,
      discountType: it.discountType,
      discountValue: it.discountValue,
      discountPercent: it.discountPercent,
      vatApplicable: it.vatApplicable,
      taxRate: it.taxRate,
      taxableAmount: it.taxableAmount,
      taxAmount: it.taxAmount ?? 0,
      totalInclVat: it.totalInclVat,
      sellingVatMode: it.sellingVatMode,
      total: it.total,
      totalCost: it.totalCost ?? Number(((it.unitCost || 0) * (it.quantity || 1)).toFixed(3)),
      profit: it.profit ?? Number(((it.total || 0) - (it.totalCost ?? (it.unitCost || 0) * (it.quantity || 1))).toFixed(3)),
      imeiNumbers: it.imeiNumbers || [],
      warranty: it.warranty,
      stockType: it.stockType,
      consignmentStockId: it.consignmentStockId,
      consignmentSupplierId: it.consignmentSupplierId,
      consignmentSupplierName: it.consignmentSupplierName,
      consignmentSupplierPayable: it.consignmentSupplierPayable,
      batchAllocations: it.batchAllocations,
      shopId: saleItemShopId,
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
    this.publishSalePublicInvoice(updatedSaleRecord, true);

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
      id: generateStableUniqueId('cust', inputPhoneDigits ? `${targetShopId}_phone_${inputPhoneDigits}` : undefined),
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
  // CUSTOMER ADVANCE DEPOSIT & BALANCE LEDGER
  // ==========================================

  /**
   * Retrieves the available advance deposit balance for a customer.
   */
  public getCustomerAdvanceBalance(customerId: string): number {
    const cust = this.state.customers.find((c) => c.id === customerId);
    if (!cust) return 0;
    return Number(Math.max(0, cust.advanceBalance || 0).toFixed(3));
  }

  /**
   * Records a customer advance deposit.
   * Increases customer's advanceBalance and appends a transaction to customer_advances history.
   */
  public recordCustomerAdvanceDeposit(params: {
    customerId: string;
    amount: number;
    paymentMethod: PaymentMethod | string;
    reference?: string;
    notes?: string;
    cashierName?: string;
    date?: string;
  }): { success: boolean; error?: string; transaction?: CustomerAdvanceTransaction; customer?: Customer } {
    const cust = this.state.customers.find((c) => c.id === params.customerId);
    if (!cust) {
      return { success: false, error: 'Customer not found.' };
    }
    const amount = Number(Number(params.amount).toFixed(3));
    if (isNaN(amount) || amount <= 0) {
      return { success: false, error: 'Please enter a valid deposit amount greater than zero.' };
    }

    const previousBalance = Number(Math.max(0, cust.advanceBalance || 0).toFixed(3));
    const newBalance = Number((previousBalance + amount).toFixed(3));
    const nowStr = params.date || new Date().toISOString().replace('T', ' ').slice(0, 16);
    const resolvedShopId = cust.shopId || this.getActiveShopId();
    const cashier = this.getActiveUser();

    const txId = generateStableUniqueId('cadv', `${cust.id}_${Date.now()}`);
    const transaction: CustomerAdvanceTransaction = {
      id: txId,
      customerId: cust.id,
      customerName: cust.name,
      customerPhone: cust.phone,
      type: 'deposit',
      amount,
      previousBalance,
      balanceAfter: newBalance,
      paymentMethod: params.paymentMethod || 'cash',
      reference: params.reference?.trim() || undefined,
      notes: params.notes?.trim() || `Advance deposit of ${formatBHD(amount)} received`,
      cashierName: params.cashierName || cashier.name,
      cashierId: cashier.id,
      shopId: resolvedShopId,
      date: nowStr,
      createdAt: new Date().toISOString(),
    };

    // Update customer's advance balance (leaving Due balance strictly separate and untouched)
    this.updateCustomer(cust.id, {
      advanceBalance: newBalance,
    });

    if (!this.state.customer_advances) {
      this.state.customer_advances = [];
    }
    this.state.customer_advances = [transaction, ...this.state.customer_advances];

    // Record in PaymentTransactions for Cash Drawer / Bank tracking (scoped under advance_deposit so it never pollutes customer due collections or sales revenue)
    this.addPaymentTransaction({
      voucherNo: `ADV-${cust.id.slice(-4)}-${Date.now().toString().slice(-4)}`,
      type: 'customer_receipt',
      shopId: resolvedShopId,
      partyId: cust.id,
      partyName: cust.name,
      amount,
      paymentMethod: params.paymentMethod as any,
      referenceType: 'advance_deposit',
      date: nowStr,
      previousBalance,
      newBalance,
      processedBy: params.cashierName || cashier.name,
      notes: `Customer Advance Deposit - ${params.notes || 'Recorded in Advance Ledger'}`,
    });

    this.persist();
    const updatedCust = this.state.customers.find((c) => c.id === params.customerId);
    return { success: true, transaction, customer: updatedCust };
  }

  /**
   * Deducts advance money when applied towards an invoice payment.
   * Can only deduct up to the customer's available advance balance.
   */
  public deductCustomerAdvance(params: {
    customerId: string;
    amount: number;
    invoiceNumber: string;
    invoiceId?: string;
    notes?: string;
  }): { success: boolean; error?: string; transaction?: CustomerAdvanceTransaction } {
    const cust = this.state.customers.find((c) => c.id === params.customerId);
    if (!cust) {
      return { success: false, error: 'Customer not found.' };
    }
    const amount = Number(Number(params.amount).toFixed(3));
    const previousBalance = Number(Math.max(0, cust.advanceBalance || 0).toFixed(3));
    if (isNaN(amount) || amount <= 0) {
      return { success: false, error: 'Invalid deduction amount.' };
    }
    if (amount > previousBalance) {
      return {
        success: false,
        error: `Deduction amount (${formatBHD(amount)}) cannot exceed available advance balance (${formatBHD(previousBalance)}).`,
      };
    }

    const newBalance = Number(Math.max(0, previousBalance - amount).toFixed(3));
    const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
    const resolvedShopId = cust.shopId || this.getActiveShopId();
    const cashier = this.getActiveUser();

    // Prevent duplicate deduction if already recorded for this invoice
    if (params.invoiceNumber || params.invoiceId) {
      const alreadyDeducted = (this.state.customer_advances || []).some(
        (ca) =>
          ca.type === 'deduction' &&
          ((params.invoiceId && ca.invoiceId === params.invoiceId) ||
            (params.invoiceNumber && ca.invoiceNumber === params.invoiceNumber))
      );
      if (alreadyDeducted) {
        return { success: false, error: 'Advance balance was already applied to this invoice.' };
      }
    }

    const txId = generateStableUniqueId('cadv', `${cust.id}_deduct_${Date.now()}`);
    const transaction: CustomerAdvanceTransaction = {
      id: txId,
      customerId: cust.id,
      customerName: cust.name,
      customerPhone: cust.phone,
      type: 'deduction',
      amount,
      previousBalance,
      balanceAfter: newBalance,
      paymentMethod: 'customer_advance',
      invoiceNumber: params.invoiceNumber,
      invoiceId: params.invoiceId,
      notes: params.notes?.trim() || `Applied ${formatBHD(amount)} advance to Invoice ${params.invoiceNumber}`,
      cashierName: cashier.name,
      cashierId: cashier.id,
      shopId: resolvedShopId,
      date: nowStr,
      createdAt: new Date().toISOString(),
    };

    this.updateCustomer(cust.id, {
      advanceBalance: newBalance,
    });

    if (!this.state.customer_advances) {
      this.state.customer_advances = [];
    }
    this.state.customer_advances = [transaction, ...this.state.customer_advances];

    this.persist();
    return { success: true, transaction };
  }

  /**
   * Directly refunds advance money back to the customer (e.g. customer withdrew deposited funds).
   */
  public recordCustomerAdvanceRefund(params: {
    customerId: string;
    amount: number;
    paymentMethod: PaymentMethod | string;
    notes?: string;
    cashierName?: string;
    date?: string;
  }): { success: boolean; error?: string; transaction?: CustomerAdvanceTransaction; customer?: Customer } {
    const cust = this.state.customers.find((c) => c.id === params.customerId);
    if (!cust) {
      return { success: false, error: 'Customer not found.' };
    }
    const amount = Number(Number(params.amount).toFixed(3));
    const previousBalance = Number(Math.max(0, cust.advanceBalance || 0).toFixed(3));
    if (isNaN(amount) || amount <= 0) {
      return { success: false, error: 'Please enter a valid refund amount greater than zero.' };
    }
    if (amount > previousBalance) {
      return {
        success: false,
        error: `Refund amount (${formatBHD(amount)}) cannot exceed available advance balance (${formatBHD(previousBalance)}).`,
      };
    }

    const newBalance = Number(Math.max(0, previousBalance - amount).toFixed(3));
    const nowStr = params.date || new Date().toISOString().replace('T', ' ').slice(0, 16);
    const resolvedShopId = cust.shopId || this.getActiveShopId();
    const cashier = this.getActiveUser();

    const txId = generateStableUniqueId('cadv', `ref_${cust.id}_${Date.now()}`);
    const transaction: CustomerAdvanceTransaction = {
      id: txId,
      customerId: cust.id,
      customerName: cust.name,
      customerPhone: cust.phone,
      type: 'refund',
      amount,
      previousBalance,
      balanceAfter: newBalance,
      paymentMethod: params.paymentMethod || 'cash',
      notes: params.notes?.trim() || `Customer advance deposit refund of ${formatBHD(amount)} returned`,
      cashierName: params.cashierName || cashier.name,
      cashierId: cashier.id,
      shopId: resolvedShopId,
      date: nowStr,
      createdAt: new Date().toISOString(),
    };

    this.updateCustomer(cust.id, {
      advanceBalance: newBalance,
    });

    if (!this.state.customer_advances) {
      this.state.customer_advances = [];
    }
    this.state.customer_advances = [transaction, ...this.state.customer_advances];

    // Record cash/bank drawer refund payout record so the register stays balanced
    this.addPaymentTransaction({
      voucherNo: `ADV-REF-${cust.id.slice(-4)}-${Date.now().toString().slice(-4)}`,
      type: 'refund',
      shopId: resolvedShopId,
      partyId: cust.id,
      partyName: cust.name,
      amount,
      paymentMethod: params.paymentMethod as any,
      referenceType: 'advance_refund',
      date: nowStr,
      previousBalance,
      newBalance,
      processedBy: params.cashierName || cashier.name,
      notes: `Advance Deposit Refund Payout - ${params.notes || 'Returned to Customer'}`,
    });

    this.persist();
    const updatedCust = this.state.customers.find((c) => c.id === params.customerId);
    return { success: true, transaction, customer: updatedCust };
  }

  /**
   * Corrects or adjusts a customer's advance balance (audit record for bookkeeping corrections).
   */
  public recordCustomerAdvanceCorrection(params: {
    customerId: string;
    newBalance: number;
    reason: string;
    cashierName?: string;
  }): { success: boolean; error?: string; transaction?: CustomerAdvanceTransaction; customer?: Customer } {
    const cust = this.state.customers.find((c) => c.id === params.customerId);
    if (!cust) {
      return { success: false, error: 'Customer not found.' };
    }
    const newBal = Number(Number(params.newBalance).toFixed(3));
    if (isNaN(newBal) || newBal < 0) {
      return { success: false, error: 'Please enter a valid balance of 0 or greater.' };
    }
    const previousBalance = Number(Math.max(0, cust.advanceBalance || 0).toFixed(3));
    const delta = Number((newBal - previousBalance).toFixed(3));
    if (Math.abs(delta) < 0.0001) {
      return { success: false, error: 'The new balance is identical to the current balance.' };
    }

    const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
    const resolvedShopId = cust.shopId || this.getActiveShopId();
    const cashier = this.getActiveUser();

    const txId = generateStableUniqueId('cadv', `corr_${cust.id}_${Date.now()}`);
    const transaction: CustomerAdvanceTransaction = {
      id: txId,
      customerId: cust.id,
      customerName: cust.name,
      customerPhone: cust.phone,
      type: 'correction',
      amount: Math.abs(delta),
      previousBalance,
      balanceAfter: newBal,
      paymentMethod: 'correction',
      notes: params.reason.trim() || `Advance balance corrected from ${formatBHD(previousBalance)} to ${formatBHD(newBal)}`,
      cashierName: params.cashierName || cashier.name,
      cashierId: cashier.id,
      shopId: resolvedShopId,
      date: nowStr,
      createdAt: new Date().toISOString(),
    };

    this.updateCustomer(cust.id, {
      advanceBalance: newBal,
    });

    if (!this.state.customer_advances) {
      this.state.customer_advances = [];
    }
    this.state.customer_advances = [transaction, ...this.state.customer_advances];

    this.persist();
    const updatedCust = this.state.customers.find((c) => c.id === params.customerId);
    return { success: true, transaction, customer: updatedCust };
  }

  /**
   * Retrieves transaction history for customer advance deposits & deductions.
   */
  public getCustomerAdvanceHistory(customerId: string): CustomerAdvanceTransaction[] {
    const all = this.state.customer_advances || [];
    return all.filter((tx) => tx.customerId === customerId);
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
      id: generateStableUniqueId('sup', cleanCompany ? `${targetShopId}_co_${cleanCompany.toLowerCase().replace(/[^a-z0-9]/g, '_')}` : undefined),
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
    const activeUser = this.getActiveUser();
    if (activeUser) {
      const perms = this.getUserPermissions(activeUser);
      if (!perms.isSuperAdmin && !perms.isAdmin && !perms.canDeleteRecords) {
        return false;
      }
    }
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
            const restoredBatches = this.restoreBatchesMut(
              prod,
              qty,
              undefined,
              costPrice || prod.costPrice,
              {
                referenceNumber: ticket.ticketNumber,
                sourceId: ticket.id,
                notes: `Restored ${qty}x ${part.partName} upon permanent deletion of ticket ${ticket.ticketNumber}`,
              }
            );
            this.updateProduct(prod.id, {
              stock: newStock,
              quantity: newStock,
              stockBatches: restoredBatches,
            });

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
        const fifoUse = this.consumeBatchesFifoMut(prod, part.quantity);
        this.updateProduct(prod.id, {
          stock: newStock,
          quantity: newStock,
          stockBatches: fifoUse.updatedBatches,
        });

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
        const restoredBatches = this.restoreBatchesMut(
          prod,
          quantity,
          undefined,
          unitCost || prod.costPrice,
          {
            referenceNumber: ticketNumber,
            sourceId: repairId,
            notes: `Restored stock: removed "${partName}" from repair ticket ${ticketNumber}`,
          }
        );
        this.updateProduct(prod.id, {
          stock: newStock,
          quantity: newStock,
          stockBatches: restoredBatches,
        });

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
        const updatedBatches =
          delta > 0
            ? this.consumeBatchesFifoMut(prod, delta).updatedBatches
            : this.restoreBatchesMut(prod, Math.abs(delta), undefined, unitCost || prod.costPrice, {
                referenceNumber: ticketNumber,
                sourceId: repairId,
              });
        this.updateProduct(prod.id, {
          stock: newStock,
          quantity: newStock,
          stockBatches: updatedBatches,
        });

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

  public deleteExpense(id: string): boolean {
    const activeUser = this.getActiveUser();
    if (activeUser) {
      const perms = this.getUserPermissions(activeUser);
      if (!perms.isSuperAdmin && !perms.isAdmin && !perms.canDeleteRecords) {
        return false;
      }
    }
    const target = this.state.expenses.find((e) => e.id === id);
    if (!target || !this.isItemAccessible(target.shopId)) return false;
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
    return true;
  }

  // ==========================================
  // OWNER HANDOVER MODULE (COMPLETELY ISOLATED)
  // ==========================================

  public getOwnerHandoverPurchases(targetShopId?: string): OwnerHandoverPurchase[] {
    const isSuper = this.isSuperAdmin();
    const activeShopId = isSuper
      ? (targetShopId || this.getActiveShopId() || 'branch_1')
      : (this.getActiveShopId() || 'branch_1');
    const isAll = isSuper && activeShopId === 'all';
    return (this.state.owner_handover_purchases || []).filter(
      (p) => isAll || (p.shopId || 'branch_1') === activeShopId
    );
  }

  public addOwnerHandoverPurchase(
    data: Omit<OwnerHandoverPurchase, 'id' | 'createdAt' | 'updatedAt'> & { shopId?: string }
  ): OwnerHandoverPurchase {
    const assignedShopId = this.isSuperAdmin()
      ? (data.shopId && data.shopId !== 'all' ? data.shopId : this.resolveNewItemShopId())
      : (this.getActiveShopId() || 'branch_1');

    const nowIso = new Date().toISOString();
    const cleanDate = data.billDate ? data.billDate.split('T')[0] : nowIso.split('T')[0];
    const newRecord: OwnerHandoverPurchase = {
      id: generateStableUniqueId('ohp', `${assignedShopId}_${cleanDate}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
      shopId: assignedShopId,
      supplierOrShopName: data.supplierOrShopName.trim(),
      amount: Number(data.amount) || 0,
      billDate: cleanDate,
      notes: data.notes?.trim() || undefined,
      createdById: this.getActiveUser()?.id,
      createdByName: this.getActiveUser()?.name,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.state.owner_handover_purchases = [newRecord, ...(this.state.owner_handover_purchases || [])];
    this.persist();
    return newRecord;
  }

  public updateOwnerHandoverPurchase(id: string, updates: Partial<OwnerHandoverPurchase>): boolean {
    const list = this.state.owner_handover_purchases || [];
    const target = list.find((p) => p.id === id);
    if (!target || !this.isItemAccessible(target.shopId)) return false;

    if (!this.isSuperAdmin()) delete updates.shopId;

    this.state.owner_handover_purchases = list.map((p) =>
      p.id === id
        ? {
            ...p,
            ...updates,
            supplierOrShopName: updates.supplierOrShopName ? updates.supplierOrShopName.trim() : p.supplierOrShopName,
            amount: updates.amount !== undefined ? Number(updates.amount) || 0 : p.amount,
            billDate: updates.billDate ? updates.billDate.split('T')[0] : p.billDate,
            notes: updates.notes !== undefined ? (updates.notes ? updates.notes.trim() : undefined) : p.notes,
            updatedAt: new Date().toISOString(),
          }
        : p
    );
    this.persist();
    return true;
  }

  public deleteOwnerHandoverPurchase(id: string): boolean {
    const list = this.state.owner_handover_purchases || [];
    const target = list.find((p) => p.id === id);
    if (!target || !this.isItemAccessible(target.shopId)) return false;

    const pShopId = target.shopId || this.getActiveShopId() || 'branch_1';
    this.recordDeletion({
      id: target.id,
      collection: 'owner_handover_purchases',
      shopId: pShopId,
    });

    this.state.owner_handover_purchases = list.filter((p) => p.id !== id);
    this.persist();
    return true;
  }

  // --- OTHER SHOP EXPENSES (OWNER HANDOVER) ---

  public getOwnerHandoverExpenses(targetShopId?: string): OwnerHandoverExpense[] {
    const isSuper = this.isSuperAdmin();
    const activeShopId = isSuper
      ? (targetShopId || this.getActiveShopId() || 'branch_1')
      : (this.getActiveShopId() || 'branch_1');
    const isAll = isSuper && activeShopId === 'all';
    return (this.state.owner_handover_expenses || []).filter(
      (e) => isAll || (e.shopId || 'branch_1') === activeShopId
    );
  }

  public addOwnerHandoverExpense(
    data: Omit<OwnerHandoverExpense, 'id' | 'createdAt' | 'updatedAt'> & { shopId?: string }
  ): OwnerHandoverExpense {
    const assignedShopId = this.isSuperAdmin()
      ? (data.shopId && data.shopId !== 'all' ? data.shopId : this.resolveNewItemShopId())
      : (this.getActiveShopId() || 'branch_1');

    const nowIso = new Date().toISOString();
    const cleanDate = data.date ? data.date.split('T')[0] : nowIso.split('T')[0];
    const newRecord: OwnerHandoverExpense = {
      id: generateStableUniqueId('ohe', `${assignedShopId}_${cleanDate}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
      shopId: assignedShopId,
      expenseName: data.expenseName.trim(),
      amount: Number(data.amount) || 0,
      date: cleanDate,
      notes: data.notes?.trim() || undefined,
      createdById: this.getActiveUser()?.id,
      createdByName: this.getActiveUser()?.name,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.state.owner_handover_expenses = [newRecord, ...(this.state.owner_handover_expenses || [])];
    this.persist();
    return newRecord;
  }

  public updateOwnerHandoverExpense(id: string, updates: Partial<OwnerHandoverExpense>): boolean {
    const list = this.state.owner_handover_expenses || [];
    const target = list.find((e) => e.id === id);
    if (!target || !this.isItemAccessible(target.shopId)) return false;

    if (!this.isSuperAdmin()) delete updates.shopId;

    this.state.owner_handover_expenses = list.map((e) =>
      e.id === id
        ? {
            ...e,
            ...updates,
            expenseName: updates.expenseName ? updates.expenseName.trim() : e.expenseName,
            amount: updates.amount !== undefined ? Number(updates.amount) || 0 : e.amount,
            date: updates.date ? updates.date.split('T')[0] : e.date,
            notes: updates.notes !== undefined ? (updates.notes ? updates.notes.trim() : undefined) : e.notes,
            updatedAt: new Date().toISOString(),
          }
        : e
    );
    this.persist();
    return true;
  }

  public deleteOwnerHandoverExpense(id: string): boolean {
    const list = this.state.owner_handover_expenses || [];
    const target = list.find((e) => e.id === id);
    if (!target || !this.isItemAccessible(target.shopId)) return false;

    const eShopId = target.shopId || this.getActiveShopId() || 'branch_1';
    this.recordDeletion({
      id: target.id,
      collection: 'owner_handover_expenses',
      shopId: eShopId,
    });

    this.state.owner_handover_expenses = list.filter((e) => e.id !== id);
    this.persist();
    return true;
  }

  // --- COMPLETED OWNER HANDOVERS ---

  public getOwnerHandovers(targetShopId?: string): OwnerHandoverRecord[] {
    const isSuper = this.isSuperAdmin();
    const activeShopId = isSuper
      ? (targetShopId || this.getActiveShopId() || 'branch_1')
      : (this.getActiveShopId() || 'branch_1');
    const isAll = isSuper && activeShopId === 'all';
    return (this.state.owner_handover_records || [])
      .filter((r) => isAll || (r.shopId || 'branch_1') === activeShopId)
      .sort((a, b) => (b.toDate || b.createdAt).localeCompare(a.toDate || a.createdAt));
  }

  /**
   * Checks if a completed handover already covers the specified date range for a shop.
   * Prevents duplicate handovers for the same period.
   */
  public isPeriodAlreadyHandedOver(fromDate: string, toDate: string, targetShopId?: string): boolean {
    const isSuper = this.isSuperAdmin();
    const activeShopId = isSuper
      ? (targetShopId || this.getActiveShopId() || 'branch_1')
      : (this.getActiveShopId() || 'branch_1');
    const resolvedShopId = activeShopId === 'all' ? this.resolveNewItemShopId() : activeShopId;
    const list = this.getOwnerHandovers(resolvedShopId);
    return list.some(
      (h) => h.status === 'completed' && h.fromDate === fromDate && h.toDate === toDate
    );
  }

  /**
   * Suggests the next handover period.
   * If a previous handover was completed, the next period starts on the following day.
   */
  public getNextSuggestedPeriod(targetShopId?: string): { fromDate: string; toDate: string } {
    const isSuper = this.isSuperAdmin();
    const activeShopId = isSuper
      ? (targetShopId || this.getActiveShopId() || 'branch_1')
      : (this.getActiveShopId() || 'branch_1');
    const list = this.getOwnerHandovers(activeShopId).filter((h) => h.status === 'completed');

    const pad2 = (n: number) => String(n).padStart(2, '0');
    const now = new Date();
    const today = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;

    if (list.length === 0) {
      const firstDay = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-01`;
      return { fromDate: firstDay, toDate: today };
    }

    // Find the latest completed handover by toDate
    const sorted = [...list].sort((a, b) => b.toDate.localeCompare(a.toDate));
    const latest = sorted[0];

    try {
      const [yy, mm, dd] = (latest.toDate || '').slice(0, 10).split('-').map(Number);
      if (!yy || !mm || !dd) {
        return { fromDate: latest.toDate, toDate: today };
      }
      const nextUtc = new Date(Date.UTC(yy, mm - 1, dd + 1));
      const nextFrom = `${nextUtc.getUTCFullYear()}-${pad2(nextUtc.getUTCMonth() + 1)}-${pad2(nextUtc.getUTCDate())}`;
      const nextTo = nextFrom > today ? nextFrom : today;
      return { fromDate: nextFrom, toDate: nextTo };
    } catch {
      return { fromDate: latest.toDate, toDate: today };
    }
  }

  public addOwnerHandover(
    data: Omit<OwnerHandoverRecord, 'id' | 'createdAt' | 'updatedAt' | 'handoverNumber' | 'completedAt'> & {
      shopId?: string;
      handoverNumber?: string;
      completedAt?: string;
    }
  ): OwnerHandoverRecord {
    const assignedShopId = this.isSuperAdmin()
      ? (data.shopId && data.shopId !== 'all' ? data.shopId : this.resolveNewItemShopId())
      : (this.getActiveShopId() || 'branch_1');

    const year = new Date().getFullYear();
    const prefix = `OH-${year}-`;
    const existingList = (this.state.owner_handover_records || []).filter(
      (r) => (r.shopId || 'branch_1') === assignedShopId
    );
    let maxSeq = 0;
    const scanSeq = (numStr?: string) => {
      if (!numStr) return;
      const clean = numStr.includes(prefix) ? numStr.slice(numStr.indexOf(prefix) + prefix.length) : '';
      if (clean) {
        const parsedSeq = parseInt(clean, 10);
        if (!isNaN(parsedSeq) && parsedSeq > maxSeq) maxSeq = parsedSeq;
      }
    };
    existingList.forEach((r) => scanSeq(r.handoverNumber));
    this.getDeletedMarkers().forEach((m) => {
      if (m.collection === 'owner_handover_records' && (!m.shopId || m.shopId === 'all' || m.shopId === assignedShopId)) {
        scanSeq(m.secondaryKey);
      }
    });
    const handoverNumber =
      data.handoverNumber || `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;

    const nowIso = new Date().toISOString();
    const finalHandoverAmount = Number(
      (data.totalSales - data.totalManualPurchases - data.totalOtherExpenses).toFixed(3)
    );

    const newHandover: OwnerHandoverRecord = {
      ...data,
      id: generateStableUniqueId('ohrec', `${assignedShopId}_${data.fromDate}_${data.toDate}_${Date.now()}`),
      shopId: assignedShopId,
      handoverNumber,
      finalHandoverAmount,
      status: 'completed',
      completedAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
      completedById: this.getActiveUser()?.id,
      completedByName: this.getActiveUser()?.name,
    };

    this.state.owner_handover_records = [newHandover, ...(this.state.owner_handover_records || [])];
    this.persist();
    return newHandover;
  }

  public deleteOwnerHandover(id: string): boolean {
    const list = this.state.owner_handover_records || [];
    const target = list.find((h) => h.id === id);
    if (!target || !this.isItemAccessible(target.shopId)) return false;

    const hShopId = target.shopId || this.getActiveShopId() || 'branch_1';
    this.recordDeletion({
      id: target.id,
      collection: 'owner_handover_records',
      shopId: hShopId,
      secondaryKey: target.handoverNumber ? `${hShopId}_${target.handoverNumber}` : undefined,
    });

    this.state.owner_handover_records = list.filter((h) => h.id !== id);
    this.persist();
    return true;
  }

  // ==========================================
  // BUSINESS TRANSACTIONS: CREDIT NOTES
  // ==========================================

  public getCreditNotes(targetShopId?: string): CreditNote[] {
    const raw = this.state.credit_notes || [];
    const activeShopId = targetShopId || this.getActiveShopId() || 'branch_1';
    const isSuper = this.isSuperAdmin(this.getActiveUser());
    if (isSuper && (!activeShopId || activeShopId === 'all')) {
      return [...raw].sort(
        (a, b) =>
          new Date(b.date || b.createdAt).getTime() - new Date(a.date || a.createdAt).getTime()
      );
    }
    return raw
      .filter((cn) => cn.shopId === activeShopId || (!cn.shopId && activeShopId === 'branch_1'))
      .sort(
        (a, b) =>
          new Date(b.date || b.createdAt).getTime() - new Date(a.date || a.createdAt).getTime()
      );
  }

  public generateNextCreditNoteNumber(targetShopId?: string): string {
    const resolvedShopId = targetShopId || this.getActiveShopId() || 'branch_1';
    const allNotes = this.state.credit_notes || [];
    const shopNotes = allNotes.filter(
      (cn) => cn.shopId === resolvedShopId || (!cn.shopId && resolvedShopId === 'branch_1')
    );
    const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const prefix = `CN-${todayStr}-`;

    let maxSeq = 0;
    shopNotes.forEach((cn) => {
      if (cn.creditNoteNumber && cn.creditNoteNumber.startsWith(prefix)) {
        const seqPart = parseInt(cn.creditNoteNumber.replace(prefix, ''), 10);
        if (!isNaN(seqPart) && seqPart > maxSeq) {
          maxSeq = seqPart;
        }
      } else if (cn.creditNoteNumber && cn.creditNoteNumber.startsWith('CN-')) {
        const match = cn.creditNoteNumber.match(/CN-(\d+)/);
        if (match) {
          const num = parseInt(match[1], 10);
          if (!isNaN(num) && num > maxSeq) maxSeq = num;
        }
      }
    });

    const nextSeq = String(maxSeq + 1).padStart(4, '0');
    return `${prefix}${nextSeq}`;
  }

  public addCreditNote(params: {
    amount: number;
    date?: string;
    customerId?: string;
    customerName?: string;
    customerPhone?: string;
    invoiceId?: string;
    invoiceNumber?: string;
    reason: string;
    notes?: string;
    hasProductReturn?: boolean;
    items?: CreditNoteItem[];
    shopId?: string;
  }): { success: boolean; error?: string; creditNote?: CreditNote } {
    const creditAmount = Number(Number(params.amount).toFixed(3));
    if (isNaN(creditAmount) || creditAmount <= 0) {
      return { success: false, error: 'Please enter a valid credit amount greater than 0.000 BHD.' };
    }

    const resolvedShopId = params.shopId || this.getActiveShopId() || 'branch_1';
    const currentUser = this.getActiveUser();
    const creditDate = params.date || getBahrainNowDate();
    const uniqueNumber = this.generateNextCreditNoteNumber(resolvedShopId);

    if (!this.state.credit_notes) {
      this.state.credit_notes = [];
    }

    // Prevent duplicate entries
    const isDuplicate = this.state.credit_notes.some(
      (cn) => cn.creditNoteNumber === uniqueNumber && cn.shopId === resolvedShopId
    );
    if (isDuplicate) {
      return { success: false, error: 'Credit note number collision detected. Please try again.' };
    }

    // 1. Customer Balance Adjustment (if customer selected)
    let resolvedCustomerName = params.customerName?.trim();
    let resolvedCustomerPhone = params.customerPhone?.trim();
    if (params.customerId) {
      const cust = this.state.customers.find((c) => c.id === params.customerId);
      if (cust) {
        resolvedCustomerName = cust.name;
        resolvedCustomerPhone = cust.phone;

        const currentDue = Number(Math.max(0, cust.dueBalance ?? cust.balanceDue ?? 0).toFixed(3));
        const currentAdvance = Number(Math.max(0, cust.advanceBalance || 0).toFixed(3));

        let newDue = currentDue;
        let newAdvance = currentAdvance;

        if (currentDue > 0) {
          const amountToDeduct = Math.min(currentDue, creditAmount);
          const surplus = Number((creditAmount - amountToDeduct).toFixed(3));
          newDue = Number(Math.max(0, currentDue - amountToDeduct).toFixed(3));
          newAdvance = Number((currentAdvance + surplus).toFixed(3));
        } else {
          newAdvance = Number((currentAdvance + creditAmount).toFixed(3));
        }

        const newPurchases = Math.max(0, Number(((cust.totalPurchases || 0) - creditAmount).toFixed(3)));

        this.updateCustomer(cust.id, {
          dueBalance: newDue,
          balanceDue: newDue,
          advanceBalance: newAdvance,
          totalPurchases: newPurchases,
        });

        // If linked to an open invoice, reduce invoice dueAmount
        if (params.invoiceId || params.invoiceNumber) {
          const linkedInv = this.state.invoices.find(
            (inv) =>
              (params.invoiceId && inv.id === params.invoiceId) ||
              (params.invoiceNumber && inv.invoiceNumber === params.invoiceNumber)
          );
          if (linkedInv && linkedInv.dueAmount > 0) {
            const invDue = linkedInv.dueAmount;
            const invDeduct = Math.min(invDue, creditAmount);
            linkedInv.dueAmount = Math.max(0, Number((invDue - invDeduct).toFixed(3)));
          }

          const linkedSale = this.state.sales.find(
            (s) =>
              (params.invoiceId && s.id === params.invoiceId) ||
              (params.invoiceNumber && s.invoiceNumber === params.invoiceNumber)
          );
          if (linkedSale && linkedSale.dueAmount > 0) {
            const saleDue = linkedSale.dueAmount;
            const saleDeduct = Math.min(saleDue, creditAmount);
            linkedSale.dueAmount = Math.max(0, Number((saleDue - saleDeduct).toFixed(3)));
          }
        }
      }
    }

    // 2. Inventory Stock Adjustment ONLY when explicitly recorded as a product return
    const hasProductReturn = Boolean(params.hasProductReturn && params.items && params.items.length > 0);
    if (hasProductReturn && params.items) {
      params.items.forEach((item) => {
        if (item.returnToStock !== false && item.quantity > 0) {
          const isConsignmentReturn =
            item.stockType === 'consignment' || Boolean(item.consignmentStockId);
          if (isConsignmentReturn) {
            const targetCons = (this.state.consignment_stocks || []).find(
              (cs) =>
                (item.consignmentStockId && cs.id === item.consignmentStockId) ||
                (item.productId &&
                  cs.productId === item.productId &&
                  (!item.consignmentSupplierId || cs.supplierId === item.consignmentSupplierId))
            );
            if (targetCons) {
              this.ensureLegacyConsignmentBatchesMut(targetCons.id);
              const restored = this.restoreConsignmentBatchesFifoMut(targetCons.id, item.quantity);
              const targetIdx = (this.state.consignment_stocks || []).findIndex((c) => c.id === targetCons.id);
              if (targetIdx !== -1) {
                const cur = this.state.consignment_stocks[targetIdx];
                const nextSoldQty = Math.max(0, cur.soldQuantity - item.quantity);
                const nextRemQty = cur.remainingQuantity + item.quantity;
                this.state.consignment_stocks[targetIdx] = {
                  ...cur,
                  soldQuantity: nextSoldQty,
                  remainingQuantity: nextRemQty,
                  updatedAt: new Date().toISOString().replace('T', ' ').slice(0, 16),
                };
              }
              const logEntry: ConsignmentStockLog = {
                id: generateStableUniqueId('csl'),
                consignmentStockId: targetCons.id,
                supplierId: targetCons.supplierId,
                supplierName: targetCons.supplierName,
                productId: targetCons.productId,
                productName: targetCons.productName,
                sku: targetCons.sku,
                type: 'sale_reversed',
                quantity: item.quantity,
                supplierCost: targetCons.unitCostExclVat ?? targetCons.supplierCost,
                sellingPrice: item.unitPrice || targetCons.sellingPrice,
                batchAllocations: restored,
                referenceNo: uniqueNumber,
                date: creditDate,
                periodMonth: creditDate.slice(0, 7),
                shopId: resolvedShopId,
                notes: params.notes || `Credit Note Consignment Return (${uniqueNumber})`,
                createdAt: getBahrainNowDateTime(),
              };
              if (!Array.isArray(this.state.consignment_logs)) this.state.consignment_logs = [];
              this.state.consignment_logs = [logEntry, ...this.state.consignment_logs];
            }
            return;
          }
          if (item.productId) {
            const product = this.state.products.find((p) => p.id === item.productId);
            if (product) {
              const oldStock = product.stock || product.quantity || 0;
              const newStock = oldStock + item.quantity;
              const restoredBatches = this.restoreBatchesMut(
                product,
                item.quantity,
                undefined,
                product.costPrice || product.purchasePrice || 0,
                {
                  referenceNumber: uniqueNumber,
                  sourceId: uniqueNumber,
                  notes: `Credit Note Return (${uniqueNumber})`,
                }
              );
              product.stock = newStock;
              product.quantity = newStock;
              product.stockBatches = restoredBatches;
              product.updatedAt = new Date().toISOString();

              const smId = generateStableUniqueId('sm', `${uniqueNumber}_${item.productId}_${Date.now()}`);
              this.state.stock_movements.push({
                id: smId,
                productId: product.id,
                productName: product.name,
                sku: product.sku || product.barcode || '',
                movementType: 'return_in',
                quantity: item.quantity,
                previousStock: oldStock,
                newStock,
                unitCost: product.costPrice || product.purchasePrice || 0,
                unitPrice: item.unitPrice || product.sellingPrice || 0,
                referenceType: 'refund',
                referenceNumber: uniqueNumber,
                referenceId: uniqueNumber,
                notes: params.notes || `Credit Note Return: ${params.reason || 'Goods returned to store'} (${uniqueNumber})`,
                performedByName: currentUser.name,
                performedById: currentUser.id,
                shopId: resolvedShopId,
                createdAt: getBahrainNowDateTime(),
              });
            }
          }
        }
      });
    }

    // 3. Save Credit Note Record
    const noteId = generateStableUniqueId('cn', `${uniqueNumber}_${Date.now()}`);
    const newCreditNote: CreditNote = {
      id: noteId,
      creditNoteNumber: uniqueNumber,
      date: creditDate,
      customerId: params.customerId,
      customerName: resolvedCustomerName,
      customerPhone: resolvedCustomerPhone,
      invoiceId: params.invoiceId,
      invoiceNumber: params.invoiceNumber,
      amount: creditAmount,
      reason: params.reason || 'Manual Credit Note',
      notes: params.notes?.trim() || undefined,
      hasProductReturn,
      items: params.items || [],
      createdByName: currentUser.name,
      createdById: currentUser.id,
      shopId: resolvedShopId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    this.state.credit_notes.unshift(newCreditNote);
    this.persist();

    return { success: true, creditNote: newCreditNote };
  }

  public deleteCreditNote(id: string): boolean {
    const list = this.state.credit_notes || [];
    const target = list.find((cn) => cn.id === id);
    if (!target || !this.isItemAccessible(target.shopId)) return false;

    const cnShopId = target.shopId || this.getActiveShopId() || 'branch_1';
    this.recordDeletion({
      id: target.id,
      collection: 'credit_notes',
      shopId: cnShopId,
      secondaryKey: target.creditNoteNumber ? `${cnShopId}_${target.creditNoteNumber}` : undefined,
    });

    this.state.credit_notes = list.filter((cn) => cn.id !== id);
    this.persist();
    return true;
  }

  // ==========================================
  // BUSINESS TRANSACTIONS: PAYMENT IN & PAYMENT OUT
  // ==========================================

  public getBusinessPayments(direction?: 'in' | 'out', targetShopId?: string): BusinessPaymentTransaction[] {
    const raw = this.state.business_payments || [];
    const activeShopId = targetShopId || this.getActiveShopId() || 'branch_1';
    const isSuper = this.isSuperAdmin(this.getActiveUser());
    let filtered = raw;
    if (!isSuper || (activeShopId && activeShopId !== 'all')) {
      filtered = raw.filter((bp) => bp.shopId === activeShopId || (!bp.shopId && activeShopId === 'branch_1'));
    }
    if (direction) {
      filtered = filtered.filter((bp) => bp.direction === direction);
    }
    return [...filtered].sort(
      (a, b) =>
        new Date(b.date || b.createdAt).getTime() - new Date(a.date || a.createdAt).getTime()
    );
  }

  public generateNextBusinessPaymentNumber(direction: 'in' | 'out', targetShopId?: string): string {
    const resolvedShopId = targetShopId || this.getActiveShopId() || 'branch_1';
    const allPayments = this.state.business_payments || [];
    const shopPayments = allPayments.filter(
      (bp) => bp.direction === direction && (bp.shopId === resolvedShopId || (!bp.shopId && resolvedShopId === 'branch_1'))
    );
    const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const prefix = direction === 'in' ? `PAYIN-${todayStr}-` : `PAYOUT-${todayStr}-`;

    let maxSeq = 0;
    shopPayments.forEach((bp) => {
      if (bp.paymentNumber && bp.paymentNumber.startsWith(prefix)) {
        const seqPart = parseInt(bp.paymentNumber.replace(prefix, ''), 10);
        if (!isNaN(seqPart) && seqPart > maxSeq) {
          maxSeq = seqPart;
        }
      } else if (bp.paymentNumber) {
        const match = bp.paymentNumber.match(/(?:PAYIN|PAYOUT)-(?:\d+-)?(\d+)/);
        if (match) {
          const num = parseInt(match[1], 10);
          if (!isNaN(num) && num > maxSeq) maxSeq = num;
        }
      }
    });

    const nextSeq = String(maxSeq + 1).padStart(4, '0');
    return `${prefix}${nextSeq}`;
  }

  public addBusinessPayment(params: {
    direction: 'in' | 'out';
    amount: number;
    date?: string;
    destinationSource: 'cash' | 'bank';
    paymentMethod: string;
    partyType?: 'customer' | 'supplier' | 'other';
    partyId?: string;
    partyName?: string;
    partyPhone?: string;
    reference?: string;
    notes?: string;
    shopId?: string;
  }): { success: boolean; error?: string; payment?: BusinessPaymentTransaction } {
    const numAmount = Number(Number(params.amount).toFixed(3));
    if (isNaN(numAmount) || numAmount <= 0) {
      return { success: false, error: 'Please enter a valid amount greater than 0.000 BHD.' };
    }
    if (!params.destinationSource || (params.destinationSource !== 'cash' && params.destinationSource !== 'bank')) {
      return { success: false, error: 'Please select a valid account (Shop Cash or Bank).' };
    }

    const resolvedShopId = params.shopId || this.getActiveShopId() || 'branch_1';
    const currentUser = this.getActiveUser();
    const paymentDate = params.date || new Date().toISOString().slice(0, 10);
    const uniqueNumber = this.generateNextBusinessPaymentNumber(params.direction, resolvedShopId);

    if (!this.state.business_payments) {
      this.state.business_payments = [];
    }

    // Prevent duplicate entries
    const isDuplicate = this.state.business_payments.some(
      (bp) => bp.paymentNumber === uniqueNumber && bp.shopId === resolvedShopId
    );
    if (isDuplicate) {
      return { success: false, error: 'Transaction number collision detected. Please try again.' };
    }

    const newPayment: BusinessPaymentTransaction = {
      id: `bp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      paymentNumber: uniqueNumber,
      direction: params.direction,
      amount: numAmount,
      date: paymentDate,
      destinationSource: params.destinationSource,
      paymentMethod: params.paymentMethod || (params.destinationSource === 'cash' ? 'cash' : 'bank_transfer'),
      partyType: params.partyType,
      partyId: params.partyId,
      partyName: params.partyName?.trim(),
      partyPhone: params.partyPhone?.trim(),
      reference: params.reference?.trim(),
      notes: params.notes?.trim(),
      createdById: currentUser?.id,
      createdByName: currentUser?.name || currentUser?.username || 'Staff',
      shopId: resolvedShopId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    this.state.business_payments.unshift(newPayment);
    this.persist();

    return { success: true, payment: newPayment };
  }

  public deleteBusinessPayment(id: string): { success: boolean; error?: string } {
    const list = this.state.business_payments || [];
    const target = list.find((bp) => bp.id === id);
    if (!target) {
      return { success: false, error: 'Payment transaction record not found.' };
    }
    if (!this.isItemAccessible(target.shopId)) {
      return { success: false, error: 'Permission denied: Cannot delete records from another shop.' };
    }

    const bpShopId = target.shopId || this.getActiveShopId() || 'branch_1';
    this.recordDeletion({
      id: target.id,
      collection: 'business_payments',
      shopId: bpShopId,
      secondaryKey: target.paymentNumber ? `${bpShopId}_${target.paymentNumber}` : undefined,
    });

    this.state.business_payments = list.filter((bp) => bp.id !== id);
    this.persist();
    return { success: true };
  }

  // ==========================================
  // BUSINESS TRANSACTIONS: SALE ORDERS & PROFORMA INVOICES
  // ==========================================

  public getBusinessOrders(docType?: BusinessDocType, targetShopId?: string): BusinessOrderDocument[] {
    const raw = this.state.business_orders || [];
    const activeShopId = targetShopId || this.getActiveShopId() || 'branch_1';
    const isSuper = this.isSuperAdmin(this.getActiveUser());
    let filtered = raw;
    if (!isSuper || (activeShopId && activeShopId !== 'all')) {
      filtered = raw.filter((o) => o.shopId === activeShopId || (!o.shopId && activeShopId === 'branch_1'));
    }
    if (docType) {
      filtered = filtered.filter((o) => o.docType === docType);
    }
    return [...filtered].sort(
      (a, b) => new Date(b.date || b.createdAt).getTime() - new Date(a.date || a.createdAt).getTime()
    );
  }

  public generateNextBusinessDocNumber(docType: BusinessDocType, targetShopId?: string): string {
    const resolvedShopId = targetShopId || this.getActiveShopId() || 'branch_1';
    const allOrders = this.state.business_orders || [];
    const shopOrders = allOrders.filter(
      (o) => o.docType === docType && (o.shopId === resolvedShopId || (!o.shopId && resolvedShopId === 'branch_1'))
    );
    const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const prefix = docType === 'sale_order' ? `SO-${todayStr}-` : `PI-${todayStr}-`;

    let maxSeq = 0;
    shopOrders.forEach((o) => {
      if (o.docNumber && o.docNumber.startsWith(prefix)) {
        const seqPart = parseInt(o.docNumber.replace(prefix, ''), 10);
        if (!isNaN(seqPart) && seqPart > maxSeq) {
          maxSeq = seqPart;
        }
      } else if (o.docNumber) {
        const match = o.docNumber.match(/(?:SO|PI)-(?:\d+-)?(\d+)/);
        if (match) {
          const num = parseInt(match[1], 10);
          if (!isNaN(num) && num > maxSeq) maxSeq = num;
        }
      }
    });

    const nextSeq = String(maxSeq + 1).padStart(4, '0');
    return `${prefix}${nextSeq}`;
  }

  public addBusinessOrder(params: {
    docType: BusinessDocType;
    date?: string;
    customerId?: string;
    customerName: string;
    customerPhone?: string;
    customerEmail?: string;
    customerAddress?: string;
    items: BusinessOrderItem[];
    discount?: number;
    notes?: string;
    validUntil?: string;
    shopId?: string;
  }): { success: boolean; error?: string; order?: BusinessOrderDocument } {
    if (!params.items || params.items.length === 0) {
      return { success: false, error: 'Please add at least one line item.' };
    }
    if (!params.customerName || !params.customerName.trim()) {
      return { success: false, error: 'Please provide a customer name.' };
    }

    const resolvedShopId = params.shopId || this.getActiveShopId() || 'branch_1';
    const currentUser = this.getActiveUser();
    const docDate = params.date || new Date().toISOString().slice(0, 10);
    const uniqueNumber = this.generateNextBusinessDocNumber(params.docType, resolvedShopId);

    if (!this.state.business_orders) {
      this.state.business_orders = [];
    }

    // Calculate subtotal and grandTotal
    let subtotal = 0;
    params.items.forEach((it) => {
      const lineTotal = Number(((it.quantity * it.rate) - (it.discount || 0)).toFixed(3));
      it.total = lineTotal;
      subtotal += lineTotal;
    });
    subtotal = Number(subtotal.toFixed(3));
    const orderDiscount = Number(Math.max(0, params.discount || 0).toFixed(3));
    const grandTotal = Number(Math.max(0, subtotal - orderDiscount).toFixed(3));

    const newOrder: BusinessOrderDocument = {
      id: `bo_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      docNumber: uniqueNumber,
      docType: params.docType,
      date: docDate,
      status: 'pending',
      customerId: params.customerId,
      customerName: params.customerName.trim(),
      customerPhone: params.customerPhone?.trim(),
      customerEmail: params.customerEmail?.trim(),
      customerAddress: params.customerAddress?.trim(),
      items: params.items,
      subtotal,
      discount: orderDiscount,
      grandTotal,
      notes: params.notes?.trim(),
      validUntil: params.validUntil?.trim(),
      createdById: currentUser?.id,
      createdByName: currentUser?.name || currentUser?.username || 'Staff',
      shopId: resolvedShopId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    this.state.business_orders.unshift(newOrder);
    this.persist();

    return { success: true, order: newOrder };
  }

  public updateBusinessOrderStatus(
    id: string,
    status: BusinessDocStatus,
    cancelReason?: string
  ): { success: boolean; error?: string } {
    const list = this.state.business_orders || [];
    const order = list.find((o) => o.id === id);
    if (!order) return { success: false, error: 'Document not found.' };
    if (!this.isItemAccessible(order.shopId)) return { success: false, error: 'Permission denied.' };
    if (order.status === 'converted' && status !== 'converted') {
      return { success: false, error: 'Cannot modify a document that has already been converted to Sale.' };
    }

    order.status = status;
    if (status === 'cancelled') {
      order.cancelledAt = new Date().toISOString();
      order.cancelledReason = cancelReason?.trim() || undefined;
    }
    order.updatedAt = new Date().toISOString();
    this.persist();
    return { success: true };
  }

  public deleteBusinessOrder(id: string): { success: boolean; error?: string } {
    const list = this.state.business_orders || [];
    const target = list.find((o) => o.id === id);
    if (!target) return { success: false, error: 'Document not found.' };
    if (!this.isItemAccessible(target.shopId)) return { success: false, error: 'Permission denied.' };
    if (target.status === 'converted') {
      return { success: false, error: 'Cannot delete a converted document. It is linked to an official Sales Invoice.' };
    }

    const orderShopId = target.shopId || this.getActiveShopId() || 'branch_1';
    this.recordDeletion({
      id: target.id,
      collection: 'business_orders',
      shopId: orderShopId,
      secondaryKey: target.docNumber ? `${orderShopId}_${target.docNumber}` : undefined,
    });

    this.state.business_orders = list.filter((o) => o.id !== id);
    this.persist();
    return { success: true };
  }

  public async convertBusinessOrderToSale(params: {
    orderId: string;
    saleDate: string; // Selected actual sale date (YYYY-MM-DD)
    paymentMethod: PaymentMethod | string;
    paidAmount?: number;
    splitDetails?: any;
    cashierName?: string;
    customSaleNotes?: string;
  }): Promise<{ success: boolean; error?: string; sale?: Sale }> {
    const list = this.state.business_orders || [];
    const order = list.find((o) => o.id === params.orderId);
    if (!order) {
      return { success: false, error: 'Order document not found.' };
    }
    if (order.status === 'converted') {
      return {
        success: false,
        error: `This document has already been converted to Sale Invoice #${order.convertedInvoiceNumber || ''}. Duplicate conversion is prevented.`,
      };
    }
    if (order.status === 'cancelled') {
      return { success: false, error: 'Cannot convert a cancelled document. Please create a new order or estimate.' };
    }
    if (!this.isItemAccessible(order.shopId)) {
      return { success: false, error: 'Permission denied: Cannot convert orders from another branch.' };
    }

    if (!order.items || order.items.length === 0) {
      return { success: false, error: 'Cannot convert document without any line items.' };
    }

    const resolvedShopId = order.shopId || this.getActiveShopId() || 'branch_1';
    const currentUser = this.getActiveUser();
    const cashier = params.cashierName || currentUser?.name || currentUser?.username || 'Staff';

    // 1. Convert BusinessOrderItems to SaleItems with proper unit costs and warranties
    const saleItems: SaleItem[] = order.items.map((item, index) => {
      const prod = item.productId
        ? this.state.products.find((p) => p.id === item.productId)
        : this.state.products.find((p) => p.name.toLowerCase() === item.productName.toLowerCase());

      const unitCost = item.unitCost !== undefined
        ? item.unitCost
        : prod
        ? prod.costPrice
        : 0;

      return {
        productId: item.productId || (prod ? prod.id : `custom_${index}`),
        productName: item.productName,
        barcode: item.barcode || prod?.barcode,
        sku: item.sku || prod?.sku,
        category: prod?.category || 'General',
        quantity: item.quantity,
        unitPrice: item.rate,
        unitCost: unitCost,
        discount: item.discount || 0,
        total: item.total,
        warranty: item.warranty || prod?.warranty,
        imeiNumbers: item.imeiNumbers,
        stockType: 'shop_owned',
      };
    });

    const grandTotal = Number(order.grandTotal.toFixed(3));
    let paidAmount = params.paidAmount !== undefined
      ? Number(Math.max(0, params.paidAmount).toFixed(3))
      : (params.paymentMethod === 'customer_credit' ? 0 : grandTotal);

    if (params.paymentMethod === 'customer_credit') {
      paidAmount = 0;
    } else if (paidAmount > grandTotal) {
      paidAmount = grandTotal;
    }

    const dueAmount = Number(Math.max(0, grandTotal - paidAmount).toFixed(3));
    const saleStatus: 'completed' | 'partial_due' = dueAmount > 0.0001 ? 'partial_due' : 'completed';

    // Format chosen saleDate: YYYY-MM-DD HH:mm
    const dateOnly = params.saleDate.includes('T') ? params.saleDate.split('T')[0] : params.saleDate.split(' ')[0];
    const nowTime = new Date().toTimeString().slice(0, 5); // HH:mm
    const fullSaleDate = `${dateOnly} ${nowTime}`;

    // Note linkage to original order/proforma
    const docTypeLabel = order.docType === 'sale_order' ? 'Sale Order' : 'Proforma Invoice';
    const linkageNote = `Converted from ${docTypeLabel} #${order.docNumber}${order.notes ? ` (${order.notes})` : ''}${params.customSaleNotes ? ` - ${params.customSaleNotes}` : ''}`;

    try {
      // 2. Reserve official consecutive invoice number atomically
      const invoiceNumber = await this.acquireNextInvoiceNumber(resolvedShopId);

      // 3. Complete sale with all normal stock deduction, accounting, customer due, payments, and profit rules
      const sale = this.completeSale({
        shopId: resolvedShopId,
        invoiceNumber,
        date: fullSaleDate,
        customerId: order.customerId,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        items: saleItems,
        subtotal: order.subtotal,
        taxAmount: order.tax || 0,
        taxRate: 10,
        discount: order.discount || 0,
        discountType: 'fixed',
        grandTotal,
        paidAmount,
        dueAmount,
        paymentMethod: params.paymentMethod as any,
        splitDetails: params.paymentMethod === 'split' ? params.splitDetails : undefined,
        cashierName: cashier,
        cashierId: currentUser?.id,
        notes: linkageNote,
        status: saleStatus,
      });

      // 4. Mark original order document as converted
      order.status = 'converted';
      order.convertedSaleId = sale.id;
      order.convertedInvoiceNumber = sale.invoiceNumber;
      order.convertedDate = dateOnly;
      order.convertedAt = new Date().toISOString();
      order.updatedAt = new Date().toISOString();

      this.persist();

      return { success: true, sale };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to complete sale from order document.' };
    }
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
        salesmanId: sale.salesmanId !== undefined ? sale.salesmanId : inv.salesmanId,
        salesmanName: sale.salesmanName !== undefined ? sale.salesmanName : inv.salesmanName,
        cashierId: sale.cashierId !== undefined ? sale.cashierId : (inv as any).createdById,
        cashierName: sale.cashierName !== undefined ? sale.cashierName : inv.cashierName,
        isFieldSale: sale.isFieldSale !== undefined ? sale.isFieldSale : inv.isFieldSale,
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
          salesmanId: sale.salesmanId !== undefined ? sale.salesmanId : inv.salesmanId,
          salesmanName: sale.salesmanName !== undefined ? sale.salesmanName : inv.salesmanName,
          cashierName: sale.cashierName !== undefined ? sale.cashierName : inv.cashierName,
          isFieldSale: sale.isFieldSale !== undefined ? sale.isFieldSale : inv.isFieldSale,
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
        salesmanId: sale.salesmanId !== undefined ? sale.salesmanId : inv.salesmanId,
        salesmanName: sale.salesmanName !== undefined ? sale.salesmanName : inv.salesmanName,
        cashierName: sale.cashierName !== undefined ? sale.cashierName : inv.cashierName,
        isFieldSale: sale.isFieldSale !== undefined ? sale.isFieldSale : inv.isFieldSale,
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
    const invoiceAllocations: Array<{ invoiceNumber: string; amount: number }> = [];

    if (targetInvoiceNo) {
      // Allocate to specific invoice first
      const allocTarget = (due: number) => Math.min(remainingToAllocate, due);
      let specificAllocated = 0;

      this.state.invoices = this.state.invoices.map((inv) => {
        if (inv.invoiceNumber === targetInvoiceNo && inv.dueAmount > 0) {
          const alloc = allocTarget(inv.dueAmount);
          specificAllocated = Math.max(specificAllocated, alloc);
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
          specificAllocated = Math.max(specificAllocated, alloc);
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

      const allocDone = specificAllocated > 0 ? specificAllocated : Math.min(paymentVal, maxCollectable);
      if (allocDone > 0) {
        invoiceAllocations.push({ invoiceNumber: targetInvoiceNo, amount: Number(allocDone.toFixed(3)) });
      }
      remainingToAllocate = Math.max(0, Number((remainingToAllocate - allocDone).toFixed(3)));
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
          remainingForSales = Math.max(0, Number((remainingForSales - alloc).toFixed(3)));
          if (sale.invoiceNumber && alloc > 0) {
            const existingAlloc = invoiceAllocations.find((a) => a.invoiceNumber === sale.invoiceNumber);
            if (existingAlloc) {
              existingAlloc.amount = Number((existingAlloc.amount + alloc).toFixed(3));
            } else {
              invoiceAllocations.push({ invoiceNumber: sale.invoiceNumber, amount: Number(alloc.toFixed(3)) });
            }
          }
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
          remainingForInvoices = Math.max(0, Number((remainingForInvoices - alloc).toFixed(3)));
          if (inv.invoiceNumber && alloc > 0 && !invoiceAllocations.some((a) => a.invoiceNumber === inv.invoiceNumber)) {
            invoiceAllocations.push({ invoiceNumber: inv.invoiceNumber, amount: Number(alloc.toFixed(3)) });
          }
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
      shopId: cust.shopId || this.getActiveShopId(),
      partyId: cust.id,
      partyName: cust.name,
      amount: paymentVal,
      paymentMethod: paymentMethod as any,
      referenceInvoice: refInvoice,
      invoiceAllocations: invoiceAllocations.length > 0 ? invoiceAllocations : undefined,
      referenceType: 'account_settlement',
      date: new Date().toISOString().replace('T', ' ').slice(0, 16),
      previousBalance: prevBal,
      newBalance: newBal,
      processedBy: this.getActiveUser().name,
      notes: notes || `Customer Due Settlement by ${cust.name}${targetInvoiceNo ? ` for ${targetInvoiceNo}` : ''}`,
    });

    this.persist();
    invoiceAllocations.forEach((alloc) => {
      const updatedSale = this.state.sales.find((s) => s.invoiceNumber === alloc.invoiceNumber);
      if (updatedSale) {
        this.publishSalePublicInvoice(updatedSale, true);
      }
    });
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

  // ==========================================
  // PART 3: STAFF ACCOUNT LIMITS & CUSTOM ROLES
  // ==========================================

  private inFlightStaffReservations: Map<string, Set<string>> = new Map();

  private getInFlightReservedCount(shopId: string): number {
    return this.inFlightStaffReservations.get(shopId)?.size || 0;
  }

  public getShopStaffLimitInfo(shopOrId?: ShopBranch | string | null): ResolvedShopStaffLimitInfo {
    const allShops = this.getAllShopsRaw();
    let targetShop: ShopBranch | undefined;
    if (typeof shopOrId === 'string') {
      targetShop =
        shopOrId === 'all'
          ? allShops.find((s) => s.isMain) || allShops[0]
          : allShops.find((s) => s.id === shopOrId);
    } else if (shopOrId && typeof shopOrId === 'object') {
      targetShop = allShops.find((s) => s.id === shopOrId.id) || shopOrId;
    } else {
      const activeShopId = this.getActiveShopId();
      targetShop =
        allShops.find((s) => s.id === activeShopId) ||
        allShops.find((s) => s.isMain) ||
        allShops[0];
    }
    const targetShopId = targetShop?.id || (typeof shopOrId === 'string' && shopOrId !== 'all' ? shopOrId : 'branch_1');
    return resolveShopStaffLimitInfo(
      targetShop,
      this.state.users || [],
      this.getInFlightReservedCount(targetShopId)
    );
  }

  /**
   * Synchronous in-memory reservation lock used BEFORE async Firebase Auth provisioning
   * so simultaneous staff creation requests cannot exceed a shop's staff allowance.
   */
  public reserveStaffCreationSlot(
    shopId: string,
    roleOrDraft?: Partial<UserStaff>
  ): { allowed: boolean; token?: string; error?: string; info: ResolvedShopStaffLimitInfo } {
    const targetShopId = shopId && shopId !== 'all' ? shopId : this.getActiveShopId();
    const info = this.getShopStaffLimitInfo(targetShopId);

    const consumesSlot = isStaffAllowanceConsumer({
      role: roleOrDraft?.role || 'cashier',
      email: roleOrDraft?.email,
      shopId: targetShopId,
      active: roleOrDraft?.active !== false,
    });

    if (!consumesSlot || info.isUnlimited) {
      const token = `res_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
      return { allowed: true, token, info };
    }

    if (info.isLimitReached || (info.availableSlots !== null && info.availableSlots <= 0)) {
      return {
        allowed: false,
        error: STAFF_LIMIT_EXCEEDED_MESSAGE,
        info,
      };
    }

    const token = `res_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const existingSet = this.inFlightStaffReservations.get(targetShopId) || new Set<string>();
    existingSet.add(token);
    this.inFlightStaffReservations.set(targetShopId, existingSet);
    return {
      allowed: true,
      token,
      info: this.getShopStaffLimitInfo(targetShopId),
    };
  }

  public releaseStaffCreationSlot(shopId: string, token?: string): void {
    if (!shopId || !token) return;
    const existingSet = this.inFlightStaffReservations.get(shopId);
    if (!existingSet) return;
    existingSet.delete(token);
    if (existingSet.size === 0) {
      this.inFlightStaffReservations.delete(shopId);
    }
  }

  public updateShopStaffLimit(
    shopId: string,
    config: { limitType: StaffLimitType; customMax?: number | string | null }
  ): ShopBranch | null {
    // Only Super Admin can modify a shop's staff limit; Shop Admin can NEVER increase or override their limit
    if (!this.isSuperAdmin()) return null;
    const calc = calculateStaffLimitConfig(config);
    const nowIso = new Date().toISOString();
    const activeUser = this.getActiveUser();
    this.updateShop(shopId, {
      staffLimitType: calc.staffLimitType,
      maxStaffLimit: calc.maxStaffLimit,
      staffLimitUpdatedAt: nowIso,
      staffLimitUpdatedBy: activeUser?.email || 'Super Admin',
    });
    return this.getAllShopsRaw().find((b) => b.id === shopId) || null;
  }

  public getCustomRoles(targetShopId?: string): CustomRole[] {
    const isSuper = this.isSuperAdmin();
    const resolvedShopId = isSuper
      ? (targetShopId || this.getActiveShopId())
      : this.getActiveShopId();
    const allRoles = (this.state.custom_roles || [])
      .map((cr) => sanitizeCustomRole(cr))
      .filter((cr): cr is CustomRole => Boolean(cr));
    if (isSuper && resolvedShopId === 'all' && !targetShopId) {
      return allRoles;
    }
    return allRoles.filter((r) => r.shopId === resolvedShopId);
  }

  public getCustomRoleByIdForShop(roleId?: string | null, targetShopId?: string): CustomRole | undefined {
    if (!roleId) return undefined;
    const resolvedShopId = targetShopId && targetShopId !== 'all'
      ? targetShopId
      : this.getActiveShopId();
    const match = (this.state.custom_roles || []).find(
      (r) => r.id === roleId && r.shopId === resolvedShopId
    );
    return match ? sanitizeCustomRole(match) || undefined : undefined;
  }

  public createCustomRole(input: {
    shopId?: string;
    name: string;
    description?: string;
    basePresetId?: StaffRolePresetId;
    allowedModules: ModuleId[];
    allowedTabs?: Partial<Record<ModuleId, string[]>>;
    actions: RoleCrudPermissions;
    special: RoleSpecialPermissions;
  }): { success: boolean; role?: CustomRole; error?: string } {
    const activeUser = this.getActiveUser();
    const perms = this.getUserPermissions(activeUser);
    if (!perms.isSuperAdmin && !perms.canManageRoles) {
      return { success: false, error: 'Forbidden: Only Super Admin or Shop Admin can manage custom roles.' };
    }

    const targetShopId = perms.isSuperAdmin
      ? (input.shopId && input.shopId !== 'all' ? input.shopId : this.resolveNewItemShopId())
      : this.getActiveShopId();

    const cleanName = (input.name || '').trim();
    if (!cleanName) {
      return { success: false, error: 'Custom Role Name is required.' };
    }
    const existingDuplicate = (this.state.custom_roles || []).find(
      (r) => r.shopId === targetShopId && r.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (existingDuplicate) {
      return {
        success: false,
        error: `A custom role named "${cleanName}" already exists in this shop.`,
      };
    }

    const requestedModules = Array.isArray(input.allowedModules) ? input.allowedModules : [];
    const effectiveModules = perms.isSuperAdmin
      ? requestedModules
      : requestedModules.filter((mod) => this.hasModuleFeatureAccess(mod, targetShopId));

    if (!perms.isSuperAdmin && requestedModules.length > 0 && effectiveModules.length === 0) {
      return {
        success: false,
        error:
          'Forbidden: Shop Admin cannot grant access to modules outside the shop\'s authorized subscription plan.',
      };
    }

    const canGrantBackupRestore =
      perms.isSuperAdmin ||
      (this.hasModuleFeatureAccess('backup', targetShopId) &&
        this.hasFeatureAccess('action.backup_json_export_import', targetShopId));
    const effectiveSpecial: RoleSpecialPermissions = {
      ...input.special,
      exportRestoreBackups: canGrantBackupRestore
        ? Boolean(input.special?.exportRestoreBackups)
        : false,
    };

    const nowIso = new Date().toISOString();
    const id = generateStableUniqueId('crole');
    const created = sanitizeCustomRole({
      id,
      shopId: targetShopId,
      name: cleanName,
      description: input.description || '',
      basePresetId: input.basePresetId || 'custom',
      allowedModules: effectiveModules,
      allowedTabs: input.allowedTabs || {},
      actions: input.actions,
      special: effectiveSpecial,
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: activeUser?.email || activeUser?.name || 'Admin',
      updatedBy: activeUser?.email || activeUser?.name || 'Admin',
    });

    if (!created) {
      return { success: false, error: 'Invalid custom role data.' };
    }

    this.removeDeletion(created.id, 'custom_roles');
    this.state.custom_roles = [created, ...(this.state.custom_roles || [])];
    this.persist();
    return { success: true, role: created };
  }

  public updateCustomRole(
    roleId: string,
    updates: Partial<Omit<CustomRole, 'id' | 'shopId' | 'createdAt'>>
  ): { success: boolean; role?: CustomRole; error?: string } {
    const activeUser = this.getActiveUser();
    const perms = this.getUserPermissions(activeUser);
    if (!perms.isSuperAdmin && !perms.canManageRoles) {
      return { success: false, error: 'Forbidden: Only Super Admin or Shop Admin can edit custom roles.' };
    }

    const existing = (this.state.custom_roles || []).find((r) => r.id === roleId);
    if (!existing) {
      return { success: false, error: 'Custom role not found.' };
    }
    if (!perms.isSuperAdmin && existing.shopId !== this.getActiveShopId()) {
      return { success: false, error: 'Forbidden: Cannot edit a custom role belonging to another shop.' };
    }

    const nextName = updates.name !== undefined ? updates.name.trim() : existing.name;
    if (!nextName) {
      return { success: false, error: 'Custom Role Name cannot be empty.' };
    }
    const duplicate = (this.state.custom_roles || []).find(
      (r) =>
        r.id !== roleId &&
        r.shopId === existing.shopId &&
        r.name.trim().toLowerCase() === nextName.toLowerCase()
    );
    if (duplicate) {
      return {
        success: false,
        error: `Another custom role named "${nextName}" already exists in this shop.`,
      };
    }

    const rawNextModules =
      updates.allowedModules !== undefined ? updates.allowedModules : existing.allowedModules;
    const effectiveModules = perms.isSuperAdmin
      ? rawNextModules
      : (rawNextModules || []).filter((mod) => this.hasModuleFeatureAccess(mod, existing.shopId));

    if (!perms.isSuperAdmin && (rawNextModules || []).length > 0 && effectiveModules.length === 0) {
      return {
        success: false,
        error:
          'Forbidden: Shop Admin cannot grant access to modules outside the shop\'s authorized subscription plan.',
      };
    }

    const rawSpecial = updates.special !== undefined ? updates.special : existing.special;
    const canGrantBackupRestore =
      perms.isSuperAdmin ||
      (this.hasModuleFeatureAccess('backup', existing.shopId) &&
        this.hasFeatureAccess('action.backup_json_export_import', existing.shopId));
    const effectiveSpecial: RoleSpecialPermissions = {
      ...rawSpecial,
      exportRestoreBackups: canGrantBackupRestore ? Boolean(rawSpecial?.exportRestoreBackups) : false,
    };

    const nowIso = new Date().toISOString();
    const merged = sanitizeCustomRole({
      ...existing,
      ...updates,
      id: existing.id,
      shopId: existing.shopId, // shopId is permanently immutable
      name: nextName,
      allowedModules: effectiveModules,
      special: effectiveSpecial,
      updatedAt: nowIso,
      updatedBy: activeUser?.email || activeUser?.name || 'Admin',
    });

    if (!merged) {
      return { success: false, error: 'Invalid custom role configuration.' };
    }

    this.state.custom_roles = (this.state.custom_roles || []).map((r) =>
      r.id === roleId ? merged : r
    );
    // Keep denormalized customRoleName synced on assigned shop users
    this.state.users = (this.state.users || []).map((u) =>
      u.customRoleId === roleId && u.shopId === existing.shopId
        ? {
            ...u,
            role: inferLegacyRoleFromCustomPermissions(merged),
            customRoleName: merged.name,
            updatedAt: nowIso,
          }
        : u
    );
    this.state.staff = this.state.users;
    this.persist();
    return { success: true, role: merged };
  }

  public deleteCustomRole(roleId: string): { success: boolean; error?: string; affectedStaffCount?: number } {
    const activeUser = this.getActiveUser();
    const perms = this.getUserPermissions(activeUser);
    if (!perms.isSuperAdmin && !perms.canManageRoles) {
      return { success: false, error: 'Forbidden: Only Super Admin or Shop Admin can delete custom roles.' };
    }

    const existing = (this.state.custom_roles || []).find((r) => r.id === roleId);
    if (!existing) {
      return { success: false, error: 'Custom role not found.' };
    }
    if (!perms.isSuperAdmin && existing.shopId !== this.getActiveShopId()) {
      return { success: false, error: 'Forbidden: Cannot delete a custom role belonging to another shop.' };
    }

    let affectedStaffCount = 0;
    const nowIso = new Date().toISOString();
    this.state.users = (this.state.users || []).map((u) => {
      if (u.customRoleId === roleId && u.shopId === existing.shopId) {
        affectedStaffCount += 1;
        return {
          ...u,
          customRoleId: undefined,
          customRoleName: undefined,
          rolePresetId: getDefaultPresetIdForLegacyRole(u.role),
          updatedAt: nowIso,
        };
      }
      return u;
    });
    this.state.staff = this.state.users;

    this.recordDeletion({
      id: existing.id,
      collection: 'custom_roles',
      shopId: existing.shopId,
      secondaryKey: existing.name.trim().toLowerCase(),
    });
    this.state.custom_roles = (this.state.custom_roles || []).filter((r) => r.id !== roleId);
    this.persist();
    return { success: true, affectedStaffCount };
  }

  // --- REMINDER MESSAGE HUB: PER-SHOP CUSTOM TEMPLATES ---

  public getReminderTemplates(targetShopId?: string): ReminderCustomTemplate[] {
    const isSuper = this.isSuperAdmin();
    const resolvedShopId = isSuper
      ? targetShopId || this.getActiveShopId()
      : this.getActiveShopId();
    const allTemplates = (this.state.reminder_templates || [])
      .map((rt) => sanitizeReminderTemplate(rt))
      .filter((rt): rt is ReminderCustomTemplate => Boolean(rt));
    if (isSuper && resolvedShopId === 'all' && !targetShopId) {
      return allTemplates;
    }
    if (resolvedShopId === 'branch_1') {
      return allTemplates.filter((t) => !t.shopId || t.shopId === 'branch_1');
    }
    return allTemplates.filter((t) => t.shopId === resolvedShopId);
  }

  public createReminderTemplate(input: {
    shopId?: string;
    name: string;
    category?: ReminderTemplateCategory;
    body: string;
    description?: string;
  }): { success: boolean; template?: ReminderCustomTemplate; error?: string } {
    const activeUser = this.getActiveUser();
    const perms = this.getUserPermissions(activeUser);
    if (!perms.isSuperAdmin && !perms.isAdmin) {
      return {
        success: false,
        error: 'Only Shop Admin or Super Admin can create and save custom reminder templates.',
      };
    }

    const targetShopId = perms.isSuperAdmin
      ? input.shopId && input.shopId !== 'all'
        ? input.shopId
        : this.resolveNewItemShopId()
      : this.getActiveShopId();

    const cleanName = (input.name || '').trim();
    const cleanBody = (input.body || '').trim();
    if (!cleanName) {
      return { success: false, error: 'Template Name is required.' };
    }
    if (!cleanBody) {
      return { success: false, error: 'Template message content is required.' };
    }

    const duplicate = (this.state.reminder_templates || []).find(
      (t) => t.shopId === targetShopId && t.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicate) {
      return {
        success: false,
        error: `A reminder template named "${cleanName}" already exists in this shop.`,
      };
    }

    const nowIso = new Date().toISOString();
    const created = sanitizeReminderTemplate({
      id: generateStableUniqueId('rtpl'),
      shopId: targetShopId,
      name: cleanName,
      category: input.category || 'custom',
      body: input.body,
      description: input.description || '',
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: activeUser?.email || activeUser?.name || 'Admin',
      updatedBy: activeUser?.email || activeUser?.name || 'Admin',
    });

    if (!created) {
      return { success: false, error: 'Invalid reminder template data.' };
    }

    this.removeDeletion(created.id, 'reminder_templates');
    this.state.reminder_templates = [created, ...(this.state.reminder_templates || [])];
    this.persist();
    return { success: true, template: created };
  }

  public updateReminderTemplate(
    templateId: string,
    updates: Partial<Omit<ReminderCustomTemplate, 'id' | 'shopId' | 'createdAt'>>
  ): { success: boolean; template?: ReminderCustomTemplate; error?: string } {
    const activeUser = this.getActiveUser();
    const perms = this.getUserPermissions(activeUser);
    if (!perms.isSuperAdmin && !perms.isAdmin) {
      return {
        success: false,
        error: 'Only Shop Admin or Super Admin can edit saved custom reminder templates.',
      };
    }

    const existing = (this.state.reminder_templates || []).find((t) => t.id === templateId);
    if (!existing) {
      return { success: false, error: 'Reminder template not found.' };
    }
    if (!perms.isSuperAdmin && existing.shopId !== this.getActiveShopId()) {
      return {
        success: false,
        error: 'Forbidden: Cannot edit a reminder template belonging to another shop.',
      };
    }

    const nextName = updates.name !== undefined ? updates.name.trim() : existing.name;
    const nextBody = updates.body !== undefined ? updates.body : existing.body;
    if (!nextName) {
      return { success: false, error: 'Template Name cannot be empty.' };
    }
    if (!nextBody.trim()) {
      return { success: false, error: 'Template message content cannot be empty.' };
    }

    const duplicate = (this.state.reminder_templates || []).find(
      (t) =>
        t.id !== templateId &&
        t.shopId === existing.shopId &&
        t.name.trim().toLowerCase() === nextName.toLowerCase()
    );
    if (duplicate) {
      return {
        success: false,
        error: `Another reminder template named "${nextName}" already exists in this shop.`,
      };
    }

    const nowIso = new Date().toISOString();
    const merged = sanitizeReminderTemplate({
      ...existing,
      ...updates,
      id: existing.id,
      shopId: existing.shopId,
      name: nextName,
      body: nextBody,
      updatedAt: nowIso,
      updatedBy: activeUser?.email || activeUser?.name || 'Admin',
    });

    if (!merged) {
      return { success: false, error: 'Invalid reminder template update.' };
    }

    this.state.reminder_templates = (this.state.reminder_templates || []).map((t) =>
      t.id === templateId ? merged : t
    );
    this.persist();
    return { success: true, template: merged };
  }

  public deleteReminderTemplate(templateId: string): { success: boolean; error?: string } {
    const activeUser = this.getActiveUser();
    const perms = this.getUserPermissions(activeUser);
    if (!perms.isSuperAdmin && !perms.isAdmin) {
      return {
        success: false,
        error: 'Only Shop Admin or Super Admin can delete custom reminder templates.',
      };
    }

    const existing = (this.state.reminder_templates || []).find((t) => t.id === templateId);
    if (!existing) {
      return { success: false, error: 'Reminder template not found.' };
    }
    if (!perms.isSuperAdmin && existing.shopId !== this.getActiveShopId()) {
      return {
        success: false,
        error: 'Forbidden: Cannot delete a reminder template belonging to another shop.',
      };
    }

    this.recordDeletion({
      id: existing.id,
      collection: 'reminder_templates',
      shopId: existing.shopId,
      secondaryKey: existing.name.trim().toLowerCase(),
    });
    this.state.reminder_templates = (this.state.reminder_templates || []).filter(
      (t) => t.id !== templateId
    );
    this.persist();
    return { success: true };
  }

  public addStaff(
    user: Omit<UserStaff, 'id'> & { id?: string },
    options?: { reservationToken?: string; bypassStaffLimit?: boolean }
  ): UserStaff {
    const isSuper = this.isSuperAdmin();
    const activeUser = this.getActiveUser();
    const cleanEmail = (user.email || '').trim().toLowerCase();
    let normalizedRole = normalizeUserRole(user.role);
    // Super Admin role is permanently locked: only global Super Admin emails can ever be Super Admin
    if (normalizedRole === 'super_admin' && !isSuperAdminIdentityEmail(cleanEmail)) {
      normalizedRole = 'admin';
    }

    let assignedShopId: string;
    if (isSuper) {
      if (normalizedRole === 'super_admin' && isSuperAdminIdentityEmail(cleanEmail)) {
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

    // Validate Custom Role ownership (never allow cross-shop custom role reference)
    let resolvedCustomRoleId = user.customRoleId || undefined;
    let resolvedCustomRoleName = user.customRoleName || undefined;
    let resolvedPresetId = user.rolePresetId;
    if (normalizedRole === 'admin' || normalizedRole === 'super_admin') {
      resolvedCustomRoleId = undefined;
      resolvedCustomRoleName = undefined;
      resolvedPresetId = undefined;
    } else if (resolvedCustomRoleId) {
      const roleObj = this.getCustomRoleByIdForShop(resolvedCustomRoleId, assignedShopId);
      if (roleObj) {
        normalizedRole = inferLegacyRoleFromCustomPermissions(roleObj);
        resolvedCustomRoleName = roleObj.name;
        resolvedPresetId = 'custom';
      } else {
        resolvedCustomRoleId = undefined;
        resolvedCustomRoleName = undefined;
      }
    }

    // Enforce Staff Account Limit atomically before mutating state
    const isActiveNew = user.active !== false;
    const consumesAllowance = isStaffAllowanceConsumer({
      role: normalizedRole,
      email: cleanEmail,
      shopId: assignedShopId,
      active: isActiveNew,
    });

    if (consumesAllowance && !options?.bypassStaffLimit) {
      const alreadyExistsByEmailOrId =
        (cleanEmail &&
          this.state.users.some((u) => (u.email || '').trim().toLowerCase() === cleanEmail)) ||
        (user.id && this.state.users.some((u) => u.id === user.id));

      if (!alreadyExistsByEmailOrId) {
        const shopObj = this.getAllShopsRaw().find((b) => b.id === assignedShopId);
        // Count currently persisted active non-admin staff plus other in-flight reservations
        const totalReserved = this.getInFlightReservedCount(assignedShopId);
        const hasOwnToken = Boolean(
          options?.reservationToken &&
            this.inFlightStaffReservations.get(assignedShopId)?.has(options.reservationToken)
        );
        const effectiveOtherInFlight = Math.max(0, totalReserved - (hasOwnToken ? 1 : 0));
        const limitInfo = resolveShopStaffLimitInfo(
          shopObj || { id: assignedShopId },
          this.state.users || [],
          effectiveOtherInFlight
        );

        if (!limitInfo.isUnlimited && limitInfo.effectiveUsedCount >= (limitInfo.maxStaff ?? 0)) {
          throw new Error(STAFF_LIMIT_EXCEEDED_MESSAGE);
        }
      }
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
      ...(resolvedPresetId ? { rolePresetId: resolvedPresetId } : {}),
      ...(resolvedCustomRoleId ? { customRoleId: resolvedCustomRoleId } : {}),
      ...(resolvedCustomRoleName ? { customRoleName: resolvedCustomRoleName } : {}),
      shopId: assignedShopId,
      id: user.id || `usr_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      createdAt: user.createdAt || new Date().toISOString().split('T')[0],
    };

    if (options?.reservationToken) {
      this.releaseStaffCreationSlot(assignedShopId, options.reservationToken);
    }

    this.state.users = [...this.state.users, newUser];
    this.state.staff = this.state.users;
    this.persist();
    return newUser;
  }

  public createStaff(
    user: Omit<UserStaff, 'id'>,
    options?: { reservationToken?: string; bypassStaffLimit?: boolean }
  ): UserStaff {
    return this.addStaff(user, options);
  }

  public createUser(user: any): UserStaff {
    return this.addStaff(user);
  }

  public updateStaff(id: string, updates: Partial<UserStaff>) {
    const isSuper = this.isSuperAdmin();
    const activeShopId = this.getActiveShopId();
    const existingTarget = this.state.users.find((u) => u.id === id);
    if (!existingTarget) return;

    const targetEmail = (existingTarget.email || '').trim().toLowerCase();
    const isExistingSuperAdmin = isSuperAdminIdentityEmail(targetEmail);
    if (!isSuper) {
      if (isExistingSuperAdmin) return;
      if (existingTarget.shopId && existingTarget.shopId !== activeShopId && existingTarget.shopId !== 'all') {
        return;
      }
    }

    let nextRole =
      updates.role !== undefined ? normalizeUserRole(updates.role) : normalizeUserRole(existingTarget.role);
    if (nextRole === 'super_admin' && !isExistingSuperAdmin) {
      nextRole = 'admin';
    }
    const nextShopId = isSuper
      ? isExistingSuperAdmin
        ? 'all'
        : updates.shopId !== undefined && updates.shopId !== 'all'
        ? updates.shopId
        : existingTarget.shopId
      : existingTarget.shopId || activeShopId;
    const nextActive = updates.active !== undefined ? updates.active : existingTarget.active !== false;

    const wasConsumer = isStaffAllowanceConsumer(existingTarget);
    const willBeConsumer = isStaffAllowanceConsumer({
      role: nextRole,
      email: isExistingSuperAdmin ? targetEmail : updates.email ?? existingTarget.email,
      shopId: nextShopId,
      active: nextActive,
    });
    const movedShop = nextShopId !== (existingTarget.shopId || 'branch_1');

    // Check limit when enabling a disabled staff, demoting an admin to staff, or transferring active staff into another shop
    if (willBeConsumer && (!wasConsumer || movedShop)) {
      const targetShop = this.getAllShopsRaw().find((b) => b.id === nextShopId);
      const limitInfo = resolveShopStaffLimitInfo(
        targetShop || { id: nextShopId },
        this.state.users || [],
        this.getInFlightReservedCount(nextShopId)
      );
      if (!limitInfo.isUnlimited && limitInfo.effectiveUsedCount >= (limitInfo.maxStaff ?? 0)) {
        throw new Error(STAFF_LIMIT_EXCEEDED_MESSAGE);
      }
    }

    const ruleFieldsChanged =
      updates.commissionType !== undefined ||
      updates.commissionRate !== undefined ||
      updates.profitBlockSize !== undefined ||
      updates.commissionPerBlock !== undefined ||
      updates.fixedAmountPerItem !== undefined ||
      updates.eligibleCategories !== undefined ||
      updates.excludedProductIds !== undefined ||
      updates.itemRates !== undefined;

    if (ruleFieldsChanged) {
      const prevRule = extractEmployeeCommissionRule(existingTarget);
      this.freezeLegacyCommissionSnapshotsForEmployee(
        'staff',
        id,
        prevRule,
        existingTarget.name,
        existingTarget.linkedSalesmanId
      );
    }

    this.state.users = this.state.users.map((u) => {
      if (u.id !== id) return u;
      const uEmail = (u.email || '').trim().toLowerCase();
      const isTargetSuperAdmin = isSuperAdminIdentityEmail(uEmail);

      let customRoleIdVal = updates.customRoleId !== undefined ? updates.customRoleId : u.customRoleId;
      let customRoleNameVal = updates.customRoleName !== undefined ? updates.customRoleName : u.customRoleName;
      let rolePresetIdVal = updates.rolePresetId !== undefined ? updates.rolePresetId : u.rolePresetId;
      let finalRole = nextRole;

      if (finalRole === 'admin' || isTargetSuperAdmin) {
        customRoleIdVal = undefined;
        customRoleNameVal = undefined;
        rolePresetIdVal = undefined;
      } else if (customRoleIdVal) {
        const customObj = this.getCustomRoleByIdForShop(customRoleIdVal, nextShopId);
        if (customObj) {
          customRoleNameVal = customObj.name;
          rolePresetIdVal = 'custom';
          finalRole = inferLegacyRoleFromCustomPermissions(customObj);
        } else if (updates.customRoleId !== undefined) {
          customRoleIdVal = undefined;
          customRoleNameVal = undefined;
        }
      }

      const nextUser: UserStaff = {
        ...u,
        ...updates,
        name: updates.name !== undefined ? updates.name : u.name,
        email: isTargetSuperAdmin ? u.email : updates.email !== undefined ? updates.email : u.email,
        role: isTargetSuperAdmin ? 'super_admin' : finalRole === 'super_admin' ? 'admin' : finalRole,
        shopId: nextShopId,
        active: nextActive,
        updatedAt: new Date().toISOString(),
      };

      if (customRoleIdVal) {
        nextUser.customRoleId = customRoleIdVal;
        nextUser.customRoleName = customRoleNameVal;
      } else {
        delete nextUser.customRoleId;
        delete nextUser.customRoleName;
      }
      if (rolePresetIdVal) {
        nextUser.rolePresetId = rolePresetIdVal;
      } else {
        delete nextUser.rolePresetId;
      }

      return nextUser;
    });
    this.state.staff = this.state.users;

    // Keep linked Field Sales Agent synced or clean up when Dual-Role is disabled / promoted to Admin
    const updatedUser = this.state.users.find((u) => u.id === id);
    if (
      updatedUser &&
      (updates.alsoEnableAsFieldAgent === false ||
        (updatedUser.role === 'admin' && updatedUser.alsoEnableAsFieldAgent))
    ) {
      this.cleanupDisabledFieldAgentLink(id);
    } else if (
      updatedUser?.linkedSalesmanId &&
      (ruleFieldsChanged ||
        updates.monthlySalary !== undefined ||
        updates.name !== undefined ||
        updates.phone !== undefined ||
        updates.email !== undefined)
    ) {
      const smIdx = (this.state.salesmen || []).findIndex(
        (m) => m.id === updatedUser.linkedSalesmanId
      );
      if (smIdx !== -1) {
        const sm = this.state.salesmen[smIdx];
        this.state.salesmen[smIdx] = {
          ...sm,
          name: updates.name !== undefined ? updatedUser.name : sm.name,
          phone: updates.phone !== undefined ? (updatedUser.phone || sm.phone) : sm.phone,
          email: updates.email !== undefined ? updatedUser.email : sm.email,
          monthlySalary: updatedUser.monthlySalary,
          commissionType: updatedUser.commissionType,
          commissionRate: updatedUser.commissionRate,
          profitBlockSize: updatedUser.profitBlockSize,
          commissionPerBlock: updatedUser.commissionPerBlock,
          fixedAmountPerItem: updatedUser.fixedAmountPerItem,
          eligibleCategories: updatedUser.eligibleCategories,
          excludedProductIds: updatedUser.excludedProductIds,
          itemRates: updatedUser.itemRates,
          updatedAt: new Date().toISOString(),
        };
      }
    }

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
    const isTargetSuperAdmin = isSuperAdminIdentityEmail(targetEmail);

    if (isTargetSuperAdmin) return;
    if (!isSuper && target.shopId && target.shopId !== activeShopId) return;

    // Cleanly remove or archive any linked Field Agent record so deleted staff never linger in Field Agent lists
    this.cleanupDisabledFieldAgentLink(id);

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

  public toggleUserStatusWithResult(id: string): { success: boolean; active?: boolean; error?: string } {
    const target = this.state.users.find((u) => u.id === id);
    if (!target) return { success: false, error: 'User account not found.' };
    const isSuper = this.isSuperAdmin();
    const activeShopId = this.getActiveShopId();
    const targetEmail = (target.email || '').trim().toLowerCase();
    const isTargetSuperAdmin = isSuperAdminIdentityEmail(targetEmail);
    if (isTargetSuperAdmin) {
      return { success: false, error: 'Super Admin account cannot be deactivated.' };
    }
    if (!isSuper && target.shopId && target.shopId !== activeShopId) {
      return { success: false, error: 'Forbidden: Cannot modify staff outside your shop.' };
    }

    const nextStatus = target.active === false;
    try {
      this.updateStaff(id, { active: nextStatus });
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || STAFF_LIMIT_EXCEEDED_MESSAGE,
      };
    }

    if (!nextStatus && this.state.activeUserId === id) {
      const fallback =
        this.state.users.find((u) => u.active && u.id !== id) || this.state.users[0];
      if (fallback) {
        this.setActiveUser(fallback.id);
      }
    }
    return { success: true, active: nextStatus };
  }

  public toggleUserStatus(id: string): boolean {
    return this.toggleUserStatusWithResult(id).success;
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
          name: this.state.settings.shopName ?? this.state.settings.storeName ?? '',
          location: this.state.settings.address ?? this.state.settings.location ?? '',
          phone: this.state.settings.phone ?? '',
          crNumber: this.state.settings.crNumber ?? '',
          vatNumber: this.state.settings.vatNumber ?? '',
          email: this.state.settings.email ?? '',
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

        const resolvedName =
          bSettings.shopName !== undefined
            ? bSettings.shopName
            : bSettings.storeName !== undefined
            ? bSettings.storeName
            : b.name;
        const resolvedLocation =
          bSettings.address !== undefined
            ? bSettings.address
            : bSettings.location !== undefined
            ? bSettings.location
            : b.location;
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
    const newShopId = (shop as Partial<ShopBranch>).id && typeof (shop as Partial<ShopBranch>).id === 'string'
      ? (shop as Partial<ShopBranch>).id!
      : `branch_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const nowIso = new Date().toISOString();

    // Calculate additive license fields if licenseType/dates were configured, or preserve provided config
    let licensePatch: Partial<ShopBranch> = {};
    if (shop.licenseType) {
      if (
        shop.licenseExpiryDate !== undefined &&
        shop.licenseDurationDays !== undefined &&
        shop.licenseExpiresAtMs !== undefined
      ) {
        licensePatch = {
          licenseType: shop.licenseType,
          licenseStartDate: shop.licenseStartDate || getBahrainNowDate(),
          licenseExpiryDate: shop.licenseExpiryDate,
          licenseDurationDays: shop.licenseDurationDays,
          licenseExpiresAtMs: shop.licenseExpiresAtMs,
          licenseStatusOverride:
            shop.licenseStatusOverride || (shop.active === false ? 'suspended' : 'active'),
          licenseUpdatedAt: shop.licenseUpdatedAt || nowIso,
          licenseUpdatedBy: shop.licenseUpdatedBy || this.getActiveUser()?.email || 'Super Admin',
          ...(shop.licenseNotes ? { licenseNotes: shop.licenseNotes } : {}),
        };
      } else {
        const calc = calculateLicenseConfig({
          licenseType: shop.licenseType,
          startDate: shop.licenseStartDate || getBahrainNowDate(),
          expiryDate: shop.licenseExpiryDate,
          customDays: shop.licenseDurationDays,
          statusOverride:
            shop.licenseStatusOverride || (shop.active === false ? 'suspended' : 'active'),
        });
        licensePatch = {
          licenseType: calc.licenseType,
          licenseStartDate: calc.licenseStartDate,
          licenseExpiryDate: calc.licenseExpiryDate,
          licenseDurationDays: calc.licenseDurationDays,
          licenseExpiresAtMs: calc.licenseExpiresAtMs,
          licenseStatusOverride: calc.licenseStatusOverride,
          licenseUpdatedAt: shop.licenseUpdatedAt || nowIso,
          licenseUpdatedBy: shop.licenseUpdatedBy || this.getActiveUser()?.email || 'Super Admin',
          ...(shop.licenseNotes ? { licenseNotes: shop.licenseNotes } : {}),
        };
      }
    }

    const staffLimitCfg =
      shop.staffLimitType !== undefined
        ? calculateStaffLimitConfig({
            limitType: shop.staffLimitType,
            customMax: shop.maxStaffLimit,
          })
        : typeof shop.maxStaffLimit === 'number' && shop.maxStaffLimit >= 1
        ? calculateStaffLimitConfig({ limitType: 'custom', customMax: shop.maxStaffLimit })
        : calculateStaffLimitConfig({ limitType: 'unlimited' });

    const newShop: ShopBranch = {
      ...shop,
      ...licensePatch,
      staffLimitType: staffLimitCfg.staffLimitType,
      maxStaffLimit: staffLimitCfg.maxStaffLimit,
      staffLimitUpdatedAt: shop.staffLimitUpdatedAt || nowIso,
      staffLimitUpdatedBy: shop.staffLimitUpdatedBy || this.getActiveUser()?.email || 'Super Admin',
      subscriptionPlanId: shop.subscriptionPlanId || 'silver',
      featureOverrides: shop.featureOverrides || {},
      subscriptionUpdatedAt: shop.subscriptionUpdatedAt || nowIso,
      subscriptionUpdatedBy: shop.subscriptionUpdatedBy || this.getActiveUser()?.email || 'Super Admin',
      id: newShopId,
      createdAt: (shop as Partial<ShopBranch>).createdAt || nowIso.split('T')[0],
      updatedAt: nowIso,
      isMain: (shop as Partial<ShopBranch>).isMain === true && newShopId === 'branch_1', // Newly created shops are always clean branches and never inherit main demo data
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
        currency: 'BHD',
        vatEnabled: true,
        enableVat: true,
        vatQrEnabled: true,
        taxRate: 10,
        pricesIncludeTax: true,
        cardFeeEnabled: false,
        cardFeePercentage: 2.5,
        appPasscodeEnabled: false,
        whatsappAutoDownloadPdf: true,
        whatsappCopyImageToClipboard: true,
        whatsappInvoiceTextMessageEnabled: true,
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
    this.state.consignment_batches = (this.state.consignment_batches || []).filter((cb) => cb.shopId !== newShopId);
    this.state.consignment_sales = (this.state.consignment_sales || []).filter((cs) => cs.shopId !== newShopId);
    this.state.consignment_settlements = (this.state.consignment_settlements || []).filter((cs) => cs.shopId !== newShopId);
    this.state.consignment_logs = (this.state.consignment_logs || []).filter((cl) => cl.shopId !== newShopId);
    this.state.heldCarts = (this.state.heldCarts || []).filter((hc) => hc.shopId !== newShopId);
    this.state.held_sales = (this.state.held_sales || []).filter((hc) => hc.shopId !== newShopId);
    this.state.salesmen = (this.state.salesmen || []).filter((sm) => sm.shopId !== newShopId);
    this.state.warranty_replacements = (this.state.warranty_replacements || []).filter(
      (wr) => wr.shopId !== newShopId
    );
    this.state.staff_assignment_logs = (this.state.staff_assignment_logs || []).filter(
      (sal) => sal.shopId !== newShopId
    );
    this.state.bank_accounts = (this.state.bank_accounts || []).filter(
      (ba) => ba.shopId !== newShopId
    );
    this.state.cheques = (this.state.cheques || []).filter(
      (ch) => ch.shopId !== newShopId
    );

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
      if (updates.name !== undefined || updates.location !== undefined || updates.phone !== undefined || updates.email !== undefined || updates.crNumber !== undefined || updates.vatNumber !== undefined) {
        const bSettings = { ...(b.settings || {}) };
        if (updates.name !== undefined) {
          bSettings.shopName = updates.name.trim();
          bSettings.storeName = updates.name.trim();
        }
        if (updates.location !== undefined) {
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

  // ==========================================
  // SUPER ADMIN LICENSE MANAGEMENT (Strictly Super Admin Only)
  // Zero modification/deletion of business data on expiry/suspension/renewal.
  // ==========================================

  private reactivateShopStaffAccounts(target: ShopBranch, nowIso: string): void {
    this.state.users = (this.state.users || []).map((u) => {
      const uEmail = (u.email || '').trim().toLowerCase();
      const isAdminOfShop = target.adminEmail && uEmail === target.adminEmail.trim().toLowerCase();
      const isStaffOfShop = u.shopId === target.id;
      if (isAdminOfShop || isStaffOfShop) {
        return { ...u, active: true, updatedAt: nowIso };
      }
      return u;
    });
    this.state.staff = this.state.users;
  }

  public updateShopLicense(
    shopId: string,
    params: {
      licenseType: ShopLicenseType;
      startDate?: string | null;
      expiryDate?: string | null;
      customDays?: number | null;
      statusOverride?: 'active' | 'suspended';
      notes?: string;
    }
  ): ShopBranch | null {
    if (!this.isSuperAdmin()) return null;
    const current = this.getAllShopsRaw();
    const target = current.find((b) => b.id === shopId);
    if (!target) return null;

    const activeUser = this.getActiveUser();
    const calc = calculateLicenseConfig({
      licenseType: params.licenseType,
      startDate: params.startDate || target.licenseStartDate || getBahrainNowDate(),
      expiryDate: params.expiryDate,
      customDays: params.customDays,
      statusOverride: params.statusOverride ?? (target.licenseStatusOverride || 'active'),
    });

    const nowIso = new Date().toISOString();
    const isSuspending = calc.licenseStatusOverride === 'suspended' && !target.isMain;
    const updates: Partial<ShopBranch> = {
      licenseType: calc.licenseType,
      licenseStartDate: calc.licenseStartDate,
      licenseExpiryDate: calc.licenseExpiryDate,
      licenseDurationDays: calc.licenseDurationDays,
      licenseExpiresAtMs: calc.licenseExpiresAtMs,
      licenseStatusOverride: target.isMain ? 'active' : calc.licenseStatusOverride,
      active: isSuspending ? target.active : true,
      licenseUpdatedAt: nowIso,
      licenseUpdatedBy: activeUser?.email || 'Super Admin',
      ...(params.notes !== undefined ? { licenseNotes: params.notes } : {}),
    };

    if (!isSuspending) {
      this.reactivateShopStaffAccounts(target, nowIso);
    }

    this.updateShop(shopId, updates);
    return this.getAllShopsRaw().find((b) => b.id === shopId) || null;
  }

  public extendShopLicense(
    shopId: string,
    options: {
      addDays?: number;
      addMonths?: number;
      addYears?: number;
      reactivateIfSuspended?: boolean;
      notes?: string;
    }
  ): ShopBranch | null {
    if (!this.isSuperAdmin()) return null;
    const current = this.getAllShopsRaw();
    const target = current.find((b) => b.id === shopId);
    if (!target) return null;

    const activeUser = this.getActiveUser();
    const patch = buildExtendedLicensePatch({
      shop: target,
      addDays: options.addDays,
      addMonths: options.addMonths,
      addYears: options.addYears,
      reactivateIfSuspended: options.reactivateIfSuspended,
      updatedBy: activeUser?.email || 'Super Admin',
      notes: options.notes,
    });

    if (patch.licenseStatusOverride === 'active') {
      this.reactivateShopStaffAccounts(target, new Date().toISOString());
    }

    this.updateShop(shopId, patch);
    return this.getAllShopsRaw().find((b) => b.id === shopId) || null;
  }

  public renewShopLicense(
    shopId: string,
    params: {
      licenseType: ShopLicenseType;
      startDate?: string | null;
      expiryDate?: string | null;
      customDays?: number | null;
      notes?: string;
    }
  ): ShopBranch | null {
    if (!this.isSuperAdmin()) return null;
    const current = this.getAllShopsRaw();
    const target = current.find((b) => b.id === shopId);
    if (!target) return null;

    const activeUser = this.getActiveUser();
    const patch = buildRenewedLicensePatch({
      licenseType: params.licenseType,
      startDate: params.startDate || getBahrainNowDate(),
      expiryDate: params.expiryDate,
      customDays: params.customDays,
      updatedBy: activeUser?.email || 'Super Admin',
      notes: params.notes,
    });

    this.reactivateShopStaffAccounts(target, new Date().toISOString());
    this.updateShop(shopId, patch);
    return this.getAllShopsRaw().find((b) => b.id === shopId) || null;
  }

  public suspendShopLicense(shopId: string, notes?: string): ShopBranch | null {
    if (!this.isSuperAdmin()) return null;
    const current = this.getAllShopsRaw();
    const target = current.find((b) => b.id === shopId);
    if (!target || target.isMain) return null;

    const activeUser = this.getActiveUser();
    const nowIso = new Date().toISOString();
    this.updateShop(shopId, {
      licenseStatusOverride: 'suspended',
      licenseUpdatedAt: nowIso,
      licenseUpdatedBy: activeUser?.email || 'Super Admin',
      ...(notes !== undefined ? { licenseNotes: notes } : {}),
    });
    return this.getAllShopsRaw().find((b) => b.id === shopId) || null;
  }

  public reactivateShopLicense(shopId: string, notes?: string): ShopBranch | null {
    if (!this.isSuperAdmin()) return null;
    const current = this.getAllShopsRaw();
    const target = current.find((b) => b.id === shopId);
    if (!target) return null;

    const activeUser = this.getActiveUser();
    const nowIso = new Date().toISOString();
    this.reactivateShopStaffAccounts(target, nowIso);
    this.updateShop(shopId, {
      active: true,
      licenseStatusOverride: 'active',
      licenseUpdatedAt: nowIso,
      licenseUpdatedBy: activeUser?.email || 'Super Admin',
      ...(notes !== undefined ? { licenseNotes: notes } : {}),
    });
    return this.getAllShopsRaw().find((b) => b.id === shopId) || null;
  }

  // ==========================================
  // SUBSCRIPTION PLANS & INDIVIDUAL SHOP FEATURE OVERRIDES
  // Strictly Super Admin controlled; zero deletion/modification of business data.
  // ==========================================

  public getSubscriptionPlans(): SubscriptionPlan[] {
    const sanitized = sanitizeSubscriptionPlansList(this.state.subscription_plans);
    return sanitized;
  }

  public getSubscriptionPlanById(planId?: string | null): SubscriptionPlan | undefined {
    if (!planId) return undefined;
    return this.getSubscriptionPlans().find((p) => p.id === planId);
  }

  /**
   * Applies authoritative /subscription_plans documents fetched from Firestore without
   * marking redundant pending sync operations.
   */
  public setSubscriptionPlansFromCloud(cloudPlans: SubscriptionPlan[]): void {
    if (!Array.isArray(cloudPlans) || cloudPlans.length === 0) return;
    const localList = sanitizeSubscriptionPlansList(this.state.subscription_plans);
    const localMap = new Map(localList.map((p) => [p.id, p]));
    const nextList: SubscriptionPlan[] = [];

    for (const cPlan of cloudPlans) {
      if (!cPlan || !cPlan.id) continue;
      if (!isSystemPlanId(cPlan.id) && this.isRecordDeleted(cPlan.id, 'subscription_plans', cPlan.name, 'all')) {
        continue;
      }
      const lPlan = localMap.get(cPlan.id);
      if (!lPlan) {
        localMap.set(cPlan.id, cPlan);
      } else {
        const cTs = cPlan.updatedAt || '';
        const lTs = lPlan.updatedAt || '';
        if (cTs && (!lTs || cTs >= lTs)) {
          localMap.set(cPlan.id, cPlan);
        }
      }
    }

    for (const p of localMap.values()) {
      if (!isSystemPlanId(p.id) && this.isRecordDeleted(p.id, 'subscription_plans', p.name, 'all')) {
        continue;
      }
      nextList.push(p);
    }

    this.state.subscription_plans = sanitizeSubscriptionPlansList(nextList);
    try {
      safeLocalStorageSet(SUBSCRIPTION_PLANS_KEY, JSON.stringify(this.state.subscription_plans));
      safeLocalStorageSet(STORAGE_KEY, JSON.stringify(this.state));
    } catch {}
    this.scheduleIdbPersist();
    this.notify();
  }

  public createCustomSubscriptionPlan(params: {
    name: string;
    description?: string;
    featureAccessPercentage: number;
    features: Record<string, boolean>;
    autoEnableNewFeatures?: boolean;
  }): SubscriptionPlan | null {
    if (!this.isSuperAdmin()) return null;
    const cleanName = (params.name || '').trim();
    if (!cleanName) return null;

    const existing = this.getSubscriptionPlans();
    const nowIso = new Date().toISOString();
    const activeUser = this.getActiveUser();
    const id = generateStableUniqueId('plan', `${cleanName.toLowerCase()}_${Date.now()}`);

    const newPlan: SubscriptionPlan = {
      id,
      name: cleanName,
      description: (params.description || '').trim(),
      tierType: 'custom',
      featureAccessPercentage: normalizePlanPercentage(params.featureAccessPercentage),
      features: { ...(params.features || {}) },
      autoEnableNewFeatures: Boolean(params.autoEnableNewFeatures),
      sortOrder: existing.length + 10,
      createdAt: nowIso,
      updatedAt: nowIso,
      updatedBy: activeUser?.email || 'Super Admin',
    };

    this.state.subscription_plans = sanitizeSubscriptionPlansList([...existing, newPlan]);
    this.persist();
    return this.getSubscriptionPlanById(id) || newPlan;
  }

  public updateSubscriptionPlan(
    planId: string,
    updates: Partial<
      Pick<
        SubscriptionPlan,
        'name' | 'description' | 'featureAccessPercentage' | 'features' | 'autoEnableNewFeatures' | 'sortOrder'
      >
    >
  ): SubscriptionPlan | null {
    if (!this.isSuperAdmin()) return null;
    const existing = this.getSubscriptionPlans();
    const target = existing.find((p) => p.id === planId);
    if (!target) return null;

    const nowIso = new Date().toISOString();
    const activeUser = this.getActiveUser();
    const nextPlans = existing.map((p) => {
      if (p.id !== planId) return p;
      return {
        ...p,
        name:
          updates.name !== undefined && updates.name.trim()
            ? updates.name.trim()
            : p.name,
        description:
          updates.description !== undefined ? updates.description.trim() : p.description,
        featureAccessPercentage:
          updates.featureAccessPercentage !== undefined
            ? normalizePlanPercentage(updates.featureAccessPercentage)
            : p.featureAccessPercentage,
        features: updates.features !== undefined ? { ...updates.features } : p.features,
        autoEnableNewFeatures:
          updates.autoEnableNewFeatures !== undefined
            ? Boolean(updates.autoEnableNewFeatures)
            : p.autoEnableNewFeatures,
        sortOrder: updates.sortOrder !== undefined ? updates.sortOrder : p.sortOrder,
        tierType: isSystemPlanId(p.id) ? ('system' as const) : ('custom' as const),
        updatedAt: nowIso,
        updatedBy: activeUser?.email || 'Super Admin',
      };
    });

    this.state.subscription_plans = sanitizeSubscriptionPlansList(nextPlans);
    this.persist();
    return this.getSubscriptionPlanById(planId) || null;
  }

  public deleteCustomSubscriptionPlan(planId: string): { success: boolean; error?: string } {
    if (!this.isSuperAdmin()) {
      return { success: false, error: 'Only Super Admin can delete subscription plans.' };
    }
    if (isSystemPlanId(planId)) {
      return {
        success: false,
        error: 'System plans (Silver, Gold, Platinum) cannot be deleted.',
      };
    }
    const existing = this.getSubscriptionPlans();
    const target = existing.find((p) => p.id === planId);
    if (!target) {
      return { success: false, error: 'Custom plan not found.' };
    }

    this.recordDeletion({
      id: target.id,
      collection: 'subscription_plans',
      shopId: 'all',
      secondaryKey: target.name,
    });

    // Reassign any shops currently referencing the deleted custom plan back to 'silver'
    // while preserving their individual featureOverrides intact.
    const nowIso = new Date().toISOString();
    const activeUser = this.getActiveUser();
    this.state.branches = this.getAllShopsRaw().map((b) =>
      b.subscriptionPlanId === planId
        ? {
            ...b,
            subscriptionPlanId: 'silver',
            subscriptionUpdatedAt: nowIso,
            subscriptionUpdatedBy: activeUser?.email || 'Super Admin',
            updatedAt: nowIso,
          }
        : b
    );
    this.state.subscription_plans = sanitizeSubscriptionPlansList(
      existing.filter((p) => p.id !== planId)
    );
    this.persist();
    return { success: true };
  }

  /**
   * Assigns or changes a shop's subscription plan while preserving ALL individual shop featureOverrides.
   */
  public assignShopSubscriptionPlan(shopId: string, planId: string): ShopBranch | null {
    if (!this.isSuperAdmin()) return null;
    const plan = this.getSubscriptionPlanById(planId);
    if (!plan) return null;
    const nowIso = new Date().toISOString();
    const activeUser = this.getActiveUser();
    this.updateShop(shopId, {
      subscriptionPlanId: plan.id,
      subscriptionUpdatedAt: nowIso,
      subscriptionUpdatedBy: activeUser?.email || 'Super Admin',
    });
    return this.getAllShopsRaw().find((b) => b.id === shopId) || null;
  }

  /**
   * Sets an individual feature override ('enabled' | 'disabled' | 'default') for a specific shop,
   * never affecting any other shop and never changing the shop's selected subscription plan.
   */
  public setShopFeatureOverride(
    shopId: string,
    featureKey: string,
    mode: ShopFeatureOverrideMode | 'default',
    options?: { expiresAt?: string | null; notes?: string }
  ): ShopBranch | null {
    if (!this.isSuperAdmin()) return null;
    const target = this.getAllShopsRaw().find((b) => b.id === shopId);
    if (!target) return null;

    const activeUser = this.getActiveUser();
    const nowIso = new Date().toISOString();
    const nextOverrides: Record<string, ShopFeatureOverrideEntry> = {
      ...(target.featureOverrides || {}),
    };

    if (mode === 'default') {
      delete nextOverrides[featureKey];
    } else {
      nextOverrides[featureKey] = buildOverrideEntry({
        mode,
        expiresAt: options?.expiresAt || null,
        updatedBy: activeUser?.email || 'Super Admin',
        notes: options?.notes,
      });
    }

    this.updateShop(shopId, {
      featureOverrides: nextOverrides,
      subscriptionUpdatedAt: nowIso,
      subscriptionUpdatedBy: activeUser?.email || 'Super Admin',
    });
    return this.getAllShopsRaw().find((b) => b.id === shopId) || null;
  }

  public resetAllShopFeatureOverrides(shopId: string): ShopBranch | null {
    if (!this.isSuperAdmin()) return null;
    const target = this.getAllShopsRaw().find((b) => b.id === shopId);
    if (!target) return null;

    const activeUser = this.getActiveUser();
    const nowIso = new Date().toISOString();
    this.updateShop(shopId, {
      featureOverrides: {},
      subscriptionUpdatedAt: nowIso,
      subscriptionUpdatedBy: activeUser?.email || 'Super Admin',
    });
    return this.getAllShopsRaw().find((b) => b.id === shopId) || null;
  }

  public resolveShopFeatureAccess(
    featureKey: string,
    shopOrId?: ShopBranch | string | null,
    referenceNowMs?: number
  ): ResolvedFeatureAccess {
    const allShops = this.getAllShopsRaw();
    let targetShop: ShopBranch | undefined;
    if (typeof shopOrId === 'string') {
      if (shopOrId === 'all') {
        targetShop = allShops.find((s) => s.isMain) || allShops[0];
      } else {
        targetShop = allShops.find((s) => s.id === shopOrId);
      }
    } else if (shopOrId && typeof shopOrId === 'object') {
      targetShop = allShops.find((s) => s.id === shopOrId.id) || shopOrId;
    } else {
      const activeShopId = this.getActiveShopId();
      targetShop =
        allShops.find((s) => s.id === activeShopId) || allShops.find((s) => s.isMain) || allShops[0];
    }

    return resolveEffectiveFeatureAccess({
      shop: targetShop,
      featureKey,
      plans: this.getSubscriptionPlans(),
      referenceNowMs: referenceNowMs ?? getTrustedNowMs(),
    });
  }

  public hasFeatureAccess(
    featureKey: string,
    shopOrId?: ShopBranch | string | null,
    options?: { respectSuperAdminBypass?: boolean }
  ): boolean {
    if (options?.respectSuperAdminBypass && this.isSuperAdmin()) {
      return true;
    }
    return this.resolveShopFeatureAccess(featureKey, shopOrId).allowed;
  }

  public hasModuleFeatureAccess(
    moduleId: ModuleId,
    shopOrId?: ShopBranch | string | null
  ): boolean {
    const allShops = this.getAllShopsRaw();
    let targetShop: ShopBranch | undefined;
    if (typeof shopOrId === 'string' && shopOrId !== 'all') {
      targetShop = allShops.find((s) => s.id === shopOrId);
    } else if (shopOrId && typeof shopOrId === 'object') {
      targetShop = allShops.find((s) => s.id === shopOrId.id) || shopOrId;
    } else {
      const activeShopId = this.getActiveShopId();
      targetShop = allShops.find((s) => s.id === activeShopId) || allShops[0];
    }

    return resolveEffectiveModuleAccess({
      shop: targetShop,
      moduleId,
      plans: this.getSubscriptionPlans(),
      referenceNowMs: getTrustedNowMs(),
    }).allowed;
  }

  public getShopOverrideSummary(
    shopOrId?: ShopBranch | string | null,
    referenceNowMs?: number
  ): ShopOverrideSummary {
    const allShops = this.getAllShopsRaw();
    let targetShop: ShopBranch | undefined;
    if (typeof shopOrId === 'string') {
      targetShop = allShops.find((s) => s.id === shopOrId);
    } else if (shopOrId && typeof shopOrId === 'object') {
      targetShop = allShops.find((s) => s.id === shopOrId.id) || shopOrId;
    } else {
      targetShop = this.getActiveShop();
    }
    return computeShopOverrideSummary(
      targetShop,
      this.getSubscriptionPlans(),
      referenceNowMs ?? getTrustedNowMs()
    );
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
    this.state.consignment_batches = (this.state.consignment_batches || []).filter((cb) => cb.shopId !== id);
    this.state.consignment_sales = (this.state.consignment_sales || []).filter((cs) => cs.shopId !== id);
    this.state.consignment_settlements = (this.state.consignment_settlements || []).filter((cs) => cs.shopId !== id);
    this.state.consignment_logs = (this.state.consignment_logs || []).filter((cl) => cl.shopId !== id);
    this.state.owner_handover_purchases = (this.state.owner_handover_purchases || []).filter((p) => p.shopId !== id);
    this.state.owner_handover_expenses = (this.state.owner_handover_expenses || []).filter((e) => e.shopId !== id);
    this.state.owner_handover_records = (this.state.owner_handover_records || []).filter((r) => r.shopId !== id);
    this.state.heldCarts = (this.state.heldCarts || []).filter((hc) => hc.shopId !== id);
    this.state.held_sales = (this.state.held_sales || []).filter((hc) => hc.shopId !== id);
    this.state.salesmen = (this.state.salesmen || []).filter((sm) => sm.shopId !== id);
    this.state.custom_roles = (this.state.custom_roles || []).filter((cr) => cr.shopId !== id);
    this.state.reminder_templates = (this.state.reminder_templates || []).filter((rt) => rt.shopId !== id);
    this.state.warranty_replacements = (this.state.warranty_replacements || []).filter(
      (wr) => wr.shopId !== id
    );
    this.state.staff_assignment_logs = (this.state.staff_assignment_logs || []).filter(
      (sal) => sal.shopId !== id
    );
    this.state.bank_accounts = (this.state.bank_accounts || []).filter(
      (ba) => ba.shopId !== id
    );
    this.state.cheques = (this.state.cheques || []).filter(
      (ch) => ch.shopId !== id
    );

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
      name: '',
      location: '',
      phone: '',
      email: '',
      crNumber: '',
      vatNumber: '',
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

      const resolvedMainShopName =
        bSettings.shopName !== undefined
          ? bSettings.shopName
          : bSettings.storeName !== undefined
          ? bSettings.storeName
          : currentShop.name !== undefined
          ? currentShop.name
          : (this.state.settings.shopName ?? this.state.settings.storeName ?? '');
      const resolvedMainAddress =
        bSettings.address !== undefined
          ? bSettings.address
          : bSettings.location !== undefined
          ? bSettings.location
          : currentShop.location !== undefined
          ? currentShop.location
          : (this.state.settings.address ?? this.state.settings.location ?? '');

      return {
        ...initialStoreSettings,
        ...this.state.settings,
        storeName: resolvedMainShopName,
        shopName: resolvedMainShopName,
        address: resolvedMainAddress,
        location: resolvedMainAddress,
        phone: bSettings.phone !== undefined ? bSettings.phone : (currentShop.phone !== undefined ? currentShop.phone : (this.state.settings.phone ?? '')),
        email: bSettings.email !== undefined ? bSettings.email : (currentShop.email !== undefined ? currentShop.email : (this.state.settings.email ?? '')),
        crNumber: bSettings.crNumber !== undefined ? bSettings.crNumber : (currentShop.crNumber !== undefined ? currentShop.crNumber : (this.state.settings.crNumber ?? '')),
        vatNumber: bSettings.vatNumber !== undefined ? bSettings.vatNumber : (currentShop.vatNumber !== undefined ? currentShop.vatNumber : (this.state.settings.vatNumber ?? '')),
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
    const shopName =
      bSettings.shopName !== undefined
        ? bSettings.shopName
        : bSettings.storeName !== undefined
        ? bSettings.storeName
        : (currentShop.name || '');
    const address =
      bSettings.address !== undefined
        ? bSettings.address
        : bSettings.location !== undefined
        ? bSettings.location
        : (currentShop.location || '');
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
    const whatsappBusinessPhone = bSettings.whatsappBusinessPhone !== undefined ? bSettings.whatsappBusinessPhone : '';
    const whatsappCustomMessage1 = bSettings.whatsappCustomMessage1 !== undefined ? bSettings.whatsappCustomMessage1 : '';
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
      whatsappCustomMessage1,
      whatsappCustomMessage,
      invoiceTheme,
      cardFeeEnabled: typeof bSettings.cardFeeEnabled === 'boolean' ? bSettings.cardFeeEnabled : false,
      cardFeePercentage:
        typeof bSettings.cardFeePercentage === 'number' && !isNaN(bSettings.cardFeePercentage)
          ? bSettings.cardFeePercentage
          : 2.5,
      appPasscodeEnabled: typeof bSettings.appPasscodeEnabled === 'boolean' ? bSettings.appPasscodeEnabled : false,
      appPasscodeHash: bSettings.appPasscodeHash || '',
      appPasscodeSalt: bSettings.appPasscodeSalt || '',
      appPasscodeUpdatedAt: bSettings.appPasscodeUpdatedAt || '',
    };
  }

  public getSettings(): StoreSettings {
    return this.getShopSettings();
  }

  public updateSettings(settings: Partial<StoreSettings>, targetShopId?: string) {
    const activeUser = this.getActiveUser();
    if (activeUser) {
      const perms = this.getUserPermissions(activeUser);
      const barcodePreferenceOnly = Object.keys(settings || {}).every((k) =>
        ['barcodeLabelWidthMm', 'barcodeLabelHeightMm', 'barcodeLabelPresetId'].includes(k)
      );
      if (
        !perms.isSuperAdmin &&
        !perms.isAdmin &&
        !perms.canManageSettings &&
        !barcodePreferenceOnly
      ) {
        return false;
      }
    }
    const rawTargetShopId = targetShopId || this.getActiveShopId();
    const shops = this.getAllShopsRaw();
    const fallbackShop: ShopBranch = {
      id: 'branch_1',
      name: '',
      location: '',
      phone: '',
      email: '',
      crNumber: '',
      vatNumber: '',
      active: true,
      isMain: true,
    };
    const mainShop: ShopBranch = shops.find((s) => s.isMain) || shops[0] || fallbackShop;
    const resolvedShopId = (rawTargetShopId === 'all' || !rawTargetShopId) ? mainShop.id : rawTargetShopId;

    let targetShop = shops.find((s) => s.id === resolvedShopId);
    if (!targetShop) {
      targetShop = {
        id: resolvedShopId,
        name: settings.shopName ?? settings.storeName ?? '',
        location: settings.address ?? settings.location ?? '',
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
        : (existingSettings.shopName !== undefined
          ? existingSettings.shopName
          : existingSettings.storeName !== undefined
          ? existingSettings.storeName
          : (targetShop.name || ''));

    const cleanAddress =
      settings.address !== undefined
        ? settings.address.trim()
        : settings.location !== undefined
        ? settings.location.trim()
        : (existingSettings.address !== undefined
          ? existingSettings.address
          : existingSettings.location !== undefined
          ? existingSettings.location
          : (targetShop.location || ''));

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
      const leanBranches = shops.map((s) => {
        if (!s.settings) return s;
        const { logoUrl, logo, qrCodeUrl, qrCode, ...restSettings } = s.settings;
        return {
          ...s,
          settings: {
            ...restSettings,
            logoUrl: logoUrl && logoUrl.length < 500 ? logoUrl : '',
            logo: logo && logo.length < 500 ? logo : '',
            qrCodeUrl: qrCodeUrl && qrCodeUrl.length < 500 ? qrCodeUrl : '',
            qrCode: qrCode && qrCode.length < 500 ? qrCode : '',
          },
        };
      });
      safeLocalStorageSet('quickline_shop_branches_v1', JSON.stringify(leanBranches));
      safeLocalStorageSet(`quickline_shop_settings_${shopId}_v1`, JSON.stringify(updatedShopSettings));

      if (isMainShop) {
        this.state.settings = {
          ...this.state.settings,
          ...updatedShopSettings,
        };
        safeLocalStorageSet('quickline_phone_settings_v1', JSON.stringify(this.state.settings));
        if (settings.whatsappBusinessPhone !== undefined) {
          safeLocalStorageSet('quickline_whatsapp_test_phone_v1', updatedShopSettings.whatsappBusinessPhone || '');
        }
        if (settings.invoiceFooter !== undefined || settings.receiptFooterText !== undefined) {
          safeLocalStorageSet('quickline_invoice_footer_v1', cleanReceiptFooter);
        }
        if (settings.invoiceTermsAndConditions !== undefined) {
          safeLocalStorageSet('quickline_invoice_terms_v1', cleanTerms);
        }
        if (settings.qrCodeUrl !== undefined || settings.qrCode !== undefined) {
          safeLocalStorageSet('quickline_qr_code_url_v1', cleanQrCodeUrl);
        }
        if (settings.cardFeeEnabled !== undefined) {
          safeLocalStorageSet('quickline_card_fee_enabled_v1', String(cleanCardFeeEnabled));
        }
        if (settings.cardFeePercentage !== undefined) {
          safeLocalStorageSet('quickline_card_fee_percentage_v1', String(cleanCardFeePercentage));
        }
      }
    } catch (err) {
      console.warn('Managed shop-scoped settings storage notice', err);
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
    const assignedShopId = this.isSuperAdmin()
      ? (acc.shopId || this.resolveNewItemShopId())
      : this.getActiveShopId();
    const cleanInputBarcode = (acc.barcode || '').trim();
    if (cleanInputBarcode && !this.isBarcodeUnique(cleanInputBarcode, undefined, assignedShopId)) {
      throw new Error('This barcode already exists. Please enter a different barcode.');
    }
    const cleanBarcode = cleanInputBarcode || this.generateUniqueBarcode('200', [], assignedShopId);
    const cleanWarranty = acc.warranty !== undefined ? acc.warranty.trim() || undefined : undefined;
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

    // Mirror to general products table without creating duplicate products
    const existingProd = this.state.products.find(
      (p) =>
        (p.shopId || 'branch_1') === assignedShopId &&
        ((p.barcode && p.barcode.trim().toLowerCase() === cleanBarcode.toLowerCase()) ||
          (p.sku && p.sku.trim().toLowerCase() === cleanBarcode.toLowerCase()) ||
          p.name.trim().toLowerCase() === acc.name.trim().toLowerCase())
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
        shopId: assignedShopId,
      });
      newAcc.productId = createdProd.id;
    }

    this.state.accessories = [newAcc, ...this.state.accessories];
    this.persist();
    return newAcc;
  }

  public updateAccessory(id: string, updates: Partial<AccessoryItem>) {
    const existing = this.state.accessories.find((a) => a.id === id);
    if (!existing || !this.isItemAccessible(existing.shopId)) return;
    if (!this.isSuperAdmin()) delete updates.shopId;

    const targetShopId = existing.shopId || this.getActiveShopId() || 'branch_1';
    const linkedProdBefore = this.state.products.find(
      (p) =>
        (existing.productId && p.id === existing.productId) ||
        (p.barcode && p.barcode.trim().toLowerCase() === existing.barcode.trim().toLowerCase()) ||
        ((p.shopId || 'branch_1') === targetShopId &&
          p.name.trim().toLowerCase() === existing.name.trim().toLowerCase())
    );

    if (updates.barcode !== undefined) {
      const cleanBarcode = updates.barcode.trim();
      const excludeIds = [id, existing.productId || '', linkedProdBefore?.id || ''].filter(Boolean);
      if (cleanBarcode && !this.isBarcodeUnique(cleanBarcode, excludeIds, targetShopId)) {
        throw new Error('This barcode already exists. Please enter a different barcode.');
      }
      updates = { ...updates, barcode: cleanBarcode };
    }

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

    if (targetAcc && linkedProdBefore) {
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
        this.updateProduct(linkedProdBefore.id, prodUpdates);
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
          consignment_batches: Array.isArray(parsed.consignment_batches) ? parsed.consignment_batches : [],
          consignment_sales: Array.isArray(parsed.consignment_sales) ? parsed.consignment_sales : [],
          consignment_settlements: Array.isArray(parsed.consignment_settlements) ? parsed.consignment_settlements : [],
          consignment_logs: Array.isArray(parsed.consignment_logs) ? parsed.consignment_logs : [],
          branches: Array.isArray(parsed.branches) && parsed.branches.length > 0 ? parsed.branches : this.state.branches,
          subscription_plans: sanitizeSubscriptionPlansList(
            parsed.subscription_plans || this.state.subscription_plans
          ),
          custom_roles: Array.isArray(parsed.custom_roles)
            ? parsed.custom_roles
                .map((cr: any) => sanitizeCustomRole(cr))
                .filter((cr: CustomRole | null): cr is CustomRole => Boolean(cr))
            : this.state.custom_roles || [],
          reminder_templates: Array.isArray(parsed.reminder_templates)
            ? parsed.reminder_templates
                .map((rt: any) => sanitizeReminderTemplate(rt))
                .filter((rt: ReminderCustomTemplate | null): rt is ReminderCustomTemplate => Boolean(rt))
            : this.state.reminder_templates || [],
          warranty_replacements: Array.isArray(parsed.warranty_replacements)
            ? parsed.warranty_replacements
            : this.state.warranty_replacements || [],
          staff_assignment_logs: Array.isArray(parsed.staff_assignment_logs)
            ? parsed.staff_assignment_logs
            : this.state.staff_assignment_logs || [],
          bank_accounts: Array.isArray(parsed.bank_accounts)
            ? parsed.bank_accounts
            : this.state.bank_accounts || [],
          cheques: Array.isArray(parsed.cheques)
            ? parsed.cheques
            : this.state.cheques || [],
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
      if (Array.isArray(parsed.custom_roles)) {
        const sanitizedShopRoles = tagShop(parsed.custom_roles)
          .map((cr: any) => sanitizeCustomRole(cr))
          .filter((cr: CustomRole | null): cr is CustomRole => Boolean(cr));
        this.state.custom_roles = [...filterOther(this.state.custom_roles), ...sanitizedShopRoles];
      }
      if (Array.isArray(parsed.reminder_templates)) {
        const sanitizedShopTemplates = tagShop(parsed.reminder_templates)
          .map((rt: any) => sanitizeReminderTemplate(rt))
          .filter((rt: ReminderCustomTemplate | null): rt is ReminderCustomTemplate => Boolean(rt));
        this.state.reminder_templates = [
          ...filterOther(this.state.reminder_templates),
          ...sanitizedShopTemplates,
        ];
      }
      if (Array.isArray(parsed.consignment_stocks)) {
        this.state.consignment_stocks = [...filterOther(this.state.consignment_stocks), ...tagShop(parsed.consignment_stocks)] as ConsignmentStockItem[];
      }
      if (Array.isArray(parsed.consignment_batches)) {
        this.state.consignment_batches = [...filterOther(this.state.consignment_batches), ...tagShop(parsed.consignment_batches)] as ConsignmentBatch[];
      }
      if (Array.isArray(parsed.consignment_sales)) {
        this.state.consignment_sales = [...filterOther(this.state.consignment_sales), ...tagShop(parsed.consignment_sales)] as ConsignmentSaleLink[];
      }
      if (Array.isArray(parsed.consignment_settlements)) {
        this.state.consignment_settlements = [...filterOther(this.state.consignment_settlements), ...tagShop(parsed.consignment_settlements)] as ConsignmentSettlement[];
      }
      if (Array.isArray(parsed.consignment_logs)) {
        this.state.consignment_logs = [...filterOther(this.state.consignment_logs), ...tagShop(parsed.consignment_logs)] as ConsignmentStockLog[];
      }
      if (Array.isArray(parsed.warranty_replacements)) {
        this.state.warranty_replacements = [
          ...filterOther(this.state.warranty_replacements),
          ...tagShop(parsed.warranty_replacements),
        ] as WarrantyReplacementRecord[];
      }
      if (Array.isArray(parsed.staff_assignment_logs)) {
        this.state.staff_assignment_logs = [
          ...filterOther(this.state.staff_assignment_logs),
          ...tagShop(parsed.staff_assignment_logs),
        ] as StaffAssignmentHistoryEntry[];
      }
      if (Array.isArray(parsed.bank_accounts)) {
        this.state.bank_accounts = [
          ...filterOther(this.state.bank_accounts),
          ...tagShop(parsed.bank_accounts),
        ] as BankAccount[];
      }
      if (Array.isArray(parsed.cheques)) {
        this.state.cheques = [
          ...filterOther(this.state.cheques),
          ...tagShop(parsed.cheques),
        ] as ChequeRecord[];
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
        phone: '',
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
            name: '',
            location: '',
            phone: '',
            email: '',
            crNumber: '',
            vatNumber: '',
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
      consignment_batches: Array.isArray(recoveryState.consignment_batches) ? recoveryState.consignment_batches : [],
      consignment_sales: Array.isArray(recoveryState.consignment_sales) ? recoveryState.consignment_sales : [],
      consignment_settlements: Array.isArray(recoveryState.consignment_settlements) ? recoveryState.consignment_settlements : [],
      consignment_logs: Array.isArray(recoveryState.consignment_logs) ? recoveryState.consignment_logs : [],
      branches: branchesList,
      subscription_plans: sanitizeSubscriptionPlansList(
        recoveryState.subscription_plans || this.state.subscription_plans
      ),
      custom_roles: Array.isArray(recoveryState.custom_roles)
        ? recoveryState.custom_roles
            .map((cr: any) => sanitizeCustomRole(cr))
            .filter((cr: CustomRole | null): cr is CustomRole => Boolean(cr))
        : [],
      reminder_templates: Array.isArray(recoveryState.reminder_templates)
        ? recoveryState.reminder_templates
            .map((rt: any) => sanitizeReminderTemplate(rt))
            .filter((rt: ReminderCustomTemplate | null): rt is ReminderCustomTemplate => Boolean(rt))
        : [],
      warranty_replacements: Array.isArray(recoveryState.warranty_replacements)
        ? recoveryState.warranty_replacements
        : [],
      staff_assignment_logs: Array.isArray(recoveryState.staff_assignment_logs)
        ? recoveryState.staff_assignment_logs
        : [],
      bank_accounts: Array.isArray(recoveryState.bank_accounts)
        ? recoveryState.bank_accounts
        : [],
      cheques: Array.isArray(recoveryState.cheques)
        ? recoveryState.cheques
        : [],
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
    // Credit Notes issued in the selected period reduce the sales total:
    const seenCreditNoteIds = new Set<string>();
    const uniqueCreditNotes = (currentData.credit_notes || []).filter((cn) => {
      if (!cn || !cn.id || seenCreditNoteIds.has(cn.id)) return false;
      seenCreditNoteIds.add(cn.id);
      return true;
    });
    const creditNotesInPeriod = uniqueCreditNotes.filter((cn) => matchesDateFilter(cn.date || cn.createdAt));
    const todayCreditNotesAmount = Number(
      creditNotesInPeriod.reduce((sum, cn) => sum + (cn.amount || 0), 0).toFixed(3)
    );
    const todayCreditNotesCount = creditNotesInPeriod.length;

    const grossSalesBeforeCredits = Number((todayProductSalesAmount + todayRepairRevenue).toFixed(3));
    const todaySalesAmount = Math.max(0, Number((grossSalesBeforeCredits - todayCreditNotesAmount).toFixed(3)));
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
    const salesmenStats = (currentData.salesmen || [])
      .filter((sm) => this.isVisibleFieldAgentDirectoryRecord(sm))
      .map((sm) => this.getSalesmanStats(sm.id, dateFilter));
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
      todayCreditNotesAmount,
      todayCreditNotesCount,
      grossSalesBeforeCredits,
      creditNotesInPeriod,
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

  public isVisibleFieldAgentDirectoryRecord(sm?: Salesman | null): boolean {
    if (!sm || (sm as any).isDeleted) return false;
    if (sm.dualRoleDisabled) return false;
    if (sm.linkedUserId) {
      const linkedUser = (this.state.users || []).find((u) => u.id === sm.linkedUserId);
      if (linkedUser) {
        if ((linkedUser as any).isDeleted) return false;
        if (linkedUser.alsoEnableAsFieldAgent === false) return false;
      }
    }
    return true;
  }

  public isActiveFieldAgentRecord(sm?: Salesman | null): boolean {
    if (!this.isVisibleFieldAgentDirectoryRecord(sm)) return false;
    if (!sm || sm.active === false) return false;
    if (sm.linkedUserId) {
      const linkedUser = (this.state.users || []).find((u) => u.id === sm.linkedUserId);
      if (linkedUser && linkedUser.active === false) return false;
    }
    return true;
  }

  public getActiveFieldAgentsForDirectory(shopId?: string): Salesman[] {
    const activeShop = shopId || this.getActiveShopId();
    const targetShop = !activeShop || activeShop === 'all' ? 'branch_1' : activeShop;
    const isSuperAll = !shopId && this.isSuperAdmin() && activeShop === 'all';
    return (this.state.salesmen || []).filter((sm) => {
      if (!this.isVisibleFieldAgentDirectoryRecord(sm)) return false;
      if (!isSuperAll && (sm.shopId || 'branch_1') !== targetShop) return false;
      return true;
    });
  }

  public getActiveShopFieldAgents(shopId?: string): Salesman[] {
    const activeShop = shopId || this.getActiveShopId();
    const targetShop = !activeShop || activeShop === 'all' ? 'branch_1' : activeShop;
    const isSuperAll = !shopId && this.isSuperAdmin() && activeShop === 'all';
    return (this.state.salesmen || []).filter((sm) => {
      if (!this.isActiveFieldAgentRecord(sm)) return false;
      if (!isSuperAll && (sm.shopId || 'branch_1') !== targetShop) return false;
      return true;
    });
  }

  public getSalesmen(): Salesman[] {
    return (this.getState().salesmen || []).filter((sm) =>
      this.isVisibleFieldAgentDirectoryRecord(sm)
    );
  }

  public getSalesman(id: string): Salesman | undefined {
    return (this.getState().salesmen || []).find((s) => s.id === id);
  }

  public addSalesman(data: Omit<Salesman, 'id' | 'createdAt'>): Salesman {
    const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
    const nowIso = new Date().toISOString();
    const rawShopId = data.shopId && data.shopId !== 'all' ? data.shopId : undefined;
    const assignedShopId = this.isSuperAdmin()
      ? (rawShopId || this.resolveNewItemShopId())
      : (this.getActiveShopId() === 'all' ? this.resolveNewItemShopId() : this.getActiveShopId());
    const cleanPhone = (data.phone || '').replace(/\D/g, '');
    const cleanName = (data.name || '').toLowerCase().trim();
    const existing = (this.state.salesmen || []).find((s) => {
      if ((s as any).isDeleted) return false;
      const sShop = s.shopId || 'branch_1';
      if (sShop !== assignedShopId) return false;
      return (
        (cleanPhone && (s.phone || '').replace(/\D/g, '') === cleanPhone) ||
        (cleanName && s.name.toLowerCase().trim() === cleanName)
      );
    });
    if (existing) {
      if (existing.dualRoleDisabled && !data.dualRoleDisabled) {
        return this.updateSalesman(existing.id, {
          ...data,
          shopId: assignedShopId,
          dualRoleDisabled: false,
          active: data.active !== undefined ? data.active : true,
        });
      }
      return existing;
    }
    const newSalesman: Salesman = {
      ...data,
      id: generateStableUniqueId('sm', `${assignedShopId}_${cleanPhone || cleanName}`),
      shopId: assignedShopId,
      active: data.active !== undefined ? data.active : true,
      dualRoleDisabled: false,
      openingBalance: typeof data.openingBalance === 'number' ? Math.max(0, Number(data.openingBalance.toFixed(3))) : 0,
      handovers: [],
      remittances: [],
      createdAt: nowStr,
      updatedAt: nowIso,
    };
    this.state.salesmen = [...(this.state.salesmen || []), newSalesman];
    this.persist();
    return newSalesman;
  }

  public buildSaleCommissionSnapshotForSale(
    sale: Sale,
    opts?: {
      ruleOverride?: StaffCommissionRule;
      statusOverride?: 'active' | 'refunded' | 'unassigned';
    }
  ): SaleCommissionSnapshot {
    const mode = sale.assignmentMode;
    const rawSmId = (sale.salesmanId || '').trim();
    const rawStaffId = (sale.assignedStaffId || '').trim();
    const rawSmName = (sale.salesmanName || '').trim().toLowerCase();
    const rawStaffName = (sale.assignedStaffName || '').trim().toLowerCase();

    if (
      mode === 'owner_admin' ||
      rawSmId === '__owner_admin__' ||
      sale.cashierId === '__owner_admin__' ||
      rawSmName === 'owner / admin'
    ) {
      return computeSaleCommissionSnapshot(sale, {
        type: 'owner_admin',
        id: '__owner_admin__',
        name: 'Owner / Admin',
        rule: opts?.ruleOverride || extractEmployeeCommissionRule(null),
        statusOverride: opts?.statusOverride,
      });
    }

    if (
      mode === 'unassigned' ||
      rawSmId === '__not_assigned__' ||
      rawSmName === 'not assigned' ||
      rawStaffName === 'not assigned'
    ) {
      return computeSaleCommissionSnapshot(sale, {
        type: 'none',
        id: '__not_assigned__',
        name: 'Not Assigned',
        rule: opts?.ruleOverride || extractEmployeeCommissionRule(null),
        statusOverride: opts?.statusOverride,
      });
    }

    if (mode === 'staff' || (rawStaffId && !rawSmId)) {
      const user = (this.state.users || []).find((u) => u.id === rawStaffId);
      const linkedSm = user?.linkedSalesmanId
        ? (this.state.salesmen || []).find((m) => m.id === user.linkedSalesmanId)
        : undefined;
      const rule =
        opts?.ruleOverride ||
        extractEmployeeCommissionRule(
          user && (user.commissionType || user.commissionRate || user.fixedAmountPerItem || user.commissionPerBlock)
            ? user
            : linkedSm || user
        );
      return computeSaleCommissionSnapshot(sale, {
        type: 'staff',
        id: rawStaffId,
        name: user?.name || sale.assignedStaffName || sale.salesmanName || 'Staff',
        rule,
        statusOverride: opts?.statusOverride,
      });
    }

    if (rawSmId) {
      const sm = (this.state.salesmen || []).find((m) => m.id === rawSmId);
      const linkedUsr = sm?.linkedUserId
        ? (this.state.users || []).find((u) => u.id === sm.linkedUserId)
        : undefined;
      const rule =
        opts?.ruleOverride ||
        extractEmployeeCommissionRule(sm || linkedUsr);
      return computeSaleCommissionSnapshot(sale, {
        type: 'field_agent',
        id: rawSmId,
        name: sm?.name || sale.salesmanName || 'Field Agent',
        rule,
        statusOverride: opts?.statusOverride,
      });
    }

    return computeSaleCommissionSnapshot(sale, {
      type: 'none',
      id: '__not_assigned__',
      name: 'Not Assigned',
      rule: opts?.ruleOverride || extractEmployeeCommissionRule(null),
      statusOverride: opts?.statusOverride || 'unassigned',
    });
  }

  public freezeLegacyCommissionSnapshotsForEmployee(
    entityType: 'staff' | 'field_agent',
    entityId: string,
    prevRule: StaffCommissionRule,
    employeeName: string,
    linkedOtherId?: string
  ): void {
    let changed = false;
    const invoiceSnapshots = new Map<string, SaleCommissionSnapshot>();

    this.state.sales = (this.state.sales || []).map((s) => {
      if (s.commissionSnapshot) return s;
      const matchesPrimary =
        s.salesmanId === entityId || s.assignedStaffId === entityId;
      const matchesLinked =
        Boolean(linkedOtherId) &&
        (s.salesmanId === linkedOtherId || s.assignedStaffId === linkedOtherId);
      if (!matchesPrimary && !matchesLinked) return s;

      const snap = computeSaleCommissionSnapshot(s, {
        type:
          s.assignmentMode === 'staff' || (s.assignedStaffId && !s.salesmanId)
            ? 'staff'
            : entityType,
        id: s.salesmanId || s.assignedStaffId || entityId,
        name: s.assignedStaffName || s.salesmanName || employeeName,
        rule: prevRule,
      });
      changed = true;
      invoiceSnapshots.set(s.invoiceNumber, snap);
      return { ...s, commissionSnapshot: snap };
    });

    if (changed && invoiceSnapshots.size > 0) {
      this.state.invoices = (this.state.invoices || []).map((inv) => {
        const snap = invoiceSnapshots.get(inv.invoiceNumber);
        return snap ? { ...inv, commissionSnapshot: snap } : inv;
      });
    }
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
    if (!this.isSuperAdmin() || updates.shopId === 'all') {
      delete updates.shopId;
    }

    const ruleFieldsChanged =
      updates.commissionType !== undefined ||
      updates.commissionRate !== undefined ||
      updates.profitBlockSize !== undefined ||
      updates.commissionPerBlock !== undefined ||
      updates.fixedAmountPerItem !== undefined ||
      updates.eligibleCategories !== undefined ||
      updates.excludedProductIds !== undefined ||
      updates.itemRates !== undefined;

    if (ruleFieldsChanged) {
      const prevRule = extractEmployeeCommissionRule(list[idx]);
      this.freezeLegacyCommissionSnapshotsForEmployee(
        'field_agent',
        id,
        prevRule,
        list[idx].name,
        list[idx].linkedUserId
      );
    }

    const updated: Salesman = {
      ...list[idx],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    this.state.salesmen = [...list.slice(0, idx), updated, ...list.slice(idx + 1)];

    // Mirror compensation changes back to linked UserStaff if linked
    if (updated.linkedUserId && (ruleFieldsChanged || updates.monthlySalary !== undefined)) {
      this.state.users = (this.state.users || []).map((u) =>
        u.id === updated.linkedUserId
          ? {
              ...u,
              monthlySalary: updated.monthlySalary,
              commissionType: updated.commissionType,
              commissionRate: updated.commissionRate,
              profitBlockSize: updated.profitBlockSize,
              commissionPerBlock: updated.commissionPerBlock,
              fixedAmountPerItem: updated.fixedAmountPerItem,
              eligibleCategories: updated.eligibleCategories,
              excludedProductIds: updated.excludedProductIds,
              itemRates: updated.itemRates,
              updatedAt: new Date().toISOString(),
            }
          : u
      );
      this.state.staff = this.state.users;
    }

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

    // Safety check: verify if historical sales exist with this salesman (respect shopId when falling back to name)
    const smShopId = salesman.shopId || this.getActiveShopId() || 'branch_1';
    const hasSales = this.state.sales.some((s) => {
      if (s.salesmanId === id) return true;
      const lowerName = (s.salesmanName || '').trim().toLowerCase();
      if (
        !s.salesmanId &&
        lowerName &&
        lowerName !== 'not assigned' &&
        lowerName !== 'owner / admin' &&
        lowerName !== 'owner' &&
        lowerName !== 'admin' &&
        lowerName === salesman.name.trim().toLowerCase()
      ) {
        return (s.shopId || 'branch_1') === smShopId;
      }
      return false;
    });

    if (hasSales) {
      return {
        success: false,
        error: `Cannot delete "${salesman.name}" because historical sales invoices are linked to this salesman. Deactivate the salesman instead to preserve accounting and audit records.`,
      };
    }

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

    const cleanAmount = Number(Number(data.amount).toFixed(3));
    if (isNaN(cleanAmount) || cleanAmount <= 0) {
      throw new Error('Handover amount must be greater than 0.000 BHD.');
    }

    const stats = this.getSalesmanStats(salesmanId);
    if (cleanAmount > stats.currentHandCash + 0.0005) {
      throw new Error(
        `Handover amount (${formatBHD(cleanAmount)}) exceeds salesman's available hand cash (${formatBHD(stats.currentHandCash)}).`
      );
    }

    const nowStr = data.date || new Date().toISOString().replace('T', ' ').slice(0, 16);
    const handover: CashHandover = {
      id: generateStableUniqueId('hand'),
      salesmanId,
      salesmanName: salesman.name,
      amount: cleanAmount,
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
    if (!this.isItemAccessible(salesman.shopId)) {
      throw new Error('Forbidden: Access denied to salesman from another shop');
    }

    const currentHandovers = salesman.handovers || salesman.remittances || [];
    const idx = currentHandovers.findIndex((h) => h.id === handoverId);
    if (idx === -1) throw new Error('Cash handover record not found');

    const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
    const existing = currentHandovers[idx];
    let nextAmount = existing.amount;
    if (updates.amount !== undefined) {
      const cleanAmount = Number(Number(updates.amount).toFixed(3));
      if (isNaN(cleanAmount) || cleanAmount <= 0) {
        throw new Error('Handover amount must be greater than 0.000 BHD.');
      }
      const stats = this.getSalesmanStats(salesmanId);
      const maxAllowed = Number((stats.currentHandCash + (existing.amount || 0)).toFixed(3));
      if (cleanAmount > maxAllowed + 0.0005) {
        throw new Error(
          `Corrected handover amount (${formatBHD(cleanAmount)}) exceeds salesman's available hand cash (${formatBHD(maxAllowed)}).`
        );
      }
      nextAmount = cleanAmount;
    }

    const updated: CashHandover = {
      ...existing,
      amount: nextAmount,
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
    if (!this.isItemAccessible(salesman.shopId)) {
      throw new Error('Forbidden: Access denied to salesman from another shop');
    }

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

  public calculateStaffCommission(
    salesman: Pick<
      Salesman,
      'commissionType' | 'commissionRate' | 'profitBlockSize' | 'commissionPerBlock' | 'monthlySalary'
    >,
    actualGrossProfit: number
  ): StaffCommissionResult {
    return calculateStaffProfitCommission(salesman, actualGrossProfit);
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
        commissionInfo: {
          commissionType: 'none' as StaffCommissionType,
          actualGrossProfit: 0,
          earnedCommission: 0,
          monthlySalary: 0,
          description: 'No staff record',
        },
        earnedCommission: 0,
        monthlySalary: 0,
      };
    }

    const nameLower = salesman.name.trim().toLowerCase();
    const smShopId = salesman.shopId || 'branch_1';
    const scopedState = this.getState();
    const isSentinelStaffLabel = (val?: string) => {
      const l = (val || '').trim().toLowerCase();
      return l === 'not assigned' || l === 'owner / admin' || l === 'owner' || l === 'admin';
    };
    const allSalesmanSales = scopedState.sales.filter(
      (s) =>
        s.status !== 'refunded' &&
        s.assignmentMode !== 'staff' &&
        (s.salesmanId === salesmanId ||
          (salesman.linkedUserId &&
            s.assignedStaffId === salesman.linkedUserId &&
            s.assignmentMode === 'field_agent') ||
          (!s.salesmanId &&
            !s.assignedStaffId &&
            (s.shopId || 'branch_1') === smShopId &&
            s.salesmanName &&
            !isSentinelStaffLabel(s.salesmanName) &&
            s.salesmanName.trim().toLowerCase() === nameLower))
    );

    const matchesPeriod = dateFilter
      ? this.getPeriodBounds(dateFilter).matchesDateFilter
      : () => true;

    const sales = dateFilter
      ? allSalesmanSales.filter((s) => matchesPeriod(s.date || s.createdAt))
      : allSalesmanSales;

    // Track subsequent customer due settlements (collected at Shop Counter/Bank via settleCustomerDue)
    // so they are NEVER double-counted into Salesman Hand Cash.
    const subsequentSettlementsByInvoice = new Map<string, number>();
    (scopedState.payments || []).forEach((p) => {
      if (p.type === 'customer_receipt' && p.referenceType === 'account_settlement') {
        const allocs = (p as any).invoiceAllocations as Array<{ invoiceNumber: string; amount: number }> | undefined;
        if (Array.isArray(allocs) && allocs.length > 0) {
          allocs.forEach((a) => {
            if (a.invoiceNumber && a.amount > 0) {
              const cur = subsequentSettlementsByInvoice.get(a.invoiceNumber) || 0;
              subsequentSettlementsByInvoice.set(a.invoiceNumber, Number((cur + a.amount).toFixed(3)));
            }
          });
        } else if (p.referenceInvoice) {
          const cur = subsequentSettlementsByInvoice.get(p.referenceInvoice) || 0;
          subsequentSettlementsByInvoice.set(p.referenceInvoice, Number((cur + (p.amount || 0)).toFixed(3)));
        }
      }
    });

    const getCheckoutCashCollectedForSale = (s: Sale): number => {
      // Staff-workflow sales ALWAYS route cash to Main Shop Cash Drawer, never Field Agent Hand Cash
      if (s.assignmentMode === 'staff' || s.isFieldSale === false) {
        return 0;
      }
      const subsequentPaid = subsequentSettlementsByInvoice.get(s.invoiceNumber) || 0;
      const checkoutPaid = Math.max(0, Number(((s.paidAmount || 0) - subsequentPaid).toFixed(3)));
      const directCheckoutPaid = Math.max(0, Number((checkoutPaid - (s.advanceAmountUsed || 0)).toFixed(3)));

      if (s.paymentMethod === 'cash') {
        return directCheckoutPaid;
      }
      if (s.paymentMethod === 'split' && s.splitDetails?.cash) {
        return Math.max(0, Number(Math.min(directCheckoutPaid, s.splitDetails.cash || 0).toFixed(3)));
      }
      return 0;
    };

    const totalInvoices = sales.length;
    const totalSales = Number(sales.reduce((sum, s) => sum + (s.grandTotal || 0), 0).toFixed(3));

    const cashSales = Number(
      sales
        .filter((s) => s.paymentMethod === 'cash' && (!s.dueAmount || s.dueAmount === 0))
        .reduce((sum, s) => sum + (s.grandTotal || 0), 0)
        .toFixed(3)
    );

    const dueSales = Number(
      sales
        .filter((s) => s.paymentMethod === 'customer_credit' || (s.dueAmount > 0 && s.paidAmount === 0))
        .reduce((sum, s) => sum + (s.grandTotal || 0), 0)
        .toFixed(3)
    );

    const partialSales = Number(
      sales
        .filter((s) => s.dueAmount > 0 && s.paidAmount > 0)
        .reduce((sum, s) => sum + (s.grandTotal || 0), 0)
        .toFixed(3)
    );

    const paidCollected = Number(
      sales.reduce((sum, s) => sum + (s.paidAmount || 0), 0).toFixed(3)
    );
    const dueBalance = Number(
      sales.reduce((sum, s) => sum + (s.dueAmount || 0), 0).toFixed(3)
    );

    const cashCollected = Number(
      sales.reduce((sum, s) => sum + getCheckoutCashCollectedForSale(s), 0).toFixed(3)
    );

    const allTimeCashCollected = Number(
      allSalesmanSales.reduce((sum, s) => sum + getCheckoutCashCollectedForSale(s), 0).toFixed(3)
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

    const currentHandCash = Number(
      Math.max(0, openingHandCash + allTimeCashCollected - allTimeHandovers).toFixed(3)
    );

    const totalCost = Number(
      sales.reduce((sum, s) => sum + getSaleCost(s), 0).toFixed(3)
    );

    const grossProfit = Number(
      sales.reduce((sum, s) => sum + getSaleProfit(s), 0).toFixed(3)
    );

    // Combine frozen historical snapshots + legacy un-snapshotted sales without altering legacy behavior
    const snapSales = sales.filter(
      (s) =>
        s.commissionSnapshot &&
        s.commissionSnapshot.assigneeType !== 'owner_admin' &&
        s.commissionSnapshot.assigneeType !== 'none'
    );
    const legacySales = sales.filter((s) => !s.commissionSnapshot);

    const snapCommission = Number(
      snapSales.reduce((sum, s) => sum + (s.commissionSnapshot?.earnedCommission || 0), 0).toFixed(3)
    );
    const legacyProfit = Number(
      legacySales.reduce((sum, s) => sum + getSaleProfit(s), 0).toFixed(3)
    );
    const legacyRev = Number(
      legacySales.reduce((sum, s) => sum + (s.grandTotal || 0), 0).toFixed(3)
    );
    const legacyQty = legacySales.reduce(
      (sum, s) =>
        sum + (s.items || []).reduce((q, it) => q + (Number(it.quantity) || 0), 0),
      0
    );
    const hasFilterRules =
      (salesman.eligibleCategories && salesman.eligibleCategories.length > 0) ||
      (salesman.excludedProductIds && salesman.excludedProductIds.length > 0) ||
      (salesman.itemRates && Object.keys(salesman.itemRates).length > 0);
    let legacyEarned = 0;
    if (legacySales.length > 0) {
      if (hasFilterRules) {
        const rule = extractEmployeeCommissionRule(salesman);
        legacyEarned = Number(
          legacySales
            .reduce(
              (sum, s) =>
                sum +
                computeSaleCommissionSnapshot(s, {
                  type: 'field_agent',
                  id: salesman.id,
                  name: salesman.name,
                  rule,
                }).earnedCommission,
              0
            )
            .toFixed(3)
        );
      } else {
        legacyEarned = calculateStaffProfitCommission(salesman, legacyProfit, legacyRev, legacyQty).earnedCommission;
      }
    }

    const combinedEarned = Number((snapCommission + legacyEarned).toFixed(3));
    const baseCommissionInfo = calculateStaffProfitCommission(
      salesman,
      grossProfit,
      totalSales,
      sales.reduce((sum, s) => sum + (s.items || []).reduce((q, it) => q + (Number(it.quantity) || 0), 0), 0)
    );
    const commissionInfo: StaffCommissionResult = {
      ...baseCommissionInfo,
      earnedCommission: combinedEarned,
    };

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
      commissionInfo,
      earnedCommission: combinedEarned,
      monthlySalary: commissionInfo.monthlySalary,
    };
  }

  // ==========================================
  // STAFF DIRECTORY, SALES HISTORY & COMMISSION ENGINE
  // ==========================================

  public getEligibleShopStaff(shopId?: string): UserStaff[] {
    const activeShop = shopId || this.getActiveShopId();
    const targetShop = !activeShop || activeShop === 'all' ? 'branch_1' : activeShop;
    const isSuperAll = !shopId && this.isSuperAdmin() && activeShop === 'all';
    return (this.state.users || []).filter((u) => {
      if (!u || (u as any).isDeleted || u.active === false) return false;
      const role = normalizeUserRole(u.role);
      const email = (u.email || '').trim().toLowerCase();
      if (role === 'super_admin' || isSuperAdminIdentityEmail(email)) return false;
      if (role === 'admin') return false;
      if (!isSuperAll && (u.shopId || 'branch_1') !== targetShop) return false;
      return true;
    });
  }

  public getAllShopStaffForManagement(shopId?: string): UserStaff[] {
    const activeShop = shopId || this.getActiveShopId();
    const targetShop = !activeShop || activeShop === 'all' ? 'branch_1' : activeShop;
    const isSuperAll = !shopId && this.isSuperAdmin() && activeShop === 'all';
    return (this.state.users || []).filter((u) => {
      if (!u || (u as any).isDeleted) return false;
      const role = normalizeUserRole(u.role);
      const email = (u.email || '').trim().toLowerCase();
      if (role === 'super_admin' || isSuperAdminIdentityEmail(email)) return false;
      if (role === 'admin') return false;
      if (!isSuperAll && (u.shopId || 'branch_1') !== targetShop) return false;
      return true;
    });
  }

  private salesmanHasHistoricalRecords(smId: string, sm?: Salesman): boolean {
    if ((this.state.sales || []).some((s) => s.salesmanId === smId)) return true;
    const targetSm = sm || (this.state.salesmen || []).find((m) => m.id === smId);
    if (targetSm) {
      if ((targetSm.handovers && targetSm.handovers.length > 0) || (targetSm.remittances && targetSm.remittances.length > 0)) {
        return true;
      }
      if ((targetSm.openingBalance || 0) > 0) return true;
    }
    if ((this.state.staff_commission_payments || []).some((p) => p.salesmanId === smId)) return true;
    if (
      (this.state.staff_commission_adjustments || []).some(
        (a) => a.employeeId === smId || a.linkedSalesmanId === smId
      )
    ) {
      return true;
    }
    return false;
  }

  private cleanupDisabledFieldAgentLink(staffUserId: string): void {
    const user = (this.state.users || []).find((u) => u.id === staffUserId);
    if (!user) return;
    const nowIso = new Date().toISOString();
    const matchedSalesmen = (this.state.salesmen || []).filter(
      (m) => m.id === user.linkedSalesmanId || m.linkedUserId === staffUserId
    );
    const preservedIds = new Set<string>(user.historicalSalesmanIds || []);
    const idsToRemove = new Set<string>();

    matchedSalesmen.forEach((sm) => {
      if (this.salesmanHasHistoricalRecords(sm.id, sm)) {
        preservedIds.add(sm.id);
      } else {
        idsToRemove.add(sm.id);
      }
    });

    if (idsToRemove.size > 0) {
      matchedSalesmen
        .filter((sm) => idsToRemove.has(sm.id))
        .forEach((sm) => {
          const smShopId = sm.shopId || user.shopId || 'branch_1';
          const cleanPhone = sm.phone ? sm.phone.replace(/\D/g, '') : undefined;
          this.recordDeletion({
            id: sm.id,
            collection: 'salesmen',
            shopId: smShopId,
            secondaryKey: cleanPhone
              ? `${smShopId}_${cleanPhone}`
              : sm.name
              ? `${smShopId}_${sm.name.trim().toLowerCase()}`
              : undefined,
          });
        });
    }

    this.state.salesmen = (this.state.salesmen || [])
      .filter((m) => !idsToRemove.has(m.id))
      .map((m) => {
        if (preservedIds.has(m.id) && (m.id === user.linkedSalesmanId || m.linkedUserId === staffUserId)) {
          return {
            ...m,
            active: false,
            dualRoleDisabled: true,
            updatedAt: nowIso,
          };
        }
        return m;
      });

    const historicalList = Array.from(preservedIds);
    this.state.users = (this.state.users || []).map((u) => {
      if (u.id !== staffUserId) return u;
      const next: UserStaff = {
        ...u,
        alsoEnableAsFieldAgent: false,
        updatedAt: nowIso,
      };
      delete next.linkedSalesmanId;
      if (historicalList.length > 0) {
        next.historicalSalesmanIds = historicalList;
      }
      return next;
    });
    this.state.staff = this.state.users;
  }

  public linkStaffToFieldAgent(
    staffUserId: string,
    enable: boolean,
    existingSalesmanId?: string
  ): { user: UserStaff; salesman?: Salesman } {
    const user = (this.state.users || []).find((u) => u.id === staffUserId);
    if (!user) throw new Error('Staff user not found');
    if (!this.isItemAccessible(user.shopId)) {
      throw new Error('Forbidden: Access denied to staff from another shop');
    }

    const userShop = user.shopId || 'branch_1';
    const nowIso = new Date().toISOString();

    if (!enable) {
      this.cleanupDisabledFieldAgentLink(staffUserId);
      this.persist();
      const updatedUser = (this.state.users || []).find((u) => u.id === staffUserId) || {
        ...user,
        alsoEnableAsFieldAgent: false,
        linkedSalesmanId: undefined,
      };
      return { user: updatedUser, salesman: undefined };
    }

    let targetSm: Salesman | undefined;
    const candidateIds = [
      existingSalesmanId,
      user.linkedSalesmanId,
      ...(user.historicalSalesmanIds || []),
    ].filter(Boolean) as string[];

    for (const cid of candidateIds) {
      const found = (this.state.salesmen || []).find(
        (m) => m.id === cid && (m.shopId || 'branch_1') === userShop && !(m as any).isDeleted
      );
      if (found) {
        targetSm = found;
        break;
      }
    }

    if (!targetSm) {
      targetSm = (this.state.salesmen || []).find(
        (m) =>
          (m.shopId || 'branch_1') === userShop &&
          !(m as any).isDeleted &&
          m.linkedUserId === staffUserId
      );
    }

    if (!targetSm) {
      const cleanPhone = (user.phone || '').replace(/\D/g, '');
      const cleanName = (user.name || '').trim().toLowerCase();
      targetSm = (this.state.salesmen || []).find((m) => {
        if ((m as any).isDeleted) return false;
        if ((m.shopId || 'branch_1') !== userShop) return false;
        if (m.linkedUserId && m.linkedUserId !== staffUserId) return false;
        return (
          (cleanPhone && (m.phone || '').replace(/\D/g, '') === cleanPhone) ||
          (cleanName && m.name.trim().toLowerCase() === cleanName)
        );
      });
    }

    if (targetSm) {
      targetSm = this.updateSalesman(targetSm.id, {
        active: user.active !== false,
        dualRoleDisabled: false,
        linkedUserId: staffUserId,
        name: targetSm.name || user.name,
        phone: targetSm.phone || user.phone || '',
        email: targetSm.email || user.email,
        monthlySalary: user.monthlySalary ?? targetSm.monthlySalary ?? 0,
        commissionType: user.commissionType ?? targetSm.commissionType ?? 'none',
        commissionRate: user.commissionRate ?? targetSm.commissionRate ?? 0,
        profitBlockSize: user.profitBlockSize ?? targetSm.profitBlockSize ?? 5,
        commissionPerBlock: user.commissionPerBlock ?? targetSm.commissionPerBlock ?? 0,
        fixedAmountPerItem: user.fixedAmountPerItem ?? targetSm.fixedAmountPerItem ?? 0,
        eligibleCategories: user.eligibleCategories ?? targetSm.eligibleCategories,
        excludedProductIds: user.excludedProductIds ?? targetSm.excludedProductIds,
        itemRates: user.itemRates ?? targetSm.itemRates,
      });
    } else {
      targetSm = this.addSalesman({
        name: user.name,
        phone: user.phone || '',
        email: user.email,
        monthlySalary: user.monthlySalary || 0,
        commissionType: user.commissionType || 'none',
        commissionRate: user.commissionRate || 0,
        profitBlockSize: user.profitBlockSize || 5,
        commissionPerBlock: user.commissionPerBlock || 0,
        fixedAmountPerItem: user.fixedAmountPerItem || 0,
        eligibleCategories: user.eligibleCategories,
        excludedProductIds: user.excludedProductIds,
        itemRates: user.itemRates,
        linkedUserId: staffUserId,
        dualRoleDisabled: false,
        active: user.active !== false,
        openingBalance: 0,
        shopId: userShop,
      });
    }

    // Deduplicate: ensure no other active Salesman record remains linked to the same staffUserId
    const extrasToClean = (this.state.salesmen || []).filter(
      (m) => m.id !== targetSm!.id && m.linkedUserId === staffUserId && !m.dualRoleDisabled
    );
    if (extrasToClean.length > 0) {
      const extraRemoveIds = new Set<string>();
      const extraArchiveIds = new Set<string>();
      extrasToClean.forEach((m) => {
        if (this.salesmanHasHistoricalRecords(m.id, m)) {
          extraArchiveIds.add(m.id);
        } else {
          extraRemoveIds.add(m.id);
        }
      });
      this.state.salesmen = (this.state.salesmen || [])
        .filter((m) => !extraRemoveIds.has(m.id))
        .map((m) =>
          extraArchiveIds.has(m.id) ? { ...m, active: false, dualRoleDisabled: true, updatedAt: nowIso } : m
        );
    }

    this.state.users = (this.state.users || []).map((u) =>
      u.id === staffUserId
        ? {
            ...u,
            alsoEnableAsFieldAgent: true,
            linkedSalesmanId: targetSm!.id,
            updatedAt: nowIso,
          }
        : u
    );
    this.state.staff = this.state.users;
    this.persist();

    const updatedUser = (this.state.users || []).find((u) => u.id === staffUserId) || user;
    return { user: updatedUser, salesman: targetSm };
  }

  public getStaffSalesStats(
    staffUserId: string,
    dateFilter?: {
      preset?: 'today' | 'yesterday' | 'this_week' | 'week' | 'this_month' | 'month' | 'this_year' | 'year' | 'all' | 'custom';
      startDate?: string;
      endDate?: string;
    }
  ) {
    const user = (this.state.users || []).find((u) => u.id === staffUserId);
    if (!user) {
      return {
        user: null,
        sales: [] as Sale[],
        refundedSales: [] as Sale[],
        totalInvoices: 0,
        grossSales: 0,
        totalDiscounts: 0,
        netSales: 0,
        totalSales: 0,
        cashSales: 0,
        cardSales: 0,
        benefitPaySales: 0,
        dueSales: 0,
        partialSales: 0,
        paidCollected: 0,
        dueBalance: 0,
        totalCost: 0,
        grossProfit: 0,
        earnedCommission: 0,
        monthlySalary: 0,
        commissionInfo: extractEmployeeCommissionRule(null),
        itemBreakdown: [] as Array<SaleItemCommissionSnapshot & { invoiceNumber: string; saleDate: string; customerName: string; paymentMethod: string }>,
        staffWorkflowSalesCount: 0,
        fieldWorkflowSalesCount: 0,
      };
    }

    const userShopId = user.shopId || 'branch_1';
    const linkedSmId = user.linkedSalesmanId;
    const scopedState = this.getState();
    const matchedSalesmanIds = new Set<string>(
      [linkedSmId, ...(user.historicalSalesmanIds || [])].filter(Boolean) as string[]
    );
    (scopedState.salesmen || []).forEach((m) => {
      if ((m.shopId || 'branch_1') === userShopId && m.linkedUserId === staffUserId) {
        matchedSalesmanIds.add(m.id);
      }
    });

    // Deduplicated across both Staff workflow sales and linked/historical Field Agent sales for this employee
    const seenIds = new Set<string>();
    const allAssignedSales: Sale[] = [];
    (scopedState.sales || []).forEach((s) => {
      if ((s.shopId || 'branch_1') !== userShopId) return;
      const matchesStaff = s.assignedStaffId === staffUserId;
      const matchesLinkedAgent = Boolean(s.salesmanId && matchedSalesmanIds.has(s.salesmanId));
      if (!matchesStaff && !matchesLinkedAgent) return;
      const key = s.id || s.invoiceNumber;
      if (seenIds.has(key)) return;
      seenIds.add(key);
      allAssignedSales.push(s);
    });

    const matchesPeriod = dateFilter
      ? this.getPeriodBounds(dateFilter).matchesDateFilter
      : () => true;

    const periodAllSales = dateFilter
      ? allAssignedSales.filter((s) => matchesPeriod(s.date || s.createdAt))
      : allAssignedSales;

    const sales = periodAllSales.filter((s) => s.status !== 'refunded');
    const refundedSales = periodAllSales.filter((s) => s.status === 'refunded');

    const totalInvoices = sales.length;
    const netSales = Number(sales.reduce((sum, s) => sum + (s.grandTotal || 0), 0).toFixed(3));
    const totalDiscounts = Number(sales.reduce((sum, s) => sum + (s.discount || 0), 0).toFixed(3));
    const grossSales = Number((netSales + totalDiscounts).toFixed(3));
    const paidCollected = Number(sales.reduce((sum, s) => sum + (s.paidAmount || 0), 0).toFixed(3));
    const dueBalance = Number(sales.reduce((sum, s) => sum + (s.dueAmount || 0), 0).toFixed(3));

    const cashSales = Number(
      sales
        .filter((s) => s.paymentMethod === 'cash')
        .reduce((sum, s) => sum + (s.paidAmount || 0), 0)
        .toFixed(3)
    );
    const cardSales = Number(
      sales
        .filter((s) => s.paymentMethod === 'card')
        .reduce((sum, s) => sum + (s.paidAmount || 0), 0)
        .toFixed(3)
    );
    const benefitPaySales = Number(
      sales
        .filter((s) => s.paymentMethod === 'benefit_pay')
        .reduce((sum, s) => sum + (s.paidAmount || 0), 0)
        .toFixed(3)
    );
    const dueSales = Number(
      sales
        .filter((s) => s.paymentMethod === 'customer_credit' || (s.dueAmount > 0 && s.paidAmount === 0))
        .reduce((sum, s) => sum + (s.grandTotal || 0), 0)
        .toFixed(3)
    );
    const partialSales = Number(
      sales
        .filter((s) => s.dueAmount > 0 && s.paidAmount > 0)
        .reduce((sum, s) => sum + (s.grandTotal || 0), 0)
        .toFixed(3)
    );

    const totalCost = Number(sales.reduce((sum, s) => sum + getSaleCost(s), 0).toFixed(3));
    const grossProfit = Number(sales.reduce((sum, s) => sum + getSaleProfit(s), 0).toFixed(3));

    const linkedSm = linkedSmId ? (this.state.salesmen || []).find((m) => m.id === linkedSmId) : undefined;
    const rule = extractEmployeeCommissionRule(
      user.commissionType || user.commissionRate || user.fixedAmountPerItem || user.commissionPerBlock
        ? user
        : linkedSm || user
    );

    const itemBreakdown: Array<
      SaleItemCommissionSnapshot & {
        invoiceNumber: string;
        saleDate: string;
        customerName: string;
        paymentMethod: string;
      }
    > = [];
    let earnedCommission = 0;

    sales.forEach((s) => {
      const snap =
        s.commissionSnapshot && s.commissionSnapshot.status !== 'unassigned'
          ? s.commissionSnapshot
          : computeSaleCommissionSnapshot(s, {
              type: 'staff',
              id: user.id,
              name: user.name,
              rule,
            });
      earnedCommission += snap.earnedCommission || 0;
      const saleDate = String(s.date || s.createdAt || '').split(' ')[0].split('T')[0];
      (snap.itemBreakdown || []).forEach((it) => {
        itemBreakdown.push({
          ...it,
          invoiceNumber: s.invoiceNumber,
          saleDate,
          customerName: s.customerName || 'Walk-in Customer',
          paymentMethod: s.paymentMethod || 'cash',
        });
      });
    });

    earnedCommission = Number(earnedCommission.toFixed(3));
    const monthlySalary =
      typeof user.monthlySalary === 'number' && user.monthlySalary > 0
        ? Number(user.monthlySalary.toFixed(3))
        : 0;

    const staffWorkflowSalesCount = sales.filter((s) => s.assignmentMode !== 'field_agent' && !s.isFieldSale).length;
    const fieldWorkflowSalesCount = sales.length - staffWorkflowSalesCount;

    return {
      user,
      sales,
      refundedSales,
      totalInvoices,
      grossSales,
      totalDiscounts,
      netSales,
      totalSales: netSales,
      cashSales,
      cardSales,
      benefitPaySales,
      dueSales,
      partialSales,
      paidCollected,
      dueBalance,
      totalCost,
      grossProfit,
      earnedCommission,
      monthlySalary,
      commissionInfo: rule,
      itemBreakdown,
      staffWorkflowSalesCount,
      fieldWorkflowSalesCount,
    };
  }

  public getStaffCommissionAdjustments(
    employeeKeyOrId?: string,
    month?: string
  ): StaffCommissionAdjustment[] {
    const activeShopId = this.getActiveShopId();
    const isSuperAll = this.isSuperAdmin() && (!activeShopId || activeShopId === 'all');
    return (this.state.staff_commission_adjustments || [])
      .filter((a) => {
        if (a.isDeleted) return false;
        const matchShop = isSuperAll
          ? true
          : (a.shopId || 'branch_1') === (activeShopId || 'branch_1');
        const matchEmp =
          !employeeKeyOrId ||
          a.employeeKey === employeeKeyOrId ||
          a.employeeId === employeeKeyOrId ||
          a.linkedSalesmanId === employeeKeyOrId ||
          a.linkedUserId === employeeKeyOrId;
        const matchMonth = !month || a.month === month;
        return matchShop && matchEmp && matchMonth;
      })
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }

  public addStaffCommissionAdjustment(data: {
    employeeKey: string;
    employeeType: 'staff' | 'field_agent';
    employeeId: string;
    employeeName: string;
    linkedSalesmanId?: string;
    linkedUserId?: string;
    month: string;
    adjustmentType: 'bonus' | 'deduction';
    amount: number;
    reason: string;
    date?: string;
    shopId?: string;
  }): StaffCommissionAdjustment {
    const cleanAmount = Number(Number(data.amount || 0).toFixed(3));
    if (isNaN(cleanAmount) || cleanAmount <= 0) {
      throw new Error('Adjustment amount must be greater than 0.000 BHD.');
    }
    const cleanReason = (data.reason || '').trim();
    if (!cleanReason) {
      throw new Error('Adjustment reason is required for the audit log.');
    }
    const activeShop = this.getActiveShopId();
    const rawShop = data.shopId && data.shopId !== 'all' ? data.shopId : undefined;
    const assignedShopId = this.isSuperAdmin()
      ? (rawShop || this.resolveNewItemShopId())
      : (activeShop && activeShop !== 'all' ? activeShop : this.resolveNewItemShopId());

    const nowIso = new Date().toISOString();
    const actor = this.getActiveUser();
    const entry: StaffCommissionAdjustment = {
      id: generateStableUniqueId('sca'),
      shopId: assignedShopId,
      employeeKey: data.employeeKey,
      employeeType: data.employeeType,
      employeeId: data.employeeId,
      employeeName: data.employeeName,
      linkedSalesmanId: data.linkedSalesmanId,
      linkedUserId: data.linkedUserId,
      month: data.month,
      adjustmentType: data.adjustmentType,
      amount: cleanAmount,
      reason: cleanReason,
      date: data.date || nowIso.slice(0, 10),
      createdById: actor?.id,
      createdByName: actor?.name,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.state.staff_commission_adjustments = [
      entry,
      ...(this.state.staff_commission_adjustments || []),
    ];
    this.persist();
    return entry;
  }

  public deleteStaffCommissionAdjustment(id: string): { success: boolean; error?: string } {
    const list = this.state.staff_commission_adjustments || [];
    const item = list.find((a) => a.id === id);
    if (!item) return { success: false, error: 'Adjustment not found' };
    if (!this.isItemAccessible(item.shopId)) {
      return { success: false, error: 'Forbidden: Access denied' };
    }
    this.recordDeletion({
      id: item.id,
      collection: 'staff_commission_adjustments',
      shopId: item.shopId || this.getActiveShopId() || 'branch_1',
    });
    this.state.staff_commission_adjustments = list.filter((a) => a.id !== id);
    this.persist();
    return { success: true };
  }

  // ==========================================
  // STAFF MONTHLY SALARY & COMMISSION REPORT
  // ==========================================

  public getStaffCommissionPayments(salesmanId?: string, month?: string): StaffCommissionPayment[] {
    const activeShopId = this.getActiveShopId();
    const isSuperAll = this.isSuperAdmin() && (!activeShopId || activeShopId === 'all');
    return (this.state.staff_commission_payments || []).filter((p) => {
      const matchShop = isSuperAll
        ? true
        : (p.shopId || 'branch_1') === (activeShopId || 'branch_1');
      const matchEmployee =
        !salesmanId || p.salesmanId === salesmanId || p.staffUserId === salesmanId;
      const matchMonth = !month || p.month === month;
      return matchShop && matchEmployee && matchMonth;
    });
  }

  public addStaffCommissionPayment(
    data: Omit<StaffCommissionPayment, 'id' | 'createdAt' | 'updatedAt' | 'shopId'> & { id?: string; shopId?: string }
  ): StaffCommissionPayment {
    const linkedSalesman = (this.state.salesmen || []).find((s) => s.id === data.salesmanId);
    const linkedStaff = data.staffUserId
      ? (this.state.users || []).find((u) => u.id === data.staffUserId)
      : undefined;
    const rawShopId =
      (data.shopId && data.shopId !== 'all' ? data.shopId : undefined) ||
      (linkedSalesman?.shopId && linkedSalesman.shopId !== 'all' ? linkedSalesman.shopId : undefined) ||
      (linkedStaff?.shopId && linkedStaff.shopId !== 'all' ? linkedStaff.shopId : undefined);
    const activeShop = this.getActiveShopId();
    const assignedShopId = this.isSuperAdmin()
      ? (rawShopId || this.resolveNewItemShopId())
      : (activeShop && activeShop !== 'all' ? activeShop : this.resolveNewItemShopId());

    const cleanAmount = Number(Number(data.amount || 0).toFixed(3));
    if (isNaN(cleanAmount) || cleanAmount <= 0) {
      throw new Error('Payment amount must be greater than 0.000 BHD.');
    }

    const nowIso = new Date().toISOString();
    const newPayment: StaffCommissionPayment = {
      ...data,
      paymentCategory: data.paymentCategory || 'commission',
      id: data.id || generateStableUniqueId('scp'),
      shopId: assignedShopId,
      amount: cleanAmount,
      paymentDate: data.paymentDate || nowIso.slice(0, 10),
      paidById: data.paidById || this.getActiveUser()?.id,
      paidByName: data.paidByName || this.getActiveUser()?.name,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.state.staff_commission_payments = [
      newPayment,
      ...(this.state.staff_commission_payments || []),
    ];
    this.persist();
    return newPayment;
  }

  public deleteStaffCommissionPayment(id: string): { success: boolean; error?: string } {
    const list = this.state.staff_commission_payments || [];
    const item = list.find((p) => p.id === id);
    if (!item) return { success: false, error: 'Payment not found' };
    if (!this.isItemAccessible(item.shopId)) {
      return { success: false, error: 'Forbidden: Access denied' };
    }

    this.recordDeletion({
      id: item.id,
      collection: 'staff_commission_payments',
      shopId: item.shopId || this.getActiveShopId() || 'branch_1',
    });

    this.state.staff_commission_payments = list.filter((p) => p.id !== id);
    this.persist();
    return { success: true };
  }

  public getStaffMonthlyCommissionReport(month: string, filterSalesmanId?: string) {
    const [yearStr, monthStr] = month.split('-');
    const year = parseInt(yearStr, 10) || new Date().getFullYear();
    const mon = parseInt(monthStr, 10) || (new Date().getMonth() + 1);

    const startDate = `${year}-${String(mon).padStart(2, '0')}-01`;
    const lastDay = new Date(year, mon, 0).getDate();
    const endDate = `${year}-${String(mon).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

    const salesmen = this.getSalesmen().filter((sm) => {
      if (!this.isItemAccessible(sm.shopId)) return false;
      if (!this.isVisibleFieldAgentDirectoryRecord(sm)) return false;
      if (filterSalesmanId && filterSalesmanId !== 'all') {
        return sm.id === filterSalesmanId;
      }
      return true;
    });

    const allPayments = this.getStaffCommissionPayments(undefined, month);

    return salesmen.map((sm) => {
      const stats = this.getSalesmanStats(sm.id, {
        preset: 'custom',
        startDate,
        endDate,
      });

      const monthlySalary =
        typeof sm.monthlySalary === 'number' && sm.monthlySalary > 0
          ? Number(sm.monthlySalary.toFixed(3))
          : 0;

      const earnedCommission = stats.earnedCommission;

      const smPayments = allPayments.filter(
        (p) =>
          (p.salesmanId === sm.id || (sm.linkedUserId && p.staffUserId === sm.linkedUserId)) &&
          p.paymentCategory !== 'salary'
      );
      const commissionPaid = Number(
        smPayments.reduce((sum, p) => sum + (p.amount || 0), 0).toFixed(3)
      );

      const commissionUnpaid = Number(Math.max(0, earnedCommission - commissionPaid).toFixed(3));
      const totalSalaryPlusEarnedCommission = Number((monthlySalary + earnedCommission).toFixed(3));

      return {
        salesman: sm,
        month,
        startDate,
        endDate,
        monthlySalary,
        earnedCommission,
        commissionPaid,
        commissionUnpaid,
        totalSalaryPlusEarnedCommission,
        commissionInfo: stats.commissionInfo,
        stats,
        payments: smPayments,
      };
    });
  }

  public getUnifiedMonthlyPayrollReport(month: string, filterEmployeeKey?: string) {
    const [yearStr, monthStr] = month.split('-');
    const year = parseInt(yearStr, 10) || new Date().getFullYear();
    const mon = parseInt(monthStr, 10) || (new Date().getMonth() + 1);

    const startDate = `${year}-${String(mon).padStart(2, '0')}-01`;
    const lastDay = new Date(year, mon, 0).getDate();
    const endDate = `${year}-${String(mon).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    const period = { preset: 'custom' as const, startDate, endDate };

    const staffList = this.getAllShopStaffForManagement();
    const salesmenList = (this.state.salesmen || []).filter(
      (sm) => this.isItemAccessible(sm.shopId) && this.isVisibleFieldAgentDirectoryRecord(sm)
    );
    const allPayments = this.getStaffCommissionPayments(undefined, month);
    const allAdjustments = this.getStaffCommissionAdjustments(undefined, month);

    const claimedSalesmanIds = new Set<string>();
    const rows: Array<{
      employeeKey: string;
      employeeType: 'staff' | 'field_agent' | 'linked';
      user?: UserStaff;
      salesman?: Salesman;
      name: string;
      roleLabel: string;
      phone: string;
      active: boolean;
      shopId: string;
      month: string;
      startDate: string;
      endDate: string;
      monthlySalary: number;
      earnedCommission: number;
      netAdjustments: number;
      adjustedCommission: number;
      commissionPaid: number;
      salaryPaid: number;
      remainingCommission: number;
      remainingSalary: number;
      totalMonthlyPayable: number;
      totalPaid: number;
      totalRemaining: number;
      totalInvoices: number;
      totalSales: number;
      grossProfit: number;
      rule: StaffCommissionRule;
      sales: Sale[];
      payments: StaffCommissionPayment[];
      adjustments: StaffCommissionAdjustment[];
    }> = [];

    // 1. Add all Staff (merging any active linked Field Sales Agent into one deduplicated row)
    staffList.forEach((user) => {
      const linkedSm =
        user.alsoEnableAsFieldAgent && user.linkedSalesmanId
          ? salesmenList.find((m) => m.id === user.linkedSalesmanId)
          : undefined;
      if (linkedSm) claimedSalesmanIds.add(linkedSm.id);

      const employeeKey = `staff:${user.id}`;
      const stats = this.getStaffSalesStats(user.id, period);
      const monthlySalary =
        typeof user.monthlySalary === 'number' && user.monthlySalary > 0
          ? Number(user.monthlySalary.toFixed(3))
          : typeof linkedSm?.monthlySalary === 'number' && linkedSm.monthlySalary > 0
          ? Number(linkedSm.monthlySalary.toFixed(3))
          : 0;

      const adjustments = allAdjustments.filter(
        (a) =>
          a.employeeKey === employeeKey ||
          a.employeeId === user.id ||
          a.linkedUserId === user.id ||
          (linkedSm && (a.employeeId === linkedSm.id || a.linkedSalesmanId === linkedSm.id))
      );
      const netAdjustments = Number(
        adjustments
          .reduce(
            (sum, a) => sum + (a.adjustmentType === 'deduction' ? -(a.amount || 0) : (a.amount || 0)),
            0
          )
          .toFixed(3)
      );
      const adjustedCommission = Number(Math.max(0, stats.earnedCommission + netAdjustments).toFixed(3));

      const payments = allPayments.filter(
        (p) =>
          p.staffUserId === user.id ||
          p.salesmanId === employeeKey ||
          p.salesmanId === user.id ||
          (linkedSm && p.salesmanId === linkedSm.id)
      );
      const salaryPaid = Number(
        payments
          .filter((p) => p.paymentCategory === 'salary')
          .reduce((sum, p) => sum + (p.amount || 0), 0)
          .toFixed(3)
      );
      const commissionPaid = Number(
        payments
          .filter((p) => p.paymentCategory !== 'salary')
          .reduce((sum, p) => sum + (p.amount || 0), 0)
          .toFixed(3)
      );
      const remainingSalary = Number(Math.max(0, monthlySalary - salaryPaid).toFixed(3));
      const remainingCommission = Number(Math.max(0, adjustedCommission - commissionPaid).toFixed(3));
      const totalMonthlyPayable = Number((monthlySalary + adjustedCommission).toFixed(3));
      const totalPaid = Number((salaryPaid + commissionPaid).toFixed(3));
      const totalRemaining = Number((remainingSalary + remainingCommission).toFixed(3));

      rows.push({
        employeeKey,
        employeeType: linkedSm ? 'linked' : 'staff',
        user,
        salesman: linkedSm,
        name: user.name,
        roleLabel: linkedSm
          ? `${user.customRoleName || user.role} + Field Agent`
          : user.customRoleName || user.role,
        phone: user.phone || linkedSm?.phone || '-',
        active: user.active !== false,
        shopId: user.shopId || 'branch_1',
        month,
        startDate,
        endDate,
        monthlySalary,
        earnedCommission: stats.earnedCommission,
        netAdjustments,
        adjustedCommission,
        commissionPaid,
        salaryPaid,
        remainingCommission,
        remainingSalary,
        totalMonthlyPayable,
        totalPaid,
        totalRemaining,
        totalInvoices: stats.totalInvoices,
        totalSales: stats.totalSales,
        grossProfit: stats.grossProfit,
        rule: stats.commissionInfo,
        sales: stats.sales,
        payments,
        adjustments,
      });
    });

    // 2. Add standalone Field Agents not linked to a Staff user above
    salesmenList.forEach((sm) => {
      if (claimedSalesmanIds.has(sm.id)) return;
      if (sm.linkedUserId && staffList.some((u) => u.id === sm.linkedUserId)) return;

      const employeeKey = `agent:${sm.id}`;
      const stats = this.getSalesmanStats(sm.id, period);
      const monthlySalary =
        typeof sm.monthlySalary === 'number' && sm.monthlySalary > 0
          ? Number(sm.monthlySalary.toFixed(3))
          : 0;

      const adjustments = allAdjustments.filter(
        (a) =>
          a.employeeKey === employeeKey ||
          a.employeeId === sm.id ||
          a.linkedSalesmanId === sm.id
      );
      const netAdjustments = Number(
        adjustments
          .reduce(
            (sum, a) => sum + (a.adjustmentType === 'deduction' ? -(a.amount || 0) : (a.amount || 0)),
            0
          )
          .toFixed(3)
      );
      const adjustedCommission = Number(Math.max(0, stats.earnedCommission + netAdjustments).toFixed(3));

      const payments = allPayments.filter(
        (p) => p.salesmanId === sm.id || p.salesmanId === employeeKey
      );
      const salaryPaid = Number(
        payments
          .filter((p) => p.paymentCategory === 'salary')
          .reduce((sum, p) => sum + (p.amount || 0), 0)
          .toFixed(3)
      );
      const commissionPaid = Number(
        payments
          .filter((p) => p.paymentCategory !== 'salary')
          .reduce((sum, p) => sum + (p.amount || 0), 0)
          .toFixed(3)
      );
      const remainingSalary = Number(Math.max(0, monthlySalary - salaryPaid).toFixed(3));
      const remainingCommission = Number(Math.max(0, adjustedCommission - commissionPaid).toFixed(3));
      const totalMonthlyPayable = Number((monthlySalary + adjustedCommission).toFixed(3));
      const totalPaid = Number((salaryPaid + commissionPaid).toFixed(3));
      const totalRemaining = Number((remainingSalary + remainingCommission).toFixed(3));

      rows.push({
        employeeKey,
        employeeType: 'field_agent',
        salesman: sm,
        name: sm.name,
        roleLabel: 'Field Agent',
        phone: sm.phone || '-',
        active: sm.active !== false,
        shopId: sm.shopId || 'branch_1',
        month,
        startDate,
        endDate,
        monthlySalary,
        earnedCommission: stats.earnedCommission,
        netAdjustments,
        adjustedCommission,
        commissionPaid,
        salaryPaid,
        remainingCommission,
        remainingSalary,
        totalMonthlyPayable,
        totalPaid,
        totalRemaining,
        totalInvoices: stats.totalInvoices,
        totalSales: stats.totalSales,
        grossProfit: stats.grossProfit,
        rule: extractEmployeeCommissionRule(sm),
        sales: stats.sales,
        payments,
        adjustments,
      });
    });

    if (filterEmployeeKey && filterEmployeeKey !== 'all') {
      return rows.filter(
        (r) =>
          r.employeeKey === filterEmployeeKey ||
          r.user?.id === filterEmployeeKey ||
          r.salesman?.id === filterEmployeeKey
      );
    }

    return rows;
  }

  // ==========================================
  // STAFF & FIELD AGENT FIFO PROFIT REPORTS ENGINE
  // ==========================================

  private resolveProfitPeriodOptions(options?: {
    month?: string;
    dateFilter?: {
      preset?: 'today' | 'yesterday' | 'this_week' | 'week' | 'this_month' | 'month' | 'this_year' | 'year' | 'all' | 'custom';
      startDate?: string;
      endDate?: string;
    };
  }): {
    period?: {
      preset?: 'today' | 'yesterday' | 'this_week' | 'week' | 'this_month' | 'month' | 'this_year' | 'year' | 'all' | 'custom';
      startDate?: string;
      endDate?: string;
    };
    month?: string;
    startDate?: string;
    endDate?: string;
    periodLabel: string;
  } {
    if (options?.month && /^\d{4}-\d{2}$/.test(options.month)) {
      const [yearStr, monthStr] = options.month.split('-');
      const year = parseInt(yearStr, 10) || new Date().getFullYear();
      const mon = parseInt(monthStr, 10) || (new Date().getMonth() + 1);
      const startDate = `${year}-${String(mon).padStart(2, '0')}-01`;
      const lastDay = new Date(year, mon, 0).getDate();
      const endDate = `${year}-${String(mon).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
      return {
        period: { preset: 'custom', startDate, endDate },
        month: options.month,
        startDate,
        endDate,
        periodLabel: `${options.month} (${startDate} to ${endDate})`,
      };
    }

    const df = options?.dateFilter;
    if (!df || !df.preset || df.preset === 'all') {
      return {
        period: { preset: 'all' },
        periodLabel: 'All Time',
      };
    }

    const bounds = this.getPeriodBounds(df);
    if (df.preset === 'custom') {
      const lbl =
        df.startDate || df.endDate
          ? `${df.startDate || '...'} to ${df.endDate || '...'}`
          : bounds.periodLabel;
      return {
        period: df,
        startDate: df.startDate,
        endDate: df.endDate,
        periodLabel: lbl,
      };
    }

    return {
      period: df,
      periodLabel: bounds.periodLabel,
    };
  }

  private buildEmployeeProfitInvoiceRow(
    sale: Sale,
    employeeRule: StaffCommissionRule,
    assigneeType: 'staff' | 'field_agent',
    assigneeId: string,
    assigneeName: string
  ): EmployeeProfitInvoiceRow {
    const items = Array.isArray(sale.items) ? sale.items : [];
    const saleNetRevenue = Number(Math.max(0, getSaleRevenue(sale)).toFixed(3));
    const saleCost = Number(Math.max(0, getSaleCost(sale)).toFixed(3));
    const saleProfit = Number(getSaleProfit(sale).toFixed(3));
    const saleDiscount = Number(Math.max(0, sale.discount || 0).toFixed(3));
    const saleGross = Number((saleNetRevenue + saleDiscount).toFixed(3));

    const snap =
      sale.commissionSnapshot &&
      sale.commissionSnapshot.status !== 'unassigned' &&
      sale.commissionSnapshot.assigneeType !== 'owner_admin' &&
      sale.commissionSnapshot.assigneeType !== 'none'
        ? sale.commissionSnapshot
        : computeSaleCommissionSnapshot(sale, {
            type: assigneeType,
            id: assigneeId,
            name: assigneeName,
            rule: employeeRule,
          });
    const earnedCommission = Number(Math.max(0, snap.earnedCommission || 0).toFixed(3));

    const isItemReturnedFlag = (it: SaleItem) =>
      Boolean(
        it.isReturned ||
          it.isRefunded ||
          it.returnStatus === 'returned' ||
          it.returnStatus === 'refunded'
      );

    const activeIndices: number[] = [];
    const rawItemCosts: number[] = [];
    const rawItemNets: number[] = [];

    items.forEach((it, idx) => {
      const returned = isItemReturnedFlag(it);
      const qty = Math.max(0, Number(it.quantity || 0));
      if (returned || qty <= 0) {
        rawItemCosts.push(0);
        rawItemNets.push(0);
      } else {
        activeIndices.push(idx);
        const fifoCost =
          typeof it.totalCost === 'number' && !isNaN(it.totalCost) && it.totalCost >= 0
            ? it.totalCost
            : (it.unitCost ?? it.purchasePrice ?? 0) * qty;
        const lineNet = Math.max(
          0,
          it.total ?? (it.unitPrice ?? it.sellingPrice ?? 0) * qty - (it.discount || 0)
        );
        rawItemCosts.push(fifoCost);
        rawItemNets.push(lineNet);
      }
    });

    const sumRawCosts = rawItemCosts.reduce((s, c) => s + c, 0);
    const sumRawNets = rawItemNets.reduce((s, n) => s + n, 0);
    const activeCount = activeIndices.length;

    const itemRows: EmployeeProfitItemRow[] = items.map((it, idx) => {
      const returned = isItemReturnedFlag(it);
      const qty = returned ? 0 : Math.max(0, Number(it.quantity || 0));
      const unitSellingPrice = Number(
        (it.unitPrice ?? it.sellingPrice ?? (qty > 0 ? rawItemNets[idx] / qty : 0)).toFixed(3)
      );
      if (returned || activeCount === 0) {
        return {
          productId: it.productId || '',
          productName: it.productName || 'Item',
          category: String(it.category || 'General'),
          quantity: 0,
          unitSellingPrice,
          netRevenue: 0,
          cost: 0,
          profit: 0,
          marginPct: 0,
          isReturned: returned,
        };
      }

      const netShare = sumRawNets > 0 ? rawItemNets[idx] / sumRawNets : 1 / activeCount;
      const costShare =
        sumRawCosts > 0
          ? rawItemCosts[idx] / sumRawCosts
          : sumRawNets > 0
          ? rawItemNets[idx] / sumRawNets
          : 1 / activeCount;

      const netRevenue = Number((saleNetRevenue * netShare).toFixed(3));
      const cost = Number((saleCost * costShare).toFixed(3));
      return {
        productId: it.productId || '',
        productName: it.productName || 'Item',
        category: String(it.category || 'General'),
        quantity: qty,
        unitSellingPrice,
        netRevenue,
        cost,
        profit: Number((netRevenue - cost).toFixed(3)),
        marginPct: 0,
        isReturned: false,
      };
    });

    // Reconcile 0.001 BHD rounding residue onto last active item so sum(items) === invoice exactly
    if (activeIndices.length > 0) {
      const lastIdx = activeIndices[activeIndices.length - 1];
      const netDiff = Number(
        (saleNetRevenue - itemRows.reduce((s, r) => s + r.netRevenue, 0)).toFixed(3)
      );
      if (Math.abs(netDiff) > 0 && Math.abs(netDiff) <= 0.05) {
        itemRows[lastIdx].netRevenue = Number(
          Math.max(0, itemRows[lastIdx].netRevenue + netDiff).toFixed(3)
        );
      }
      const costDiff = Number((saleCost - itemRows.reduce((s, r) => s + r.cost, 0)).toFixed(3));
      if (Math.abs(costDiff) > 0 && Math.abs(costDiff) <= 0.05) {
        itemRows[lastIdx].cost = Number(
          Math.max(0, itemRows[lastIdx].cost + costDiff).toFixed(3)
        );
      }

      // Recompute per-item profits cleanly & reconcile to exact saleProfit (handles card fee/invoice discount accurately)
      const prelimProfits = itemRows.map((r) => (r.isReturned ? 0 : r.netRevenue - r.cost));
      const sumPrelim = prelimProfits.reduce((s, p) => s + p, 0);
      if (Math.abs(saleProfit - sumPrelim) <= 0.02) {
        itemRows.forEach((r, i) => {
          r.profit = r.isReturned ? 0 : Number(prelimProfits[i].toFixed(3));
        });
        const profDiff = Number(
          (saleProfit - itemRows.reduce((s, r) => s + r.profit, 0)).toFixed(3)
        );
        if (Math.abs(profDiff) > 0) {
          itemRows[lastIdx].profit = Number((itemRows[lastIdx].profit + profDiff).toFixed(3));
        }
      } else {
        itemRows.forEach((r, i) => {
          if (r.isReturned) {
            r.profit = 0;
            return;
          }
          const share =
            sumPrelim !== 0
              ? prelimProfits[i] / sumPrelim
              : r.netRevenue > 0 && saleNetRevenue > 0
              ? r.netRevenue / saleNetRevenue
              : 1 / activeIndices.length;
          r.profit = Number((saleProfit * share).toFixed(3));
        });
        const profDiff = Number(
          (saleProfit - itemRows.reduce((s, r) => s + r.profit, 0)).toFixed(3)
        );
        if (Math.abs(profDiff) > 0) {
          itemRows[lastIdx].profit = Number((itemRows[lastIdx].profit + profDiff).toFixed(3));
        }
      }

      itemRows.forEach((r) => {
        r.marginPct =
          r.netRevenue > 0 ? Number(((r.profit / r.netRevenue) * 100).toFixed(1)) : 0;
      });
    }

    const totalQty = Number(itemRows.reduce((s, r) => s + r.quantity, 0).toFixed(2));
    const marginPct =
      saleNetRevenue > 0 ? Number(((saleProfit / saleNetRevenue) * 100).toFixed(1)) : 0;

    return {
      saleId: sale.id || sale.invoiceNumber,
      invoiceNumber: sale.invoiceNumber || sale.id,
      date: String(sale.date || sale.createdAt || ''),
      customerName: sale.customerName || 'Walk-in Customer',
      paymentMethod: String(sale.paymentMethod || 'cash'),
      assignmentMode: String(sale.assignmentMode || (sale.salesmanId ? 'field_agent' : 'staff')),
      isReassigned: Boolean(sale.staffAssignmentUpdatedAt),
      grossSales: saleGross,
      discount: saleDiscount,
      netSales: saleNetRevenue,
      cost: saleCost,
      profit: saleProfit,
      marginPct,
      earnedCommission,
      itemsCount: itemRows.length,
      totalQty,
      items: itemRows,
    };
  }

  private buildEmployeeProfitReportEntry(params: {
    employeeKey: string;
    employeeType: 'staff' | 'field_agent' | 'linked';
    employeeId?: string;
    user?: UserStaff;
    salesman?: Salesman;
    name: string;
    roleLabel: string;
    phone: string;
    shopId: string;
    active: boolean;
    sales: Sale[];
    refundedSales: Sale[];
    rule: StaffCommissionRule;
    earnedCommission: number;
    monthlySalary: number;
  }): EmployeeProfitReportEntry {
    const seen = new Set<string>();
    const uniqueActiveSales: Sale[] = [];
    params.sales.forEach((s) => {
      if (!s || s.status === 'refunded') return;
      const key = s.id || s.invoiceNumber;
      if (seen.has(key)) return;
      seen.add(key);
      uniqueActiveSales.push(s);
    });

    uniqueActiveSales.sort((a, b) =>
      String(a.date || a.createdAt || '').localeCompare(String(b.date || b.createdAt || ''))
    );

    const assigneeType: 'staff' | 'field_agent' =
      params.employeeType === 'field_agent' ? 'field_agent' : 'staff';
    const assigneeId = params.user?.id || params.salesman?.id || params.employeeKey;

    const invoices = uniqueActiveSales.map((s) =>
      this.buildEmployeeProfitInvoiceRow(s, params.rule, assigneeType, assigneeId, params.name)
    );

    const totalItemsSold = Number(invoices.reduce((sum, inv) => sum + inv.totalQty, 0).toFixed(2));
    const grossSales = Number(invoices.reduce((sum, inv) => sum + inv.grossSales, 0).toFixed(3));
    const totalDiscounts = Number(invoices.reduce((sum, inv) => sum + inv.discount, 0).toFixed(3));
    const netSales = Number(invoices.reduce((sum, inv) => sum + inv.netSales, 0).toFixed(3));
    const totalCost = Number(invoices.reduce((sum, inv) => sum + inv.cost, 0).toFixed(3));
    const totalProfit = Number(invoices.reduce((sum, inv) => sum + inv.profit, 0).toFixed(3));
    const profitMarginPct =
      netSales > 0 ? Number(((totalProfit / netSales) * 100).toFixed(1)) : 0;

    return {
      employeeKey: params.employeeKey,
      employeeType: params.employeeType,
      employeeId: params.employeeId,
      user: params.user,
      salesman: params.salesman,
      name: params.name,
      roleLabel: params.roleLabel,
      phone: params.phone,
      shopId: params.shopId,
      active: params.active,
      totalInvoices: invoices.length,
      refundedInvoicesCount: params.refundedSales.length,
      totalItemsSold,
      grossSales,
      totalDiscounts,
      netSales,
      totalCost,
      totalProfit,
      profitMarginPct,
      earnedCommission: Number(Math.max(0, params.earnedCommission || 0).toFixed(3)),
      monthlySalary: Number(Math.max(0, params.monthlySalary || 0).toFixed(3)),
      invoices,
      refundedSales: params.refundedSales,
    };
  }

  public getStaffProfitReport(
    staffUserId: string,
    options?: {
      month?: string;
      dateFilter?: {
        preset?: 'today' | 'yesterday' | 'this_week' | 'week' | 'this_month' | 'month' | 'this_year' | 'year' | 'all' | 'custom';
        startDate?: string;
        endDate?: string;
      };
    }
  ): {
    report: EmployeeProfitReportEntry | null;
    month?: string;
    startDate?: string;
    endDate?: string;
    periodLabel: string;
  } {
    const resolved = this.resolveProfitPeriodOptions(options);
    const stats = this.getStaffSalesStats(staffUserId, resolved.period);
    if (!stats.user) {
      return {
        report: null,
        month: resolved.month,
        startDate: resolved.startDate,
        endDate: resolved.endDate,
        periodLabel: resolved.periodLabel,
      };
    }

    const user = stats.user;
    const linkedSm =
      user.alsoEnableAsFieldAgent && user.linkedSalesmanId
        ? (this.state.salesmen || []).find(
            (m) => m.id === user.linkedSalesmanId && this.isVisibleFieldAgentDirectoryRecord(m)
          )
        : undefined;

    const report = this.buildEmployeeProfitReportEntry({
      employeeKey: `staff:${user.id}`,
      employeeType: linkedSm ? 'linked' : 'staff',
      employeeId: user.id,
      user,
      salesman: linkedSm,
      name: user.name,
      roleLabel: linkedSm
        ? `${user.customRoleName || user.role} + Field Agent`
        : user.customRoleName || user.role,
      phone: user.phone || linkedSm?.phone || '-',
      shopId: user.shopId || 'branch_1',
      active: user.active !== false,
      sales: stats.sales,
      refundedSales: stats.refundedSales,
      rule: stats.commissionInfo,
      earnedCommission: stats.earnedCommission,
      monthlySalary: stats.monthlySalary,
    });

    return {
      report,
      month: resolved.month,
      startDate: resolved.startDate,
      endDate: resolved.endDate,
      periodLabel: resolved.periodLabel,
    };
  }

  public getFieldAgentProfitReport(
    salesmanId: string,
    options?: {
      month?: string;
      dateFilter?: {
        preset?: 'today' | 'yesterday' | 'this_week' | 'week' | 'this_month' | 'month' | 'this_year' | 'year' | 'all' | 'custom';
        startDate?: string;
        endDate?: string;
      };
    }
  ): {
    report: EmployeeProfitReportEntry | null;
    month?: string;
    startDate?: string;
    endDate?: string;
    periodLabel: string;
  } {
    const resolved = this.resolveProfitPeriodOptions(options);
    const salesman = this.getSalesman(salesmanId);
    if (!salesman) {
      return {
        report: null,
        month: resolved.month,
        startDate: resolved.startDate,
        endDate: resolved.endDate,
        periodLabel: resolved.periodLabel,
      };
    }

    const stats = this.getSalesmanStats(salesmanId, resolved.period);
    const smShopId = salesman.shopId || 'branch_1';
    const nameLower = salesman.name.trim().toLowerCase();
    const matchesPeriod = resolved.period
      ? this.getPeriodBounds(resolved.period).matchesDateFilter
      : () => true;
    const isSentinel = (val?: string) => {
      const l = (val || '').trim().toLowerCase();
      return l === 'not assigned' || l === 'owner / admin' || l === 'owner' || l === 'admin';
    };
    const refundedSales = (this.getState().sales || []).filter(
      (s) =>
        s.status === 'refunded' &&
        s.assignmentMode !== 'staff' &&
        matchesPeriod(s.date || s.createdAt) &&
        (s.salesmanId === salesmanId ||
          (salesman.linkedUserId &&
            s.assignedStaffId === salesman.linkedUserId &&
            s.assignmentMode === 'field_agent') ||
          (!s.salesmanId &&
            !s.assignedStaffId &&
            (s.shopId || 'branch_1') === smShopId &&
            s.salesmanName &&
            !isSentinel(s.salesmanName) &&
            s.salesmanName.trim().toLowerCase() === nameLower))
    );

    const linkedUser = salesman.linkedUserId
      ? (this.state.users || []).find((u) => u.id === salesman.linkedUserId)
      : undefined;
    const isDualActive = Boolean(linkedUser && linkedUser.alsoEnableAsFieldAgent);

    const report = this.buildEmployeeProfitReportEntry({
      employeeKey: `agent:${salesman.id}`,
      employeeType: isDualActive ? 'linked' : 'field_agent',
      employeeId: salesman.nationalId || salesman.id,
      user: linkedUser,
      salesman,
      name: salesman.name,
      roleLabel: isDualActive ? 'Staff + Field Agent' : 'Field Sales Agent',
      phone: salesman.phone || '-',
      shopId: smShopId,
      active: salesman.active !== false,
      sales: stats.sales,
      refundedSales,
      rule: extractEmployeeCommissionRule(salesman),
      earnedCommission: stats.earnedCommission,
      monthlySalary: stats.monthlySalary,
    });

    return {
      report,
      month: resolved.month,
      startDate: resolved.startDate,
      endDate: resolved.endDate,
      periodLabel: resolved.periodLabel,
    };
  }

  public getCombinedEmployeeProfitReport(options?: {
    month?: string;
    dateFilter?: {
      preset?: 'today' | 'yesterday' | 'this_week' | 'week' | 'this_month' | 'month' | 'this_year' | 'year' | 'all' | 'custom';
      startDate?: string;
      endDate?: string;
    };
    roleFilter?: 'all' | 'staff' | 'field_agent' | 'linked';
    employeeKey?: string;
  }): CombinedEmployeeProfitSummary {
    const resolved = this.resolveProfitPeriodOptions(options);
    const staffList = this.getAllShopStaffForManagement();
    const salesmenList = (this.state.salesmen || []).filter(
      (sm) => this.isItemAccessible(sm.shopId) && this.isVisibleFieldAgentDirectoryRecord(sm)
    );

    const claimedSalesmanIds = new Set<string>();
    const rows: EmployeeProfitReportEntry[] = [];

    // 1. Staff members (including active dual-role and historical Field Agent sales deduplicated into one row)
    staffList.forEach((user) => {
      const res = this.getStaffProfitReport(user.id, options);
      if (res.report) {
        if (user.linkedSalesmanId) claimedSalesmanIds.add(user.linkedSalesmanId);
        (user.historicalSalesmanIds || []).forEach((hid) => claimedSalesmanIds.add(hid));
        rows.push(res.report);
      }
    });

    // 2. Standalone Field Agents (not linked to any Staff record above)
    salesmenList.forEach((sm) => {
      if (claimedSalesmanIds.has(sm.id)) return;
      if (sm.linkedUserId && staffList.some((u) => u.id === sm.linkedUserId)) return;
      const res = this.getFieldAgentProfitReport(sm.id, options);
      if (res.report) {
        rows.push(res.report);
      }
    });

    let filtered = rows;
    if (options?.roleFilter && options.roleFilter !== 'all') {
      filtered = filtered.filter((r) => r.employeeType === options.roleFilter);
    }
    if (options?.employeeKey && options.employeeKey !== 'all') {
      filtered = filtered.filter(
        (r) =>
          r.employeeKey === options.employeeKey ||
          r.user?.id === options.employeeKey ||
          r.salesman?.id === options.employeeKey
      );
    }

    const totalInvoices = filtered.reduce((s, r) => s + r.totalInvoices, 0);
    const totalItemsSold = Number(filtered.reduce((s, r) => s + r.totalItemsSold, 0).toFixed(2));
    const grossSales = Number(filtered.reduce((s, r) => s + r.grossSales, 0).toFixed(3));
    const totalDiscounts = Number(filtered.reduce((s, r) => s + r.totalDiscounts, 0).toFixed(3));
    const netSales = Number(filtered.reduce((s, r) => s + r.netSales, 0).toFixed(3));
    const totalCost = Number(filtered.reduce((s, r) => s + r.totalCost, 0).toFixed(3));
    const totalProfit = Number(filtered.reduce((s, r) => s + r.totalProfit, 0).toFixed(3));
    const totalEarnedCommission = Number(
      filtered.reduce((s, r) => s + r.earnedCommission, 0).toFixed(3)
    );
    const profitMarginPct =
      netSales > 0 ? Number(((totalProfit / netSales) * 100).toFixed(1)) : 0;

    return {
      month: resolved.month,
      startDate: resolved.startDate,
      endDate: resolved.endDate,
      periodLabel: resolved.periodLabel,
      rows: filtered,
      totals: {
        totalEmployees: filtered.length,
        totalInvoices,
        totalItemsSold,
        grossSales,
        totalDiscounts,
        netSales,
        totalCost,
        totalProfit,
        profitMarginPct,
        totalEarnedCommission,
      },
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

    const bankAcctMap = new Map<string, BankAccount>();
    (scoped.bank_accounts || []).forEach((ba) => {
      if (ba && ba.id && !ba.isDeleted) {
        bankAcctMap.set(ba.id, ba);
      }
    });

    const resolveTxBankMeta = (id?: string, fallbackAcctName?: string, fallbackBankName?: string) => {
      const matched = id ? bankAcctMap.get(id) : undefined;
      if (matched) {
        return {
          bankAccountId: matched.id,
          bankAccountName: `${matched.bankName} — ${matched.accountName}`,
          bankName: matched.bankName,
        };
      }
      return {
        bankAccountId: id || undefined,
        bankAccountName: fallbackAcctName || undefined,
        bankName: fallbackBankName || undefined,
      };
    };

    if (shopBankOpening > 0) {
      const dt = parseDateTime(shopBankOpeningDate);
      txs.push({
        id: 'op_bal_bank',
        date: dt.date,
        time: dt.time,
        dateTime: dt.dateTime,
        timestamp: dt.timestamp - 10000000,
        type: 'opening_balance',
        typeLabel: 'Opening Bank Balance (General)',
        direction: 'in',
        amount: shopBankOpening,
        paymentMethod: 'bank_transfer',
        source: 'bank',
        reference: 'OPENING-BANK',
        sourceModule: 'settings',
        partyName: 'Corporate Bank Account',
        notes: `Initial General Bank Balance set by ${shopBankOpeningSetBy || 'Admin'}`,
      });
    }

    // Per-Account Opening Balances
    (scoped.bank_accounts || []).forEach((acc) => {
      if (acc && !acc.isDeleted && (acc.openingBalance || 0) > 0) {
        const dt = parseDateTime(acc.createdAt);
        txs.push({
          id: `op_bal_acct_${acc.id}`,
          date: dt.date,
          time: dt.time,
          dateTime: dt.dateTime,
          timestamp: dt.timestamp - 9999000,
          type: 'opening_balance',
          typeLabel: `Opening Balance — ${acc.bankName}`,
          direction: 'in',
          amount: Number((acc.openingBalance || 0).toFixed(3)),
          paymentMethod: 'bank_transfer',
          source: 'bank',
          bankAccountId: acc.id,
          bankAccountName: `${acc.bankName} — ${acc.accountName}`,
          bankName: acc.bankName,
          reference: acc.accountNumber || 'OPENING',
          sourceModule: 'settings',
          partyName: acc.accountName,
          notes: `Opening balance for ${acc.bankName} (${acc.accountName})${acc.accountNumber ? ` • A/C ${acc.accountNumber}` : ''}`,
        });
      }
    });

    // Map subsequent due settlements on sales to prevent counting settled dues twice
    const subsequentSettlementsByInvoice = new Map<string, number>();
    (scoped.payments || []).forEach((p) => {
      if (p.type === 'customer_receipt' && p.referenceType === 'account_settlement') {
        const allocs = (p as any).invoiceAllocations as Array<{ invoiceNumber: string; amount: number }> | undefined;
        if (Array.isArray(allocs) && allocs.length > 0) {
          allocs.forEach((a) => {
            if (a.invoiceNumber && a.amount > 0) {
              const cur = subsequentSettlementsByInvoice.get(a.invoiceNumber) || 0;
              subsequentSettlementsByInvoice.set(a.invoiceNumber, cur + a.amount);
            }
          });
        } else if (p.referenceInvoice) {
          const cur = subsequentSettlementsByInvoice.get(p.referenceInvoice) || 0;
          subsequentSettlementsByInvoice.set(p.referenceInvoice, cur + (p.amount || 0));
        }
      }
    });

    // 2. Sales Transactions
    (scoped.sales || []).forEach((s) => {
      const dt = parseDateTime(s.date || s.createdAt);
      // Strict cash separation rule: Staff-workflow cash sales go to Main Shop Cash Drawer;
      // ONLY Field Agent workflow cash sales stay in Field Agent Hand Cash.
      const isField =
        s.assignmentMode === 'field_agent' ||
        (s.assignmentMode !== 'staff' &&
          s.assignmentMode !== 'owner_admin' &&
          s.assignmentMode !== 'unassigned' &&
          Boolean(
            s.isFieldSale ||
              (s.salesmanId &&
                s.salesmanId !== '__not_assigned__' &&
                s.salesmanId !== '__owner_admin__')
          ));
      const subsequentPaid = subsequentSettlementsByInvoice.get(s.invoiceNumber) || 0;
      const checkoutPaid = Math.max(0, Number(((s.paidAmount || 0) - subsequentPaid).toFixed(3)));
      const saleBankMeta = resolveTxBankMeta(s.bankAccountId, s.bankAccountName, s.bankName);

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
            ...saleBankMeta,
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
            ...saleBankMeta,
            reference: s.invoiceNumber,
            sourceModule: 'sales',
            partyName: s.customerName,
            notes: `Split payment Card for invoice ${s.invoiceNumber} (Settlement Date: ${cardEffectiveDateStr})`,
          });
        }
      } else if (checkoutPaid > 0) {
        const advanceUsed = s.advanceAmountUsed || 0;
        const directPaid = Math.max(0, Number((checkoutPaid - advanceUsed).toFixed(3)));

        if (directPaid > 0) {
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
                amount: directPaid,
                paymentMethod: 'cash',
                source: 'cash',
                reference: s.invoiceNumber,
                sourceModule: 'sales',
                partyName: s.customerName,
                notes: `Cash collected at checkout for invoice ${s.invoiceNumber}${advanceUsed > 0 ? ` [Advance Applied: ${formatBHD(advanceUsed)}]` : ''}${s.dueAmount > 0 ? ` (Partial: Due ${s.dueAmount.toFixed(3)} BD)` : ''}`,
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
              amount: isCard ? (s.expectedSettlementAmount ?? directPaid) : directPaid,
              paymentMethod: s.paymentMethod,
              source: 'bank',
              ...saleBankMeta,
              reference: s.invoiceNumber,
              sourceModule: 'sales',
              partyName: s.customerName,
              notes: `${isCard ? `Card settlement payout (Settlement Date: ${cardEffectiveDateStr})` : 'BenefitPay confirmation'} for invoice ${s.invoiceNumber}${advanceUsed > 0 ? ` [Advance Applied: ${formatBHD(advanceUsed)}]` : ''}${s.dueAmount > 0 ? ` (Partial: Due ${s.dueAmount.toFixed(3)} BD)` : ''}`,
            });
          }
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
        (p.referenceType !== 'account_settlement' && (p.referenceInvoice?.startsWith('QLP-INV-') || Boolean(p.referenceInvoice)) && !p.voucherNo?.startsWith('CR-DUE-'));
      const pBankMeta = resolveTxBankMeta(p.bankAccountId, p.bankAccountName, p.bankName);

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
          ...(isCash ? {} : pBankMeta),
          reference: p.voucherNo + (p.referenceInvoice ? ` [${p.referenceInvoice}]` : ''),
          sourceModule: 'repairs',
          partyName: p.partyName,
          notes: p.notes || `Repair ticket service payment from ${p.partyName}`,
        });
      } else if (p.referenceType === 'advance_deposit') {
        const isCash = p.paymentMethod === 'cash';
        txs.push({
          id: p.id,
          date: dt.date,
          time: dt.time,
          dateTime: dt.dateTime,
          timestamp: dt.timestamp,
          type: 'customer_advance_deposit',
          typeLabel: isCash ? 'Customer Advance Deposit (Cash)' : `Customer Advance Deposit (${p.paymentMethod === 'benefit_pay' ? 'BenefitPay' : 'Bank'})`,
          direction: 'in',
          amount: p.amount,
          paymentMethod: p.paymentMethod,
          source: isCash ? 'cash' : 'bank',
          ...(isCash ? {} : pBankMeta),
          reference: p.voucherNo,
          sourceModule: 'advance',
          partyName: p.partyName,
          notes: p.notes || `Advance deposit received from ${p.partyName}`,
        });
      } else if (p.referenceType === 'advance_refund') {
        const isCash = p.paymentMethod === 'cash';
        txs.push({
          id: p.id,
          date: dt.date,
          time: dt.time,
          dateTime: dt.dateTime,
          timestamp: dt.timestamp,
          type: 'customer_advance_refund',
          typeLabel: isCash ? 'Customer Advance Refund (Cash Payout)' : `Customer Advance Refund (${p.paymentMethod === 'benefit_pay' ? 'BenefitPay' : 'Bank'})`,
          direction: 'out',
          amount: p.amount,
          paymentMethod: p.paymentMethod,
          source: isCash ? 'cash' : 'bank',
          ...(isCash ? {} : pBankMeta),
          reference: p.voucherNo,
          sourceModule: 'advance',
          partyName: p.partyName,
          notes: p.notes || `Advance deposit refund returned to ${p.partyName}`,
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
          ...(isCash ? {} : pBankMeta),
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
          ...(isCash ? {} : resolveTxBankMeta(po.bankAccountId, po.bankAccountName, po.bankName)),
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
          ...(isCash ? {} : resolveTxBankMeta(p.bankAccountId, p.bankAccountName, p.bankName)),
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
        ...(isCash ? {} : resolveTxBankMeta(e.bankAccountId, e.bankAccountName, e.bankName)),
        reference: e.referenceNo || `EXP-${e.id.slice(-5)}`,
        sourceModule: 'expenses',
        partyName: e.category,
        notes: e.title + (e.notes ? ` - ${e.notes}` : ''),
      });
    });

    // 8. Business Transactions: Payment In & Payment Out
    const activeShop = this.getActiveShopId();
    const isSuperUser = this.isSuperAdmin(this.getActiveUser());
    const rawBizPayments = this.state.business_payments || [];
    const scopedBizPayments = isSuperUser && (!activeShop || activeShop === 'all')
      ? rawBizPayments
      : rawBizPayments.filter((bp) => bp.shopId === activeShop || (!bp.shopId && activeShop === 'branch_1'));

    scopedBizPayments.forEach((bp) => {
      const dt = parseDateTime(bp.date || bp.createdAt);
      const isCash = bp.destinationSource === 'cash';
      const isPaymentIn = bp.direction === 'in';
      txs.push({
        id: `biz_pay_${bp.id}`,
        date: dt.date,
        time: dt.time,
        dateTime: dt.dateTime,
        timestamp: dt.timestamp,
        type: isPaymentIn ? 'business_payment_in' : 'business_payment_out',
        typeLabel: isPaymentIn
          ? `Payment In (${isCash ? 'Shop Cash' : 'Bank'})`
          : `Payment Out (${isCash ? 'Shop Cash' : 'Bank'})`,
        direction: isPaymentIn ? 'in' : 'out',
        amount: bp.amount,
        paymentMethod: bp.paymentMethod || (isCash ? 'cash' : 'bank_transfer'),
        source: isCash ? 'cash' : 'bank',
        ...(isCash ? {} : resolveTxBankMeta(bp.bankAccountId, bp.bankAccountName, bp.bankName)),
        reference: bp.paymentNumber + (bp.reference ? ` [${bp.reference}]` : ''),
        sourceModule: 'business_transactions',
        partyName: bp.partyName || (bp.partyType ? `${bp.partyType.toUpperCase()}` : 'Business Transaction'),
        notes: bp.notes || (isPaymentIn ? 'Business Payment In' : 'Business Payment Out'),
      });
    });

    // 9. Cleared Cheques / PDC (STRICT ACCOUNTING RULE: Only status === 'cleared' updates Bank ledger)
    (scoped.cheques || []).forEach((ch) => {
      if (!ch || ch.isDeleted || ch.status !== 'cleared' || (ch.amount || 0) <= 0) return;
      const isIncoming = ch.direction === 'incoming';
      const dt = parseDateTime(ch.clearedDate || ch.dueDate || ch.issueDate);
      const chBankMeta = resolveTxBankMeta(ch.bankAccountId, ch.bankAccountName, ch.bankName);
      txs.push({
        id: `cheque_clr_${ch.id}`,
        date: dt.date,
        time: dt.time,
        dateTime: dt.dateTime,
        timestamp: dt.timestamp,
        type: isIncoming ? 'cheque_cleared_in' : 'cheque_cleared_out',
        typeLabel: isIncoming ? 'Cheque Cleared (Incoming)' : 'Cheque Cleared (Outgoing)',
        direction: isIncoming ? 'in' : 'out',
        amount: Number((ch.amount || 0).toFixed(3)),
        paymentMethod: 'cheque',
        source: 'bank',
        ...chBankMeta,
        reference: `CHQ-${ch.chequeNumber}`,
        sourceModule: 'cheques',
        partyName: ch.partyName,
        notes: `${isIncoming ? 'Incoming' : 'Outgoing'} Cheque #${ch.chequeNumber} (${ch.bankName}) cleared • Due: ${ch.dueDate}${ch.notes ? ` — ${ch.notes}` : ''}`,
      });
    });

    // Sort newest first
    return txs.sort((a, b) => b.timestamp - a.timestamp);
  }

  public getCashAndBankSummary(): CashBankSummary {
    const transactions = this.getCashAndBankTransactions();
    const scopedState = this.getState();
    const scopedAccounts = (scopedState.bank_accounts || []).filter((ba) => !ba.isDeleted);
    const activeShopId = this.getActiveShopId();
    const isMainShop = activeShopId === 'branch_1' || activeShopId === 'all';
    const currentShop = this.getAllShopsRaw().find((b) => b.id === activeShopId);

    const cashOpeningBalance = isMainShop
      ? (this.state.cashOpeningBalance || 0)
      : (currentShop?.settings?.cashOpeningBalance || 0);
    const shopBankOpening = isMainShop
      ? (this.state.bankOpeningBalance || 0)
      : (currentShop?.settings?.bankOpeningBalance || 0);

    const accountsOpeningTotal = scopedAccounts.reduce(
      (sum, acc) => sum + Math.max(0, Number(acc.openingBalance) || 0),
      0
    );
    const bankOpeningBalance = Number((shopBankOpening + accountsOpeningTotal).toFixed(3));

    const accountBucketMap = new Map<string, BankAccountBalanceSummary>();
    scopedAccounts.forEach((acc) => {
      const op = Number(Math.max(0, Number(acc.openingBalance) || 0).toFixed(3));
      accountBucketMap.set(acc.id, {
        account: acc,
        openingBalance: op,
        totalIn: 0,
        totalOut: 0,
        clearedChequesIn: 0,
        clearedChequesOut: 0,
        currentBalance: op,
        transactionCount: 0,
      });
    });

    let unassignedBankIn = 0;
    let unassignedBankOut = 0;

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
    let clearedChequesIn = 0;
    let otherBankIn = 0;

    let bankPurchasesOut = 0;
    let bankExpensesOut = 0;
    let supplierDueBankOut = 0;
    let clearedChequesOut = 0;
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
          else if (tx.type === 'cheque_cleared_in') clearedChequesIn += tx.amount;
          else otherBankIn += tx.amount;
        } else {
          if (tx.type === 'bank_purchase') bankPurchasesOut += tx.amount;
          else if (tx.type === 'bank_expense') bankExpensesOut += tx.amount;
          else if (tx.type === 'supplier_due_payment') supplierDueBankOut += tx.amount;
          else if (tx.type === 'cheque_cleared_out') clearedChequesOut += tx.amount;
          else otherBankOut += tx.amount;
        }

        const bucket = tx.bankAccountId ? accountBucketMap.get(tx.bankAccountId) : undefined;
        if (bucket) {
          bucket.transactionCount += 1;
          if (tx.direction === 'in') {
            bucket.totalIn = Number((bucket.totalIn + tx.amount).toFixed(3));
            if (tx.type === 'cheque_cleared_in') {
              bucket.clearedChequesIn = Number((bucket.clearedChequesIn + tx.amount).toFixed(3));
            }
          } else {
            bucket.totalOut = Number((bucket.totalOut + tx.amount).toFixed(3));
            if (tx.type === 'cheque_cleared_out') {
              bucket.clearedChequesOut = Number((bucket.clearedChequesOut + tx.amount).toFixed(3));
            }
          }
        } else {
          if (tx.direction === 'in') unassignedBankIn += tx.amount;
          else unassignedBankOut += tx.amount;
        }
      }
    });

    const accountBalances: BankAccountBalanceSummary[] = Array.from(accountBucketMap.values()).map((b) => ({
      ...b,
      currentBalance: Number((b.openingBalance + b.totalIn - b.totalOut).toFixed(3)),
    }));

    const unassignedBankOpeningBalance = Number(shopBankOpening.toFixed(3));
    const roundedUnassignedIn = Number(unassignedBankIn.toFixed(3));
    const roundedUnassignedOut = Number(unassignedBankOut.toFixed(3));
    const unassignedBankBalance = Number(
      (unassignedBankOpeningBalance + roundedUnassignedIn - roundedUnassignedOut).toFixed(3)
    );

    const totalCashIn = Number((cashSalesIn + customerDueCashIn + salesmanHandoversIn + repairCashIn + otherCashIn).toFixed(3));
    const totalCashOut = Number((cashPurchasesOut + cashExpensesOut + supplierDueCashOut + otherCashOut).toFixed(3));
    const mainShopCashBalance = Number((cashOpeningBalance + totalCashIn - totalCashOut).toFixed(3));

    const totalBankIn = Number((bankSalesIn + customerDueBankIn + repairBankIn + clearedChequesIn + otherBankIn).toFixed(3));
    const totalBankOut = Number((bankPurchasesOut + bankExpensesOut + supplierDueBankOut + clearedChequesOut + otherBankOut).toFixed(3));
    const bankBalance = Number((bankOpeningBalance + totalBankIn - totalBankOut).toFixed(3));

    let salesmanHandCashTotal = 0;
    (scopedState.salesmen || []).forEach((sm) => {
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
      clearedChequesIn: Number(clearedChequesIn.toFixed(3)),
      clearedChequesOut: Number(clearedChequesOut.toFixed(3)),
      accountBalances,
      unassignedBankOpeningBalance,
      unassignedBankIn: roundedUnassignedIn,
      unassignedBankOut: roundedUnassignedOut,
      unassignedBankBalance,
      pendingChequesSummary: this.getChequeSummary(),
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
    const activeUser = this.getActiveUser();
    if (activeUser) {
      const perms = this.getUserPermissions(activeUser);
      if (!perms.isSuperAdmin && !perms.isAdmin && !perms.canDeleteRecords) {
        return {
          success: false,
          message: 'Access Denied: Record deletion permission is required.',
          error: 'Unauthorized',
        };
      }
    }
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

    if (transactionId.startsWith('op_bal_acct_')) {
      const acctId = transactionId.replace('op_bal_acct_', '');
      const acct = (this.state.bank_accounts || []).find((a) => a.id === acctId && !a.isDeleted);
      if (!acct) {
        return { success: false, message: 'Bank account not found.', error: 'Not found' };
      }
      if (!this.isItemAccessible(acct.shopId)) {
        return { success: false, message: 'Forbidden: Access denied to bank account from another shop.', error: 'Forbidden' };
      }
      const prev = acct.openingBalance || 0;
      acct.openingBalance = 0;
      acct.updatedAt = new Date().toISOString();
      this.persist();
      return {
        success: true,
        message: `Opening balance of ${formatBHD(prev)} for ${acct.bankName} (${acct.accountName}) reset to 0.000 BHD.`,
        reversedAmount: prev,
        affectedAccount: 'bank',
      };
    }

    // Cleared Cheque Reversal (reverts status to Pending without deleting the cheque record)
    if (transactionId.startsWith('cheque_clr_')) {
      const chequeId = transactionId.replace('cheque_clr_', '');
      const cheque = (this.state.cheques || []).find((c) => c.id === chequeId && !c.isDeleted);
      if (!cheque) {
        return { success: false, message: 'Cleared cheque record not found.', error: 'Not found' };
      }
      if (!this.isItemAccessible(cheque.shopId)) {
        return { success: false, message: 'Forbidden: Access denied to cheque from another shop.', error: 'Forbidden' };
      }
      const amt = cheque.amount || 0;
      cheque.status = 'pending';
      cheque.clearedDate = undefined;
      cheque.updatedAt = new Date().toISOString();
      this.persist();
      return {
        success: true,
        message: `Cheque #${cheque.chequeNumber} (${formatBHD(amt)}) clearance reversed: Status set back to Pending and Bank balance restored.`,
        reversedAmount: amt,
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

      // If it's a customer due collection linked to an invoice (single or multi-invoice allocation)
      if (p.type === 'customer_receipt') {
        const allocs = (p as any).invoiceAllocations as Array<{ invoiceNumber: string; amount: number }> | undefined;
        if (Array.isArray(allocs) && allocs.length > 0) {
          allocs.forEach((a) => {
            if (!a.invoiceNumber || !(a.amount > 0)) return;
            const inv = this.state.invoices.find((i) => i.invoiceNumber === a.invoiceNumber);
            if (inv) {
              const newPaid = Math.max(0, Number(((inv.paidAmount || 0) - a.amount).toFixed(3)));
              const newDue = Math.max(0, Number(((inv.grandTotal || 0) - newPaid).toFixed(3)));
              inv.paidAmount = newPaid;
              inv.dueAmount = newDue;
              inv.paymentStatus = newDue <= 0.0001 ? 'paid' : (newPaid > 0 ? 'partial' : 'unpaid');
              inv.status = newDue <= 0.0001 ? 'paid' : 'partial';
            }

            const sale = this.state.sales.find((s) => s.invoiceNumber === a.invoiceNumber);
            if (sale) {
              const newPaid = Math.max(0, Number(((sale.paidAmount || 0) - a.amount).toFixed(3)));
              const newDue = Math.max(0, Number(((sale.grandTotal || 0) - newPaid).toFixed(3)));
              sale.paidAmount = newPaid;
              sale.dueAmount = newDue;
              sale.status = newDue <= 0.0001 ? 'completed' : 'partial_due';
            }
          });
        } else if (p.referenceInvoice) {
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

      // If it's a supplier consignment settlement payment, cleanly reverse the linked ConsignmentSettlement & restore payable
      if (p.type === 'supplier_payment' && p.referenceType === 'consignment_settlement') {
        const targetRef = p.referenceInvoice || p.voucherNo;
        const settlement = (this.state.consignment_settlements || []).find(
          (cs) =>
            cs.settlementNumber === targetRef &&
            (cs.shopId || 'branch_1') === payShopId
        );
        if (settlement) {
          this.recordDeletion({
            id: settlement.id,
            collection: 'consignment_settlements',
            shopId: settlement.shopId || payShopId,
            secondaryKey: `${settlement.shopId || payShopId}_${settlement.settlementNumber}`,
          });

          const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 16);
          const dateStr = nowIso.split(' ')[0];

          (settlement.items || []).forEach((sItem) => {
            const idx = (this.state.consignment_stocks || []).findIndex((cs) => cs.id === sItem.consignmentStockId);
            if (idx !== -1) {
              const target = this.state.consignment_stocks[idx];
              const nextSettledAmt = Math.max(0, Number(((target.settledAmountTotal || 0) - (sItem.payableAmount || 0)).toFixed(3)));
              const nextSettledQty = Math.max(0, Number(((target.settledQuantity || 0) - (sItem.quantitySettled || 0)).toFixed(2)));
              const totalPayableLiability = target.soldPayableTotal ?? target.soldCostTotal ?? 0;
              const nextPayable = Math.max(0, Number((totalPayableLiability - nextSettledAmt).toFixed(3)));
              this.state.consignment_stocks[idx] = {
                ...target,
                settledAmountTotal: nextSettledAmt,
                settledQuantity: nextSettledQty,
                supplierPayable: nextPayable,
                updatedAt: nowIso,
              };

              let budgetToRevert = sItem.payableAmount || 0;
              this.state.consignment_sales = (this.state.consignment_sales || []).map((link) => {
                if (link.consignmentStockId !== target.id || budgetToRevert <= 0.0001) return link;
                const hasThisSettlement = (link.settlementIds || []).includes(settlement.settlementNumber);
                if (!hasThisSettlement && (link.settledAmount || 0) <= 0.0001) return link;
                const revertAmt = Number(Math.min(link.settledAmount || 0, budgetToRevert).toFixed(3));
                budgetToRevert = Number(Math.max(0, budgetToRevert - revertAmt).toFixed(3));
                const nextLinkSettledAmt = Math.max(0, Number(((link.settledAmount || 0) - revertAmt).toFixed(3)));
                const nextLinkSettledQty = link.supplierCost > 0
                  ? Number((nextLinkSettledAmt / link.supplierCost).toFixed(2))
                  : 0;
                return {
                  ...link,
                  settledAmount: nextLinkSettledAmt,
                  settledQuantity: Math.min(link.quantity, nextLinkSettledQty),
                  isSettled: Math.abs(nextLinkSettledAmt - link.soldCostTotal) <= 0.001 && link.soldCostTotal > 0,
                  settlementIds: (link.settlementIds || []).filter((id) => id !== settlement.settlementNumber),
                };
              });

              const logEntry: ConsignmentStockLog = {
                id: generateStableUniqueId('csl'),
                consignmentStockId: target.id,
                supplierId: target.supplierId,
                supplierName: target.supplierName,
                productId: target.productId,
                productName: target.productName,
                sku: target.sku,
                type: 'adjusted',
                quantity: 0,
                supplierCost: target.supplierCost,
                sellingPrice: target.sellingPrice,
                referenceNo: settlement.settlementNumber,
                date: dateStr,
                periodMonth: dateStr.slice(0, 7),
                shopId: target.shopId || payShopId,
                notes: `Reversed settlement ${settlement.settlementNumber} (-${formatBHD(sItem.payableAmount)}). Supplier payable restored to ${formatBHD(nextPayable)}.`,
                createdAt: nowIso,
              };
              this.state.consignment_logs = [logEntry, ...(this.state.consignment_logs || [])];
            }
          });

          this.state.consignment_settlements = (this.state.consignment_settlements || []).filter(
            (cs) => cs.id !== settlement.id
          );
        }

        this.state.payments = this.state.payments.filter((_, idx) => idx !== paymentIdx);
        this.persist();
        return {
          success: true,
          message: `Consignment settlement ${targetRef || ''} (${formatBHD(pAmount)}) reversed: Supplier payable restored and ${account === 'cash' ? 'Cash' : 'Bank'} balance restored.`,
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

    // 6. Business Transactions: Payment In & Payment Out (biz_pay_*)
    if (transactionId.startsWith('biz_pay_')) {
      const bpId = transactionId.replace('biz_pay_', '');
      const bp = (this.state.business_payments || []).find((b) => b.id === bpId);
      if (!bp) {
        return { success: false, message: 'Business payment record not found.', error: 'Not found' };
      }
      if (!this.isItemAccessible(bp.shopId)) {
        return { success: false, message: 'Forbidden: Access denied to payment from another shop.', error: 'Forbidden' };
      }
      const res = this.deleteBusinessPayment(bp.id);
      if (!res.success) {
        return { success: false, message: res.error || 'Failed to delete payment transaction.', error: res.error };
      }
      return {
        success: true,
        message: `${bp.direction === 'in' ? 'Payment In' : 'Payment Out'} ${bp.paymentNumber} of ${formatBHD(bp.amount)} deleted and balance reversed cleanly.`,
        reversedAmount: bp.amount,
        affectedAccount: bp.destinationSource === 'cash' ? 'cash' : 'bank',
      };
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
      bankAccountId?: string;
      date?: string;
      notes?: string;
      partyName?: string;
    }
  ): {
    success: boolean;
    message: string;
    error?: string;
  } {
    const activeUser = this.getActiveUser();
    if (activeUser) {
      const perms = this.getUserPermissions(activeUser);
      if (!perms.isSuperAdmin && !perms.isAdmin && !perms.actions.edit) {
        return {
          success: false,
          message: 'Access Denied: Edit permission is required to modify Cash & Bank transactions.',
          error: 'Unauthorized',
        };
      }
    }
    const activeShopId = this.getActiveShopId();
    const isMainShop = activeShopId === 'branch_1' || activeShopId === 'all' || this.isSuperAdmin();

    const resolvedAcct = updates.bankAccountId
      ? (this.state.bank_accounts || []).find((a) => a.id === updates.bankAccountId && !a.isDeleted)
      : undefined;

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

    if (transactionId.startsWith('op_bal_acct_')) {
      const acctId = transactionId.replace('op_bal_acct_', '');
      const acct = (this.state.bank_accounts || []).find((a) => a.id === acctId && !a.isDeleted);
      if (!acct) return { success: false, message: 'Bank account not found.', error: 'Not found' };
      if (!this.isItemAccessible(acct.shopId)) return { success: false, message: 'Forbidden: Access restricted.', error: 'Forbidden' };
      if (updates.amount !== undefined && !isNaN(updates.amount)) {
        acct.openingBalance = Math.max(0, Number(updates.amount.toFixed(3)));
      }
      acct.updatedAt = new Date().toISOString();
      this.persist();
      return { success: true, message: `${acct.bankName} (${acct.accountName}) opening balance updated to ${formatBHD(acct.openingBalance)}.` };
    }

    // Cleared Cheque Transaction Edit
    if (transactionId.startsWith('cheque_clr_')) {
      const chequeId = transactionId.replace('cheque_clr_', '');
      const cheque = (this.state.cheques || []).find((c) => c.id === chequeId && !c.isDeleted);
      if (!cheque) return { success: false, message: 'Cheque not found.', error: 'Not found' };
      if (!this.isItemAccessible(cheque.shopId)) return { success: false, message: 'Forbidden: Access restricted.', error: 'Forbidden' };
      if (updates.amount !== undefined && !isNaN(updates.amount)) {
        cheque.amount = Math.max(0.001, Number(updates.amount.toFixed(3)));
      }
      if (updates.date) cheque.clearedDate = updates.date;
      if (updates.notes !== undefined) cheque.notes = updates.notes;
      if (updates.partyName) cheque.partyName = updates.partyName;
      if (updates.bankAccountId !== undefined) {
        cheque.bankAccountId = updates.bankAccountId || undefined;
        cheque.bankAccountName = resolvedAcct ? `${resolvedAcct.bankName} — ${resolvedAcct.accountName}` : undefined;
        if (resolvedAcct) cheque.bankName = resolvedAcct.bankName;
      }
      cheque.updatedAt = new Date().toISOString();
      this.persist();
      return { success: true, message: `Cleared Cheque #${cheque.chequeNumber} updated. Balances refreshed.` };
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

      if (updates.source === 'cash') {
        sale.bankAccountId = undefined;
        sale.bankAccountName = undefined;
        sale.bankName = undefined;
      } else if (updates.bankAccountId !== undefined) {
        sale.bankAccountId = updates.bankAccountId || undefined;
        sale.bankAccountName = resolvedAcct ? `${resolvedAcct.bankName} — ${resolvedAcct.accountName}` : undefined;
        sale.bankName = resolvedAcct?.bankName;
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
        inv.bankAccountId = sale.bankAccountId;
        inv.bankAccountName = sale.bankAccountName;
        inv.bankName = sale.bankName;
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
      if (updates.source === 'cash') {
        payment.bankAccountId = undefined;
        payment.bankAccountName = undefined;
        payment.bankName = undefined;
      } else if (updates.bankAccountId !== undefined) {
        payment.bankAccountId = updates.bankAccountId || undefined;
        payment.bankAccountName = resolvedAcct ? `${resolvedAcct.bankName} — ${resolvedAcct.accountName}` : undefined;
        payment.bankName = resolvedAcct?.bankName;
      }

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

      // Prevent desyncing consignment settlement amount via Cash & Bank quick edit
      if (payment.type === 'supplier_payment' && payment.referenceType === 'consignment_settlement' && Math.abs(diff) > 0.0001) {
        payment.amount = oldAmount;
        return {
          success: false,
          message: 'To change a consignment settlement amount, delete this settlement entry in Cash & Bank (to restore supplier payable) and record a new settlement in Consignment.',
          error: 'Immutable settlement amount',
        };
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
        bankAccountId: updates.source === 'cash' ? undefined : (updates.bankAccountId !== undefined ? updates.bankAccountId || undefined : expense.bankAccountId),
        bankAccountName: updates.source === 'cash' ? undefined : (updates.bankAccountId !== undefined ? (resolvedAcct ? `${resolvedAcct.bankName} — ${resolvedAcct.accountName}` : undefined) : expense.bankAccountName),
        bankName: updates.source === 'cash' ? undefined : (updates.bankAccountId !== undefined ? resolvedAcct?.bankName : expense.bankName),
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
        if (updates.source === 'cash') {
          po.bankAccountId = undefined;
          po.bankAccountName = undefined;
          po.bankName = undefined;
        } else if (updates.bankAccountId !== undefined) {
          po.bankAccountId = updates.bankAccountId || undefined;
          po.bankAccountName = resolvedAcct ? `${resolvedAcct.bankName} — ${resolvedAcct.accountName}` : undefined;
          po.bankName = resolvedAcct?.bankName;
        }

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

    // 7. Business Transactions (biz_pay_*)
    if (transactionId.startsWith('biz_pay_')) {
      const bpId = transactionId.replace('biz_pay_', '');
      const bp = (this.state.business_payments || []).find((b) => b.id === bpId);
      if (bp) {
        if (!this.isItemAccessible(bp.shopId)) {
          return { success: false, message: 'Forbidden: Access denied to payment from another shop.', error: 'Forbidden' };
        }
        if (updates.amount !== undefined && !isNaN(updates.amount)) {
          bp.amount = Math.max(0.001, Number(updates.amount.toFixed(3)));
        }
        if (updates.source) bp.destinationSource = updates.source;
        if (updates.paymentMethod) bp.paymentMethod = updates.paymentMethod;
        if (updates.date) bp.date = updates.date;
        if (updates.notes !== undefined) bp.notes = updates.notes;
        if (updates.partyName) bp.partyName = updates.partyName;
        if (updates.source === 'cash') {
          bp.bankAccountId = undefined;
          bp.bankAccountName = undefined;
          bp.bankName = undefined;
        } else if (updates.bankAccountId !== undefined) {
          bp.bankAccountId = updates.bankAccountId || undefined;
          bp.bankAccountName = resolvedAcct ? `${resolvedAcct.bankName} — ${resolvedAcct.accountName}` : undefined;
          bp.bankName = resolvedAcct?.bankName;
        }
        bp.updatedAt = new Date().toISOString();
        this.persist();
        return { success: true, message: `Business payment ${bp.paymentNumber} updated. Balances refreshed.` };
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

  public getConsignmentBatches(): ConsignmentBatch[] {
    return this.getState().consignment_batches || [];
  }

  public getConsignmentBatchesForProduct(productId: string, onlyAvailable: boolean = true): ConsignmentBatch[] {
    const list = (this.getState().consignment_batches || [])
      .filter((b) => b.productId === productId)
      .sort((a, b) => {
        const dA = (a.receivedDate || a.createdAt || '').localeCompare(b.receivedDate || b.createdAt || '');
        if (dA !== 0) return dA;
        return (a.createdAt || '').localeCompare(b.createdAt || '');
      });
    return onlyAvailable ? list.filter((b) => b.remainingQuantity > 0) : list;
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

  private ensureLegacyConsignmentBatchesMut(consignmentStockId?: string): void {
    if (!Array.isArray(this.state.consignment_batches)) {
      this.state.consignment_batches = [];
    }
    const candidates = consignmentStockId
      ? (this.state.consignment_stocks || []).filter((cs) => cs.id === consignmentStockId)
      : (this.state.consignment_stocks || []);

    candidates.forEach((cs) => {
      if (!cs || cs.receivedQuantity <= 0) return;
      const hasBatches = this.state.consignment_batches!.some((b) => b.consignmentStockId === cs.id);
      if (hasBatches) return;

      const vatCalc = computeConsignmentPurchaseVat({
        quantity: cs.receivedQuantity,
        enteredUnitCost: cs.unitCostExclVat ?? cs.supplierCost ?? 0,
        vatApplicable: cs.vatApplicable === true,
        vatMode: cs.vatMode || (cs.vatApplicable ? 'exclusive' : 'exempt'),
        vatRate: cs.vatRate ?? 0,
      });

      const legacyBatch: ConsignmentBatch = {
        id: `cbatch_legacy_${cs.id}`,
        consignmentStockId: cs.id,
        supplierId: cs.supplierId,
        supplierName: cs.supplierName,
        productId: cs.productId,
        productName: cs.productName,
        sku: cs.sku,
        barcode: cs.barcode,
        initialQuantity: cs.receivedQuantity,
        remainingQuantity: Math.max(0, Math.min(cs.receivedQuantity, cs.remainingQuantity)),
        vatApplicable: vatCalc.vatApplicable,
        vatMode: vatCalc.vatMode,
        vatRate: vatCalc.vatRate,
        unitCostExclVat: cs.unitCostExclVat ?? vatCalc.unitCostExclVat,
        purchaseVatPerUnit: cs.purchaseVatPerUnit ?? vatCalc.purchaseVatPerUnit,
        unitCostInclVat: cs.unitCostInclVat ?? vatCalc.unitCostInclVat,
        totalPurchaseExclVat: cs.totalPurchaseExclVat ?? vatCalc.totalPurchaseExclVat,
        totalPurchaseVat: cs.totalPurchaseVat ?? vatCalc.totalPurchaseVat,
        totalPurchaseInclVat: cs.totalPurchaseInclVat ?? vatCalc.totalPurchaseInclVat,
        sellingPrice: cs.sellingPrice,
        sellingVatApplicable: cs.sellingVatApplicable,
        sellingVatMode: cs.sellingVatMode,
        sellingVatRate: cs.sellingVatRate,
        sellingPriceInclVat: cs.sellingPriceInclVat,
        receivedDate: cs.receivedDate,
        periodMonth: cs.periodMonth,
        referenceNo: `CONS-${(cs.receivedDate || '').replace(/-/g, '')}`,
        notes: cs.notes,
        shopId: cs.shopId || 'branch_1',
        createdAt: cs.createdAt || new Date().toISOString(),
        updatedAt: cs.updatedAt,
      };
      this.state.consignment_batches!.push(legacyBatch);
    });
  }

  private recomputeConsignmentStockAggregateMut(consignmentStockId: string): void {
    const stocks = this.state.consignment_stocks || [];
    const idx = stocks.findIndex((cs) => cs.id === consignmentStockId);
    if (idx === -1) return;

    const existing = stocks[idx];
    const batches = (this.state.consignment_batches || [])
      .filter((b) => b.consignmentStockId === consignmentStockId)
      .sort((a, b) => {
        const dCmp = (a.receivedDate || '').localeCompare(b.receivedDate || '');
        if (dCmp !== 0) return dCmp;
        return (a.createdAt || '').localeCompare(b.createdAt || '');
      });

    const receivedQuantity =
      batches.length > 0
        ? batches.reduce((s, b) => s + Math.max(0, Number(b.initialQuantity) || 0), 0)
        : existing.receivedQuantity;
    const remainingQuantity =
      batches.length > 0
        ? batches.reduce((s, b) => s + Math.max(0, Number(b.remainingQuantity) || 0), 0)
        : existing.remainingQuantity;
    const soldQuantity = Math.max(0, receivedQuantity - remainingQuantity);

    const totalPurchaseExclVat =
      batches.length > 0
        ? roundBHD(batches.reduce((s, b) => s + (Number(b.totalPurchaseExclVat) || 0), 0))
        : existing.totalPurchaseExclVat ?? roundBHD((existing.unitCostExclVat ?? existing.supplierCost) * receivedQuantity);
    const totalPurchaseVat =
      batches.length > 0
        ? roundBHD(batches.reduce((s, b) => s + (Number(b.totalPurchaseVat) || 0), 0))
        : existing.totalPurchaseVat ?? 0;
    const totalPurchaseInclVat =
      batches.length > 0
        ? roundBHD(batches.reduce((s, b) => s + (Number(b.totalPurchaseInclVat) || 0), 0))
        : existing.totalPurchaseInclVat ?? totalPurchaseExclVat;

    const links = (this.state.consignment_sales || []).filter((l) => l.consignmentStockId === consignmentStockId);
    const soldCostTotal =
      links.length > 0
        ? roundBHD(links.reduce((s, l) => s + (Number(l.soldCostTotal) || 0), 0))
        : existing.soldCostTotal;
    const soldPayableTotal =
      links.length > 0
        ? roundBHD(links.reduce((s, l) => s + (Number(l.soldPayableTotal ?? l.soldCostTotal) || 0), 0))
        : existing.soldPayableTotal ?? soldCostTotal;
    const salesTotal =
      links.length > 0
        ? roundBHD(links.reduce((s, l) => s + (Number(l.salesTotal) || 0), 0))
        : existing.salesTotal;
    const salesVatTotal =
      links.length > 0
        ? roundBHD(links.reduce((s, l) => s + (Number(l.salesVatAmount) || 0), 0))
        : existing.salesVatTotal ?? 0;
    const salesTotalInclVat =
      links.length > 0
        ? roundBHD(links.reduce((s, l) => s + (Number(l.salesTotalInclVat ?? l.salesTotal) || 0), 0))
        : existing.salesTotalInclVat ?? salesTotal;

    const consignmentProfit = roundBHD(salesTotal - soldCostTotal);
    const settledAmountTotal = roundBHD(existing.settledAmountTotal || 0);
    const supplierPayable = Math.max(0, roundBHD(soldPayableTotal - settledAmountTotal));

    const latestBatch = batches[batches.length - 1];
    this.state.consignment_stocks[idx] = {
      ...existing,
      receivedQuantity,
      soldQuantity,
      remainingQuantity,
      soldCostTotal,
      soldPayableTotal,
      salesTotal,
      salesVatTotal,
      salesTotalInclVat,
      consignmentProfit,
      supplierPayable,
      totalPurchaseExclVat,
      totalPurchaseVat,
      totalPurchaseInclVat,
      ...(latestBatch
        ? {
            supplierCost: latestBatch.unitCostExclVat,
            unitCostExclVat: latestBatch.unitCostExclVat,
            purchaseVatPerUnit: latestBatch.purchaseVatPerUnit,
            unitCostInclVat: latestBatch.unitCostInclVat,
            vatApplicable: latestBatch.vatApplicable,
            vatMode: latestBatch.vatMode,
            vatRate: latestBatch.vatRate,
            sellingPrice: latestBatch.sellingPrice,
            sellingVatApplicable: latestBatch.sellingVatApplicable,
            sellingVatMode: latestBatch.sellingVatMode,
            sellingVatRate: latestBatch.sellingVatRate,
            sellingPriceInclVat: latestBatch.sellingPriceInclVat,
          }
        : {}),
    };
  }

  private consumeConsignmentBatchesFifoMut(
    consignmentStockId: string,
    requestedQty: number
  ): {
    allocations: StockBatchAllocation[];
    totalCostExclVat: number;
    totalPayableInclVat: number;
    averageUnitCost: number;
    consumedQty: number;
  } {
    this.ensureLegacyConsignmentBatchesMut(consignmentStockId);
    const orderedIds = (this.state.consignment_batches || [])
      .filter((b) => b.consignmentStockId === consignmentStockId && b.remainingQuantity > 0)
      .sort((a, b) => {
        const dCmp = (a.receivedDate || '').localeCompare(b.receivedDate || '');
        if (dCmp !== 0) return dCmp;
        return (a.createdAt || '').localeCompare(b.createdAt || '');
      })
      .map((b) => b.id);

    let remainingNeed = Math.max(0, Number(requestedQty) || 0);
    const allocations: StockBatchAllocation[] = [];
    let totalCostExclVat = 0;
    let totalPayableInclVat = 0;
    let consumedQty = 0;

    for (const batchId of orderedIds) {
      if (remainingNeed <= 0) break;
      const bIdx = (this.state.consignment_batches || []).findIndex((b) => b.id === batchId);
      if (bIdx === -1) continue;
      const batch = this.state.consignment_batches![bIdx];
      const avail = Math.max(0, Number(batch.remainingQuantity) || 0);
      if (avail <= 0) continue;

      const take = Math.min(remainingNeed, avail);
      const batchCostTotal = roundBHD(take * batch.unitCostExclVat);
      const batchPayableTotal = roundBHD(take * batch.unitCostInclVat);

      allocations.push({
        batchId: batch.id,
        sourceType: 'consignment',
        referenceNumber: batch.referenceNo || 'CONSIGNMENT',
        receivedAt: batch.receivedDate,
        quantity: take,
        unitCost: batch.unitCostExclVat,
        totalCost: batchCostTotal,
        unitVat: batch.purchaseVatPerUnit,
        unitCostInclVat: batch.unitCostInclVat,
        vatRate: batch.vatRate,
      });

      this.state.consignment_batches![bIdx] = {
        ...batch,
        remainingQuantity: Math.max(0, avail - take),
        updatedAt: new Date().toISOString(),
      };

      totalCostExclVat = roundBHD(totalCostExclVat + batchCostTotal);
      totalPayableInclVat = roundBHD(totalPayableInclVat + batchPayableTotal);
      consumedQty += take;
      remainingNeed -= take;
    }

    const averageUnitCost =
      consumedQty > 0 ? Number((totalCostExclVat / consumedQty).toFixed(6)) : 0;

    return {
      allocations,
      totalCostExclVat,
      totalPayableInclVat,
      averageUnitCost,
      consumedQty,
    };
  }

  private restoreConsignmentBatchesFifoMut(
    consignmentStockId: string,
    returnQty: number,
    allocations?: StockBatchAllocation[]
  ): StockBatchAllocation[] {
    this.ensureLegacyConsignmentBatchesMut(consignmentStockId);
    let remToRestore = Math.max(0, Number(returnQty) || 0);
    const restoredAllocs: StockBatchAllocation[] = [];
    if (remToRestore <= 0) return restoredAllocs;

    const batches = this.state.consignment_batches || [];

    // Restore in reverse allocation order (LIFO unwind so remaining units stay strictly FIFO oldest-consumed)
    if (Array.isArray(allocations) && allocations.length > 0) {
      for (let i = allocations.length - 1; i >= 0 && remToRestore > 0; i--) {
        const alloc = allocations[i];
        const bIdx = batches.findIndex((b) => b.id === alloc.batchId);
        if (bIdx === -1) continue;
        const batch = batches[bIdx];
        const maxHeadroom = Math.max(0, batch.initialQuantity - batch.remainingQuantity);
        const putBack = Math.min(remToRestore, alloc.quantity || remToRestore, maxHeadroom);
        if (putBack > 0) {
          batches[bIdx] = {
            ...batch,
            remainingQuantity: batch.remainingQuantity + putBack,
            updatedAt: new Date().toISOString(),
          };
          restoredAllocs.push({
            ...alloc,
            quantity: putBack,
            totalCost: roundBHD(putBack * alloc.unitCost),
          });
          remToRestore -= putBack;
        }
      }
    }

    // Fallback: restore onto latest batch(es) with headroom if no allocations matched
    if (remToRestore > 0) {
      const candidates = batches
        .filter((b) => b.consignmentStockId === consignmentStockId && b.remainingQuantity < b.initialQuantity)
        .sort((a, b) => (b.receivedDate || '').localeCompare(a.receivedDate || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));

      for (const cand of candidates) {
        if (remToRestore <= 0) break;
        const bIdx = batches.findIndex((b) => b.id === cand.id);
        if (bIdx === -1) continue;
        const headroom = Math.max(0, batches[bIdx].initialQuantity - batches[bIdx].remainingQuantity);
        const putBack = Math.min(remToRestore, headroom);
        if (putBack > 0) {
          batches[bIdx] = {
            ...batches[bIdx],
            remainingQuantity: batches[bIdx].remainingQuantity + putBack,
            updatedAt: new Date().toISOString(),
          };
          restoredAllocs.push({
            batchId: cand.id,
            sourceType: 'consignment',
            referenceNumber: cand.referenceNo,
            receivedAt: cand.receivedDate,
            quantity: putBack,
            unitCost: cand.unitCostExclVat,
            totalCost: roundBHD(putBack * cand.unitCostExclVat),
            unitVat: cand.purchaseVatPerUnit,
            unitCostInclVat: cand.unitCostInclVat,
            vatRate: cand.vatRate,
          });
          remToRestore -= putBack;
        }
      }
    }

    return restoredAllocs;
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
    shopId?: string;
  }): { product: Product; isExisting: boolean } {
    const cleanName = (params.name || '').trim();
    const cleanSku = (params.sku || '').trim();
    const cleanBarcode = (params.barcode || '').trim();
    const cleanBrand = (params.brand || '').trim();
    const cleanModel = (params.model || params.description || '').trim();
    const cleanWarranty = params.warranty !== undefined ? params.warranty.trim() : undefined;

    const linkedSupplier = params.supplierId
      ? (this.state.suppliers || []).find((s) => s.id === params.supplierId)
      : undefined;
    const resolvedShopId =
      params.shopId ||
      linkedSupplier?.shopId ||
      (this.isSuperAdmin() ? this.resolveNewItemShopId() : this.getActiveShopId()) ||
      'branch_1';

    // Prevent duplicate Item records within the same shop: reuse existing shop Inventory item if Name, SKU/Code, or Barcode matches
    const existing = (this.state.products || []).find((p) => {
      if ((p.shopId || 'branch_1') !== resolvedShopId) return false;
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
      if (!existing.barcode && cleanBarcode && this.isBarcodeUnique(cleanBarcode, existing.id, resolvedShopId)) {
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
      cleanBarcode && this.isBarcodeUnique(cleanBarcode, undefined, resolvedShopId)
        ? cleanBarcode
        : this.generateUniqueBarcode('200', [], resolvedShopId);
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
      shopId: resolvedShopId,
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
      vatApplicable?: boolean;
      vatMode?: ConsignmentVatModeType;
      vatRate?: number;
      sellingVatApplicable?: boolean;
      sellingVatMode?: ConsignmentVatModeType;
      sellingVatRate?: number;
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
    const shopSettings = this.getShopSettings(targetShopId);
    const shopVatEnabled = shopSettings.vatEnabled !== false;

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
    if (!Array.isArray(this.state.consignment_batches)) this.state.consignment_batches = [];
    if (!Array.isArray(this.state.consignment_logs)) this.state.consignment_logs = [];

    validItems.forEach((entry, idx) => {
      const product =
        this.state.products.find((p) => p.id === entry.productId && (p.shopId || 'branch_1') === targetShopId) ||
        this.state.products.find((p) => p.id === entry.productId && this.isItemAccessible(p.shopId));
      if (!product) return;

      const qty = Math.max(1, Math.round(Number(entry.quantity) || 0));
      const purchaseVat = computeConsignmentPurchaseVat({
        quantity: qty,
        enteredUnitCost: Number(entry.supplierCost) || 0,
        vatApplicable: entry.vatApplicable,
        vatMode: entry.vatMode,
        vatRate: entry.vatRate ?? shopSettings.taxRate ?? 10,
      });

      const sellingVat = computeConsignmentSellingVat({
        enteredSellingPrice: Number(entry.sellingPrice) || 0,
        sellingVatApplicable: entry.sellingVatApplicable,
        sellingVatMode: entry.sellingVatMode,
        vatRate: entry.sellingVatRate ?? shopSettings.taxRate ?? 10,
        shopVatEnabled,
      });

      const supplierCost = purchaseVat.unitCostExclVat;
      const sellingPrice = sellingVat.sellingPriceExclVat;
      const entryWarranty =
        entry.warranty !== undefined ? entry.warranty.trim() : undefined;

      // Sync metadata (never stock!) to product catalog if provided and non-conflicting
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
        this.isBarcodeUnique(entry.barcode.trim(), product.id, targetShopId)
      ) {
        prodUpdates.barcode = entry.barcode.trim();
      }
      if (Object.keys(prodUpdates).length > 0) {
        Object.assign(product, prodUpdates);
      }

      const existingIdx = this.state.consignment_stocks.findIndex(
        (cs) =>
          cs.supplierId === supplier.id &&
          cs.productId === product.id &&
          (cs.shopId || 'branch_1') === targetShopId
      );

      let parentStockId = '';
      let isReplenishment = false;

      if (existingIdx >= 0) {
        isReplenishment = true;
        const existing = this.state.consignment_stocks[existingIdx];
        if (!this.isItemAccessible(existing.shopId)) return;
        parentStockId = existing.id;

        // Preserve any prior consignment quantities as an immutable historical batch before appending the new batch
        this.ensureLegacyConsignmentBatchesMut(parentStockId);

        const resolvedWarranty =
          entryWarranty !== undefined
            ? entryWarranty || undefined
            : existing.warranty ?? product.warranty;

        this.state.consignment_stocks[existingIdx] = {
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
          receivedDate: dateStr,
          periodMonth,
          shopId: existing.shopId || targetShopId,
          notes: entry.notes || params.notes || existing.notes,
          updatedAt: nowIso,
        };
      } else {
        parentStockId = generateStableUniqueId('cstock', `${targetShopId}_${supplier.id}_${product.id}_${idx}`);
        const resolvedWarranty =
          entryWarranty !== undefined ? entryWarranty || undefined : product.warranty;
        const newStock: ConsignmentStockItem = {
          id: parentStockId,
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
          vatApplicable: purchaseVat.vatApplicable,
          vatMode: purchaseVat.vatMode,
          vatRate: purchaseVat.vatRate,
          unitCostExclVat: purchaseVat.unitCostExclVat,
          purchaseVatPerUnit: purchaseVat.purchaseVatPerUnit,
          unitCostInclVat: purchaseVat.unitCostInclVat,
          totalPurchaseExclVat: purchaseVat.totalPurchaseExclVat,
          totalPurchaseVat: purchaseVat.totalPurchaseVat,
          totalPurchaseInclVat: purchaseVat.totalPurchaseInclVat,
          sellingVatApplicable: sellingVat.vatApplicable,
          sellingVatMode: sellingVat.vatMode,
          sellingVatRate: sellingVat.vatRate,
          sellingPriceInclVat: sellingVat.sellingPriceInclVat,
          soldCostTotal: 0,
          soldPayableTotal: 0,
          salesTotal: 0,
          salesVatTotal: 0,
          salesTotalInclVat: 0,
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
      }

      const refPrefix = isReplenishment ? 'REPL' : 'CONS';
      const batchRefNo = `${refPrefix}-${dateStr.replace(/-/g, '')}`;
      const newBatch: ConsignmentBatch = {
        id: generateStableUniqueId('cbatch', `${parentStockId}_${dateStr}_${idx}`),
        consignmentStockId: parentStockId,
        supplierId: supplier.id,
        supplierName: supplier.companyName,
        productId: product.id,
        productName: product.name,
        sku: entry.sku?.trim() || product.sku || product.code,
        barcode: entry.barcode?.trim() || product.barcode,
        initialQuantity: qty,
        remainingQuantity: qty,
        vatApplicable: purchaseVat.vatApplicable,
        vatMode: purchaseVat.vatMode,
        vatRate: purchaseVat.vatRate,
        unitCostExclVat: purchaseVat.unitCostExclVat,
        purchaseVatPerUnit: purchaseVat.purchaseVatPerUnit,
        unitCostInclVat: purchaseVat.unitCostInclVat,
        totalPurchaseExclVat: purchaseVat.totalPurchaseExclVat,
        totalPurchaseVat: purchaseVat.totalPurchaseVat,
        totalPurchaseInclVat: purchaseVat.totalPurchaseInclVat,
        sellingPrice,
        sellingVatApplicable: sellingVat.vatApplicable,
        sellingVatMode: sellingVat.vatMode,
        sellingVatRate: sellingVat.vatRate,
        sellingPriceInclVat: sellingVat.sellingPriceInclVat,
        receivedDate: dateStr,
        periodMonth,
        referenceNo: batchRefNo,
        notes: entry.notes || params.notes,
        shopId: targetShopId,
        createdAt: new Date(Date.now() + idx).toISOString(),
        updatedAt: new Date(Date.now() + idx).toISOString(),
      };
      this.state.consignment_batches!.push(newBatch);

      // Recompute parent stock totals cleanly from immutable batches without overwriting historical batch costs
      this.recomputeConsignmentStockAggregateMut(parentStockId);
      const refreshedParent = this.state.consignment_stocks.find((cs) => cs.id === parentStockId);
      if (refreshedParent) {
        updatedRecords.push(refreshedParent);
      }

      const vatNotePart = purchaseVat.vatApplicable
        ? ` | Cost Excl VAT: ${formatBHD(purchaseVat.unitCostExclVat)} + VAT ${purchaseVat.vatRate}% (${formatBHD(purchaseVat.purchaseVatPerUnit)}) = ${formatBHD(purchaseVat.unitCostInclVat)}/pc`
        : ' | VAT: Exempt / 0%';

      const logEntry: ConsignmentStockLog = {
        id: generateStableUniqueId('csl', `${parentStockId}_${newBatch.id}`),
        consignmentStockId: parentStockId,
        batchId: newBatch.id,
        supplierId: supplier.id,
        supplierName: supplier.companyName,
        productId: product.id,
        productName: product.name,
        sku: product.sku || product.code,
        type: isReplenishment ? 'replenished' : 'received',
        quantity: qty,
        supplierCost,
        sellingPrice,
        vatApplicable: purchaseVat.vatApplicable,
        vatMode: purchaseVat.vatMode,
        vatRate: purchaseVat.vatRate,
        unitCostExclVat: purchaseVat.unitCostExclVat,
        purchaseVatPerUnit: purchaseVat.purchaseVatPerUnit,
        unitCostInclVat: purchaseVat.unitCostInclVat,
        totalPurchaseExclVat: purchaseVat.totalPurchaseExclVat,
        totalPurchaseVat: purchaseVat.totalPurchaseVat,
        totalPurchaseInclVat: purchaseVat.totalPurchaseInclVat,
        referenceNo: batchRefNo,
        date: dateStr,
        periodMonth,
        shopId: targetShopId,
        notes:
          (entry.notes || params.notes || (isReplenishment ? `Replenished +${qty} pcs` : `Initial consignment delivery: ${qty} pcs`)) +
          vatNotePart,
        createdAt: nowIso,
      };
      this.state.consignment_logs = [logEntry, ...this.state.consignment_logs!];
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
      vatApplicable?: boolean;
      vatMode?: ConsignmentVatModeType;
      vatRate?: number;
      sellingVatApplicable?: boolean;
      sellingVatMode?: ConsignmentVatModeType;
      sellingVatRate?: number;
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
    const targetShopId = existing.shopId || this.getActiveShopId() || 'branch_1';
    const shopSettings = this.getShopSettings(targetShopId);

    this.ensureLegacyConsignmentBatchesMut(id);

    const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 16);
    const newReceived =
      updates.receivedQuantity !== undefined
        ? Math.max(existing.soldQuantity, Math.round(Number(updates.receivedQuantity) || 0))
        : existing.receivedQuantity;
    const newDate = updates.receivedDate ? updates.receivedDate.split('T')[0].split(' ')[0] : existing.receivedDate;
    const newWarranty =
      updates.warranty !== undefined ? updates.warranty.trim() || undefined : existing.warranty;

    if (updates.barcode !== undefined) {
      const cleanBarcode = updates.barcode.trim();
      const excludeIds = [existing.id, existing.productId || ''].filter(Boolean);
      if (cleanBarcode && !this.isBarcodeUnique(cleanBarcode, excludeIds, targetShopId)) {
        return {
          success: false,
          message: 'This barcode already exists. Please enter a different barcode.',
        };
      }
    }

    // Sync warranty/sku/barcode to linked Product if edited (never touch product.stock)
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
        if (updates.barcode !== undefined) {
          prod.barcode = updates.barcode.trim() || undefined;
        }
      }
    }

    // Adjust the latest batch for quantity or cost/VAT edits while preserving earlier batch costs
    const itemBatches = (this.state.consignment_batches || [])
      .filter((b) => b.consignmentStockId === id)
      .sort((a, b) => (a.receivedDate || '').localeCompare(b.receivedDate || '') || (a.createdAt || '').localeCompare(b.createdAt || ''));

    const latestBatch = itemBatches[itemBatches.length - 1];
    const resolvedPurchaseVat = computeConsignmentPurchaseVat({
      quantity: latestBatch ? latestBatch.initialQuantity : newReceived,
      enteredUnitCost:
        updates.supplierCost !== undefined
          ? Number(updates.supplierCost) || 0
          : latestBatch?.unitCostExclVat ?? existing.unitCostExclVat ?? existing.supplierCost,
      vatApplicable:
        updates.vatApplicable !== undefined
          ? updates.vatApplicable
          : latestBatch?.vatApplicable ?? Boolean(existing.vatApplicable),
      vatMode:
        updates.vatMode !== undefined
          ? updates.vatMode
          : latestBatch?.vatMode ?? existing.vatMode ?? 'exempt',
      vatRate:
        updates.vatRate !== undefined
          ? updates.vatRate
          : latestBatch?.vatRate ?? existing.vatRate ?? shopSettings.taxRate ?? 10,
    });

    const resolvedSellingVat = computeConsignmentSellingVat({
      enteredSellingPrice:
        updates.sellingPrice !== undefined
          ? Number(updates.sellingPrice) || 0
          : latestBatch?.sellingPrice ?? existing.sellingPrice,
      sellingVatApplicable:
        updates.sellingVatApplicable !== undefined
          ? updates.sellingVatApplicable
          : latestBatch?.sellingVatApplicable ?? existing.sellingVatApplicable,
      sellingVatMode:
        updates.sellingVatMode !== undefined
          ? updates.sellingVatMode
          : latestBatch?.sellingVatMode ?? existing.sellingVatMode,
      vatRate:
        updates.sellingVatRate !== undefined
          ? updates.sellingVatRate
          : latestBatch?.sellingVatRate ?? existing.sellingVatRate ?? shopSettings.taxRate ?? 10,
      shopVatEnabled: shopSettings.vatEnabled !== false,
    });

    if (latestBatch) {
      const bIdx = this.state.consignment_batches!.findIndex((b) => b.id === latestBatch.id);
      if (bIdx !== -1) {
        const qtyDiff = newReceived - existing.receivedQuantity;
        const nextBatchInitial = Math.max(
          latestBatch.initialQuantity - latestBatch.remainingQuantity,
          latestBatch.initialQuantity + qtyDiff
        );
        const nextBatchRem = Math.max(0, latestBatch.remainingQuantity + qtyDiff);
        const recalcBatchVat = computeConsignmentPurchaseVat({
          quantity: nextBatchInitial,
          enteredUnitCost:
            updates.supplierCost !== undefined
              ? Number(updates.supplierCost) || 0
              : latestBatch.unitCostExclVat,
          vatApplicable: resolvedPurchaseVat.vatApplicable,
          vatMode: resolvedPurchaseVat.vatMode,
          vatRate: resolvedPurchaseVat.vatRate,
        });
        this.state.consignment_batches![bIdx] = {
          ...latestBatch,
          initialQuantity: nextBatchInitial,
          remainingQuantity: nextBatchRem,
          vatApplicable: recalcBatchVat.vatApplicable,
          vatMode: recalcBatchVat.vatMode,
          vatRate: recalcBatchVat.vatRate,
          unitCostExclVat: recalcBatchVat.unitCostExclVat,
          purchaseVatPerUnit: recalcBatchVat.purchaseVatPerUnit,
          unitCostInclVat: recalcBatchVat.unitCostInclVat,
          totalPurchaseExclVat: recalcBatchVat.totalPurchaseExclVat,
          totalPurchaseVat: recalcBatchVat.totalPurchaseVat,
          totalPurchaseInclVat: recalcBatchVat.totalPurchaseInclVat,
          sellingPrice: resolvedSellingVat.sellingPriceExclVat,
          sellingVatApplicable: resolvedSellingVat.vatApplicable,
          sellingVatMode: resolvedSellingVat.vatMode,
          sellingVatRate: resolvedSellingVat.vatRate,
          sellingPriceInclVat: resolvedSellingVat.sellingPriceInclVat,
          receivedDate: newDate,
          periodMonth: newDate.slice(0, 7),
          updatedAt: nowIso,
        };
      }
    }

    // Update unsettled sale links ONLY when single-batch cost is edited directly without multiple distinct batches
    if (
      itemBatches.length <= 1 &&
      (updates.supplierCost !== undefined || updates.vatApplicable !== undefined || updates.vatRate !== undefined)
    ) {
      this.state.consignment_sales = (this.state.consignment_sales || []).map((link) => {
        if (link.consignmentStockId !== id || link.isSettled) return link;
        const linkCostTotal = roundBHD(resolvedPurchaseVat.unitCostExclVat * link.quantity);
        const linkPayableTotal = roundBHD(resolvedPurchaseVat.unitCostInclVat * link.quantity);
        return {
          ...link,
          supplierCost: resolvedPurchaseVat.unitCostExclVat,
          soldCostTotal: linkCostTotal,
          soldPayableTotal: linkPayableTotal,
          consignmentProfit: roundBHD(link.salesTotal - linkCostTotal),
        };
      });
    }

    this.state.consignment_stocks[idx] = {
      ...existing,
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
      shopId: existing.shopId || targetShopId,
      updatedAt: nowIso,
    };

    this.recomputeConsignmentStockAggregateMut(id);
    const updatedItem = this.state.consignment_stocks[idx];

    const logEntry: ConsignmentStockLog = {
      id: generateStableUniqueId('csl'),
      consignmentStockId: updatedItem.id,
      supplierId: updatedItem.supplierId,
      supplierName: updatedItem.supplierName,
      productId: updatedItem.productId,
      productName: updatedItem.productName,
      sku: updatedItem.sku,
      type: 'adjusted',
      quantity: updatedItem.receivedQuantity - existing.receivedQuantity,
      supplierCost: updatedItem.supplierCost,
      sellingPrice: updatedItem.sellingPrice,
      vatApplicable: updatedItem.vatApplicable,
      vatMode: updatedItem.vatMode,
      vatRate: updatedItem.vatRate,
      unitCostExclVat: updatedItem.unitCostExclVat,
      purchaseVatPerUnit: updatedItem.purchaseVatPerUnit,
      unitCostInclVat: updatedItem.unitCostInclVat,
      date: newDate,
      periodMonth: newDate.slice(0, 7),
      shopId: updatedItem.shopId || targetShopId,
      notes: `Updated consignment item (Received: ${updatedItem.receivedQuantity}, Remaining: ${updatedItem.remainingQuantity}, Cost Excl VAT: ${formatBHD(updatedItem.supplierCost)}${updatedItem.vatApplicable ? `, VAT ${updatedItem.vatRate}%: ${formatBHD(updatedItem.purchaseVatPerUnit || 0)}` : ', VAT Exempt'})`,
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
    const removedBatches = (this.state.consignment_batches || []).filter((b) => b.consignmentStockId === id);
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
    for (const batch of removedBatches) {
      markers.push({
        id: batch.id,
        collection: 'consignment_batches',
        shopId: batch.shopId || csShopId,
      });
    }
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
    this.state.consignment_batches = (this.state.consignment_batches || []).filter(
      (b) => b.consignmentStockId !== id
    );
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

  public recordConsignmentSaleFromInvoice(
    sale: Sale,
    item: SaleItem,
    lineIndex?: number
  ): {
    link: ConsignmentSaleLink;
    allocations: StockBatchAllocation[];
    totalCostExclVat: number;
    totalPayableInclVat: number;
    averageUnitCost: number;
    salesVatAmount: number;
    salesTotalInclVat: number;
  } | null {
    if (!Array.isArray(this.state.consignment_stocks)) this.state.consignment_stocks = [];
    if (!Array.isArray(this.state.consignment_batches)) this.state.consignment_batches = [];
    if (!Array.isArray(this.state.consignment_sales)) this.state.consignment_sales = [];
    if (!Array.isArray(this.state.consignment_logs)) this.state.consignment_logs = [];

    const saleShopId = sale.shopId || this.getActiveShopId() || 'branch_1';
    const targetIdx = this.state.consignment_stocks.findIndex(
      (cs) =>
        (item.consignmentStockId && cs.id === item.consignmentStockId) ||
        (!item.consignmentStockId &&
          item.consignmentSupplierId &&
          cs.supplierId === item.consignmentSupplierId &&
          cs.productId === item.productId &&
          (cs.shopId || 'branch_1') === saleShopId)
    );
    if (targetIdx === -1) return null;

    const target = this.state.consignment_stocks[targetIdx];

    // Duplicate prevention scoped by shop & cart line index
    const existingLink = this.state.consignment_sales.find((link) => {
      const sameSale =
        link.saleId === sale.id ||
        (sale.invoiceNumber &&
          link.invoiceNumber === sale.invoiceNumber &&
          (link.shopId || 'branch_1') === saleShopId);
      if (!sameSale || link.consignmentStockId !== target.id || link.productId !== item.productId) {
        return false;
      }
      if (lineIndex !== undefined && link.saleLineIndex !== undefined) {
        return link.saleLineIndex === lineIndex;
      }
      return true;
    });
    if (existingLink) {
      return {
        link: existingLink,
        allocations: existingLink.batchAllocations || [],
        totalCostExclVat: existingLink.soldCostTotal,
        totalPayableInclVat: existingLink.soldPayableTotal ?? existingLink.soldCostTotal,
        averageUnitCost: existingLink.supplierCost,
        salesVatAmount: existingLink.salesVatAmount || 0,
        salesTotalInclVat: existingLink.salesTotalInclVat ?? existingLink.salesTotal,
      };
    }

    const qty = Math.max(1, Number(item.quantity) || 1);
    if (qty > target.remainingQuantity) {
      throw new Error(
        `Insufficient consignment stock for "${target.productName}". Requested ${qty} pcs, available ${target.remainingQuantity} pcs.`
      );
    }

    // Consume FIFO consignment batches oldest-first
    const fifoRes = this.consumeConsignmentBatchesFifoMut(target.id, qty);
    const unitSupplierCost =
      fifoRes.consumedQty > 0
        ? fifoRes.averageUnitCost
        : Number((item.unitCost ?? target.unitCostExclVat ?? target.supplierCost ?? 0).toFixed(3));
    const lineSoldCost =
      fifoRes.consumedQty > 0 ? fifoRes.totalCostExclVat : roundBHD(unitSupplierCost * qty);
    const linePayableTotal =
      fifoRes.consumedQty > 0
        ? fifoRes.totalPayableInclVat
        : roundBHD((target.unitCostInclVat ?? unitSupplierCost) * qty);

    const rawLineSalesTotal = roundBHD(item.total ?? (item.unitPrice || target.sellingPrice) * qty);
    const invoiceDiscount = Number(sale.discount || 0);
    const invoiceSubtotal = Number(sale.subtotal || 0);
    const proratedDiscount =
      invoiceDiscount > 0 && invoiceSubtotal > 0
        ? roundBHD((rawLineSalesTotal * invoiceDiscount) / invoiceSubtotal)
        : 0;
    const lineSalesTotal = roundBHD(Math.max(0, rawLineSalesTotal - proratedDiscount));

    // Sales Output VAT for this consignment line
    const shopSettings = this.getShopSettings(saleShopId);
    const vatEnabled = shopSettings.vatEnabled !== false && shopSettings.enableVat !== false;
    const shopDefaultRate = normalizeVatRatePercent(shopSettings.taxRate ?? 10) || 10;
    const saleNormalizedRate = normalizeVatRatePercent(sale.taxRate);
    const lineVatApplicable =
      vatEnabled &&
      (item.vatApplicable !== undefined
        ? item.vatApplicable
        : target.sellingVatApplicable !== undefined
        ? target.sellingVatApplicable
        : (saleNormalizedRate > 0 || Number(sale.taxAmount || 0) > 0.0001 || shopDefaultRate > 0));
    const lineTaxRate = !lineVatApplicable
      ? 0
      : normalizeVatRatePercent(
          item.taxRate !== undefined
            ? item.taxRate
            : target.sellingVatRate !== undefined
            ? target.sellingVatRate
            : saleNormalizedRate > 0
            ? saleNormalizedRate
            : shopDefaultRate
        );
    const vatCalc = computeSaleLineVat({
      netLineTotal: lineSalesTotal,
      vatApplicable: lineVatApplicable,
      taxRate: lineTaxRate,
    });
    const salesVatAmount =
      item.taxAmount !== undefined ? roundBHD(item.taxAmount) : vatCalc.taxAmount;
    const salesTotalInclVat =
      item.totalInclVat !== undefined
        ? roundBHD(item.totalInclVat)
        : roundBHD(lineSalesTotal + salesVatAmount);

    // Profit compares Excl-VAT Net Revenue minus Excl-VAT FIFO COGS
    const lineProfit = roundBHD(lineSalesTotal - lineSoldCost);

    const saleDateStr = (sale.date || sale.createdAt || new Date().toISOString()).split('T')[0].split(' ')[0];
    const periodMonth = saleDateStr.slice(0, 7);
    const nowIso = sale.date || sale.createdAt || new Date().toISOString().replace('T', ' ').slice(0, 16);

    const lineKey = lineIndex !== undefined ? lineIndex : 0;
    const saleLink: ConsignmentSaleLink = {
      id: generateStableUniqueId('csale', `${sale.id}_${target.id}_${lineKey}`),
      consignmentStockId: target.id,
      saleId: sale.id,
      invoiceNumber: sale.invoiceNumber,
      saleLineIndex: lineIndex,
      supplierId: target.supplierId,
      supplierName: target.supplierName,
      productId: target.productId,
      productName: target.productName,
      sku: target.sku,
      quantity: qty,
      supplierCost: unitSupplierCost,
      sellingPrice: roundBHD(lineSalesTotal / qty),
      soldCostTotal: lineSoldCost,
      soldPayableTotal: linePayableTotal,
      salesTotal: lineSalesTotal,
      vatApplicable: vatCalc.vatApplicable,
      vatRate: vatCalc.taxRate,
      salesVatAmount,
      salesTotalInclVat,
      batchAllocations: fifoRes.allocations,
      consignmentProfit: lineProfit,
      settledQuantity: 0,
      settledAmount: 0,
      isSettled: false,
      date: saleDateStr,
      periodMonth,
      shopId: sale.shopId || target.shopId || saleShopId,
      createdAt: nowIso,
    };
    this.removeDeletion(saleLink.id, 'consignment_sales');
    this.state.consignment_sales = [saleLink, ...this.state.consignment_sales];

    // Recompute parent ConsignmentStockItem aggregates
    this.recomputeConsignmentStockAggregateMut(target.id);

    const logEntry: ConsignmentStockLog = {
      id: generateStableUniqueId('csl'),
      consignmentStockId: target.id,
      supplierId: target.supplierId,
      supplierName: target.supplierName,
      productId: target.productId,
      productName: target.productName,
      sku: target.sku,
      type: 'sold',
      quantity: -qty,
      supplierCost: unitSupplierCost,
      sellingPrice: roundBHD(lineSalesTotal / qty),
      vatApplicable: vatCalc.vatApplicable,
      vatRate: vatCalc.taxRate,
      salesVatAmount,
      salesTotalInclVat,
      batchAllocations: fifoRes.allocations,
      referenceNo: sale.invoiceNumber,
      date: saleDateStr,
      periodMonth,
      shopId: sale.shopId || target.shopId || saleShopId,
      notes: `Sold ${qty} pcs on Invoice ${sale.invoiceNumber} (FIFO COGS: ${formatBHD(lineSoldCost)}, Payable: ${formatBHD(linePayableTotal)}, Output VAT: ${formatBHD(salesVatAmount)}, Profit: +${formatBHD(lineProfit)})`,
      createdAt: nowIso,
    };
    this.state.consignment_logs = [logEntry, ...this.state.consignment_logs];

    return {
      link: saleLink,
      allocations: fifoRes.allocations,
      totalCostExclVat: lineSoldCost,
      totalPayableInclVat: linePayableTotal,
      averageUnitCost: unitSupplierCost,
      salesVatAmount,
      salesTotalInclVat,
    };
  }

  public reverseConsignmentSalesForInvoice(
    saleId: string,
    invoiceNumber?: string,
    saleShopId?: string,
    options?: { skipDeletionMarkers?: boolean }
  ): void {
    if (!Array.isArray(this.state.consignment_sales) || this.state.consignment_sales.length === 0) return;

    const matchesSaleLink = (link: ConsignmentSaleLink) => {
      if (link.saleId === saleId) return true;
      if (invoiceNumber && link.invoiceNumber === invoiceNumber) {
        return !saleShopId || (link.shopId || 'branch_1') === saleShopId;
      }
      return false;
    };

    const matchingLinks = this.state.consignment_sales.filter(matchesSaleLink);
    if (matchingLinks.length === 0) return;

    const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 16);
    const dateStr = nowIso.split(' ')[0];

    // Remove matching links first so recomputeConsignmentStockAggregateMut calculates cleanly from remaining links
    this.state.consignment_sales = this.state.consignment_sales.filter((link) => !matchesSaleLink(link));

    matchingLinks.forEach((link) => {
      const idx = (this.state.consignment_stocks || []).findIndex((cs) => cs.id === link.consignmentStockId);
      if (idx !== -1) {
        const target = this.state.consignment_stocks[idx];
        const restoredAllocs = this.restoreConsignmentBatchesFifoMut(
          target.id,
          link.quantity,
          link.batchAllocations
        );
        this.recomputeConsignmentStockAggregateMut(target.id);

        // Ensure settledQuantity stays bounded by new soldQuantity
        const updatedTarget = this.state.consignment_stocks[idx];
        const keptSettledAmt = updatedTarget.settledAmountTotal || 0;
        const clampedSettledQty = Math.min(updatedTarget.soldQuantity, Math.max(0, updatedTarget.settledQuantity || 0));
        this.state.consignment_stocks[idx] = {
          ...updatedTarget,
          settledQuantity: clampedSettledQty,
          settledAmountTotal: keptSettledAmt,
          updatedAt: nowIso,
        };

        const logEntry: ConsignmentStockLog = {
          id: generateStableUniqueId('csl'),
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
          vatApplicable: link.vatApplicable,
          vatRate: link.vatRate,
          salesVatAmount: link.salesVatAmount,
          salesTotalInclVat: link.salesTotalInclVat,
          batchAllocations: restoredAllocs.length > 0 ? restoredAllocs : link.batchAllocations,
          referenceNo: link.invoiceNumber,
          date: dateStr,
          periodMonth: dateStr.slice(0, 7),
          shopId: target.shopId || link.shopId || saleShopId || this.getActiveShopId(),
          notes: `Reversed ${link.quantity} pcs from Invoice ${link.invoiceNumber} (FIFO batch stock & VAT restored)`,
          createdAt: nowIso,
        };
        this.state.consignment_logs = [logEntry, ...(this.state.consignment_logs || [])];
      }
    });

    if (!options?.skipDeletionMarkers) {
      const markers: Array<{ id: string; collection: string; shopId?: string; secondaryKey?: string }> = matchingLinks.map((link) => {
        const linkShop = link.shopId || saleShopId || 'branch_1';
        const lineSuffix = link.saleLineIndex !== undefined ? `_${link.saleLineIndex}` : '';
        return {
          id: link.id,
          collection: 'consignment_sales',
          shopId: linkShop,
          secondaryKey: link.saleId && link.consignmentStockId ? `${linkShop}_${link.saleId}_${link.consignmentStockId}${lineSuffix}` : undefined,
        };
      });
      this.recordDeletions(markers);
    }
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
    const prefix = `CS-${year}-`;
    const maxExistingSeq = [
      ...(this.state.consignment_settlements || []).map((cs) => cs.settlementNumber),
      ...(this.state.payments || []).map((p) => p.voucherNo),
    ].reduce((maxVal, numStr) => {
      if (numStr && numStr.startsWith(prefix)) {
        const parsedSeq = parseInt(numStr.slice(prefix.length), 10);
        if (!isNaN(parsedSeq) && parsedSeq > maxVal) return parsedSeq;
      }
      return maxVal;
    }, 0);
    const settlementNumber = `${prefix}${String(maxExistingSeq + 1).padStart(4, '0')}`;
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
      const effectiveUnitLiability = cs.unitCostInclVat ?? cs.supplierCost;
      const unitsSettledNow = isItemFullySettled
        ? unsettledUnitsForThisItem
        : effectiveUnitLiability > 0
        ? Number((payForThisItem / effectiveUnitLiability).toFixed(2))
        : unsettledUnitsForThisItem;

      totalUnitsSettled += unitsSettledNow;

      const newSettledQty = isItemFullySettled
        ? cs.soldQuantity
        : Math.min(cs.soldQuantity, Number((cs.settledQuantity + unitsSettledNow).toFixed(2)));
      const newSettledAmount = Number((cs.settledAmountTotal + payForThisItem).toFixed(3));
      const totalLiability = cs.soldPayableTotal ?? cs.soldCostTotal ?? 0;
      const newPayable = Math.max(0, Number((totalLiability - newSettledAmount).toFixed(3)));

      settledItemsSummary.push({
        consignmentStockId: cs.id,
        productId: cs.productId,
        productName: cs.productName,
        sku: cs.sku,
        quantitySettled: unitsSettledNow,
        supplierCost: effectiveUnitLiability,
        payableAmount: payForThisItem,
        remainingStockAfter: cs.remainingQuantity,
      });

      // Update corresponding consignment sale links
      let itemBudgetForLinks = payForThisItem;
      this.state.consignment_sales = (this.state.consignment_sales || []).map((link) => {
        if (link.consignmentStockId !== cs.id || link.isSettled || itemBudgetForLinks <= 0.0001) {
          return link;
        }
        const linkLiability = link.soldPayableTotal ?? link.soldCostTotal;
        const linkUnsettledAmt = Math.max(0, Number((linkLiability - (link.settledAmount || 0)).toFixed(3)));
        if (linkUnsettledAmt <= 0.0001) {
          return { ...link, isSettled: true, settledQuantity: link.quantity, settledAmount: linkLiability };
        }
        const applyAmt = Number(Math.min(linkUnsettledAmt, itemBudgetForLinks).toFixed(3));
        itemBudgetForLinks = Number(Math.max(0, itemBudgetForLinks - applyAmt).toFixed(3));
        const nextSettledAmt = Number(((link.settledAmount || 0) + applyAmt).toFixed(3));
        const fullyPaidLink = Math.abs(nextSettledAmt - linkLiability) <= 0.001;
        const linkUnitLiability = link.quantity > 0 ? linkLiability / link.quantity : link.supplierCost;
        return {
          ...link,
          settledAmount: nextSettledAmt,
          settledQuantity: fullyPaidLink
            ? link.quantity
            : linkUnitLiability > 0
            ? Number((nextSettledAmt / linkUnitLiability).toFixed(2))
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

  // =========================================================================
  // WARRANTY REPLACEMENT TRACKING & HISTORY SYSTEM
  // =========================================================================

  public getWarrantyReplacements(shopIdOverride?: string): WarrantyReplacementRecord[] {
    const all = this.state.warranty_replacements || [];
    if (this.isSuperAdmin() && (!shopIdOverride || shopIdOverride === 'all')) {
      return [...all];
    }
    const targetShop = shopIdOverride || this.getActiveShopId();
    return all.filter((wr) => (wr.shopId || 'branch_1') === targetShop);
  }

  public getWarrantyReplacementsForSale(
    saleId?: string,
    invoiceNumber?: string
  ): WarrantyReplacementRecord[] {
    if (!saleId && !invoiceNumber) return [];
    const normInv = (invoiceNumber || '').trim().toUpperCase();
    return this.getWarrantyReplacements()
      .filter(
        (wr) =>
          (saleId && wr.originalSaleId === saleId) ||
          (normInv && (wr.originalInvoiceNumber || '').trim().toUpperCase() === normInv)
      )
      .sort((a, b) => {
        if (a.saleItemIndex !== b.saleItemIndex) return a.saleItemIndex - b.saleItemIndex;
        if (a.replacementNumber !== b.replacementNumber) return a.replacementNumber - b.replacementNumber;
        return (a.replacementDate || '').localeCompare(b.replacementDate || '');
      });
  }

  public getWarrantyReplacementsForItem(
    saleId: string,
    saleItemIndex: number
  ): WarrantyReplacementRecord[] {
    return this.getWarrantyReplacements()
      .filter((wr) => wr.originalSaleId === saleId && wr.saleItemIndex === saleItemIndex)
      .sort((a, b) => {
        if (a.replacementNumber !== b.replacementNumber) return a.replacementNumber - b.replacementNumber;
        const cmp = (a.replacementDate || '').localeCompare(b.replacementDate || '');
        if (cmp !== 0) return cmp;
        return (a.createdAt || '').localeCompare(b.createdAt || '');
      });
  }

  public processWarrantyReplacement(params: {
    saleId: string;
    saleItemIndex: number;
    replacementDate?: string; // YYYY-MM-DD (defaults to Bahrain today)
    replacedQuantity?: number;
    newProductId?: string;
    oldSerialImei?: string;
    newSerialImei?: string;
    defectiveDisposition?: DefectiveUnitDisposition;
    replacementNotes?: string;
    isAuthorizedException?: boolean;
    exceptionReason?: string;
    clientRequestId?: string;
  }): {
    success: boolean;
    error?: string;
    record?: WarrantyReplacementRecord;
  } {
    const activeUser = this.getActiveUser();
    const perms = this.getUserPermissions(activeUser);

    if (
      !this.isModuleAllowed('warranty_lookup', activeUser) ||
      (!perms.isSuperAdmin && !perms.isAdmin && !perms.actions.create && !perms.actions.edit)
    ) {
      return {
        success: false,
        error: 'Access Denied: You do not have permission to process warranty replacements.',
      };
    }

    const sale = (this.state.sales || []).find((s) => s.id === params.saleId);
    if (!sale || !this.isItemAccessible(sale.shopId)) {
      return {
        success: false,
        error: 'Original invoice not found or belongs to another shop.',
      };
    }

    if (sale.status === 'refunded') {
      return {
        success: false,
        error: 'Cannot process warranty replacement on a refunded/voided invoice.',
      };
    }

    const itemShopId = sale.shopId || this.getActiveShopId();
    if (!this.hasFeatureAccess('action.warranty_replacement', itemShopId)) {
      return {
        success: false,
        error: 'Warranty Replacement feature is not enabled for this shop plan.',
      };
    }

    const saleItem = sale.items?.[params.saleItemIndex];
    if (!saleItem) {
      return {
        success: false,
        error: 'Selected invoice item could not be found.',
      };
    }

    // Duplicate click / idempotency guard
    if (params.clientRequestId) {
      const existingDup = (this.state.warranty_replacements || []).find(
        (wr) => wr.clientRequestId && wr.clientRequestId === params.clientRequestId
      );
      if (existingDup) {
        return {
          success: true,
          record: existingDup,
        };
      }
    }

    const replacedQty = Math.max(1, Math.floor(Number(params.replacedQuantity) || 1));
    if (replacedQty > (saleItem.quantity || 1)) {
      return {
        success: false,
        error: `Replacement quantity (${replacedQty}) cannot exceed original sold quantity (${saleItem.quantity}).`,
      };
    }

    const replacementDate = parseCanonicalIsoDate(
      params.replacementDate || getBahrainNowDate()
    );
    const nowTimePart = (getBahrainNowDateTime().split(' ')[1] || '12:00:00');
    const replacementDateTime = `${replacementDate} ${nowTimePart}`;

    const rawWarranty = saleItem.warranty?.trim() || sale.warrantyGranted?.trim() || '';
    const originalSchedule = calculateOriginalWarrantySchedule(
      rawWarranty,
      sale.date || sale.createdAt,
      replacementDate
    );

    const allowException = Boolean(params.isAuthorizedException);
    const canOverrideExpired =
      perms.isSuperAdmin ||
      perms.isAdmin ||
      this.hasFeatureAccess('action.warranty_expired_override', itemShopId);

    if (!originalSchedule.hasWarranty) {
      if (!allowException) {
        return {
          success: false,
          error: 'This item was sold without warranty. Only an authorized admin exception with reason can replace it.',
        };
      }
      if (!canOverrideExpired) {
        return {
          success: false,
          error: 'Access Denied: Expired / No-Warranty exception override requires Admin or plan authorization.',
        };
      }
      if (!(params.exceptionReason || '').trim()) {
        return {
          success: false,
          error: 'Please enter an audit reason for the authorized warranty exception.',
        };
      }
    } else if (originalSchedule.isExpired) {
      if (!allowException) {
        return {
          success: false,
          error: `Warranty expired on ${formatDisplayDateDMY(originalSchedule.expiryDateStr)}. Normal warranty replacement is blocked.`,
        };
      }
      if (!canOverrideExpired) {
        return {
          success: false,
          error: 'Access Denied: Only authorized Admin / Super Admin with override access can approve expired warranty exceptions.',
        };
      }
      if (!(params.exceptionReason || '').trim()) {
        return {
          success: false,
          error: 'Please enter an audit reason for the authorized expired warranty exception.',
        };
      }
    }

    const oldImeiClean = (params.oldSerialImei || '').trim();
    const newImeiClean = (params.newSerialImei || '').trim();
    if (oldImeiClean && newImeiClean && oldImeiClean.toLowerCase() === newImeiClean.toLowerCase()) {
      return {
        success: false,
        error: 'New Replacement Serial / IMEI cannot be the same as the Old Defective Serial / IMEI.',
      };
    }

    // Recent identical click protection (5s window)
    const nowMs = Date.now();
    const recentIdentical = (this.state.warranty_replacements || []).find((wr) => {
      if (wr.originalSaleId !== sale.id || wr.saleItemIndex !== params.saleItemIndex) return false;
      if ((wr.replacementDate || '') !== replacementDate) return false;
      if ((wr.oldSerialImei || '') !== oldImeiClean || (wr.newSerialImei || '') !== newImeiClean) return false;
      const createdMs = new Date(wr.createdAt || 0).getTime();
      return !isNaN(createdMs) && Math.abs(nowMs - createdMs) < 5000;
    });
    if (recentIdentical) {
      return {
        success: true,
        record: recentIdentical,
      };
    }

    // Resolve New Replacement Product & New Serial/IMEI
    const newImeiRecord = newImeiClean
      ? (this.state.product_imei || []).find(
          (p) =>
            (p.shopId || 'branch_1') === itemShopId &&
            ((p.imei1 && p.imei1.toLowerCase() === newImeiClean.toLowerCase()) ||
              (p.imei2 && p.imei2.toLowerCase() === newImeiClean.toLowerCase()) ||
              (p.serialNumber && p.serialNumber.toLowerCase() === newImeiClean.toLowerCase()))
        )
      : undefined;

    if (newImeiRecord && newImeiRecord.status !== 'in_stock') {
      return {
        success: false,
        error: `Replacement IMEI / Serial "${newImeiClean}" is currently marked as "${newImeiRecord.status}" and is not available in stock.`,
      };
    }

    const originalProd = (this.state.products || []).find(
      (p) =>
        (p.shopId || 'branch_1') === itemShopId &&
        (p.id === saleItem.productId ||
          (saleItem.sku && p.sku && p.sku.toLowerCase() === saleItem.sku.toLowerCase()) ||
          p.name.toLowerCase() === saleItem.productName.toLowerCase())
    );

    const replacementProd =
      (params.newProductId
        ? (this.state.products || []).find(
            (p) => p.id === params.newProductId && (p.shopId || 'branch_1') === itemShopId
          )
        : undefined) ||
      (newImeiRecord?.productId
        ? (this.state.products || []).find(
            (p) => p.id === newImeiRecord.productId && (p.shopId || 'branch_1') === itemShopId
          )
        : undefined) ||
      originalProd;

    if (replacementProd && (replacementProd.stock || 0) < replacedQty) {
      return {
        success: false,
        error: `Insufficient replacement stock for "${replacementProd.name}". Available: ${replacementProd.stock || 0}, Required: ${replacedQty}.`,
      };
    }

    // Sequential numbering & doc number
    const existingForItem = this.getWarrantyReplacementsForItem(sale.id, params.saleItemIndex);
    const nextReplacementNumber =
      existingForItem.reduce((max, r) => Math.max(max, Number(r.replacementNumber) || 0), 0) + 1;

    const shopReplacements = (this.state.warranty_replacements || []).filter(
      (wr) => (wr.shopId || 'branch_1') === itemShopId
    );
    const yearStr = replacementDate.slice(0, 4) || new Date().getFullYear().toString();
    let seqNum = shopReplacements.length + 1;
    let docNumber = `WRP-${yearStr}-${String(seqNum).padStart(4, '0')}`;
    while (shopReplacements.some((wr) => wr.replacementDocumentNumber === docNumber)) {
      seqNum += 1;
      docNumber = `WRP-${yearStr}-${String(seqNum).padStart(4, '0')}`;
    }

    const replacementId = generateStableUniqueId(
      'wrp',
      `${itemShopId}_${sale.id}_${params.saleItemIndex}_${nextReplacementNumber}`
    );

    const disposition: DefectiveUnitDisposition = params.defectiveDisposition || 'damaged_defective';
    const notesText = (params.replacementNotes || '').trim();
    const nowIso = new Date().toISOString();

    // Deduct replacement stock (FIFO) WITHOUT touching any financial revenue, VAT, due, or payment tables
    let unitCostAtReplacement = replacementProd?.costPrice ?? saleItem.unitCost ?? 0;
    let totalReplacementCost = Number((unitCostAtReplacement * replacedQty).toFixed(3));
    let batchAllocations: StockBatchAllocation[] | undefined;

    if (replacementProd) {
      const prevStock = Number(replacementProd.stock) || 0;
      const newStock = Math.max(0, this.roundQty(prevStock - replacedQty));
      const fifoRes = this.consumeBatchesFifoMut(
        replacementProd,
        replacedQty,
        newImeiRecord?.purchaseInvoiceNo
      );
      if (fifoRes.allocations && fifoRes.allocations.length > 0) {
        batchAllocations = fifoRes.allocations;
        unitCostAtReplacement = fifoRes.averageUnitCost;
        totalReplacementCost = fifoRes.totalCost;
      }

      this.state.products = this.state.products.map((p) =>
        p.id === replacementProd.id
          ? {
              ...p,
              stock: newStock,
              quantity: newStock,
              stockBatches: fifoRes.updatedBatches,
              updatedAt: nowIso,
            }
          : p
      );

      // Sync accessory qty if matched by name
      const acc = this.state.accessories.find(
        (a) =>
          (a.shopId || 'branch_1') === itemShopId &&
          a.name.toLowerCase() === replacementProd.name.toLowerCase()
      );
      if (acc) {
        this.state.accessories = this.state.accessories.map((a) =>
          a.id === acc.id
            ? { ...a, stockQty: Math.max(0, a.stockQty - replacedQty), updatedAt: nowIso }
            : a
        );
      }

      this.recordStockMovement({
        productId: replacementProd.id,
        productName: replacementProd.name,
        sku: replacementProd.sku || replacementProd.code || saleItem.sku || '',
        shopId: itemShopId,
        movementType: 'warranty_replacement_out',
        quantity: -replacedQty,
        previousStock: prevStock,
        newStock,
        referenceType: 'warranty_replacement',
        referenceId: replacementId,
        referenceNumber: docNumber,
        imeis: newImeiClean ? [newImeiClean] : undefined,
        unitCost: unitCostAtReplacement,
        unitPrice: 0, // Zero sale price: Warranty Replacement creates NO new sale revenue
        totalValue: totalReplacementCost,
        batchAllocations,
        performedById: activeUser.id,
        performedByName: activeUser.name,
        notes: `Warranty Replacement Out (${docNumber}) | Orig Inv: ${sale.invoiceNumber} | Customer: ${sale.customerName}${newImeiClean ? ` | New SN/IMEI: ${newImeiClean}` : ''}${notesText ? ` | ${notesText}` : ''}`,
        createdAt: replacementDateTime,
      });
    }

    // Mark new replacement IMEI as issued/sold against original invoice (with soldPrice: 0 so NO financial sale revenue is implied)
    if (newImeiRecord) {
      this.state.product_imei = this.state.product_imei.map((pi) =>
        pi.id === newImeiRecord.id
          ? {
              ...pi,
              status: 'sold',
              soldInvoiceNo: sale.invoiceNumber,
              soldCustomerName: sale.customerName,
              soldCustomerId: sale.customerId || 'cust_walkin',
              soldDate: replacementDateTime,
              soldPrice: 0,
              notes: `${pi.notes ? `${pi.notes} | ` : ''}Warranty Replacement ${docNumber} (#${nextReplacementNumber}) for Original Inv ${sale.invoiceNumber}`,
              updatedAt: nowIso,
            }
          : pi
      );
    }

    // Handle returned defective unit & old Serial/IMEI
    if (oldImeiClean) {
      const oldImeiRecord = (this.state.product_imei || []).find(
        (p) =>
          (p.shopId || 'branch_1') === itemShopId &&
          ((p.imei1 && p.imei1.toLowerCase() === oldImeiClean.toLowerCase()) ||
            (p.imei2 && p.imei2.toLowerCase() === oldImeiClean.toLowerCase()) ||
            (p.serialNumber && p.serialNumber.toLowerCase() === oldImeiClean.toLowerCase()))
      );
      if (oldImeiRecord) {
        this.state.product_imei = this.state.product_imei.map((pi) =>
          pi.id === oldImeiRecord.id
            ? {
                ...pi,
                status: disposition === 'restock_sellable' ? 'in_stock' : 'defective',
                notes: `${pi.notes ? `${pi.notes} | ` : ''}${
                  disposition === 'restock_sellable'
                    ? `Returned sellable via Warranty Replacement ${docNumber}`
                    : `Defective returned under Warranty Replacement ${docNumber} (${disposition === 'vendor_claim' ? 'Vendor Claim' : 'Damaged/Defective Quarantine'})`
                }`,
                updatedAt: nowIso,
              }
            : pi
        );
      }
    }

    // Only increment sellable stock if explicitly marked 'restock_sellable'.
    // Otherwise ('damaged_defective' / 'vendor_claim'), keep defective unit completely separate from available sellable stock.
    const latestOrigProd = originalProd
      ? this.state.products.find((p) => p.id === originalProd.id)
      : undefined;
    if (latestOrigProd) {
      const curOrigStock = Number(latestOrigProd.stock) || 0;
      if (disposition === 'restock_sellable') {
        const restockedStock = this.roundQty(curOrigStock + replacedQty);
        const existingBatches = this.ensureBatchesForMutation(latestOrigProd);
        const restockCost = latestOrigProd.costPrice ?? saleItem.unitCost ?? 0;
        const returnBatch: StockBatch = {
          id: generateStableUniqueId('bat', `${latestOrigProd.id}_wrp_ret_${docNumber}`),
          productId: latestOrigProd.id,
          shopId: itemShopId,
          sourceType: 'return_in',
          referenceNumber: docNumber,
          unitCost: restockCost,
          sellingPrice: latestOrigProd.sellingPrice,
          initialQuantity: replacedQty,
          remainingQuantity: replacedQty,
          receivedAt: replacementDateTime,
          notes: `Warranty return restocked as sellable (${docNumber})`,
          createdAt: nowIso,
        };
        const updatedBatches = this.sortBatchesFifo([...existingBatches, returnBatch]);
        this.state.products = this.state.products.map((p) =>
          p.id === latestOrigProd.id
            ? {
                ...p,
                stock: restockedStock,
                quantity: restockedStock,
                stockBatches: updatedBatches,
                updatedAt: nowIso,
              }
            : p
        );
        this.recordStockMovement({
          productId: latestOrigProd.id,
          productName: latestOrigProd.name,
          sku: latestOrigProd.sku || latestOrigProd.code || saleItem.sku || '',
          shopId: itemShopId,
          movementType: 'warranty_return_restock',
          quantity: replacedQty,
          previousStock: curOrigStock,
          newStock: restockedStock,
          referenceType: 'warranty_replacement',
          referenceId: replacementId,
          referenceNumber: docNumber,
          imeis: oldImeiClean ? [oldImeiClean] : undefined,
          unitCost: restockCost,
          unitPrice: 0,
          totalValue: Number((restockCost * replacedQty).toFixed(3)),
          performedById: activeUser.id,
          performedByName: activeUser.name,
          notes: `Returned unit restocked to sellable inventory (${docNumber}) | Orig Inv: ${sale.invoiceNumber}`,
          createdAt: replacementDateTime,
        });
      } else {
        // Defective quarantine audit movement: 0 change to sellable stock count
        this.recordStockMovement({
          productId: latestOrigProd.id,
          productName: latestOrigProd.name,
          sku: latestOrigProd.sku || latestOrigProd.code || saleItem.sku || '',
          shopId: itemShopId,
          movementType: 'warranty_return_defective',
          quantity: 0,
          previousStock: curOrigStock,
          newStock: curOrigStock,
          referenceType: 'warranty_replacement',
          referenceId: replacementId,
          referenceNumber: docNumber,
          imeis: oldImeiClean ? [oldImeiClean] : undefined,
          unitCost: 0,
          unitPrice: 0,
          totalValue: 0,
          performedById: activeUser.id,
          performedByName: activeUser.name,
          notes: `Defective unit (${replacedQty} pcs) quarantined (${disposition === 'vendor_claim' ? 'Vendor Claim' : 'Damaged / Defective'}) via ${docNumber} — excluded from sellable stock`,
          createdAt: replacementDateTime,
        });
      }
    }

    const origUnitPrice =
      typeof saleItem.unitPrice === 'number' && !isNaN(saleItem.unitPrice)
        ? saleItem.unitPrice
        : typeof saleItem.sellingPrice === 'number' && !isNaN(saleItem.sellingPrice)
        ? saleItem.sellingPrice
        : undefined;
    const origQty = Math.max(1, Number(saleItem.quantity) || 1);
    const origLineTotal =
      typeof saleItem.total === 'number' && !isNaN(saleItem.total)
        ? saleItem.total
        : typeof saleItem.totalRevenue === 'number' && !isNaN(saleItem.totalRevenue)
        ? saleItem.totalRevenue
        : origUnitPrice !== undefined
        ? Number((origUnitPrice * origQty - (Number(saleItem.discount) || 0)).toFixed(3))
        : undefined;

    const originalSaleIso = parseCanonicalIsoDate(sale.date || sale.createdAt);
    const record: WarrantyReplacementRecord = {
      id: replacementId,
      replacementDocumentNumber: docNumber,
      shopId: itemShopId,
      originalSaleId: sale.id,
      originalInvoiceNumber: sale.invoiceNumber,
      originalSaleDate: originalSaleIso, // Immutable
      saleItemIndex: params.saleItemIndex,
      originalProductId: saleItem.productId || originalProd?.id || '',
      originalProductName: saleItem.productName,
      originalProductModel: originalProd?.model || undefined,
      originalProductSku: saleItem.sku || originalProd?.sku || undefined,
      originalQuantity: saleItem.quantity,
      originalUnitSellingPrice: origUnitPrice,
      originalTotalSellingPrice: origLineTotal,
      originalWarrantyDuration: originalSchedule.hasWarranty
        ? originalSchedule.durationLabel
        : rawWarranty || 'No Warranty',
      originalWarrantyStartDate: originalSchedule.startDateStr || originalSaleIso, // Immutable
      originalWarrantyExpiryDate: originalSchedule.expiryDateStr || originalSaleIso, // Immutable
      customerId: sale.customerId,
      customerName: sale.customerName || 'Walk-in Customer',
      customerPhone: sale.customerPhone || '',
      replacementNumber: nextReplacementNumber,
      replacementDate,
      replacementDateTime,
      replacedQuantity: replacedQty,
      newProductId: replacementProd?.id || saleItem.productId,
      newProductName: replacementProd?.name || saleItem.productName,
      newProductModel: replacementProd?.model || originalProd?.model,
      newProductSku: replacementProd?.sku || saleItem.sku,
      oldSerialImei: oldImeiClean || undefined,
      newSerialImei: newImeiClean || undefined,
      oldSerialImeis: oldImeiClean ? [oldImeiClean] : undefined,
      newSerialImeis: newImeiClean ? [newImeiClean] : undefined,
      defectiveDisposition: disposition,
      replacementNotes: notesText,
      isAuthorizedException: allowException || undefined,
      exceptionReason: allowException ? (params.exceptionReason || '').trim() : undefined,
      remainingDaysAtReplacement: originalSchedule.remainingDays,
      processedById: activeUser.id,
      processedByName: activeUser.name,
      unitCostAtReplacement,
      totalReplacementCost,
      batchAllocations,
      clientRequestId: params.clientRequestId,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.state.warranty_replacements = [
      record,
      ...(this.state.warranty_replacements || []),
    ];

    this.persist();
    return {
      success: true,
      record,
    };
  }

  // ==========================================
  // POST-SALE STAFF / SALESMAN REASSIGNMENT
  // ==========================================

  public canAssignInvoiceStaff(user?: UserStaff | null): boolean {
    const actor = user || this.getActiveUser();
    if (!actor || actor.active === false) return false;
    if (this.getBlockedShopLicenseForUser(actor)) return false;
    const perms = this.getUserPermissions(actor);
    return Boolean(
      perms.isSuperAdmin ||
      perms.isAdmin ||
      perms.canAssignInvoiceStaff ||
      perms.canEditInvoices
    );
  }

  public getStaffAssignmentHistory(
    saleId?: string,
    shopId?: string
  ): StaffAssignmentHistoryEntry[] {
    const activeShop = shopId || this.getActiveShopId();
    const isSuperAll = this.isSuperAdmin() && (!activeShop || activeShop === 'all');
    const targetShop = activeShop || 'branch_1';
    return (this.state.staff_assignment_logs || [])
      .filter((entry) => {
        if (!entry) return false;
        const entryShop = entry.shopId || 'branch_1';
        if (!isSuperAll && entryShop !== targetShop) return false;
        if (saleId && entry.saleId !== saleId && entry.invoiceNumber !== saleId) return false;
        return true;
      })
      .sort((a, b) => (b.changedAt || b.createdAt || '').localeCompare(a.changedAt || a.createdAt || ''));
  }

  public resolveSaleStaffSelection(
    sale: Sale | null | undefined,
    salesmenList?: Salesman[]
  ): {
    selectionValue: string;
    staffType: StaffAssignmentType;
    staffId: string;
    staffName: string;
  } {
    if (!sale) {
      return {
        selectionValue: '__not_assigned__',
        staffType: 'unassigned',
        staffId: '__not_assigned__',
        staffName: 'Not Assigned',
      };
    }

    const saleShop = sale.shopId || 'branch_1';
    const list = (salesmenList || this.state.salesmen || []).filter(
      (sm) => (sm.shopId || 'branch_1') === saleShop
    );
    const staffUsers = (this.state.users || []).filter(
      (u) => (u.shopId || 'branch_1') === saleShop
    );

    const rawSmId = (sale.salesmanId || '').trim();
    const rawSmName = (sale.salesmanName || '').trim();
    const rawSmNameLower = rawSmName.toLowerCase();
    const rawAssignedStaffId = (sale.assignedStaffId || '').trim();
    const rawAssignedStaffName = (sale.assignedStaffName || '').trim();
    const rawCashierId = (sale.cashierId || '').trim();
    const rawCashierName = (sale.cashierName || '').trim();
    const rawCashierNameLower = rawCashierName.toLowerCase();

    if (
      sale.assignmentMode === 'unassigned' ||
      rawSmId === '__not_assigned__' ||
      rawSmNameLower === 'not assigned'
    ) {
      return {
        selectionValue: '__not_assigned__',
        staffType: 'unassigned',
        staffId: '__not_assigned__',
        staffName: 'Not Assigned',
      };
    }

    if (
      sale.assignmentMode === 'owner_admin' ||
      rawSmId === '__owner_admin__' ||
      rawSmNameLower === 'owner / admin' ||
      rawSmNameLower === 'owner' ||
      rawSmNameLower === 'admin'
    ) {
      return {
        selectionValue: '__owner_admin__',
        staffType: 'owner_admin',
        staffId: '__owner_admin__',
        staffName: rawSmName || 'Owner / Admin',
      };
    }

    // Staff-workflow sale attribution (uses assignedStaffId & staff:<id> selectionValue)
    if (sale.assignmentMode === 'staff' || (rawAssignedStaffId && !rawSmId)) {
      const matchedUser = staffUsers.find((u) => u.id === rawAssignedStaffId);
      return {
        selectionValue: `staff:${rawAssignedStaffId}`,
        staffType: 'staff',
        staffId: rawAssignedStaffId,
        staffName: matchedUser?.name || rawAssignedStaffName || rawSmName || rawAssignedStaffId,
      };
    }

    if (rawSmId) {
      const matched = list.find((sm) => sm.id === rawSmId);
      return {
        selectionValue: rawSmId,
        staffType: 'salesman',
        staffId: rawSmId,
        staffName: matched?.name || rawSmName || rawSmId,
      };
    }

    if (rawSmName) {
      const matchedByName = list.find(
        (sm) => sm.name.trim().toLowerCase() === rawSmNameLower
      );
      if (matchedByName) {
        return {
          selectionValue: matchedByName.id,
          staffType: 'legacy',
          staffId: matchedByName.id,
          staffName: matchedByName.name,
        };
      }
      const matchedUserByName = staffUsers.find(
        (u) => u.name.trim().toLowerCase() === rawSmNameLower && normalizeUserRole(u.role) !== 'admin'
      );
      if (matchedUserByName) {
        return {
          selectionValue: `staff:${matchedUserByName.id}`,
          staffType: 'staff',
          staffId: matchedUserByName.id,
          staffName: matchedUserByName.name,
        };
      }
      return {
        selectionValue: '__legacy_named__',
        staffType: 'legacy',
        staffId: '',
        staffName: rawSmName,
      };
    }

    if (rawCashierId === '__not_assigned__' || rawCashierNameLower === 'not assigned') {
      return {
        selectionValue: '__not_assigned__',
        staffType: 'unassigned',
        staffId: '__not_assigned__',
        staffName: 'Not Assigned',
      };
    }

    if (
      rawCashierId === '__owner_admin__' ||
      rawCashierNameLower === 'owner / admin' ||
      rawCashierNameLower === 'owner' ||
      rawCashierNameLower === 'admin'
    ) {
      return {
        selectionValue: '__owner_admin__',
        staffType: 'owner_admin',
        staffId: '__owner_admin__',
        staffName: rawCashierName || 'Owner / Admin',
      };
    }

    if (rawCashierName) {
      const matchedCashier = list.find(
        (sm) => sm.name.trim().toLowerCase() === rawCashierNameLower
      );
      if (matchedCashier) {
        return {
          selectionValue: matchedCashier.id,
          staffType: 'legacy',
          staffId: matchedCashier.id,
          staffName: matchedCashier.name,
        };
      }
      return {
        selectionValue: '__not_assigned__',
        staffType: 'unassigned',
        staffId: '__not_assigned__',
        staffName: rawCashierName,
      };
    }

    return {
      selectionValue: '__not_assigned__',
      staffType: 'unassigned',
      staffId: '__not_assigned__',
      staffName: 'Not Assigned',
    };
  }

  /**
   * Reassigns the Agent / Salesman / Staff on an already completed sale without altering
   * any financial amounts, item quantities, discounts, VAT, payments, customer dues, profits, or stock.
   * Dynamically transfers commission snapshot & attribution from old assignee to new assignee without duplicates.
   */
  public reassignSaleStaff(
    saleIdOrInvoiceNumber: string,
    params: {
      targetType: 'staff' | 'salesman' | 'owner_admin' | 'unassigned';
      salesmanId?: string;
      staffId?: string;
      reason?: string;
      clientRequestId?: string;
    }
  ): {
    success: boolean;
    error?: string;
    updatedSale?: Sale;
    historyEntry?: StaffAssignmentHistoryEntry;
    noOp?: boolean;
  } {
    const actor = this.getActiveUser();
    if (!this.canAssignInvoiceStaff(actor)) {
      return {
        success: false,
        error: 'Access Denied: Only authorized Admin, Manager, or permitted staff can change invoice staff assignments.',
      };
    }

    const reqId = (params.clientRequestId || '').trim();
    if (reqId) {
      const existingReq = (this.state.staff_assignment_logs || []).find(
        (log) => log.clientRequestId && log.clientRequestId === reqId
      );
      if (existingReq) {
        const existingSale = this.state.sales.find((s) => s.id === existingReq.saleId);
        return {
          success: true,
          noOp: true,
          updatedSale: existingSale,
          historyEntry: existingReq,
        };
      }
    }

    const resolveAssignmentFields = (shopId: string) => {
      if (params.targetType === 'staff') {
        const targetUid = params.staffId || params.salesmanId || '';
        const usr = (this.state.users || []).find((u) => u.id === targetUid);
        if (!usr) {
          return { error: 'Selected staff member was not found.' } as const;
        }
        if ((usr.shopId || 'branch_1') !== shopId) {
          return { error: 'Forbidden: Cannot assign a staff member from a different shop.' } as const;
        }
        return {
          nextSmId: '',
          nextSmName: usr.name,
          nextAssignedStaffId: usr.id,
          nextAssignedStaffName: usr.name,
          nextAssignmentMode: 'staff' as const,
          nextCashierId: usr.id,
          nextCashierName: usr.name,
          nextIsFieldSale: false,
          nextStaffType: 'staff' as const,
          nextTargetId: usr.id,
        };
      }

      if (params.targetType === 'salesman') {
        const sm = (this.state.salesmen || []).find((m) => m.id === params.salesmanId);
        if (!sm) {
          return { error: 'Selected field agent / salesman was not found.' } as const;
        }
        if ((sm.shopId || 'branch_1') !== shopId) {
          return { error: 'Forbidden: Cannot assign a field agent from a different shop.' } as const;
        }
        return {
          nextSmId: sm.id,
          nextSmName: sm.name,
          nextAssignedStaffId: sm.linkedUserId || '',
          nextAssignedStaffName: sm.name,
          nextAssignmentMode: 'field_agent' as const,
          nextCashierId: sm.id,
          nextCashierName: sm.name,
          nextIsFieldSale: true,
          nextStaffType: 'salesman' as const,
          nextTargetId: sm.id,
        };
      }

      if (params.targetType === 'owner_admin') {
        return {
          nextSmId: '',
          nextSmName: 'Owner / Admin',
          nextAssignedStaffId: '',
          nextAssignedStaffName: 'Owner / Admin',
          nextAssignmentMode: 'owner_admin' as const,
          nextCashierId: '__owner_admin__',
          nextCashierName: 'Owner / Admin',
          nextIsFieldSale: false,
          nextStaffType: 'owner_admin' as const,
          nextTargetId: '__owner_admin__',
        };
      }

      return {
        nextSmId: '',
        nextSmName: 'Not Assigned',
        nextAssignedStaffId: '',
        nextAssignedStaffName: 'Not Assigned',
        nextAssignmentMode: 'unassigned' as const,
        nextCashierId: '__not_assigned__',
        nextCashierName: 'Not Assigned',
        nextIsFieldSale: false,
        nextStaffType: 'unassigned' as const,
        nextTargetId: '__not_assigned__',
      };
    };

    const saleIdx = this.state.sales.findIndex(
      (s) => s.id === saleIdOrInvoiceNumber || s.invoiceNumber === saleIdOrInvoiceNumber
    );
    const targetSale = saleIdx !== -1 ? this.state.sales[saleIdx] : undefined;

    if (!targetSale) {
      const unifiedMatch = getUnifiedSalesAndRepairInvoices(
        [],
        this.state.repairs || [],
        this.state.invoices || []
      ).find((s) => s.id === saleIdOrInvoiceNumber || s.invoiceNumber === saleIdOrInvoiceNumber);

      if (!unifiedMatch) {
        return { success: false, error: 'Completed sale invoice not found.' };
      }

      const virtualShopId = unifiedMatch.shopId || 'branch_1';
      if (!this.isItemAccessible(virtualShopId)) {
        return {
          success: false,
          error: 'Forbidden: Cannot reassign staff for an invoice belonging to another shop.',
        };
      }

      if (unifiedMatch.status === 'refunded') {
        return {
          success: false,
          error: 'Cannot change staff assignment on a refunded invoice.',
        };
      }

      const resolved = resolveAssignmentFields(virtualShopId);
      if ('error' in resolved) {
        return { success: false, error: resolved.error };
      }

      const prevInfo = this.resolveSaleStaffSelection(unifiedMatch, this.state.salesmen);
      const isSame =
        prevInfo.staffType === resolved.nextStaffType &&
        ((resolved.nextStaffType !== 'salesman' && resolved.nextStaffType !== 'staff') ||
          prevInfo.staffId === resolved.nextTargetId);
      if (isSame) {
        return { success: true, noOp: true, updatedSale: unifiedMatch };
      }

      const nowIso = new Date().toISOString();
      const actorRole = normalizeUserRole(actor.role);
      const invIdx = (this.state.invoices || []).findIndex(
        (inv) =>
          inv.id === unifiedMatch.id ||
          inv.invoiceNumber === unifiedMatch.invoiceNumber ||
          (unifiedMatch.repairTicketId && inv.repairTicketId === unifiedMatch.repairTicketId)
      );

      if (invIdx !== -1) {
        const existingInv = this.state.invoices[invIdx];
        this.state.invoices[invIdx] = {
          ...existingInv,
          salesmanId: resolved.nextSmId,
          salesmanName: resolved.nextSmName,
          assignedStaffId: resolved.nextAssignedStaffId,
          assignedStaffName: resolved.nextAssignedStaffName,
          assignmentMode: resolved.nextAssignmentMode,
          isFieldSale: resolved.nextIsFieldSale,
          cashierName: resolved.nextCashierName,
          createdById: resolved.nextCashierId,
          createdByName: resolved.nextCashierName,
          updatedAt: nowIso,
        };
      }

      const historyEntry: StaffAssignmentHistoryEntry = {
        id: generateStableUniqueId('salog'),
        shopId: virtualShopId,
        saleId: unifiedMatch.id,
        invoiceNumber: unifiedMatch.invoiceNumber,
        previousStaffId: prevInfo.staffId,
        previousStaffName: prevInfo.staffName,
        previousStaffType: prevInfo.staffType,
        newStaffId: resolved.nextTargetId,
        newStaffName: resolved.nextSmName,
        newStaffType: resolved.nextStaffType,
        changedAt: nowIso,
        changedAtDisplay: formatDateTime12h(nowIso),
        changedByUserId: actor.id,
        changedByUserName: actor.name,
        changedByUserRole: actorRole,
        reason: (params.reason || '').trim() || undefined,
        clientRequestId: reqId || undefined,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      this.state.staff_assignment_logs = [
        historyEntry,
        ...(this.state.staff_assignment_logs || []),
      ];

      this.persist();
      return {
        success: true,
        updatedSale: {
          ...unifiedMatch,
          salesmanId: resolved.nextSmId,
          salesmanName: resolved.nextSmName,
          assignedStaffId: resolved.nextAssignedStaffId,
          assignedStaffName: resolved.nextAssignedStaffName,
          assignmentMode: resolved.nextAssignmentMode,
          isFieldSale: resolved.nextIsFieldSale,
          cashierId: resolved.nextCashierId,
          cashierName: resolved.nextCashierName,
          staffAssignmentUpdatedAt: nowIso,
          staffAssignmentUpdatedBy: actor.name,
          updatedAt: nowIso,
        },
        historyEntry,
      };
    }

    const saleShopId = targetSale.shopId || 'branch_1';
    if (!this.isItemAccessible(saleShopId)) {
      return {
        success: false,
        error: 'Forbidden: Cannot reassign staff for an invoice belonging to another shop.',
      };
    }

    if (targetSale.status === 'refunded') {
      return {
        success: false,
        error: 'Cannot change staff assignment on a refunded invoice.',
      };
    }

    const resolved = resolveAssignmentFields(saleShopId);
    if ('error' in resolved) {
      return { success: false, error: resolved.error };
    }

    const prevInfo = this.resolveSaleStaffSelection(targetSale, this.state.salesmen);

    const alreadyExactMatch =
      prevInfo.staffType === resolved.nextStaffType &&
      ((resolved.nextStaffType === 'staff' &&
        targetSale.assignedStaffId === resolved.nextAssignedStaffId &&
        targetSale.assignmentMode === 'staff' &&
        targetSale.isFieldSale === false) ||
        (resolved.nextStaffType === 'salesman' &&
          targetSale.salesmanId === resolved.nextSmId &&
          targetSale.isFieldSale === true) ||
        (resolved.nextStaffType === 'owner_admin' &&
          targetSale.salesmanId === '' &&
          targetSale.cashierId === '__owner_admin__') ||
        (resolved.nextStaffType === 'unassigned' &&
          targetSale.salesmanId === '' &&
          targetSale.cashierId === '__not_assigned__'));

    if (alreadyExactMatch) {
      return {
        success: true,
        noOp: true,
        updatedSale: targetSale,
      };
    }

    const nowIso = new Date().toISOString();
    const actorRole = normalizeUserRole(actor.role);

    const draftSale: Sale = {
      ...targetSale,
      salesmanId: resolved.nextSmId,
      salesmanName: resolved.nextSmName,
      assignedStaffId: resolved.nextAssignedStaffId,
      assignedStaffName: resolved.nextAssignedStaffName,
      assignmentMode: resolved.nextAssignmentMode,
      isFieldSale: resolved.nextIsFieldSale,
      cashierId: resolved.nextCashierId,
      cashierName: resolved.nextCashierName,
      staffAssignmentUpdatedAt: nowIso,
      staffAssignmentUpdatedBy: actor.name,
      updatedAt: nowIso,
    };

    // Recompute commission snapshot cleanly for the newly assigned staff/field agent (never duplicated)
    const updatedSale: Sale = {
      ...draftSale,
      commissionSnapshot: this.buildSaleCommissionSnapshotForSale(draftSale),
    };

    const nextSales = [...this.state.sales];
    nextSales[saleIdx] = updatedSale;
    this.state.sales = nextSales;

    this.state.invoices = (this.state.invoices || []).map((inv) => {
      const isMatch =
        inv.referenceId === targetSale.id ||
        inv.invoiceNumber === targetSale.invoiceNumber;
      if (!isMatch || (inv.shopId || 'branch_1') !== saleShopId) return inv;
      return {
        ...inv,
        salesmanId: resolved.nextSmId,
        salesmanName: resolved.nextSmName,
        assignedStaffId: resolved.nextAssignedStaffId,
        assignedStaffName: resolved.nextAssignedStaffName,
        assignmentMode: resolved.nextAssignmentMode,
        isFieldSale: resolved.nextIsFieldSale,
        cashierName: resolved.nextCashierName,
        commissionSnapshot: updatedSale.commissionSnapshot,
        updatedAt: nowIso,
      };
    });

    const historyEntry: StaffAssignmentHistoryEntry = {
      id: generateStableUniqueId('salog'),
      shopId: saleShopId,
      saleId: targetSale.id,
      invoiceNumber: targetSale.invoiceNumber,
      previousStaffId: prevInfo.staffId,
      previousStaffName: prevInfo.staffName,
      previousStaffType: prevInfo.staffType,
      newStaffId: resolved.nextTargetId,
      newStaffName: resolved.nextSmName,
      newStaffType: resolved.nextStaffType,
      changedAt: nowIso,
      changedAtDisplay: formatDateTime12h(nowIso),
      changedByUserId: actor.id,
      changedByUserName: actor.name,
      changedByUserRole: actorRole,
      reason: (params.reason || '').trim() || undefined,
      clientRequestId: reqId || undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.state.staff_assignment_logs = [
      historyEntry,
      ...(this.state.staff_assignment_logs || []),
    ];

    this.persist();

    if (updatedSale.publicQrId && updatedSale.publicQrToken) {
      const shopSettings = this.getShopSettings(saleShopId);
      const branch = (this.state.branches || []).find((b) => b.id === saleShopId);
      void publishPublicInvoiceForSale({
        sale: updatedSale,
        settings: shopSettings,
        branch,
        force: true,
      }).catch(() => {});
    }

    return {
      success: true,
      updatedSale,
      historyEntry,
    };
  }

  // ==========================================
  // MULTIPLE BANK ACCOUNTS & CHEQUE / PDC ENGINE
  // ==========================================

  public getBankAccounts(targetShopId?: string): BankAccount[] {
    const shopId = (targetShopId || this.getActiveShopId() || 'branch_1').trim();
    const isAll = this.isSuperAdmin() && (!targetShopId || targetShopId === 'all') && shopId === 'all';
    const raw = (this.state.bank_accounts || []).filter((ba) => ba && !ba.isDeleted);
    const filtered = isAll
      ? raw
      : raw.filter((ba) => (ba.shopId || 'branch_1') === shopId);
    return [...filtered].sort((a, b) => {
      if (Boolean(b.isDefault) !== Boolean(a.isDefault)) return b.isDefault ? 1 : -1;
      return (a.bankName || '').localeCompare(b.bankName || '') || (a.accountName || '').localeCompare(b.accountName || '');
    });
  }

  public getActiveShopBankAccounts(targetShopId?: string): BankAccount[] {
    return this.getBankAccounts(targetShopId).filter((ba) => ba.active !== false);
  }

  public getBankAccountBalances(targetShopId?: string): BankAccountBalanceSummary[] {
    const accounts = this.getBankAccounts(targetShopId);
    const accountMap = new Map<string, BankAccountBalanceSummary>();
    accounts.forEach((acc) => {
      const opening = Number(Math.max(0, Number(acc.openingBalance) || 0).toFixed(3));
      accountMap.set(acc.id, {
        account: acc,
        openingBalance: opening,
        totalIn: 0,
        totalOut: 0,
        clearedChequesIn: 0,
        clearedChequesOut: 0,
        currentBalance: opening,
        transactionCount: 0,
      });
    });

    const txs = this.getCashAndBankTransactions();
    txs.forEach((tx) => {
      if (tx.source !== 'bank' || tx.type === 'opening_balance' || !tx.bankAccountId) return;
      const bucket = accountMap.get(tx.bankAccountId);
      if (!bucket) return;
      bucket.transactionCount += 1;
      if (tx.direction === 'in') {
        bucket.totalIn = Number((bucket.totalIn + tx.amount).toFixed(3));
        if (tx.type === 'cheque_cleared_in') {
          bucket.clearedChequesIn = Number((bucket.clearedChequesIn + tx.amount).toFixed(3));
        }
      } else {
        bucket.totalOut = Number((bucket.totalOut + tx.amount).toFixed(3));
        if (tx.type === 'cheque_cleared_out') {
          bucket.clearedChequesOut = Number((bucket.clearedChequesOut + tx.amount).toFixed(3));
        }
      }
    });

    return Array.from(accountMap.values()).map((b) => ({
      ...b,
      currentBalance: Number((b.openingBalance + b.totalIn - b.totalOut).toFixed(3)),
    }));
  }

  public addBankAccount(params: {
    bankName: string;
    accountName: string;
    accountNumber: string;
    iban?: string;
    openingBalance?: number;
    active?: boolean;
    isDefault?: boolean;
    notes?: string;
    shopId?: string;
  }): { success: boolean; error?: string; account?: BankAccount } {
    const bankName = (params.bankName || '').trim();
    const accountName = (params.accountName || '').trim();
    const accountNumber = (params.accountNumber || '').trim();
    if (!bankName || !accountName || !accountNumber) {
      return { success: false, error: 'Bank Name, Account Name, and Account Number are required.' };
    }
    const shopId = (params.shopId || this.resolveNewItemShopId() || 'branch_1').trim();
    const openingBalance = Math.max(0, Number((Number(params.openingBalance) || 0).toFixed(3)));
    const nowIso = new Date().toISOString();

    if (!Array.isArray(this.state.bank_accounts)) {
      this.state.bank_accounts = [];
    }
    const existingForShop = this.state.bank_accounts.filter((a) => !a.isDeleted && (a.shopId || 'branch_1') === shopId);
    const shouldBeDefault = Boolean(params.isDefault) || existingForShop.length === 0;

    if (shouldBeDefault) {
      this.state.bank_accounts = this.state.bank_accounts.map((a) =>
        (a.shopId || 'branch_1') === shopId ? { ...a, isDefault: false } : a
      );
    }

    const account: BankAccount = {
      id: generateStableUniqueId('bankacct', `${shopId}_${accountNumber}`),
      shopId,
      bankName,
      accountName,
      accountNumber,
      iban: params.iban?.trim() || undefined,
      openingBalance,
      active: params.active !== false,
      isDefault: shouldBeDefault,
      notes: params.notes?.trim() || undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.state.bank_accounts = [...this.state.bank_accounts, account];
    this.persist();
    return { success: true, account };
  }

  public updateBankAccount(
    id: string,
    updates: Partial<Omit<BankAccount, 'id' | 'shopId' | 'createdAt'>>
  ): { success: boolean; error?: string; account?: BankAccount } {
    const list = this.state.bank_accounts || [];
    const target = list.find((a) => a.id === id && !a.isDeleted);
    if (!target) return { success: false, error: 'Bank account not found.' };
    if (!this.isItemAccessible(target.shopId)) {
      return { success: false, error: 'Access denied to bank account from another shop.' };
    }

    const shopId = target.shopId || 'branch_1';
    const nowIso = new Date().toISOString();
    const nextBankName = updates.bankName !== undefined ? updates.bankName.trim() : target.bankName;
    const nextAcctName = updates.accountName !== undefined ? updates.accountName.trim() : target.accountName;
    const nextAcctNum = updates.accountNumber !== undefined ? updates.accountNumber.trim() : target.accountNumber;
    if (!nextBankName || !nextAcctName || !nextAcctNum) {
      return { success: false, error: 'Bank Name, Account Name, and Account Number cannot be empty.' };
    }

    const nextOpening =
      updates.openingBalance !== undefined
        ? Math.max(0, Number((Number(updates.openingBalance) || 0).toFixed(3)))
        : target.openingBalance;

    const settingDefault = updates.isDefault === true;
    let updatedAccount: BankAccount = {
      ...target,
      ...updates,
      bankName: nextBankName,
      accountName: nextAcctName,
      accountNumber: nextAcctNum,
      iban: updates.iban !== undefined ? (updates.iban.trim() || undefined) : target.iban,
      openingBalance: nextOpening,
      notes: updates.notes !== undefined ? (updates.notes.trim() || undefined) : target.notes,
      updatedAt: nowIso,
    };

    this.state.bank_accounts = list.map((a) => {
      if (a.id === id) return updatedAccount;
      if (settingDefault && (a.shopId || 'branch_1') === shopId) {
        return { ...a, isDefault: false };
      }
      return a;
    });

    this.persist();
    return { success: true, account: updatedAccount };
  }

  public deleteBankAccount(id: string): { success: boolean; error?: string } {
    const list = this.state.bank_accounts || [];
    const target = list.find((a) => a.id === id && !a.isDeleted);
    if (!target) return { success: false, error: 'Bank account not found.' };
    if (!this.isItemAccessible(target.shopId)) {
      return { success: false, error: 'Access denied to bank account from another shop.' };
    }

    const acctShopId = target.shopId || 'branch_1';
    this.recordDeletion({
      id: target.id,
      collection: 'bank_accounts',
      shopId: acctShopId,
    });

    this.state.bank_accounts = list.filter((a) => a.id !== id);
    if (target.isDefault) {
      const nextFallback = this.state.bank_accounts.find((a) => !a.isDeleted && (a.shopId || 'branch_1') === acctShopId);
      if (nextFallback) {
        nextFallback.isDefault = true;
      }
    }
    this.persist();
    return { success: true };
  }

  public getCheques(targetShopId?: string): ChequeRecord[] {
    const shopId = (targetShopId || this.getActiveShopId() || 'branch_1').trim();
    const isAll = this.isSuperAdmin() && (!targetShopId || targetShopId === 'all') && shopId === 'all';
    const raw = (this.state.cheques || []).filter((c) => c && !c.isDeleted);
    const filtered = isAll
      ? raw
      : raw.filter((c) => (c.shopId || 'branch_1') === shopId);
    return [...filtered].sort(
      (a, b) => (a.dueDate || '').localeCompare(b.dueDate || '') || (b.createdAt || '').localeCompare(a.createdAt || '')
    );
  }

  public getChequeSummary(targetShopId?: string): ChequeSummaryStats {
    const cheques = this.getCheques(targetShopId);
    const todayStr = new Date().toISOString().slice(0, 10);
    const soonDate = new Date();
    soonDate.setDate(soonDate.getDate() + 7);
    const soonLimitStr = soonDate.toISOString().slice(0, 10);

    const stats: ChequeSummaryStats = {
      totalCount: cheques.length,
      pendingCount: 0,
      depositedCount: 0,
      clearedCount: 0,
      bouncedCount: 0,
      cancelledCount: 0,
      upcomingCount: 0,
      upcomingAmount: 0,
      dueSoonCount: 0,
      dueSoonAmount: 0,
      overdueCount: 0,
      overdueAmount: 0,
      pendingInAmount: 0,
      pendingOutAmount: 0,
      clearedInAmount: 0,
      clearedOutAmount: 0,
    };

    cheques.forEach((c) => {
      const amt = Number(c.amount) || 0;
      if (c.status === 'pending') stats.pendingCount += 1;
      else if (c.status === 'deposited') stats.depositedCount += 1;
      else if (c.status === 'cleared') stats.clearedCount += 1;
      else if (c.status === 'bounced') stats.bouncedCount += 1;
      else if (c.status === 'cancelled') stats.cancelledCount += 1;

      if (c.status === 'pending' || c.status === 'deposited') {
        if (c.direction === 'incoming') stats.pendingInAmount = Number((stats.pendingInAmount + amt).toFixed(3));
        else stats.pendingOutAmount = Number((stats.pendingOutAmount + amt).toFixed(3));

        if (c.dueDate && c.dueDate < todayStr) {
          stats.overdueCount += 1;
          stats.overdueAmount = Number((stats.overdueAmount + amt).toFixed(3));
        } else {
          stats.upcomingCount += 1;
          stats.upcomingAmount = Number((stats.upcomingAmount + amt).toFixed(3));
          if (c.dueDate && c.dueDate <= soonLimitStr) {
            stats.dueSoonCount += 1;
            stats.dueSoonAmount = Number((stats.dueSoonAmount + amt).toFixed(3));
          }
        }
      } else if (c.status === 'cleared') {
        if (c.direction === 'incoming') stats.clearedInAmount = Number((stats.clearedInAmount + amt).toFixed(3));
        else stats.clearedOutAmount = Number((stats.clearedOutAmount + amt).toFixed(3));
      }
    });

    return stats;
  }

  public addCheque(params: {
    chequeNumber: string;
    direction: ChequeDirection;
    bankName: string;
    bankAccountId?: string;
    accountNumber?: string;
    partyType: ChequePartyType;
    partyId?: string;
    partyName: string;
    amount: number;
    issueDate: string;
    dueDate: string;
    status?: ChequeStatus;
    clearedDate?: string;
    depositedDate?: string;
    referenceNo?: string;
    notes?: string;
    shopId?: string;
  }): { success: boolean; error?: string; cheque?: ChequeRecord } {
    const chequeNumber = (params.chequeNumber || '').trim();
    const partyName = (params.partyName || '').trim();
    const amount = Number((Number(params.amount) || 0).toFixed(3));
    if (!chequeNumber) return { success: false, error: 'Cheque number is required.' };
    if (!partyName) return { success: false, error: 'Customer / Supplier / Party name is required.' };
    if (isNaN(amount) || amount <= 0) return { success: false, error: 'Cheque amount must be greater than 0.000 BHD.' };
    if (!params.issueDate || !params.dueDate) return { success: false, error: 'Issue Date and PDC Due Date are required.' };

    const shopId = (params.shopId || this.resolveNewItemShopId() || 'branch_1').trim();
    const linkedAccount = params.bankAccountId
      ? (this.state.bank_accounts || []).find((a) => a.id === params.bankAccountId && !a.isDeleted)
      : undefined;
    const bankName = (params.bankName || linkedAccount?.bankName || '').trim();
    if (!bankName) return { success: false, error: 'Bank name is required.' };

    const status: ChequeStatus = params.status || 'pending';
    const nowIso = new Date().toISOString();
    const todayStr = nowIso.slice(0, 10);
    const actor = this.getActiveUser();

    if (!Array.isArray(this.state.cheques)) {
      this.state.cheques = [];
    }

    const cheque: ChequeRecord = {
      id: generateStableUniqueId('chq', `${shopId}_${chequeNumber}`),
      shopId,
      chequeNumber,
      direction: params.direction,
      bankName,
      bankAccountId: linkedAccount?.id || params.bankAccountId || undefined,
      bankAccountName: linkedAccount ? `${linkedAccount.bankName} — ${linkedAccount.accountName}` : undefined,
      accountNumber: params.accountNumber?.trim() || linkedAccount?.accountNumber || undefined,
      partyType: params.partyType,
      partyId: params.partyId || undefined,
      partyName,
      amount,
      issueDate: params.issueDate,
      dueDate: params.dueDate,
      status,
      depositedDate: status === 'deposited' ? (params.depositedDate || todayStr) : params.depositedDate,
      clearedDate: status === 'cleared' ? (params.clearedDate || params.dueDate || todayStr) : undefined,
      bouncedDate: status === 'bounced' ? todayStr : undefined,
      cancelledDate: status === 'cancelled' ? todayStr : undefined,
      referenceNo: params.referenceNo?.trim() || undefined,
      notes: params.notes?.trim() || undefined,
      createdById: actor?.id,
      createdByName: actor?.name || 'Staff',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.state.cheques = [cheque, ...this.state.cheques];
    this.persist();
    return { success: true, cheque };
  }

  public updateCheque(
    id: string,
    updates: Partial<Omit<ChequeRecord, 'id' | 'shopId' | 'createdAt'>>
  ): { success: boolean; error?: string; cheque?: ChequeRecord } {
    const list = this.state.cheques || [];
    const target = list.find((c) => c.id === id && !c.isDeleted);
    if (!target) return { success: false, error: 'Cheque record not found.' };
    if (!this.isItemAccessible(target.shopId)) {
      return { success: false, error: 'Access denied to cheque from another shop.' };
    }

    const nextChequeNo = updates.chequeNumber !== undefined ? updates.chequeNumber.trim() : target.chequeNumber;
    const nextPartyName = updates.partyName !== undefined ? updates.partyName.trim() : target.partyName;
    const nextAmount = updates.amount !== undefined ? Number((Number(updates.amount) || 0).toFixed(3)) : target.amount;
    if (!nextChequeNo || !nextPartyName || isNaN(nextAmount) || nextAmount <= 0) {
      return { success: false, error: 'Cheque number, party name, and valid amount (> 0) are required.' };
    }

    const acctId = updates.bankAccountId !== undefined ? updates.bankAccountId : target.bankAccountId;
    const linkedAcct = acctId ? (this.state.bank_accounts || []).find((a) => a.id === acctId && !a.isDeleted) : undefined;
    const nextBankName = (updates.bankName !== undefined ? updates.bankName.trim() : target.bankName) || linkedAcct?.bankName || '';
    if (!nextBankName) return { success: false, error: 'Bank name is required.' };

    const nowIso = new Date().toISOString();
    const todayStr = nowIso.slice(0, 10);
    const nextStatus = updates.status || target.status;

    const updated: ChequeRecord = {
      ...target,
      ...updates,
      chequeNumber: nextChequeNo,
      partyName: nextPartyName,
      amount: nextAmount,
      bankName: nextBankName,
      bankAccountId: acctId || undefined,
      bankAccountName: linkedAcct ? `${linkedAcct.bankName} — ${linkedAcct.accountName}` : (acctId ? target.bankAccountName : undefined),
      status: nextStatus,
      clearedDate: nextStatus === 'cleared' ? (updates.clearedDate || target.clearedDate || todayStr) : undefined,
      depositedDate: nextStatus === 'deposited' ? (updates.depositedDate || target.depositedDate || todayStr) : (updates.depositedDate ?? target.depositedDate),
      bouncedDate: nextStatus === 'bounced' ? (updates.bouncedDate || target.bouncedDate || todayStr) : undefined,
      cancelledDate: nextStatus === 'cancelled' ? (updates.cancelledDate || target.cancelledDate || todayStr) : undefined,
      updatedAt: nowIso,
    };

    this.state.cheques = list.map((c) => (c.id === id ? updated : c));
    this.persist();
    return { success: true, cheque: updated };
  }

  public updateChequeStatus(
    id: string,
    nextStatus: ChequeStatus,
    opts?: {
      clearedDate?: string;
      depositedDate?: string;
      bouncedDate?: string;
      bouncedReason?: string;
      cancelledDate?: string;
      bankAccountId?: string;
      notes?: string;
    }
  ): { success: boolean; error?: string; cheque?: ChequeRecord } {
    const list = this.state.cheques || [];
    const target = list.find((c) => c.id === id && !c.isDeleted);
    if (!target) return { success: false, error: 'Cheque record not found.' };
    if (!this.isItemAccessible(target.shopId)) {
      return { success: false, error: 'Access denied to cheque from another shop.' };
    }

    const nowIso = new Date().toISOString();
    const todayStr = nowIso.slice(0, 10);
    const resolvedAcctId = opts?.bankAccountId !== undefined ? opts.bankAccountId : target.bankAccountId;
    const linkedAcct = resolvedAcctId
      ? (this.state.bank_accounts || []).find((a) => a.id === resolvedAcctId && !a.isDeleted)
      : undefined;

    const updated: ChequeRecord = {
      ...target,
      status: nextStatus,
      bankAccountId: resolvedAcctId || undefined,
      bankAccountName: linkedAcct ? `${linkedAcct.bankName} — ${linkedAcct.accountName}` : target.bankAccountName,
      bankName: linkedAcct?.bankName || target.bankName,
      depositedDate:
        nextStatus === 'deposited'
          ? (opts?.depositedDate || todayStr)
          : target.depositedDate,
      clearedDate:
        nextStatus === 'cleared'
          ? (opts?.clearedDate || todayStr)
          : undefined,
      bouncedDate:
        nextStatus === 'bounced'
          ? (opts?.bouncedDate || todayStr)
          : undefined,
      bouncedReason:
        nextStatus === 'bounced'
          ? (opts?.bouncedReason?.trim() || target.bouncedReason)
          : undefined,
      cancelledDate:
        nextStatus === 'cancelled'
          ? (opts?.cancelledDate || todayStr)
          : undefined,
      notes: opts?.notes !== undefined ? (opts.notes.trim() || target.notes) : target.notes,
      updatedAt: nowIso,
    };

    this.state.cheques = list.map((c) => (c.id === id ? updated : c));
    this.persist();
    return { success: true, cheque: updated };
  }

  public deleteCheque(id: string): { success: boolean; error?: string } {
    const list = this.state.cheques || [];
    const target = list.find((c) => c.id === id && !c.isDeleted);
    if (!target) return { success: false, error: 'Cheque record not found.' };
    if (!this.isItemAccessible(target.shopId)) {
      return { success: false, error: 'Access denied to cheque from another shop.' };
    }

    const chqShopId = target.shopId || 'branch_1';
    this.recordDeletion({
      id: target.id,
      collection: 'cheques',
      shopId: chqShopId,
      secondaryKey: target.chequeNumber ? `${chqShopId}_${target.chequeNumber}` : undefined,
    });

    this.state.cheques = list.filter((c) => c.id !== id);
    this.persist();
    return { success: true };
  }
}

export const storage = new StorageRepository();
