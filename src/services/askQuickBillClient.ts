import type {
  AskQuickBillAction,
  AskQuickBillBankAccountRecord,
  AskQuickBillBusinessOrderRecord,
  AskQuickBillChequeRecord,
  AskQuickBillConsignmentItemRecord,
  AskQuickBillConsignmentSettlementRecord,
  AskQuickBillCreditNoteRecord,
  AskQuickBillCustomerRecord,
  AskQuickBillExpenseRecord,
  AskQuickBillGodownRecord,
  AskQuickBillHistoryMessage,
  AskQuickBillImeiRecord,
  AskQuickBillPaymentRecord,
  AskQuickBillProductRecord,
  AskQuickBillPurchaseRecord,
  AskQuickBillRepairRecord,
  AskQuickBillSaleRecord,
  AskQuickBillSalesmanRecord,
  AskQuickBillServiceResponse,
  AskQuickBillSettingsSummary,
  AskQuickBillShopSnapshot,
  AskQuickBillSupplierRecord,
  AskQuickBillWarrantyRecord,
} from '../utils/askQuickBillCore';
import { DEFAULT_LIVE_WEB_URL } from '../config/desktopRelease';
import type { Sale, UserStaff } from '../types';
import type { DatabaseState, StorageRepository } from './storage';
import { getBahrainNowDate, getCurrentTime12h, formatDateTime12h } from '../utils/dateUtils';
import {
  calculateOriginalWarrantySchedule,
  parseCanonicalIsoDate,
} from '../utils/warrantyReplacementService';
import {
  generateDetailedReportPdfBlob,
  generateInvoicePdfBlob,
  loadSavedDetailedPdfFields,
  triggerBlobDownload,
} from '../utils/invoicePdfGenerator';
import { generateSalesVatInvoicesPdfBlob } from '../utils/vatInvoicePdfGenerator';

export type { AskQuickBillAction, AskQuickBillHistoryMessage, AskQuickBillServiceResponse };

export interface ReadyPdfAttachment {
  id: string;
  fileName: string;
  reportType: 'detailed' | 'vat' | 'single_invoice';
  periodLabel: string;
  invoiceCount: number;
  creditNotesCount: number;
  creditNotesAmount: number;
  netTotal: number;
  currency: string;
  blob: Blob;
  sale?: Sale;
}

export interface AskQuickBillClientResult {
  response: AskQuickBillServiceResponse;
  readyPdfs: ReadyPdfAttachment[];
  navigations: Array<Extract<AskQuickBillAction, { type: 'navigate' }>>;
}

const SUPER_ADMIN_EMAIL = 'gdrasel04@gmail.com';

function isSuperAdminUserLike(user?: Partial<UserStaff> | null): boolean {
  if (!user) return false;
  const email = String(user.email || '').trim().toLowerCase();
  return user.role === 'super_admin' || user.shopId === 'all' || email === SUPER_ADMIN_EMAIL;
}

export function resolveAskQuickBillShopContext(
  state: DatabaseState,
  storage: StorageRepository,
  activeUser: UserStaff | null | undefined
): {
  shopId: string;
  shopName: string;
  primaryShopId: string;
  shopAdminName?: string;
} {
  const shops = storage.getAllShopsRaw();
  const primaryShop = shops.find((s) => s.isMain) || shops[0];
  const primaryShopId = primaryShop?.id || 'branch_1';
  const isSuper = storage.isSuperAdmin(activeUser) || isSuperAdminUserLike(activeUser);

  let resolvedShopId = primaryShopId;
  if (!isSuper) {
    if (activeUser?.shopId && activeUser.shopId !== 'all') {
      resolvedShopId = activeUser.shopId;
    } else if (state.activeShopId && state.activeShopId !== 'all') {
      resolvedShopId = state.activeShopId;
    }
  } else {
    resolvedShopId =
      state.activeShopId && state.activeShopId !== 'all' ? state.activeShopId : primaryShopId;
  }

  const matchedShop = shops.find((s) => s.id === resolvedShopId);
  const shopSettings = storage.getShopSettings(resolvedShopId);
  const shopName =
    matchedShop?.name ||
    shopSettings?.shopName ||
    shopSettings?.storeName ||
    'QUICK BILL';

  const matchedAdminEmail = String(matchedShop?.adminEmail || '').trim().toLowerCase();
  const matchedAdminRawName = String(matchedShop?.adminName || '').trim();
  const validMatchedAdminName =
    matchedAdminRawName &&
    matchedAdminRawName.toLowerCase() !== 'super admin' &&
    matchedAdminEmail !== SUPER_ADMIN_EMAIL
      ? matchedAdminRawName
      : undefined;

  const assignedNonSuperAdmin = (state.users || []).find((u) => {
    if (!u || u.active === false) return false;
    if (isSuperAdminUserLike(u)) return false;
    const uShopId = u.shopId || 'branch_1';
    if (uShopId !== resolvedShopId) return false;
    return u.role === 'admin' || u.role === 'manager';
  });

  const shopAdminName =
    validMatchedAdminName ||
    (assignedNonSuperAdmin?.name ? assignedNonSuperAdmin.name.trim() : undefined) ||
    (!isSuper && activeUser?.role === 'admin' && activeUser?.name
      ? activeUser.name.trim()
      : undefined);

  return {
    shopId: resolvedShopId,
    shopName,
    primaryShopId,
    shopAdminName,
  };
}

function recordMatchesShop(
  recordShopId: string | undefined,
  targetShopId: string,
  primaryShopId: string
): boolean {
  if (!recordShopId) return targetShopId === primaryShopId;
  return recordShopId === targetShopId;
}

function normalizePhoneDigitsForMatch(raw?: string | null): string {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  const digits = clean.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00973') && digits.length > 5) return digits.slice(5);
  if (digits.startsWith('973') && (digits.length > 8 || clean.startsWith('+973'))) {
    return digits.slice(3);
  }
  return digits;
}

function isGenericWalkInCustomerName(raw?: string | null): boolean {
  const clean = String(raw || '').trim().toLowerCase();
  return (
    !clean ||
    clean === 'walk-in' ||
    clean === 'walkin' ||
    clean === 'walk-in customer' ||
    clean === 'walk in customer' ||
    clean === 'walk-in customer (general)' ||
    clean === 'general customer'
  );
}

function getSaleSortTimestampMs(
  sale: Pick<Sale, 'date' | 'createdAt' | 'updatedAt'>,
  fallbackToday: string
): number {
  const isoDate = parseCanonicalIsoDate(sale.date, '');
  const rawDate = String(sale.date || '').trim();
  let dateTimeMs = 0;
  if (isoDate) {
    const timeMatch = rawDate.match(/(\d{1,2}):(\d{2})(?:\s*(AM|PM))?/i);
    if (timeMatch) {
      let hh = parseInt(timeMatch[1], 10);
      const mm = parseInt(timeMatch[2], 10);
      const meridiem = (timeMatch[3] || '').toUpperCase();
      if (meridiem === 'PM' && hh < 12) hh += 12;
      if (meridiem === 'AM' && hh === 12) hh = 0;
      const ts = Date.parse(
        `${isoDate}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00`
      );
      if (!Number.isNaN(ts)) dateTimeMs = ts;
    }
    if (!dateTimeMs) {
      const ts = Date.parse(`${isoDate}T00:00:00`);
      if (!Number.isNaN(ts)) dateTimeMs = ts;
    }
  }
  const createdMs = Date.parse(String(sale.createdAt || sale.updatedAt || ''));
  if (!Number.isNaN(createdMs) && createdMs > 0) {
    if (!dateTimeMs || parseCanonicalIsoDate(sale.createdAt, fallbackToday) === isoDate) {
      return createdMs;
    }
    return dateTimeMs;
  }
  return dateTimeMs || 0;
}

export function buildAskQuickBillShopSnapshot(
  state: DatabaseState,
  storage: StorageRepository,
  activeUser: UserStaff | null | undefined
): AskQuickBillShopSnapshot {
  const { shopId, shopName, primaryShopId, shopAdminName } = resolveAskQuickBillShopContext(
    state,
    storage,
    activeUser
  );
  const isSuper = storage.isSuperAdmin(activeUser) || isSuperAdminUserLike(activeUser);
  const perms = storage.getUserPermissions(activeUser);
  const settings = storage.getShopSettings(shopId);
  const today = getBahrainNowDate();
  const currency = settings?.currency || 'BHD';
  const canViewProfitAndCost = Boolean(perms.canViewProfitAndCost);

  const canAccessConsignment = storage.isModuleAllowed('consignment', activeUser);
  const canAccessSuppliers = storage.isModuleAllowed('suppliers', activeUser);
  const canAccessPurchases =
    Boolean(perms.canManageStockAndPurchases) && storage.isModuleAllowed('purchases', activeUser);
  const canAccessExpenses = storage.isModuleAllowed('expenses', activeUser);
  const canAccessPayments = storage.isModuleAllowed('payments', activeUser);
  const canAccessCashBank = storage.isModuleAllowed('cash_bank', activeUser);
  const canAccessSettings =
    Boolean(perms.canManageSettings) || storage.isModuleAllowed('settings', activeUser);
  const canAccessReports = storage.isModuleAllowed('reports', activeUser);
  const canAccessVatReport = storage.isModuleAllowed('vat_report', activeUser);
  const canAccessSalesmen = storage.isModuleAllowed('salesmen', activeUser);

  const belongs = (recShopId?: string) => recordMatchesShop(recShopId, shopId, primaryShopId);

  const cleanSettingsEmail =
    settings.email && String(settings.email).trim().toLowerCase() !== SUPER_ADMIN_EMAIL
      ? settings.email
      : undefined;

  const shopSettings: AskQuickBillSettingsSummary | null = canAccessSettings
    ? {
        shopName,
        tagline: settings.tagline || undefined,
        address: settings.address || settings.location || undefined,
        phone: settings.phone || undefined,
        email: cleanSettingsEmail,
        crNumber: settings.crNumber || undefined,
        vatNumber: settings.vatNumber || undefined,
        vatEnabled: settings.vatEnabled !== false && settings.enableVat !== false,
        vatRate: Number(settings.vatRate ?? settings.taxRate ?? 10),
        pricesIncludeTax: Boolean(settings.pricesIncludeTax),
        invoicePrefix: settings.invoicePrefix || undefined,
        thermalWidth: settings.thermalWidth || '80mm',
        invoiceTheme: settings.invoiceTheme || undefined,
        autoPrintReceipt: Boolean(settings.autoPrintReceipt),
        lowStockAlertThreshold: Number(settings.lowStockAlertThreshold ?? 3),
        benefitPayIban: settings.benefitPayIban || undefined,
        whatsappBusinessPhone: settings.whatsappBusinessPhone || undefined,
        whatsappConnected: Boolean(settings.whatsappConnected),
        cardFeeEnabled: Boolean(settings.cardFeeEnabled),
        cardFeePercentage:
          typeof settings.cardFeePercentage === 'number' ? settings.cardFeePercentage : undefined,
        receiptFooterText: settings.receiptFooterText || settings.invoiceFooter || undefined,
        invoiceTermsAndConditions: settings.invoiceTermsAndConditions || undefined,
      }
    : null;

  const shopCustomersRaw = (state.customers || []).filter(
    (c) => belongs(c.shopId) && c.status !== 'archived'
  );
  const customerById = new Map<string, (typeof shopCustomersRaw)[number]>();
  const customerByPhone = new Map<string, (typeof shopCustomersRaw)[number]>();
  for (const c of shopCustomersRaw) {
    customerById.set(c.id, c);
    const normDigits = normalizePhoneDigitsForMatch(c.phone);
    if (normDigits) {
      if (!customerByPhone.has(normDigits)) customerByPhone.set(normDigits, c);
      if (normDigits.length >= 8) {
        const last8 = normDigits.slice(-8);
        if (!customerByPhone.has(last8)) customerByPhone.set(last8, c);
      }
    }
  }

  const shopInvoicesRaw = (state.invoices || []).filter((inv) => belongs(inv.shopId));
  const invoiceBySaleId = new Map<string, (typeof shopInvoicesRaw)[number]>();
  const invoiceByNumber = new Map<string, (typeof shopInvoicesRaw)[number]>();
  for (const inv of shopInvoicesRaw) {
    if (inv.referenceId) invoiceBySaleId.set(inv.referenceId, inv);
    if (inv.invoiceNumber) invoiceByNumber.set(inv.invoiceNumber.trim().toLowerCase(), inv);
  }

  const imeiCustomerByInv = new Map<string, string>();
  for (const im of state.imeiPhones || []) {
    if (!belongs(im.shopId) || !im.soldInvoiceNo) continue;
    if (!isGenericWalkInCustomerName(im.soldCustomerName)) {
      imeiCustomerByInv.set(im.soldInvoiceNo.trim().toLowerCase(), im.soldCustomerName!.trim());
    }
  }

  const paymentCustomerByInv = new Map<string, string>();
  for (const p of state.payments || []) {
    if (!belongs(p.shopId) || p.type !== 'customer_receipt' || !p.referenceInvoice) continue;
    if (!isGenericWalkInCustomerName(p.partyName)) {
      paymentCustomerByInv.set(p.referenceInvoice.trim().toLowerCase(), p.partyName.trim());
    }
  }

  const resolveSaleCustomer = (s: Sale) => {
    const invKey = String(s.invoiceNumber || '').trim().toLowerCase();
    const matchedInv = invoiceBySaleId.get(s.id) || (invKey ? invoiceByNumber.get(invKey) : undefined);
    const phoneDigits = normalizePhoneDigitsForMatch(s.customerPhone || matchedInv?.customerPhone);
    const matchedCust =
      (s.customerId && s.customerId !== 'cust_walkin' ? customerById.get(s.customerId) : undefined) ||
      (matchedInv?.customerId && matchedInv.customerId !== 'cust_walkin'
        ? customerById.get(matchedInv.customerId)
        : undefined) ||
      (phoneDigits
        ? customerByPhone.get(phoneDigits) ||
          (phoneDigits.length >= 8 ? customerByPhone.get(phoneDigits.slice(-8)) : undefined)
        : undefined);

    let resolvedName = '';
    if (!isGenericWalkInCustomerName(s.customerName)) {
      resolvedName = s.customerName.trim();
    } else if (matchedCust && !isGenericWalkInCustomerName(matchedCust.name)) {
      resolvedName = matchedCust.name.trim();
    } else if (matchedInv && !isGenericWalkInCustomerName(matchedInv.customerName)) {
      resolvedName = matchedInv.customerName.trim();
    } else if (invKey && imeiCustomerByInv.get(invKey)) {
      resolvedName = imeiCustomerByInv.get(invKey)!;
    } else if (invKey && paymentCustomerByInv.get(invKey)) {
      resolvedName = paymentCustomerByInv.get(invKey)!;
    } else {
      resolvedName = String(s.customerName || '').trim() || 'Walk-in Customer';
    }

    const resolvedPhone =
      String(s.customerPhone || matchedCust?.phone || matchedInv?.customerPhone || '').trim() ||
      undefined;
    const resolvedCustomerId =
      (s.customerId && s.customerId !== 'cust_walkin' ? s.customerId : undefined) ||
      matchedCust?.id ||
      (matchedInv?.customerId && matchedInv.customerId !== 'cust_walkin'
        ? matchedInv.customerId
        : undefined);

    return {
      customerId: resolvedCustomerId,
      customerName: resolvedName,
      customerPhone: resolvedPhone,
    };
  };

  const shopSalesSorted = (state.sales || [])
    .filter((s) => belongs(s.shopId))
    .sort((a, b) => getSaleSortTimestampMs(b, today) - getSaleSortTimestampMs(a, today));

  const recentSaleCustomerIds = new Set<string>();
  const recentSaleInvoices = shopSalesSorted.slice(0, 400);
  const resolvedSaleCustomers = new Map<string, ReturnType<typeof resolveSaleCustomer>>();
  for (const s of recentSaleInvoices) {
    const resolved = resolveSaleCustomer(s);
    resolvedSaleCustomers.set(s.id, resolved);
    if (resolved.customerId) recentSaleCustomerIds.add(resolved.customerId);
  }

  const customers: AskQuickBillCustomerRecord[] = [...shopCustomersRaw]
    .sort((a, b) => {
      const aRecent = recentSaleCustomerIds.has(a.id) ? 1 : 0;
      const bRecent = recentSaleCustomerIds.has(b.id) ? 1 : 0;
      if (aRecent !== bRecent) return bRecent - aRecent;
      const bTs = Math.max(
        Date.parse(b.lastVisit || '') || 0,
        Date.parse(b.createdAt || '') || 0
      );
      const aTs = Math.max(
        Date.parse(a.lastVisit || '') || 0,
        Date.parse(a.createdAt || '') || 0
      );
      return bTs - aTs;
    })
    .slice(0, 600)
    .map((c) => ({
      id: c.id,
      name: c.name,
      phone: c.phone || '',
      address: c.address || undefined,
      totalPurchases: Number(c.totalPurchases || 0),
      totalPaid: Number(c.totalPaid || 0),
      dueBalance: Number(c.dueBalance ?? c.balanceDue ?? 0),
      advanceBalance: Number(c.advanceBalance || 0),
      lastVisit: c.lastVisit || undefined,
    }));

  const shopProductsRaw = (state.products || []).filter((p) => belongs(p.shopId));
  const productWarrantyById = new Map<string, string>();
  const products: AskQuickBillProductRecord[] = shopProductsRaw.slice(0, 700).map((p) => {
    if (p.warranty) productWarrantyById.set(p.id, p.warranty);
    const rec: AskQuickBillProductRecord = {
      id: p.id,
      name: p.name,
      brand: p.brand || '',
      model: p.model || undefined,
      category: String(p.categoryName || p.category || ''),
      sku: p.sku || undefined,
      barcode: p.barcode || undefined,
      stock: Number(p.stock ?? p.quantity ?? 0),
      reorderLevel: Number(p.reorderLevel ?? p.minimumStock ?? 0),
      sellingPrice: Number(p.sellingPrice || 0),
      warranty: p.warranty || undefined,
      location: p.location || undefined,
    };
    if (canViewProfitAndCost) {
      rec.costPrice = Number(p.costPrice ?? p.purchasePrice ?? 0);
    }
    return rec;
  });

  const imeis: AskQuickBillImeiRecord[] = (state.imeiPhones || [])
    .filter((im) => belongs(im.shopId))
    .slice(0, 500)
    .map((im) => {
      const rec: AskQuickBillImeiRecord = {
        id: im.id,
        brand: im.brand || '',
        model: im.model || '',
        imei1: im.imei1 || '',
        imei2: im.imei2 || undefined,
        serialNumber: im.serialNumber || undefined,
        color: im.color || '',
        storage: im.storage || '',
        condition: im.condition || 'new',
        status: im.status || 'in_stock',
        sellingPrice: Number(im.sellingPrice || 0),
        warranty: im.warranty || im.warrantyPeriod || undefined,
        soldInvoiceNo: im.soldInvoiceNo || undefined,
        soldCustomerName: im.soldCustomerName || undefined,
        soldDate: im.soldDate || undefined,
      };
      if (canViewProfitAndCost) {
        rec.costPrice = Number(im.purchasePrice ?? im.purchaseCost ?? im.costPrice ?? 0);
      }
      return rec;
    });

  const sales: AskQuickBillSaleRecord[] = recentSaleInvoices.map((s) => {
    const canonicalDate = parseCanonicalIsoDate(s.date, today);
    const custInfo = resolvedSaleCustomers.get(s.id) || resolveSaleCustomer(s);
    const rec: AskQuickBillSaleRecord = {
      id: s.id,
      invoiceNumber: s.invoiceNumber,
      date: canonicalDate,
      dateTimeDisplay: formatDateTime12h(s.date),
      customerId: custInfo.customerId,
      customerName: custInfo.customerName,
      customerPhone: custInfo.customerPhone,
      grandTotal: Number(s.grandTotal || 0),
      paidAmount: Number(s.paidAmount || 0),
      dueAmount: Number(s.dueAmount || 0),
      taxAmount: Number(s.taxAmount || 0),
      discount: Number(s.discount || 0),
      paymentMethod: String(s.paymentMethod || 'cash'),
      status: String(s.status || 'completed'),
      salesmanName: s.salesmanName || s.assignedStaffName || undefined,
      itemsCount: Array.isArray(s.items) ? s.items.reduce((sum, it) => sum + (it.quantity || 1), 0) : 0,
      itemsSummary: (s.items || []).slice(0, 12).map((it) => ({
        productName: it.productName,
        quantity: Number(it.quantity || 1),
        unitPrice: Number(it.unitPrice ?? it.sellingPrice ?? 0),
        total: Number(it.total || 0),
        warranty: it.warranty || undefined,
        imeiSummary:
          Array.isArray(it.imeiNumbers) && it.imeiNumbers.length > 0
            ? it.imeiNumbers.join(', ')
            : it.imei || undefined,
      })),
    };
    if (canViewProfitAndCost) {
      rec.totalCost = Number(s.totalCost || 0);
      rec.grossProfit = Number(s.grossProfit || 0);
    }
    return rec;
  });

  const creditNotes: AskQuickBillCreditNoteRecord[] = (state.credit_notes || [])
    .filter((cn) => belongs(cn.shopId))
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .slice(0, 250)
    .map((cn) => ({
      id: cn.id,
      creditNoteNumber: cn.creditNoteNumber,
      date: parseCanonicalIsoDate(cn.date, today),
      customerName: cn.customerName || undefined,
      invoiceNumber: cn.invoiceNumber || undefined,
      amount: Number(cn.amount || 0),
      reason: cn.reason || 'Credit Note',
    }));

  const warranties: AskQuickBillWarrantyRecord[] = [];
  for (const s of shopSalesSorted) {
    if (s.status === 'refunded') continue;
    const custInfo = resolvedSaleCustomers.get(s.id) || resolveSaleCustomer(s);
    const saleDateIso = parseCanonicalIsoDate(s.date, today);
    const items = Array.isArray(s.items) ? s.items : [];
    items.forEach((it, itemIdx) => {
      if (warranties.length >= 450) return;
      const rawWarranty =
        it.warranty || (it.productId ? productWarrantyById.get(it.productId) : '') || '';
      const hasImei =
        (Array.isArray(it.imeiNumbers) && it.imeiNumbers.length > 0) || Boolean(it.imei);
      if (!rawWarranty && !hasImei) return;

      const schedule = calculateOriginalWarrantySchedule(rawWarranty, saleDateIso, today);
      const replacements = storage.getWarrantyReplacementsForItem(s.id, itemIdx);
      const latestRep = replacements.length > 0 ? replacements[replacements.length - 1] : null;
      const imeiList =
        Array.isArray(it.imeiNumbers) && it.imeiNumbers.length > 0
          ? it.imeiNumbers.join(', ')
          : it.imei || undefined;

      warranties.push({
        saleId: s.id,
        invoiceNumber: s.invoiceNumber,
        saleDate: saleDateIso,
        customerName: custInfo.customerName,
        customerPhone: custInfo.customerPhone,
        productName: it.productName,
        imeiOrSerial: imeiList,
        warrantyTerm: schedule.durationLabel,
        startDate: schedule.startDateStr,
        expiryDate: schedule.expiryDateStr,
        remainingDays: schedule.remainingDays,
        remainingLabel: schedule.remainingLabel,
        status: schedule.status,
        replacementCount: replacements.length,
        latestReplacementImei: latestRep?.newSerialImei || undefined,
      });
    });
    if (warranties.length >= 450) break;
  }

  const repairs: AskQuickBillRepairRecord[] = perms.canManageRepairs
    ? (state.repairs || [])
        .filter((r) => belongs(r.shopId))
        .sort((a, b) => (b.receivedDate || '').localeCompare(a.receivedDate || ''))
        .slice(0, 200)
        .map((r) => ({
          id: r.id,
          ticketNumber: r.ticketNumber,
          customerName: r.customerName,
          customerPhone: r.customerPhone || '',
          device: `${r.deviceBrand || ''} ${r.deviceModel || ''}`.trim() || 'Device',
          imeiOrSerial: r.imeiOrSerial || r.deviceImei || undefined,
          issueDescription: r.issueDescription || '',
          status: r.status,
          receivedDate: parseCanonicalIsoDate(r.receivedDate, today),
          expectedDate: r.expectedDate ? parseCanonicalIsoDate(r.expectedDate, today) : undefined,
          finalCost: Number(r.finalCost || r.estimatedCost || 0),
          advancePaid: Number(r.advancePaid || 0),
          balanceDue: Number(r.balanceDue || 0),
          warrantyGranted: r.warrantyGranted || r.warrantyPeriod || undefined,
        }))
    : [];

  const expenses: AskQuickBillExpenseRecord[] = canAccessExpenses
    ? (state.expenses || [])
        .filter((e) => belongs(e.shopId))
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
        .slice(0, 200)
        .map((e) => ({
          id: e.id,
          title: e.title,
          category: String(e.category || 'other'),
          amount: Number(e.amount || 0),
          date: parseCanonicalIsoDate(e.date, today),
          paymentMethod: String(e.paymentMethod || 'cash'),
          paidTo: e.paidTo || undefined,
        }))
    : [];

  const consignmentItems: AskQuickBillConsignmentItemRecord[] = canAccessConsignment
    ? (state.consignment_stocks || [])
        .filter((ci) => belongs(ci.shopId))
        .slice(0, 300)
        .map((ci) => {
          const rec: AskQuickBillConsignmentItemRecord = {
            id: ci.id,
            supplierName: ci.supplierName,
            productName: ci.productName,
            sku: ci.sku || undefined,
            brand: ci.brand || undefined,
            model: ci.model || undefined,
            receivedQuantity: Number(ci.receivedQuantity || 0),
            soldQuantity: Number(ci.soldQuantity || 0),
            remainingQuantity: Number(ci.remainingQuantity || 0),
            settledQuantity: Number(ci.settledQuantity || 0),
            sellingPrice: Number(ci.sellingPrice || 0),
            salesTotal: Number(ci.salesTotal || 0),
            settledAmountTotal: Number(ci.settledAmountTotal || 0),
            supplierPayable: Number(ci.supplierPayable || 0),
            receivedDate: parseCanonicalIsoDate(ci.receivedDate, today),
            warranty: ci.warranty || undefined,
          };
          if (canViewProfitAndCost) {
            rec.supplierCost = Number(ci.supplierCost || 0);
            rec.consignmentProfit = Number(ci.consignmentProfit || 0);
          }
          return rec;
        })
    : [];

  const consignmentSettlements: AskQuickBillConsignmentSettlementRecord[] = canAccessConsignment
    ? (state.consignment_settlements || [])
        .filter((st) => belongs(st.shopId))
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
        .slice(0, 120)
        .map((st) => ({
          id: st.id,
          settlementNumber: st.settlementNumber,
          supplierName: st.supplierName,
          date: parseCanonicalIsoDate(st.date, today),
          totalSoldUnitsSettled: Number(st.totalSoldUnitsSettled || 0),
          totalPayableAmount: Number(st.totalPayableAmount || 0),
          paidAmount: Number(st.paidAmount || 0),
          paymentMethod: String(st.paymentMethod || 'cash'),
          status: String(st.status || 'paid'),
        }))
    : [];

  const suppliers: AskQuickBillSupplierRecord[] =
    canAccessSuppliers || canAccessPurchases
      ? (state.suppliers || [])
          .filter((sp) => belongs(sp.shopId) && sp.status !== 'archived')
          .slice(0, 250)
          .map((sp) => ({
            id: sp.id,
            companyName: sp.companyName || sp.name || 'Supplier',
            contactPerson: sp.contactPerson || '',
            phone: sp.phone || '',
            address: sp.address || undefined,
            totalPurchases: Number(sp.totalPurchases ?? sp.totalPurchased ?? 0),
            totalPaid: Number(sp.totalPaid || 0),
            dueBalance: Number(sp.dueBalance ?? sp.balanceDue ?? 0),
            advanceBalance: Number(sp.advanceBalance || 0),
            partyType: sp.partyType || undefined,
          }))
      : [];

  const purchases: AskQuickBillPurchaseRecord[] = canAccessPurchases
    ? (state.purchases || [])
        .filter((po) => belongs(po.shopId))
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
        .slice(0, 200)
        .map((po) => ({
          id: po.id,
          purchaseNumber: po.purchaseNumber,
          supplierInvoiceNo: po.supplierInvoiceNo || '',
          supplierName: po.supplierName || po.supplier || 'Supplier',
          date: parseCanonicalIsoDate(po.date, today),
          grandTotal: Number(po.grandTotal || 0),
          taxAmount: Number(po.taxAmount || 0),
          paidAmount: Number(po.paidAmount || 0),
          dueAmount: Number(po.dueAmount || 0),
          paymentStatus: String(po.paymentStatus || 'paid'),
          paymentMethod: String(po.paymentMethod || 'cash'),
          itemsCount: Array.isArray(po.items) ? po.items.length : 0,
        }))
    : [];

  const payments: AskQuickBillPaymentRecord[] = canAccessPayments
    ? (state.payments || [])
        .filter((p) => belongs(p.shopId))
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
        .slice(0, 200)
        .map((p) => ({
          id: p.id,
          voucherNo: p.voucherNo,
          type: String(p.type || 'customer_receipt'),
          partyName: p.partyName || '',
          amount: Number(p.amount || 0),
          paymentMethod: String(p.paymentMethod || 'cash'),
          referenceInvoice: p.referenceInvoice || undefined,
          date: parseCanonicalIsoDate(p.date, today),
          notes: p.notes || undefined,
        }))
    : [];

  const businessOrders: AskQuickBillBusinessOrderRecord[] = (state.business_orders || [])
    .filter((bo) => belongs(bo.shopId))
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .slice(0, 120)
    .map((bo) => ({
      id: bo.id,
      docNumber: bo.docNumber,
      docType: bo.docType,
      date: parseCanonicalIsoDate(bo.date, today),
      status: bo.status,
      customerName: bo.customerName,
      grandTotal: Number(bo.grandTotal || 0),
      validUntil: bo.validUntil || undefined,
    }));

  const bankAccounts: AskQuickBillBankAccountRecord[] = canAccessCashBank
    ? (state.bank_accounts || [])
        .filter((ba) => belongs(ba.shopId) && !ba.isDeleted && ba.active !== false)
        .map((ba) => ({
          id: ba.id,
          bankName: ba.bankName,
          accountName: ba.accountName,
          accountNumber: ba.accountNumber,
          openingBalance: Number(ba.openingBalance || 0),
          isDefault: Boolean(ba.isDefault),
        }))
    : [];

  const cheques: AskQuickBillChequeRecord[] = canAccessCashBank
    ? (state.cheques || [])
        .filter((ch) => belongs(ch.shopId) && !ch.isDeleted)
        .slice(0, 120)
        .map((ch) => ({
          id: ch.id,
          chequeNumber: ch.chequeNumber,
          direction: ch.direction,
          bankName: ch.bankName,
          partyName: ch.partyName,
          amount: Number(ch.amount || 0),
          dueDate: parseCanonicalIsoDate(ch.dueDate, today),
          status: ch.status,
        }))
    : [];

  const salesmen: AskQuickBillSalesmanRecord[] = canAccessSalesmen
    ? (state.salesmen || [])
        .filter((sm) => belongs(sm.shopId))
        .map((sm) => ({
          id: sm.id,
          name: sm.name,
          phone: sm.phone || undefined,
          active: sm.active !== false,
        }))
    : [];

  const godowns: AskQuickBillGodownRecord[] = (state.godowns || [])
    .filter((g) => belongs(g.shopId))
    .map((g) => ({
      id: g.id,
      name: g.name,
      address: g.address || undefined,
      status: g.status || 'active',
    }));

  return {
    shopMeta: {
      shopId,
      shopName,
      currency,
      currentDate: today,
      canViewProfitAndCost,
      canProcessPOS: Boolean(perms.canProcessPOS),
      canManageStockAndPurchases: Boolean(perms.canManageStockAndPurchases),
      canManageRepairs: Boolean(perms.canManageRepairs),
      canViewReports: canAccessReports,
      canAccessConsignment,
      canAccessSuppliers,
      canAccessExpenses,
      canAccessPayments,
      canAccessCashBank,
      canAccessSettings,
      canAccessVatReport,
      canAccessSalesmen,
      userRoleLabel: isSuper
        ? shopAdminName
          ? 'Shop Admin'
          : 'Shop Owner'
        : perms.roleLabel || 'Staff',
      userName: isSuper ? shopAdminName || undefined : activeUser?.name || undefined,
      shopAdminName: shopAdminName || undefined,
    },
    shopSettings,
    customers,
    products,
    imeis,
    sales,
    creditNotes,
    warranties,
    repairs,
    expenses,
    consignmentItems,
    consignmentSettlements,
    suppliers,
    purchases,
    payments,
    businessOrders,
    bankAccounts,
    cheques,
    salesmen,
    godowns,
    cashOpeningBalance: canAccessCashBank ? Number(state.cashOpeningBalance || 0) : 0,
    bankOpeningBalance: canAccessCashBank ? Number(state.bankOpeningBalance || 0) : 0,
  };
}

export async function generateScopedPdfForAction(params: {
  action:
    | Extract<AskQuickBillAction, { type: 'prepare_invoices_pdf' }>
    | Extract<AskQuickBillAction, { type: 'prepare_single_invoice_pdf' }>;
  state: DatabaseState;
  storage: StorageRepository;
  activeUser: UserStaff | null | undefined;
}): Promise<ReadyPdfAttachment | null> {
  const { action, state, storage, activeUser } = params;
  const { shopId, shopName, primaryShopId } = resolveAskQuickBillShopContext(
    state,
    storage,
    activeUser
  );
  const perms = storage.getUserPermissions(activeUser);
  const settings = storage.getShopSettings(shopId);
  const currency = settings?.currency || 'BHD';
  const today = getBahrainNowDate();
  const shops = storage.getAllShopsRaw();
  const activeShopObj = shops.find((sh) => sh.id === shopId);

  const belongs = (recShopId?: string) => recordMatchesShop(recShopId, shopId, primaryShopId);

  if (action.type === 'prepare_single_invoice_pdf') {
    const sale = (state.sales || []).find(
      (s) =>
        belongs(s.shopId) &&
        (s.id === action.saleId ||
          s.invoiceNumber.toLowerCase() === action.invoiceNumber.toLowerCase())
    );
    if (!sale) return null;

    const blob = await generateInvoicePdfBlob({
      sale,
      settings,
      customers: (state.customers || []).filter((c) => belongs(c.shopId)),
      sales: (state.sales || []).filter((s) => belongs(s.shopId)),
      salesmen: state.salesmen || [],
      format: 'a4',
    });

    const cleanInv = (sale.invoiceNumber || 'Invoice').replace(/[^a-zA-Z0-9_-]+/g, '_');
    const fileName = `${cleanInv}_A4.pdf`;
    triggerBlobDownload(blob, fileName);

    return {
      id: `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      fileName,
      reportType: 'single_invoice',
      periodLabel: `${sale.invoiceNumber} (${parseCanonicalIsoDate(sale.date, today)})`,
      invoiceCount: 1,
      creditNotesCount: 0,
      creditNotesAmount: 0,
      netTotal: Number(sale.grandTotal || 0),
      currency,
      blob,
      sale,
    };
  }

  const { startDate, endDate, reportType, searchQuery } = action;
  const q = (searchQuery || '').trim().toLowerCase();
  const periodLabel =
    startDate === endDate ? `${startDate}` : `${startDate} to ${endDate}`;

  const shopCustomers = (state.customers || []).filter((c) => belongs(c.shopId));
  const shopProducts = (state.products || []).filter((p) => belongs(p.shopId));
  const shopImeis = (state.imeiPhones || []).filter((im) => belongs(im.shopId));
  const shopPayments = (state.payments || []).filter((pay) => belongs(pay.shopId));

  const filteredSales = (state.sales || [])
    .filter((s) => {
      if (!belongs(s.shopId)) return false;
      if (s.status === 'refunded') return false;
      const d = parseCanonicalIsoDate(s.date, today);
      if (d < startDate || d > endDate) return false;
      if (!q) return true;
      return (
        s.invoiceNumber.toLowerCase().includes(q) ||
        (s.customerName || '').toLowerCase().includes(q) ||
        (s.customerPhone || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

  const filteredCreditNotes = (state.credit_notes || [])
    .filter((cn) => {
      if (!belongs(cn.shopId)) return false;
      const d = parseCanonicalIsoDate(cn.date, today);
      if (d < startDate || d > endDate) return false;
      if (!q) return true;
      return (
        cn.creditNoteNumber.toLowerCase().includes(q) ||
        (cn.customerName || '').toLowerCase().includes(q) ||
        (cn.invoiceNumber || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

  const grossSalesBeforeCredits = filteredSales.reduce(
    (sum, s) => sum + Number(s.grandTotal || 0),
    0
  );
  const creditNotesAmount = filteredCreditNotes.reduce(
    (sum, cn) => sum + Number(cn.amount || 0),
    0
  );
  const totalSales = Math.max(0, grossSalesBeforeCredits - creditNotesAmount);

  if (reportType === 'vat') {
    const blob = await generateSalesVatInvoicesPdfBlob({
      sales: filteredSales,
      settings,
      periodLabel,
      shopName,
      shopCr: activeShopObj?.crNumber || settings.crNumber,
      shopVatNumber:
        settings.vatNumber ||
        activeShopObj?.vatNumber ||
        (settings as { trnNumber?: string }).trnNumber,
      customers: shopCustomers,
      products: shopProducts,
      salesmen: state.salesmen || [],
      imeiPhones: shopImeis,
      searchQuery: searchQuery || '',
      creditNotes: filteredCreditNotes,
    });

    const slug = periodLabel.replace(/[^a-zA-Z0-9]+/g, '_').toLowerCase();
    const fileName = `sales_vat_invoices_${slug}.pdf`;
    triggerBlobDownload(blob, fileName);

    return {
      id: `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      fileName,
      reportType: 'vat',
      periodLabel,
      invoiceCount: filteredSales.length,
      creditNotesCount: filteredCreditNotes.length,
      creditNotesAmount,
      netTotal: totalSales,
      currency,
      blob,
    };
  }

  const rawFields = loadSavedDetailedPdfFields();
  const safeFields = perms.canViewProfitAndCost
    ? rawFields
    : {
        ...rawFields,
        purchaseCostPrice: false,
        cogs: false,
        profit: false,
      };

  const totalCOGS = perms.canViewProfitAndCost
    ? filteredSales.reduce((sum, s) => sum + Number(s.totalCost || 0), 0)
    : 0;
  const grossProfit = perms.canViewProfitAndCost
    ? Math.max(
        0,
        filteredSales.reduce((sum, s) => sum + Number(s.grossProfit || 0), 0) - creditNotesAmount
      )
    : 0;
  const grossMargin = totalSales > 0 ? (grossProfit / totalSales) * 100 : 0;

  const summary = {
    totalInvoices: filteredSales.length,
    grossSalesBeforeCredits,
    creditNotesAmount,
    creditNotesCount: filteredCreditNotes.length,
    totalSales,
    totalCOGS,
    grossProfit,
    grossMargin,
    totalPaid: filteredSales.reduce((sum, s) => sum + Number(s.paidAmount || 0), 0),
    totalDue: filteredSales.reduce((sum, s) => sum + Number(s.dueAmount || 0), 0),
    totalDiscount: filteredSales.reduce((sum, s) => sum + Number(s.discount || 0), 0),
    totalVAT: filteredSales.reduce((sum, s) => sum + Number(s.taxAmount || 0), 0),
    totalItemsCount: filteredSales.reduce(
      (sum, s) => sum + (s.items || []).reduce((iSum, it) => iSum + (it.quantity || 1), 0),
      0
    ),
  };

  const now = new Date();
  const printTimestamp =
    now.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }) +
    ' ' +
    getCurrentTime12h();
  const reportDocNumber = `AQB-INV-${startDate.replace(/-/g, '')}`;

  const blob = await generateDetailedReportPdfBlob({
    sales: filteredSales,
    creditNotes: filteredCreditNotes,
    periodLabel,
    settings,
    reportDocNumber,
    printTimestamp,
    summary,
    selectedFields: safeFields,
    customers: shopCustomers,
    products: shopProducts,
    salesmen: state.salesmen || [],
    imeiPhones: shopImeis,
    payments: shopPayments,
  });

  const slug = periodLabel.replace(/[^a-zA-Z0-9]+/g, '_').toLowerCase();
  const fileName = `invoices_report_${slug}.pdf`;
  triggerBlobDownload(blob, fileName);

  return {
    id: `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    fileName,
    reportType: 'detailed',
    periodLabel,
    invoiceCount: filteredSales.length,
    creditNotesCount: filteredCreditNotes.length,
    creditNotesAmount,
    netTotal: totalSales,
    currency,
    blob,
  };
}

export async function sendAskQuickBillMessage(params: {
  message: string;
  history: AskQuickBillHistoryMessage[];
  state: DatabaseState;
  storage: StorageRepository;
  activeUser: UserStaff | null | undefined;
}): Promise<AskQuickBillClientResult> {
  const snapshot = buildAskQuickBillShopSnapshot(
    params.state,
    params.storage,
    params.activeUser
  );

  const apiBase = String((import.meta as any).env?.VITE_API_BASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const primaryEndpoint = apiBase ? `${apiBase}/api/ask-quick-bill` : '/api/ask-quick-bill';
  const liveCloudEndpoint = `${DEFAULT_LIVE_WEB_URL.replace(/\/+$/, '')}/api/ask-quick-bill`;
  const isElectronLocalOrigin =
    typeof window !== 'undefined' &&
    Boolean((window as any).electronAPI?.isDesktop) &&
    (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost');

  const requestBody = JSON.stringify({
    message: params.message,
    history: params.history.slice(-10),
    snapshot,
  });

  const postToEndpoint = async (url: string) => {
    const r = await fetch(url, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: requestBody,
    });
    const rawText = await r.text();
    const contentType = (r.headers.get('content-type') || '').toLowerCase();
    let parsed: any = null;
    let nonJson = false;

    if (rawText) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = null;
        nonJson = true;
      }
    } else {
      nonJson = true;
    }

    if (nonJson || !contentType.includes('application/json')) {
      nonJson = parsed === null;
    }

    return { resp: r, payload: parsed, isNonJson: nonJson };
  };

  let resp: Response | null = null;
  let payload: any = null;
  let isNonJsonResponse = false;

  const endpointsToTry =
    !apiBase && isElectronLocalOrigin && primaryEndpoint !== liveCloudEndpoint
      ? [primaryEndpoint, liveCloudEndpoint]
      : [primaryEndpoint];

  for (let epIdx = 0; epIdx < endpointsToTry.length; epIdx++) {
    const endpoint = endpointsToTry[epIdx];
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await postToEndpoint(endpoint);
        resp = res.resp;
        payload = res.payload;
        isNonJsonResponse = res.isNonJson;
      } catch (netErr: any) {
        if (attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 650));
          continue;
        }
        if (epIdx + 1 < endpointsToTry.length) {
          break;
        }
        throw new Error(
          netErr?.message || 'Unable to reach Ask Quick Bill server. Please check your connection.'
        );
      }

      const shouldRetrySame =
        attempt === 0 &&
        (resp.status === 502 ||
          resp.status === 503 ||
          resp.status === 504 ||
          (isNonJsonResponse && resp.ok));

      if (shouldRetrySame) {
        await new Promise((resolve) => setTimeout(resolve, 700));
        continue;
      }
      break;
    }

    if (resp && resp.ok && payload?.ok) {
      break;
    }
    if (
      epIdx + 1 < endpointsToTry.length &&
      (!resp || isNonJsonResponse || resp.status === 404 || resp.status === 502)
    ) {
      continue;
    }
    break;
  }

  if (!resp) {
    throw new Error('Ask Quick Bill server did not respond. Please try again.');
  }

  if (!resp.ok || !payload?.ok) {
    if (isNonJsonResponse) {
      throw new Error(
        `Ask Quick Bill server endpoint is currently unavailable (received non-JSON HTTP ${resp.status}). Make sure the latest build is deployed and refresh.`
      );
    }
    throw new Error(
      payload?.error || `Ask Quick Bill is temporarily busy (HTTP ${resp.status}). Please try again.`
    );
  }

  const actions: AskQuickBillAction[] = Array.isArray(payload.actions) ? payload.actions : [];
  const readyPdfs: ReadyPdfAttachment[] = [];
  const navigations: Array<Extract<AskQuickBillAction, { type: 'navigate' }>> = [];

  for (const act of actions) {
    if (act.type === 'prepare_invoices_pdf' || act.type === 'prepare_single_invoice_pdf') {
      try {
        const attachment = await generateScopedPdfForAction({
          action: act,
          state: params.state,
          storage: params.storage,
          activeUser: params.activeUser,
        });
        if (attachment) {
          readyPdfs.push(attachment);
        }
      } catch (pdfErr) {
        console.warn('[AskQuickBill] Failed to generate PDF attachment:', pdfErr);
      }
    } else if (act.type === 'navigate') {
      navigations.push(act);
    }
  }

  return {
    response: {
      ok: true,
      answerText: String(payload.answerText || ''),
      actions,
      usedTools: Array.isArray(payload.usedTools) ? payload.usedTools : [],
      refusedForSecurity: Boolean(payload.refusedForSecurity),
    },
    readyPdfs,
    navigations,
  };
}
