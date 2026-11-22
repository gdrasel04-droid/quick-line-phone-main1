import {
  Customer,
  InvoiceRecord,
  ReminderCustomTemplate,
  ReminderTemplateCategory,
  RepairTicket,
  Sale,
  StoreSettings,
} from '../types';
import { normalizeWhatsAppNumber } from './whatsappInvoiceService';
import { openExternalUrlSafely } from './invoicePdfGenerator';

export type ReminderHubTab = 'all' | 'due_partial' | 'repairs' | 'invoices';

export interface ReminderVariableDescriptor {
  token: string;
  label: string;
  example: string;
}

export const REMINDER_DYNAMIC_VARIABLES: ReminderVariableDescriptor[] = [
  { token: '[Customer Name]', label: 'Customer Name', example: 'Ali Hassan' },
  { token: '[Customer Phone]', label: 'Customer Phone', example: '+973 3311 2233' },
  { token: '[Invoice Number]', label: 'Invoice Number', example: 'INV-2026-0045' },
  { token: '[Invoice Date]', label: 'Invoice Date', example: '2026-11-18' },
  { token: '[Invoice Amount]', label: 'Invoice Amount (BHD)', example: '250.000' },
  { token: '[Paid Amount]', label: 'Paid Amount (BHD)', example: '100.000' },
  { token: '[Due Amount]', label: 'Due Amount (BHD)', example: '150.000' },
  { token: '[Repair Ticket Number]', label: 'Repair Ticket Number', example: 'REP-2026-1042' },
  { token: '[Device Name]', label: 'Device Name', example: 'Apple iPhone 15 Pro' },
  { token: '[Shop Name]', label: 'Shop Name', example: 'Quick Line Phone' },
  { token: '[Shop Phone]', label: 'Shop Phone', example: '+973 1700 0000' },
  { token: '[Warranty Period]', label: 'Warranty Period', example: '1 Year Official' },
];

export interface BuiltinReminderTemplate {
  id: string;
  name: string;
  category: Exclude<ReminderTemplateCategory, 'custom'>;
  description: string;
  body: string;
}

export const BUILTIN_REMINDER_TEMPLATES: BuiltinReminderTemplate[] = [
  {
    id: 'builtin_due_partial',
    name: 'Due / Partial Payment Reminder',
    category: 'due_partial',
    description: 'Polite balance reminder referencing a specific unpaid or partially paid invoice.',
    body: `Hello [Customer Name],

Your invoice [Invoice Number] has an outstanding balance of BHD [Due Amount].

Please visit our shop or contact us to settle your payment.

Thank you,
[Shop Name]`,
  },
  {
    id: 'builtin_repair_ready',
    name: 'Repair Device Ready for Pickup',
    category: 'repair_ready',
    description: 'Notify customer when their repaired device status is Ready for Pickup.',
    body: `Hello [Customer Name],

Your [Device Name] repair is completed and ready for pickup.

Repair Ticket: [Repair Ticket Number]

Please visit our shop to collect your device.

Thank you,
[Shop Name]`,
  },
  {
    id: 'builtin_invoice_thank_you',
    name: 'Invoice Thank You & Warranty Support',
    category: 'invoice_thank_you',
    description: 'Send appreciation with invoice reference and warranty coverage details.',
    body: `Hello [Customer Name],

Thank you for shopping with [Shop Name]!

Invoice Number: [Invoice Number]
Invoice Date: [Invoice Date]
Total Amount: BHD [Invoice Amount]
Warranty Coverage: [Warranty Period]

For any support or warranty assistance, please keep your invoice and contact us at [Shop Phone].

Thank you,
[Shop Name]`,
  },
  {
    id: 'builtin_promo_stock',
    name: 'New Phone Stock & Promo',
    category: 'promo_stock',
    description: 'Announce fresh smartphone arrivals, accessories, and shop offers.',
    body: `Hello [Customer Name],

New smartphone stock and special deals have just arrived at [Shop Name]!

Visit our store or contact us on [Shop Phone] for today's best offers on brand-new and certified devices.

Thank you,
[Shop Name]`,
  },
  {
    id: 'builtin_greetings',
    name: 'Festival & Greetings',
    category: 'greetings',
    description: 'Warm seasonal greeting or customer appreciation message.',
    body: `Hello [Customer Name],

Warm greetings from [Shop Name]! We appreciate your continued trust in us.

Reach out anytime at [Shop Phone] whenever you need mobile sales, accessories, or repair service.

Best wishes,
[Shop Name]`,
  },
];

export interface ReminderInvoiceOption {
  id: string;
  shopId: string;
  invoiceNumber: string;
  invoiceDate: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
  status: 'paid' | 'partial' | 'unpaid';
  warrantyPeriod: string;
  saleRecord?: Sale | null;
}

export interface ReminderRepairOption {
  id: string;
  shopId: string;
  ticketNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  deviceName: string;
  status: 'ready';
  completedDate: string;
  finalCost: number;
  paidAmount: number;
  balanceDue: number;
  warrantyPeriod: string;
  repairTicket: RepairTicket;
}

export interface ReminderCustomerEntry {
  key: string;
  shopId: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  normalizedWhatsAppPhone: string;
  displayWhatsAppPhone: string;
  hasValidPhone: boolean;
  customerRecord?: Customer | null;
  dueInvoices: ReminderInvoiceOption[];
  allInvoices: ReminderInvoiceOption[];
  readyRepairs: ReminderRepairOption[];
  totalOutstandingDue: number;
  latestInvoiceNumber?: string;
  latestRepairTicketNumber?: string;
}

export interface ReminderHubDataset {
  customers: ReminderCustomerEntry[];
  tabCounts: Record<ReminderHubTab, number>;
}

const EXCLUDED_INVOICE_STATUSES = new Set(['refunded', 'void', 'cancelled', 'canceled']);

function round3(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Number(value.toFixed(3));
}

export function formatReminderBHD(value: unknown): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0.000';
  return Math.max(0, num).toFixed(3);
}

function cleanText(value: unknown): string {
  if (value === undefined || value === null) return '';
  const str = String(value).trim();
  if (!str || str.toLowerCase() === 'undefined' || str.toLowerCase() === 'null') return '';
  return str;
}

function normalizePhoneKey(phone: string): string {
  const norm = normalizeWhatsAppNumber(phone);
  if (norm.normalizedPhone) return norm.normalizedPhone;
  return phone.replace(/\D/g, '');
}

function matchesActiveShop(itemShopId: string | undefined, activeShopId: string): boolean {
  if (!activeShopId || activeShopId === 'all') return true;
  if (activeShopId === 'branch_1') return !itemShopId || itemShopId === 'branch_1';
  return itemShopId === activeShopId;
}

function formatDateShort(raw?: string): string {
  const cleaned = cleanText(raw);
  if (!cleaned) return 'N/A';
  return cleaned.slice(0, 10);
}

function extractSaleWarranty(sale?: Sale | null): string {
  if (!sale || !Array.isArray(sale.items)) return 'As per invoice';
  const warranties = Array.from(
    new Set(
      sale.items
        .map((it) => cleanText(it.warranty))
        .filter((w) => Boolean(w) && w.toLowerCase() !== 'none' && w.toLowerCase() !== 'no warranty')
    )
  );
  return warranties.length > 0 ? warranties.join(', ') : 'Standard Store Warranty';
}

function resolveRepairPaidAndDue(ticket: RepairTicket): {
  finalCost: number;
  paidAmount: number;
  balanceDue: number;
} {
  const finalCost = round3(
    Number(ticket.finalCost ?? ticket.estimatedCost ?? 0)
  );
  const advancePaid = round3(Number(ticket.advancePaid ?? 0));
  const explicitPaid = Number(ticket.paidAmount ?? 0);
  const paidAmount = round3(Math.max(advancePaid, explicitPaid));
  const explicitDue =
    ticket.balanceDue !== undefined && ticket.balanceDue !== null
      ? round3(Math.max(0, Number(ticket.balanceDue)))
      : round3(Math.max(0, finalCost - paidAmount));
  return { finalCost, paidAmount, balanceDue: explicitDue };
}

/**
 * Builds isolated, real-time Reminder Hub customer & transaction collections for the active shop.
 * Guarantee:
 * - Strictly excludes refunded/void/cancelled invoices.
 * - Excludes paid invoices from Due & Partial (dueAmount <= 0.0001).
 * - Keeps multiple unpaid invoices for the same customer separate.
 * - Includes ONLY RepairTicket.status === 'ready' ("Ready for Pickup") in Repairs tab.
 */
export function buildReminderHubDataset(params: {
  customers: Customer[];
  invoices: InvoiceRecord[];
  sales: Sale[];
  repairs: RepairTicket[];
  activeShopId: string;
}): ReminderHubDataset {
  const { customers, invoices, sales, repairs, activeShopId } = params;

  const scopedCustomers = (customers || []).filter(
    (c) => matchesActiveShop(c.shopId, activeShopId) && c.status !== 'archived'
  );
  const scopedInvoices = (invoices || []).filter((inv) => matchesActiveShop(inv.shopId, activeShopId));
  const scopedSales = (sales || []).filter((s) => matchesActiveShop(s.shopId, activeShopId));
  const scopedRepairs = (repairs || []).filter((r) => matchesActiveShop(r.shopId, activeShopId));

  // Index customers for reliable lookup by ID, phone digits, or exact name within the same shop
  const customerById = new Map<string, Customer>();
  const customerByShopPhone = new Map<string, Customer>();
  const customerByShopName = new Map<string, Customer>();

  for (const cust of scopedCustomers) {
    const cShop = cleanText(cust.shopId) || 'branch_1';
    if (cust.id) customerById.set(cust.id, cust);
    const phoneKey = normalizePhoneKey(cleanText(cust.phone));
    if (phoneKey.length >= 7) {
      customerByShopPhone.set(`${cShop}::${phoneKey}`, cust);
    }
    const nameKey = cleanText(cust.name).toLowerCase();
    if (nameKey && nameKey !== 'walk-in customer') {
      customerByShopName.set(`${cShop}::${nameKey}`, cust);
    }
  }

  const entryMap = new Map<string, ReminderCustomerEntry>();

  const ensureCustomerEntry = (args: {
    shopId: string;
    customerId?: string;
    customerName?: string;
    customerPhone?: string;
    customerRecord?: Customer | null;
  }): ReminderCustomerEntry | null => {
    const shopId = cleanText(args.shopId) || 'branch_1';
    let resolvedRecord = args.customerRecord || null;
    const rawId = cleanText(args.customerId);
    const rawName = cleanText(args.customerName);
    const rawPhone = cleanText(args.customerPhone);
    const phoneKey = normalizePhoneKey(rawPhone);

    if (!resolvedRecord && rawId && customerById.has(rawId)) {
      resolvedRecord = customerById.get(rawId) || null;
    }
    if (!resolvedRecord && phoneKey.length >= 7) {
      resolvedRecord = customerByShopPhone.get(`${shopId}::${phoneKey}`) || null;
    }
    if (!resolvedRecord && rawName && rawName.toLowerCase() !== 'walk-in customer') {
      resolvedRecord = customerByShopName.get(`${shopId}::${rawName.toLowerCase()}`) || null;
    }

    const finalId = cleanText(resolvedRecord?.id) || rawId;
    const finalName =
      cleanText(resolvedRecord?.name) || rawName || (phoneKey ? `Customer (${rawPhone})` : '');
    const finalPhone = cleanText(resolvedRecord?.phone) || rawPhone;

    if (!finalName && !finalPhone && !finalId) return null;

    // Group strictly within shopId so multi-shop data can never merge across branches
    const entryKey = finalId
      ? `${shopId}::id::${finalId}`
      : phoneKey.length >= 7
      ? `${shopId}::phone::${phoneKey}`
      : `${shopId}::name::${finalName.toLowerCase()}`;

    const existing = entryMap.get(entryKey);
    if (existing) {
      // Upgrade missing phone if a transaction carried a phone number
      if (!existing.hasValidPhone && finalPhone) {
        const norm = normalizeWhatsAppNumber(finalPhone);
        existing.customerPhone = finalPhone;
        existing.normalizedWhatsAppPhone = norm.normalizedPhone;
        existing.displayWhatsAppPhone = norm.displayPhone || finalPhone;
        existing.hasValidPhone = norm.isValid;
      }
      return existing;
    }

    const norm = normalizeWhatsAppNumber(finalPhone);
    const created: ReminderCustomerEntry = {
      key: entryKey,
      shopId,
      customerId: finalId || entryKey,
      customerName: finalName || 'Customer',
      customerPhone: finalPhone,
      normalizedWhatsAppPhone: norm.normalizedPhone,
      displayWhatsAppPhone: norm.displayPhone || finalPhone || 'No Phone',
      hasValidPhone: norm.isValid,
      customerRecord: resolvedRecord,
      dueInvoices: [],
      allInvoices: [],
      readyRepairs: [],
      totalOutstandingDue: 0,
    };
    entryMap.set(entryKey, created);
    return created;
  };

  // Seed directory with saved customers first
  for (const cust of scopedCustomers) {
    ensureCustomerEntry({
      shopId: cleanText(cust.shopId) || 'branch_1',
      customerId: cust.id,
      customerName: cust.name,
      customerPhone: cust.phone,
      customerRecord: cust,
    });
  }

  // Merge sales and invoices safely without duplicating or misstating paid vs due figures
  const saleByInvNo = new Map<string, Sale>();
  for (const sale of scopedSales) {
    const sShop = cleanText(sale.shopId) || 'branch_1';
    const invNo = cleanText(sale.invoiceNumber);
    if (invNo) {
      saleByInvNo.set(`${sShop}::${invNo.toLowerCase()}`, sale);
    }
  }

  const seenInvoiceKeys = new Set<string>();

  const registerInvoiceOption = (raw: {
    id: string;
    shopId: string;
    invoiceNumber: string;
    invoiceDate: string;
    customerId?: string;
    customerName?: string;
    customerPhone?: string;
    grandTotal: number;
    paidAmount: number;
    dueAmount: number;
    warrantyPeriod: string;
    saleRecord?: Sale | null;
  }) => {
    const uniqueInvKey = `${raw.shopId}::${raw.invoiceNumber.toLowerCase()}`;
    if (!raw.invoiceNumber || seenInvoiceKeys.has(uniqueInvKey)) return;
    seenInvoiceKeys.add(uniqueInvKey);

    const entry = ensureCustomerEntry({
      shopId: raw.shopId,
      customerId: raw.customerId,
      customerName: raw.customerName,
      customerPhone: raw.customerPhone,
    });
    if (!entry) return;

    const grandTotal = round3(Math.max(0, raw.grandTotal));
    const paidAmount = round3(Math.max(0, raw.paidAmount));
    const dueAmount = round3(Math.max(0, raw.dueAmount));
    const status: 'paid' | 'partial' | 'unpaid' =
      dueAmount <= 0.0001 ? 'paid' : paidAmount > 0.0001 ? 'partial' : 'unpaid';

    const invOpt: ReminderInvoiceOption = {
      id: raw.id,
      shopId: raw.shopId,
      invoiceNumber: raw.invoiceNumber,
      invoiceDate: raw.invoiceDate,
      customerId: entry.customerId,
      customerName: entry.customerName,
      customerPhone: cleanText(raw.customerPhone) || entry.customerPhone,
      grandTotal,
      paidAmount,
      dueAmount,
      status,
      warrantyPeriod: raw.warrantyPeriod,
      saleRecord: raw.saleRecord || null,
    };

    entry.allInvoices.push(invOpt);
    if (dueAmount > 0.0001) {
      entry.dueInvoices.push(invOpt);
      entry.totalOutstandingDue = round3(entry.totalOutstandingDue + dueAmount);
    }
  };

  for (const inv of scopedInvoices) {
    const statusLower = cleanText(inv.status).toLowerCase();
    const payStatusLower = cleanText(inv.paymentStatus).toLowerCase();
    if (
      EXCLUDED_INVOICE_STATUSES.has(statusLower) ||
      EXCLUDED_INVOICE_STATUSES.has(payStatusLower)
    ) {
      // Mark invoice number as seen so matching refunded sale isn't re-added below
      const invNo = cleanText(inv.invoiceNumber);
      if (invNo) {
        seenInvoiceKeys.add(`${cleanText(inv.shopId) || 'branch_1'}::${invNo.toLowerCase()}`);
      }
      continue;
    }

    const sShop = cleanText(inv.shopId) || 'branch_1';
    const invNo = cleanText(inv.invoiceNumber);
    const linkedSale = invNo ? saleByInvNo.get(`${sShop}::${invNo.toLowerCase()}`) : undefined;
    if (
      linkedSale &&
      EXCLUDED_INVOICE_STATUSES.has(cleanText(linkedSale.status).toLowerCase())
    ) {
      seenInvoiceKeys.add(`${sShop}::${invNo.toLowerCase()}`);
      continue;
    }

    const grandTotal = round3(Number(inv.grandTotal ?? linkedSale?.grandTotal ?? 0));
    const paidAmount = round3(Number(inv.paidAmount ?? linkedSale?.paidAmount ?? 0));
    const dueAmount = round3(
      inv.dueAmount !== undefined && inv.dueAmount !== null
        ? Number(inv.dueAmount)
        : Math.max(0, grandTotal - paidAmount)
    );

    registerInvoiceOption({
      id: inv.id,
      shopId: sShop,
      invoiceNumber: invNo,
      invoiceDate: formatDateShort(inv.issueDate || inv.date || inv.createdAt || linkedSale?.date),
      customerId: inv.customerId || linkedSale?.customerId,
      customerName: inv.customerName || linkedSale?.customerName,
      customerPhone: inv.customerPhone || linkedSale?.customerPhone,
      grandTotal,
      paidAmount,
      dueAmount,
      warrantyPeriod:
        cleanText(inv.warrantyGranted) || extractSaleWarranty(linkedSale),
      saleRecord: linkedSale || null,
    });
  }

  for (const sale of scopedSales) {
    const statusLower = cleanText(sale.status).toLowerCase();
    if (EXCLUDED_INVOICE_STATUSES.has(statusLower)) {
      continue;
    }
    const sShop = cleanText(sale.shopId) || 'branch_1';
    const invNo = cleanText(sale.invoiceNumber);
    if (!invNo) continue;

    const grandTotal = round3(Number(sale.grandTotal ?? 0));
    const paidAmount = round3(Number(sale.paidAmount ?? 0));
    const dueAmount = round3(
      sale.dueAmount !== undefined && sale.dueAmount !== null
        ? Number(sale.dueAmount)
        : Math.max(0, grandTotal - paidAmount)
    );

    registerInvoiceOption({
      id: sale.id,
      shopId: sShop,
      invoiceNumber: invNo,
      invoiceDate: formatDateShort(sale.date || sale.createdAt),
      customerId: sale.customerId,
      customerName: sale.customerName,
      customerPhone: sale.customerPhone,
      grandTotal,
      paidAmount,
      dueAmount,
      warrantyPeriod: extractSaleWarranty(sale),
      saleRecord: sale,
    });
  }

  // Extract ONLY Repair Tickets with status === 'ready' ("Ready for Pickup")
  for (const ticket of scopedRepairs) {
    if (ticket.status !== 'ready') continue;
    const rShop = cleanText(ticket.shopId) || 'branch_1';
    const entry = ensureCustomerEntry({
      shopId: rShop,
      customerId: ticket.customerId,
      customerName: ticket.customerName,
      customerPhone: ticket.customerPhone,
    });
    if (!entry) continue;

    const deviceName = [cleanText(ticket.deviceBrand), cleanText(ticket.deviceModel)]
      .filter(Boolean)
      .join(' ') || 'Device';
    const { finalCost, paidAmount, balanceDue } = resolveRepairPaidAndDue(ticket);

    entry.readyRepairs.push({
      id: ticket.id,
      shopId: rShop,
      ticketNumber: cleanText(ticket.ticketNumber) || ticket.id,
      customerId: entry.customerId,
      customerName: entry.customerName,
      customerPhone: cleanText(ticket.customerPhone) || entry.customerPhone,
      deviceName,
      status: 'ready',
      completedDate: formatDateShort(
        ticket.completedDate || ticket.updatedAt || ticket.receivedDate || ticket.createdAt
      ),
      finalCost,
      paidAmount,
      balanceDue,
      warrantyPeriod:
        cleanText(ticket.warrantyGranted) ||
        cleanText(ticket.warrantyPeriod) ||
        'Repair Service Warranty',
      repairTicket: ticket,
    });
  }

  // Sort records inside each customer cleanly (most recent / highest due first)
  const customersList = Array.from(entryMap.values()).map((entry) => {
    entry.dueInvoices.sort((a, b) => b.dueAmount - a.dueAmount || b.invoiceDate.localeCompare(a.invoiceDate));
    entry.allInvoices.sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate) || b.invoiceNumber.localeCompare(a.invoiceNumber));
    entry.readyRepairs.sort((a, b) => b.completedDate.localeCompare(a.completedDate));
    entry.latestInvoiceNumber =
      entry.dueInvoices[0]?.invoiceNumber || entry.allInvoices[0]?.invoiceNumber;
    entry.latestRepairTicketNumber = entry.readyRepairs[0]?.ticketNumber;
    return entry;
  });

  // Prioritize customers with outstanding due or ready repairs at top, then alphabetical
  customersList.sort((a, b) => {
    if (b.totalOutstandingDue !== a.totalOutstandingDue) {
      return b.totalOutstandingDue - a.totalOutstandingDue;
    }
    if (b.readyRepairs.length !== a.readyRepairs.length) {
      return b.readyRepairs.length - a.readyRepairs.length;
    }
    return a.customerName.localeCompare(b.customerName);
  });

  const tabCounts: Record<ReminderHubTab, number> = {
    all: customersList.length,
    due_partial: customersList.filter((c) => c.dueInvoices.length > 0).length,
    repairs: customersList.filter((c) => c.readyRepairs.length > 0).length,
    invoices: customersList.filter((c) => c.allInvoices.length > 0).length,
  };

  return {
    customers: customersList,
    tabCounts,
  };
}

export function filterCustomersForReminderTab(
  customers: ReminderCustomerEntry[],
  tab: ReminderHubTab,
  searchQuery: string
): ReminderCustomerEntry[] {
  const q = cleanText(searchQuery).toLowerCase();
  const qDigits = q.replace(/\D/g, '');

  return customers.filter((c) => {
    if (tab === 'due_partial' && c.dueInvoices.length === 0) return false;
    if (tab === 'repairs' && c.readyRepairs.length === 0) return false;
    if (tab === 'invoices' && c.allInvoices.length === 0) return false;

    if (!q) return true;
    const inName = c.customerName.toLowerCase().includes(q);
    const inPhone =
      c.customerPhone.toLowerCase().includes(q) ||
      (qDigits.length >= 3 && c.normalizedWhatsAppPhone.includes(qDigits));
    const inInvoices = c.allInvoices.some((inv) =>
      inv.invoiceNumber.toLowerCase().includes(q)
    );
    const inRepairs = c.readyRepairs.some(
      (rep) =>
        rep.ticketNumber.toLowerCase().includes(q) ||
        rep.deviceName.toLowerCase().includes(q)
    );
    return inName || inPhone || inInvoices || inRepairs;
  });
}

export interface ReminderTemplateVariableValues {
  customerName: string;
  customerPhone: string;
  invoiceNumber: string;
  invoiceDate: string;
  invoiceAmount: string;
  paidAmount: string;
  dueAmount: string;
  repairTicketNumber: string;
  deviceName: string;
  shopName: string;
  shopPhone: string;
  warrantyPeriod: string;
}

export function buildReminderVariableValues(params: {
  customer: ReminderCustomerEntry | null;
  invoice: ReminderInvoiceOption | null;
  repair: ReminderRepairOption | null;
  shopSettings?: Partial<StoreSettings> | null;
}): ReminderTemplateVariableValues {
  const { customer, invoice, repair, shopSettings } = params;

  const shopName =
    cleanText(shopSettings?.shopName) ||
    cleanText(shopSettings?.storeName) ||
    'QUICK BILL Shop';
  const shopPhone =
    cleanText(shopSettings?.whatsappConnectedPhone) ||
    cleanText(shopSettings?.whatsappBusinessPhone) ||
    cleanText(shopSettings?.phone) ||
    'N/A';

  const customerName = cleanText(customer?.customerName) || 'Valued Customer';
  const customerPhone =
    cleanText(customer?.displayWhatsAppPhone) !== 'No Phone'
      ? cleanText(customer?.displayWhatsAppPhone) || cleanText(customer?.customerPhone) || 'N/A'
      : 'N/A';

  const invoiceNumber = cleanText(invoice?.invoiceNumber) || 'N/A';
  const invoiceDate = cleanText(invoice?.invoiceDate) || 'N/A';
  const invoiceAmount = invoice
    ? formatReminderBHD(invoice.grandTotal)
    : repair
    ? formatReminderBHD(repair.finalCost)
    : '0.000';
  const paidAmount = invoice
    ? formatReminderBHD(invoice.paidAmount)
    : repair
    ? formatReminderBHD(repair.paidAmount)
    : '0.000';
  const dueAmount = invoice
    ? formatReminderBHD(invoice.dueAmount)
    : repair
    ? formatReminderBHD(repair.balanceDue)
    : '0.000';

  const repairTicketNumber = cleanText(repair?.ticketNumber) || 'N/A';
  const deviceName = cleanText(repair?.deviceName) || 'Device';
  const warrantyPeriod =
    cleanText(invoice?.warrantyPeriod) ||
    cleanText(repair?.warrantyPeriod) ||
    'Standard Store Warranty';

  return {
    customerName,
    customerPhone,
    invoiceNumber,
    invoiceDate,
    invoiceAmount,
    paidAmount,
    dueAmount,
    repairTicketNumber,
    deviceName,
    shopName,
    shopPhone,
    warrantyPeriod,
  };
}

/**
 * Safely substitutes all 12 supported dynamic reminder placeholders.
 * Never renders "undefined" or "null".
 */
export function resolveReminderVariables(
  templateBody: string,
  values: ReminderTemplateVariableValues
): string {
  const source = typeof templateBody === 'string' ? templateBody : '';
  const map: Record<string, string> = {
    '[Customer Name]': cleanText(values.customerName) || 'Valued Customer',
    '[Customer Phone]': cleanText(values.customerPhone) || 'N/A',
    '[Invoice Number]': cleanText(values.invoiceNumber) || 'N/A',
    '[Invoice Date]': cleanText(values.invoiceDate) || 'N/A',
    '[Invoice Amount]': cleanText(values.invoiceAmount) || '0.000',
    '[Paid Amount]': cleanText(values.paidAmount) || '0.000',
    '[Due Amount]': cleanText(values.dueAmount) || '0.000',
    '[Repair Ticket Number]': cleanText(values.repairTicketNumber) || 'N/A',
    '[Device Name]': cleanText(values.deviceName) || 'Device',
    '[Shop Name]': cleanText(values.shopName) || 'QUICK BILL Shop',
    '[Shop Phone]': cleanText(values.shopPhone) || 'N/A',
    '[Warranty Period]': cleanText(values.warrantyPeriod) || 'Standard Store Warranty',
  };

  let output = source;
  for (const [token, replacement] of Object.entries(map)) {
    output = output.split(token).join(replacement);
  }
  return output;
}

export function buildPcWhatsAppUrl(normalizedDigits: string, message: string): string {
  const digits = (normalizedDigits || '').replace(/\D/g, '');
  if (!digits) return '';
  const trimmed = (message || '').trim();
  return trimmed
    ? `whatsapp://send?phone=${digits}&text=${encodeURIComponent(trimmed)}`
    : `whatsapp://send?phone=${digits}`;
}

export function buildWebWhatsAppUrl(normalizedDigits: string, message: string): string {
  const digits = (normalizedDigits || '').replace(/\D/g, '');
  if (!digits) return '';
  const trimmed = (message || '').trim();
  return trimmed
    ? `https://wa.me/${digits}?text=${encodeURIComponent(trimmed)}`
    : `https://wa.me/${digits}`;
}

export interface ReminderDispatchResult {
  ok: boolean;
  channel: 'pc_whatsapp' | 'whatsapp_web' | 'clipboard' | 'cloud_api';
  url?: string;
  cloudMessageId?: string;
  notice: string;
}

export function dispatchReminderViaPcWhatsApp(
  rawPhone: string,
  message: string
): ReminderDispatchResult {
  const norm = normalizeWhatsAppNumber(rawPhone);
  if (!norm.isValid) {
    return {
      ok: false,
      channel: 'pc_whatsapp',
      notice:
        norm.errorMessage ||
        'Customer does not have a valid phone/WhatsApp number saved.',
    };
  }
  const cleanMsg = (message || '').trim();
  if (!cleanMsg) {
    return {
      ok: false,
      channel: 'pc_whatsapp',
      notice: 'Message text cannot be empty before opening WhatsApp.',
    };
  }
  const url = buildPcWhatsAppUrl(norm.normalizedPhone, cleanMsg);
  openExternalUrlSafely(url);
  return {
    ok: true,
    channel: 'pc_whatsapp',
    url,
    notice: `PC WhatsApp opened for ${norm.displayPhone}. Please press Send inside WhatsApp Desktop to finish sending.`,
  };
}

export function dispatchReminderViaWhatsAppWeb(
  rawPhone: string,
  message: string
): ReminderDispatchResult {
  const norm = normalizeWhatsAppNumber(rawPhone);
  if (!norm.isValid) {
    return {
      ok: false,
      channel: 'whatsapp_web',
      notice:
        norm.errorMessage ||
        'Customer does not have a valid phone/WhatsApp number saved.',
    };
  }
  const cleanMsg = (message || '').trim();
  if (!cleanMsg) {
    return {
      ok: false,
      channel: 'whatsapp_web',
      notice: 'Message text cannot be empty before opening WhatsApp Web.',
    };
  }
  const url = buildWebWhatsAppUrl(norm.normalizedPhone, cleanMsg);
  openExternalUrlSafely(url);
  return {
    ok: true,
    channel: 'whatsapp_web',
    url,
    notice: `WhatsApp Web opened for ${norm.displayPhone}. Please press Send inside the browser tab to complete delivery.`,
  };
}

export async function dispatchReminderViaCloudApiText(params: {
  rawPhone: string;
  message: string;
  settings?: Partial<StoreSettings> | null;
}): Promise<ReminderDispatchResult> {
  const norm = normalizeWhatsAppNumber(params.rawPhone);
  if (!norm.isValid) {
    return {
      ok: false,
      channel: 'cloud_api',
      notice:
        norm.errorMessage ||
        'Customer does not have a valid WhatsApp number saved.',
    };
  }
  const cleanMsg = (params.message || '').trim();
  if (!cleanMsg) {
    return {
      ok: false,
      channel: 'cloud_api',
      notice: 'Message text cannot be empty.',
    };
  }

  const phoneNumberId = cleanText(params.settings?.whatsappPhoneNumberId);
  const accessToken = cleanText(params.settings?.whatsappAccessToken);
  if (!params.settings?.whatsappApiEnabled || !phoneNumberId || !accessToken) {
    return {
      ok: false,
      channel: 'cloud_api',
      notice: 'Official Meta WhatsApp Cloud API credentials are not enabled in Shop Settings.',
    };
  }

  try {
    const res = await fetch(`https://graph.facebook.com/v20.0/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: norm.normalizedPhone,
        type: 'text',
        text: {
          preview_url: false,
          body: cleanMsg,
        },
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const apiMsg =
        data?.error?.message || `Meta Cloud API rejected the request (HTTP ${res.status}).`;
      return {
        ok: false,
        channel: 'cloud_api',
        notice: apiMsg,
      };
    }
    const msgId = data?.messages?.[0]?.id;
    return {
      ok: true,
      channel: 'cloud_api',
      cloudMessageId: msgId,
      notice: msgId
        ? `Sent via Official Meta Cloud API to ${norm.displayPhone} (Message ID: ${msgId}).`
        : `Dispatched via Official Meta Cloud API to ${norm.displayPhone}.`,
    };
  } catch (err: any) {
    return {
      ok: false,
      channel: 'cloud_api',
      notice: err?.message || 'Network error while contacting Meta Cloud API.',
    };
  }
}
