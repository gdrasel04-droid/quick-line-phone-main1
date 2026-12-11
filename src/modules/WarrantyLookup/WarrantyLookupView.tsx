import React, { useState, useMemo, useRef } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  ShieldX,
  Search,
  X,
  Calendar,
  Clock,
  User,
  Phone,
  FileText,
  Printer,
  Download,
  Share2,
  Copy,
  Check,
  Smartphone,
  Tag,
  AlertTriangle,
  RefreshCw,
  ExternalLink,
  ChevronRight,
  Info,
  CheckCircle2,
  History,
  Repeat,
  MessageCircle,
} from 'lucide-react';
import { Sale, SaleItem, Product, ModuleId, WarrantyReplacementRecord } from '../../types';
import { useStorage } from '../../hooks/useStorage';
import { formatBHD } from '../../services/storage';
import { generateInvoicePdfBlob, triggerBlobDownload } from '../../utils/invoicePdfGenerator';
import {
  buildItemReplacementSummary,
  buildOriginalInvoiceWarrantyRemarks,
  buildWarrantyReplacementWhatsAppText,
  calculateOriginalWarrantySchedule,
  formatDisplayDateDMY,
  getReplacementOrdinalLabel,
} from '../../utils/warrantyReplacementService';
import { executeOneClickWhatsAppSend, normalizeWhatsAppNumber } from '../../utils/whatsappInvoiceService';
import { emitWhatsAppToast } from '../../utils/whatsappToast';
import { formatDateTime12h, splitDateTime12h } from '../../utils/dateUtils';
import { WarrantyReplacementModal } from './components/WarrantyReplacementModal';

interface WarrantyLookupViewProps {
  onPrintInvoice: (sale: Sale) => void;
  onNavigate?: (module: ModuleId, tabOrId?: string) => void;
}

export interface WarrantyCalculation {
  hasWarranty: boolean;
  warrantyText: string;
  totalDurationDays: number;
  durationLabel: string;
  startDateStr: string;
  expiryDateStr: string;
  elapsedDays: number;
  remainingDays: number;
  isExpired: boolean;
  isExpiringSoon: boolean;
  status: 'active' | 'expiring_soon' | 'expired' | 'no_warranty';
  percentElapsed: number;
}

export function calculateItemWarranty(
  rawWarranty: string | undefined | null,
  saleDateStr: string | undefined | null,
  referenceDateStr?: string | null
): WarrantyCalculation {
  const res = calculateOriginalWarrantySchedule(rawWarranty, saleDateStr, referenceDateStr);
  return {
    hasWarranty: res.hasWarranty,
    warrantyText: res.warrantyText,
    totalDurationDays: res.totalDurationDays,
    durationLabel: res.durationLabel,
    startDateStr: res.startDateStr,
    expiryDateStr: res.expiryDateStr,
    elapsedDays: res.elapsedDays,
    remainingDays: res.remainingDays,
    isExpired: res.isExpired,
    isExpiringSoon: res.isExpiringSoon,
    status: res.status,
    percentElapsed: res.percentElapsed,
  };
}

interface WarrantyRecord {
  id: string;
  sale: Sale;
  item: SaleItem;
  itemIndex: number;
  product?: Product;
  warranty: WarrantyCalculation;
  saleDate: string;
  customerName: string;
  customerPhone?: string;
  invoiceNumber: string;
  replacements: WarrantyReplacementRecord[];
  replacementCount: number;
  latestReplacementDate: string | null;
  allOldImeis: string[];
  allNewImeis: string[];
}

export const WarrantyLookupView: React.FC<WarrantyLookupViewProps> = ({
  onPrintInvoice,
  onNavigate,
}) => {
  const { state, storage } = useStorage();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'active' | 'expiring_soon' | 'expired' | 'no_warranty' | 'replaced'
  >('all');
  const [copiedImei, setCopiedImei] = useState<string | null>(null);
  const [selectedPreviewSale, setSelectedPreviewSale] = useState<Sale | null>(null);
  const [downloadingSaleId, setDownloadingSaleId] = useState<string | null>(null);
  const [replacementModalState, setReplacementModalState] = useState<{
    mode: 'process' | 'document';
    sale: Sale;
    saleItem: SaleItem;
    saleItemIndex: number;
    record?: WarrantyReplacementRecord | null;
  } | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const activeUser = storage.getActiveUser();
  const perms = storage.getUserPermissions(activeUser);
  const canProcessReplacement =
    storage.hasFeatureAccess('action.warranty_replacement') &&
    (perms.isSuperAdmin || perms.isAdmin || perms.actions.create || perms.actions.edit);

  // Flatten all items from sales accessible to this shop
  const allWarrantyRecords = useMemo(() => {
    const records: WarrantyRecord[] = [];
    const salesList = state.sales || [];

    salesList.forEach((sale) => {
      if (!storage.isItemAccessible(sale.shopId)) return;

      const items = Array.isArray(sale.items) ? sale.items : [];
      const saleDate = (sale.date || sale.createdAt || '').slice(0, 10) || new Date().toISOString().slice(0, 10);

      items.forEach((item, idx) => {
        // Priority: warranty assigned on item at time of sale, then sale warrantyGranted
        const rawWarranty = item.warranty?.trim() || sale.warrantyGranted?.trim() || '';
        const calculation = calculateItemWarranty(rawWarranty, sale.date || sale.createdAt);
        const itemReplacements = storage.getWarrantyReplacementsForItem(sale.id, idx);
        const repSummary = buildItemReplacementSummary(item, sale, itemReplacements);

        const matchedProduct = (state.products || []).find((p) => p.id === item.productId);

        records.push({
          id: `${sale.id}_item_${idx}`,
          sale,
          item,
          itemIndex: idx,
          product: matchedProduct,
          warranty: calculation,
          saleDate,
          customerName: sale.customerName || 'Walk-in Customer',
          customerPhone: sale.customerPhone || '',
          invoiceNumber: sale.invoiceNumber || 'INV-000',
          replacements: repSummary.entries,
          replacementCount: repSummary.replacementCount,
          latestReplacementDate: repSummary.latestReplacementDate,
          allOldImeis: repSummary.allOldImeis,
          allNewImeis: repSummary.allNewImeis,
        });
      });
    });

    // Sort by sale date descending (most recent first)
    return records.sort((a, b) => b.saleDate.localeCompare(a.saleDate));
  }, [state.sales, state.products, state.warranty_replacements, storage]);

  // Overall KPI counts
  const kpiCounts = useMemo(() => {
    let active = 0;
    let expiringSoon = 0;
    let expired = 0;
    let noWarranty = 0;
    let replacedItems = 0;
    let totalReplacementsLogged = 0;

    allWarrantyRecords.forEach((rec) => {
      if (rec.replacementCount > 0) {
        replacedItems++;
        totalReplacementsLogged += rec.replacementCount;
      }
      if (!rec.warranty.hasWarranty) {
        noWarranty++;
      } else if (rec.warranty.status === 'active') {
        active++;
      } else if (rec.warranty.status === 'expiring_soon') {
        expiringSoon++;
      } else {
        expired++;
      }
    });

    return {
      total: allWarrantyRecords.length,
      withWarranty: active + expiringSoon + expired,
      active,
      expiringSoon,
      expired,
      noWarranty,
      replacedItems,
      totalReplacementsLogged,
    };
  }, [allWarrantyRecords]);

  // Search and Filter Filtering
  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return allWarrantyRecords.filter((rec) => {
      // Status tab filter
      if (statusFilter !== 'all') {
        if (statusFilter === 'replaced') {
          if (rec.replacementCount <= 0) return false;
        } else if (statusFilter === 'no_warranty') {
          if (rec.warranty.hasWarranty) return false;
        } else if (rec.warranty.status !== statusFilter) {
          return false;
        }
      }

      // Universal search query matching:
      // - Customer name
      // - Customer mobile number
      // - Invoice number
      // - Item / product name & model
      // - Barcode / SKU
      // - Original IMEIs + Old & New Replacement Serial/IMEIs + Replacement Document No
      if (!q) return true;

      const custNameMatch = rec.customerName.toLowerCase().includes(q);
      const custPhoneMatch = (rec.customerPhone || '').replace(/\s+/g, '').includes(q.replace(/\s+/g, ''));
      const invoiceMatch = rec.invoiceNumber.toLowerCase().includes(q);
      const itemNameMatch = (rec.item.productName || '').toLowerCase().includes(q);
      const modelMatch = (rec.product?.model || '').toLowerCase().includes(q);
      const skuMatch = (rec.item.sku || '').toLowerCase().includes(q);
      const barcodeMatch = (rec.item.barcode || '').toLowerCase().includes(q);
      const warrantyMatch = (rec.item.warranty || '').toLowerCase().includes(q);

      // Check original serialized IMEIs
      const imeis = rec.item.imeiNumbers || (rec.item.imei ? [rec.item.imei] : []);
      const imeiMatch = imeis.some((im) => im.toLowerCase().includes(q));

      // Check old & new replacement IMEIs / Document # / Notes
      const repImeiMatch =
        rec.allOldImeis.some((im) => im.toLowerCase().includes(q)) ||
        rec.allNewImeis.some((im) => im.toLowerCase().includes(q)) ||
        rec.replacements.some(
          (r) =>
            (r.replacementDocumentNumber || '').toLowerCase().includes(q) ||
            (r.newProductName || '').toLowerCase().includes(q) ||
            (r.replacementNotes || '').toLowerCase().includes(q)
        );

      return (
        custNameMatch ||
        custPhoneMatch ||
        invoiceMatch ||
        itemNameMatch ||
        modelMatch ||
        skuMatch ||
        barcodeMatch ||
        warrantyMatch ||
        imeiMatch ||
        repImeiMatch
      );
    });
  }, [allWarrantyRecords, searchQuery, statusFilter]);

  const handleCopyImei = (imei: string) => {
    navigator.clipboard?.writeText(imei);
    setCopiedImei(imei);
    setTimeout(() => setCopiedImei(null), 2500);
  };

  const handleDirectDownloadA4 = async (sale: Sale, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    try {
      setDownloadingSaleId(sale.id);
      const blob = await generateInvoicePdfBlob({
        sale,
        settings: state.settings,
        format: 'a4',
      });
      const filename = `${sale.invoiceNumber || 'Invoice'}_A4.pdf`;
      triggerBlobDownload(blob, filename);
    } catch (err) {
      console.error('Direct PDF download failed', err);
      onPrintInvoice(sale);
    } finally {
      setDownloadingSaleId(null);
    }
  };

  const handleWhatsAppCustomer = (rec: WarrantyRecord, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const phone = (rec.customerPhone || '').replace(/[^0-9]/g, '');
    if (!phone) {
      alert('No phone number saved for this customer invoice.');
      return;
    }

    const shopName = state.settings.shopName || state.settings.storeName || '';
    let warrantyStatusText = '';
    if (!rec.warranty.hasWarranty) {
      warrantyStatusText = 'Status: Sold Without Warranty';
    } else if (rec.warranty.status === 'active') {
      warrantyStatusText = `Status: Active Warranty (${rec.warranty.remainingDays} days remaining until ${rec.warranty.expiryDateStr})`;
    } else if (rec.warranty.status === 'expiring_soon') {
      warrantyStatusText = `Status: Warranty Expiring Soon (${rec.warranty.remainingDays} days left, expires ${rec.warranty.expiryDateStr})`;
    } else {
      warrantyStatusText = `Status: Warranty Expired on ${rec.warranty.expiryDateStr}`;
    }

    const message = encodeURIComponent(
      `Hello ${rec.customerName},\n\n` +
      `Here is your purchase & warranty verification from ${shopName}:\n` +
      `• Invoice: ${rec.invoiceNumber}\n` +
      `• Date: ${rec.saleDate}\n` +
      `• Item: ${rec.item.productName}\n` +
      `${rec.item.imeiNumbers && rec.item.imeiNumbers.length > 0 ? `• IMEI: ${rec.item.imeiNumbers.join(', ')}\n` : ''}` +
      `• Warranty: ${rec.warranty.warrantyText}\n` +
      `• ${warrantyStatusText}\n\n` +
      `For any questions or support, visit us or reply to this message. Thank you!`
    );

    const intlPhone = phone.startsWith('973') ? phone : `973${phone}`;
    window.open(`https://wa.me/${intlPhone}?text=${message}`, '_blank');
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-lg shadow-blue-500/20">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                Warranty Lookup & Verification
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 font-medium">
                Instant warranty checking by customer, phone, item, barcode, IMEI, or invoice number.
              </p>
            </div>
          </div>
        </div>

        {/* Quick actions on top right */}
        <div className="flex items-center gap-2 self-start md:self-auto">
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('invoices')}
              className="px-3.5 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors shadow-xs flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5 text-slate-400" />
              <span>All Invoices</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setStatusFilter('all');
              searchInputRef.current?.focus();
            }}
            className="px-3 py-2 text-xs font-bold text-blue-600 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-xl transition-colors shadow-xs flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reset Search</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
        <div
          role="button"
          tabIndex={0}
          onClick={() => setStatusFilter('all')}
          className={`p-4 rounded-2xl border transition-all cursor-pointer select-none ${
            statusFilter === 'all'
              ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-500/20'
              : 'bg-white text-slate-800 border-slate-200 hover:border-blue-300 shadow-xs'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-xs font-bold ${statusFilter === 'all' ? 'text-blue-100' : 'text-slate-500'}`}>
              Total Sold Items
            </span>
            <Tag className={`w-4 h-4 ${statusFilter === 'all' ? 'text-white' : 'text-slate-400'}`} />
          </div>
          <div className="mt-2 text-2xl font-black">{kpiCounts.total}</div>
          <div className={`text-[11px] font-medium mt-0.5 ${statusFilter === 'all' ? 'text-blue-100' : 'text-slate-400'}`}>
            {kpiCounts.withWarranty} with warranty assigned
          </div>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => setStatusFilter('active')}
          className={`p-4 rounded-2xl border transition-all cursor-pointer select-none ${
            statusFilter === 'active'
              ? 'bg-emerald-600 text-white border-emerald-600 shadow-md shadow-emerald-500/20'
              : 'bg-white text-slate-800 border-slate-200 hover:border-emerald-300 shadow-xs'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-xs font-bold ${statusFilter === 'active' ? 'text-emerald-100' : 'text-emerald-700'}`}>
              Active / Valid
            </span>
            <ShieldCheck className={`w-4 h-4 ${statusFilter === 'active' ? 'text-white' : 'text-emerald-500'}`} />
          </div>
          <div className="mt-2 text-2xl font-black text-emerald-700">{kpiCounts.active}</div>
          <div className={`text-[11px] font-medium mt-0.5 ${statusFilter === 'active' ? 'text-emerald-100' : 'text-slate-400'}`}>
            Under active coverage
          </div>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => setStatusFilter('expiring_soon')}
          className={`p-4 rounded-2xl border transition-all cursor-pointer select-none ${
            statusFilter === 'expiring_soon'
              ? 'bg-amber-500 text-white border-amber-500 shadow-md shadow-amber-500/20'
              : 'bg-white text-slate-800 border-slate-200 hover:border-amber-300 shadow-xs'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-xs font-bold ${statusFilter === 'expiring_soon' ? 'text-amber-100' : 'text-amber-700'}`}>
              Expiring Soon
            </span>
            <ShieldAlert className={`w-4 h-4 ${statusFilter === 'expiring_soon' ? 'text-white' : 'text-amber-500'}`} />
          </div>
          <div className="mt-2 text-2xl font-black text-amber-600">{kpiCounts.expiringSoon}</div>
          <div className={`text-[11px] font-medium mt-0.5 ${statusFilter === 'expiring_soon' ? 'text-amber-100' : 'text-slate-400'}`}>
            Within next 30 days
          </div>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => setStatusFilter('expired')}
          className={`p-4 rounded-2xl border transition-all cursor-pointer select-none ${
            statusFilter === 'expired'
              ? 'bg-rose-600 text-white border-rose-600 shadow-md shadow-rose-500/20'
              : 'bg-white text-slate-800 border-slate-200 hover:border-rose-300 shadow-xs'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-xs font-bold ${statusFilter === 'expired' ? 'text-rose-100' : 'text-rose-700'}`}>
              Expired
            </span>
            <ShieldX className={`w-4 h-4 ${statusFilter === 'expired' ? 'text-white' : 'text-rose-500'}`} />
          </div>
          <div className="mt-2 text-2xl font-black text-rose-600">{kpiCounts.expired}</div>
          <div className={`text-[11px] font-medium mt-0.5 ${statusFilter === 'expired' ? 'text-rose-100' : 'text-slate-400'}`}>
            Coverage ended
          </div>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => setStatusFilter('no_warranty')}
          className={`col-span-2 sm:col-span-1 p-4 rounded-2xl border transition-all cursor-pointer select-none ${
            statusFilter === 'no_warranty'
              ? 'bg-slate-800 text-white border-slate-800 shadow-md shadow-slate-700/20'
              : 'bg-white text-slate-800 border-slate-200 hover:border-slate-400 shadow-xs'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-xs font-bold ${statusFilter === 'no_warranty' ? 'text-slate-200' : 'text-slate-500'}`}>
              No Warranty
            </span>
            <Info className={`w-4 h-4 ${statusFilter === 'no_warranty' ? 'text-white' : 'text-slate-400'}`} />
          </div>
          <div className="mt-2 text-2xl font-black">{kpiCounts.noWarranty}</div>
          <div className={`text-[11px] font-medium mt-0.5 ${statusFilter === 'no_warranty' ? 'text-slate-300' : 'text-slate-400'}`}>
            Sold without warranty
          </div>
        </div>
      </div>

      {/* Universal Search Box */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-4">
        <div>
          <label htmlFor="warranty-universal-search" className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
            Universal Warranty Search
          </label>
          <div className="relative">
            <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="warranty-universal-search"
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by customer name, mobile number, item name, barcode, IMEI, or invoice number..."
              className="w-full pl-11 pr-11 py-3.5 bg-slate-50 hover:bg-white focus:bg-white border border-slate-200 focus:border-blue-500 rounded-xl text-sm font-medium text-slate-900 placeholder:text-slate-400 transition-all outline-none focus:ring-4 focus:ring-blue-500/10"
              autoFocus
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  searchInputRef.current?.focus();
                }}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
                title="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Filter Tabs & Quick Chips */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: 'All Items' },
              { id: 'active', label: 'Valid / Active' },
              { id: 'expiring_soon', label: 'Expiring Soon (≤30d)' },
              { id: 'expired', label: 'Expired' },
              { id: 'replaced', label: `Replaced (${kpiCounts.replacedItems})` },
              { id: 'no_warranty', label: 'No Warranty' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id as any)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  statusFilter === tab.id
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="text-xs text-slate-500 font-medium">
            Found <strong className="text-slate-900 font-bold">{filteredRecords.length}</strong> matching item(s)
          </div>
        </div>
      </div>

      {/* Results List */}
      <div className="space-y-4">
        {filteredRecords.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-xs">
            <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 mx-auto mb-3">
              <Search className="w-7 h-7" />
            </div>
            <h3 className="text-base font-bold text-slate-800">No matching sold items found</h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto mt-1 font-medium">
              {searchQuery
                ? `No sales matched "${searchQuery}". Check the customer name, phone, item name, barcode, or invoice number.`
                : 'No sales records currently match the selected status filter.'}
            </p>
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="mt-4 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors"
              >
                Clear Search
              </button>
            )}
          </div>
        ) : (
          filteredRecords.map((rec) => {
            const imeis = rec.item.imeiNumbers || (rec.item.imei ? [rec.item.imei] : []);
            const isRefunded = rec.sale.status === 'refunded';

            return (
              <div
                key={rec.id}
                className={`bg-white rounded-2xl border transition-all shadow-xs overflow-hidden ${
                  isRefunded
                    ? 'border-rose-300 bg-rose-50/20'
                    : rec.warranty.status === 'active'
                    ? 'border-emerald-200 hover:border-emerald-300'
                    : rec.warranty.status === 'expiring_soon'
                    ? 'border-amber-200 hover:border-amber-300'
                    : rec.warranty.status === 'expired'
                    ? 'border-rose-200 hover:border-rose-300'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                {/* Warning bar if invoice is refunded */}
                {isRefunded && (
                  <div className="bg-rose-600 text-white text-xs font-bold px-4 py-1.5 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      ATTENTION: Invoice {rec.invoiceNumber} was REFUNDED / RETURNED. All warranty coverage is voided.
                    </span>
                  </div>
                )}

                <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                  {/* Left Column: Product & Sale Details */}
                  <div className="space-y-2.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 text-xs font-mono font-bold">
                        {rec.invoiceNumber}
                      </span>
                      <span className="text-xs text-slate-400 font-medium flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        Sold: {rec.saleDate}
                      </span>
                      <span className="text-xs text-slate-400 font-medium">
                        ({rec.warranty.elapsedDays} {rec.warranty.elapsedDays === 1 ? 'day' : 'days'} ago)
                      </span>
                      {rec.item.category && (
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-semibold uppercase tracking-wider">
                          {rec.item.category}
                        </span>
                      )}
                    </div>

                    <div>
                      <h3 className="text-base sm:text-lg font-black text-slate-900 tracking-tight leading-snug">
                        {rec.item.productName}
                      </h3>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-xs text-slate-500 font-medium">
                        {rec.item.sku && <span>SKU: <strong className="text-slate-700">{rec.item.sku}</strong></span>}
                        {rec.item.barcode && <span>Barcode: <strong className="text-slate-700">{rec.item.barcode}</strong></span>}
                        <span>Qty: <strong className="text-slate-900">{rec.item.quantity}</strong></span>
                        <span>Unit: <strong className="text-slate-900">{formatBHD(rec.item.unitPrice)}</strong></span>
                        <span>Total: <strong className="text-slate-900">{formatBHD(rec.item.total)}</strong></span>
                      </div>
                    </div>

                    {/* Serial Numbers / IMEIs */}
                    {imeis.length > 0 && (
                      <div className="pt-1 flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-slate-500 flex items-center gap-1">
                          <Smartphone className="w-3.5 h-3.5 text-slate-400" />
                          IMEI / Serial:
                        </span>
                        {imeis.map((imei) => (
                          <button
                            key={imei}
                            type="button"
                            onClick={() => handleCopyImei(imei)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-xs font-mono font-bold text-slate-800 transition-colors"
                            title="Click to copy IMEI"
                          >
                            <span>{imei}</span>
                            {copiedImei === imei ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3 text-slate-400" />
                            )}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Customer info */}
                    <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-slate-600 font-medium">
                      <span className="flex items-center gap-1 font-semibold text-slate-800">
                        <User className="w-3.5 h-3.5 text-slate-400" />
                        {rec.customerName}
                      </span>
                      {rec.customerPhone && (
                        <span className="flex items-center gap-1 text-slate-500">
                          <Phone className="w-3.5 h-3.5 text-slate-400" />
                          {rec.customerPhone}
                        </span>
                      )}
                      {rec.sale.cashierName && (
                        <span className="text-slate-400">
                          Cashier: {rec.sale.cashierName}
                        </span>
                      )}
                      {rec.replacementCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-violet-100 text-violet-900 border border-violet-300 text-[11px] font-bold">
                          <Repeat className="w-3 h-3 text-violet-700" />
                          Replaced {rec.replacementCount} {rec.replacementCount === 1 ? 'Time' : 'Times'}
                          {rec.latestReplacementDate && ` • Latest: ${formatDisplayDateDMY(rec.latestReplacementDate)}`}
                        </span>
                      )}
                    </div>

                    {/* Chronological Warranty Replacement History Timeline for this item */}
                    {rec.replacements.length > 0 && (
                      <div className="mt-2 p-3 rounded-xl bg-violet-50/75 border border-violet-200 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-black text-violet-950 uppercase tracking-wide">
                          <span className="flex items-center gap-1.5">
                            <History className="w-3.5 h-3.5 text-violet-700" />
                            Warranty Replacement History ({rec.replacementCount}{' '}
                            {rec.replacementCount === 1 ? 'Time' : 'Times'})
                          </span>
                          <span className="text-[10px] font-bold text-violet-700 normal-case">
                            Original Warranty Dates Locked
                          </span>
                        </div>
                        <div className="space-y-1">
                          {rec.replacements.map((rep) => (
                            <div
                              key={rep.id}
                              className="flex flex-wrap items-center justify-between gap-2 bg-white/90 px-2.5 py-1.5 rounded-lg border border-violet-100 text-[11px]"
                            >
                              <div className="space-y-0.5 min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-black text-violet-900">
                                    {getReplacementOrdinalLabel(rep.replacementNumber)} Replacement:
                                  </span>
                                  <span className="font-mono font-bold text-slate-900">
                                    {formatDisplayDateDMY(rep.replacementDate)}
                                  </span>
                                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-violet-100 text-violet-800">
                                    {rep.replacementDocumentNumber}
                                  </span>
                                  {rep.isAuthorizedException && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300">
                                      Authorized Exception
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10.5px] text-slate-600 flex flex-wrap items-center gap-x-3">
                                  {(rep.oldSerialImei || rep.newSerialImei) && (
                                    <span className="font-mono">
                                      SN/IMEI: <strong>{rep.oldSerialImei || '-'}</strong> →{' '}
                                      <strong className="text-indigo-800">{rep.newSerialImei || '-'}</strong>
                                    </span>
                                  )}
                                  <span>By: {rep.processedByName}</span>
                                  {rep.replacementNotes && (
                                    <span className="italic truncate max-w-xs" title={rep.replacementNotes}>
                                      "{rep.replacementNotes}"
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const phone = (rep.customerPhone || rec.sale.customerPhone || '').trim();
                                    const norm = normalizeWhatsAppNumber(phone);
                                    if (!norm.isValid) {
                                      emitWhatsAppToast(
                                        'error',
                                        norm.errorMessage || 'No valid customer WhatsApp phone on this replacement.'
                                      );
                                      return;
                                    }
                                    const rShopId = rec.sale.shopId || storage.getActiveShopId();
                                    const rSettings = storage.getShopSettings(rShopId);
                                    const linkedCust =
                                      state.customers.find(
                                        (c) =>
                                          (rec.sale.customerId && c.id === rec.sale.customerId) ||
                                          (phone && c.phone === phone)
                                      ) || null;
                                    const msg = buildWarrantyReplacementWhatsAppText({
                                      record: rep,
                                      allReplacementsForItem: rec.replacements,
                                      originalSale: rec.sale,
                                      fallbackSaleItem: rec.item,
                                      settings: rSettings,
                                    });
                                    const rawDt = rep.createdAt || rep.replacementDate || new Date().toISOString();
                                    const splitDt = splitDateTime12h(rawDt);
                                    const sendRes = await executeOneClickWhatsAppSend({
                                      overridePhone: phone,
                                      settings: rSettings,
                                      customerInfo: linkedCust,
                                      customersList: state.customers,
                                      format: 'a4',
                                      invoiceDateTime: {
                                        date: splitDt.date || rep.replacementDate,
                                        time: splitDt.time || '',
                                        full: formatDateTime12h(rawDt),
                                      },
                                      paymentInfo: { label: 'WARRANTY REPLACEMENT', short: 'REPLACEMENT', arabic: '' },
                                      shopId: rShopId,
                                      silentBackgroundOnly: false,
                                      requireBackendSend: true,
                                      customCaption: msg,
                                      reminderStatement: {
                                        docNumber: rep.replacementDocumentNumber,
                                        title: 'WARRANTY REPLACEMENT TOKEN',
                                        customerName: rep.customerName,
                                        customerPhone: phone,
                                        messageText: msg,
                                        outstandingDue: 0,
                                        warrantyPeriod: rep.originalWarrantyDuration,
                                      },
                                    });
                                    if (sendRes.status === 'sent') {
                                      emitWhatsAppToast('success', 'Replacement Token Sent to WhatsApp');
                                    } else {
                                      emitWhatsAppToast('error', sendRes.errorMessage || 'WhatsApp Send Failed');
                                    }
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                                  title="Quick Send Replacement Token to Customer WhatsApp"
                                >
                                  <MessageCircle className="w-3 h-3" />
                                  <span>Quick Send</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setReplacementModalState({
                                      mode: 'document',
                                      sale: rec.sale,
                                      saleItem: rec.item,
                                      saleItemIndex: rec.itemIndex,
                                      record: rep,
                                    })
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-violet-700 hover:bg-violet-800 text-white text-[10.5px] font-bold whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  Replacement Doc
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Right Column: Warranty Assessment */}
                  <div className="lg:w-80 shrink-0 bg-slate-50 rounded-xl p-3.5 border border-slate-200 space-y-2.5">
                    {!rec.warranty.hasWarranty ? (
                      <div className="text-center py-2 space-y-1.5">
                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-200 text-slate-700 text-xs font-bold uppercase tracking-wider">
                          <ShieldX className="w-3.5 h-3.5 text-slate-500" />
                          <span>No Warranty</span>
                        </div>
                        <p className="text-xs font-bold text-slate-800 leading-snug px-2">
                          NO WARRANTY — This item was sold without warranty.
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Standard counter exchange policies apply.
                        </p>
                      </div>
                    ) : (
                      <>
                        {/* Status Header */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            {rec.warranty.status === 'active' ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-bold">
                                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                                Active Warranty
                              </span>
                            ) : rec.warranty.status === 'expiring_soon' ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-xs font-bold animate-pulse">
                                <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                                Expiring Soon
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300 text-xs font-bold">
                                <ShieldX className="w-3.5 h-3.5 text-rose-600" />
                                Warranty Expired
                              </span>
                            )}
                          </div>

                          <span className="text-xs font-black font-mono">
                            {rec.warranty.remainingDays > 0 ? (
                              <span className={rec.warranty.status === 'expiring_soon' ? 'text-amber-700' : 'text-emerald-700'}>
                                {rec.warranty.remainingDays} days left
                              </span>
                            ) : rec.warranty.remainingDays === 0 ? (
                              <span className="text-amber-700">Expires Today</span>
                            ) : (
                              <span className="text-rose-700">
                                Expired {Math.abs(rec.warranty.remainingDays)}d ago
                              </span>
                            )}
                          </span>
                        </div>

                        {/* Warranty text tag */}
                        <div className="text-xs font-bold text-slate-800 truncate" title={rec.warranty.warrantyText}>
                          {rec.warranty.warrantyText}
                        </div>

                        {/* Progress Bar */}
                        <div className="space-y-1">
                          <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                rec.warranty.status === 'active'
                                  ? 'bg-emerald-500'
                                  : rec.warranty.status === 'expiring_soon'
                                  ? 'bg-amber-500'
                                  : 'bg-rose-500'
                              }`}
                              style={{ width: `${Math.min(100, rec.warranty.percentElapsed)}%` }}
                            />
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-slate-500 font-medium">
                            <span>Elapsed: {rec.warranty.elapsedDays}d</span>
                            <span>Total: {rec.warranty.durationLabel}</span>
                          </div>
                        </div>

                        {/* Original Start & Expiry Dates */}
                        <div className="text-xs text-slate-600 space-y-0.5 pt-1 border-t border-slate-200">
                          <div className="flex items-center justify-between">
                            <span className="text-slate-400 font-medium">Original Start:</span>
                            <strong className="text-slate-800 font-mono">
                              {formatDisplayDateDMY(rec.warranty.startDateStr)}
                            </strong>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-slate-400 font-medium">Original Expiry:</span>
                            <strong className="text-slate-900 font-mono font-bold">
                              {formatDisplayDateDMY(rec.warranty.expiryDateStr)}
                            </strong>
                          </div>
                        </div>
                      </>
                    )}

                    {/* Warranty Replacement Action Button */}
                    {canProcessReplacement && !isRefunded && (
                      <button
                        type="button"
                        onClick={() =>
                          setReplacementModalState({
                            mode: 'process',
                            sale: rec.sale,
                            saleItem: rec.item,
                            saleItemIndex: rec.itemIndex,
                          })
                        }
                        className="w-full px-3 py-2 text-xs font-black text-white bg-violet-700 hover:bg-violet-800 rounded-xl shadow-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Repeat className="w-3.5 h-3.5" />
                        <span>Process Warranty Replacement</span>
                      </button>
                    )}

                    {/* Action Buttons Row */}
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200">
                      <button
                        type="button"
                        onClick={() => setSelectedPreviewSale(rec.sale)}
                        className="px-2.5 py-1.5 text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors flex items-center justify-center gap-1 shadow-2xs"
                        title="View complete original invoice"
                      >
                        <FileText className="w-3.5 h-3.5 text-blue-600" />
                        <span>Invoice</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onPrintInvoice(rec.sale)}
                        className="px-2.5 py-1.5 text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors flex items-center justify-center gap-1 shadow-2xs"
                        title="Open Print & PDF Viewer"
                      >
                        <Printer className="w-3.5 h-3.5 text-slate-600" />
                        <span>Print</span>
                      </button>

                      <button
                        type="button"
                        disabled={downloadingSaleId === rec.sale.id}
                        onClick={(e) => handleDirectDownloadA4(rec.sale, e)}
                        className="px-2.5 py-1.5 text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors flex items-center justify-center gap-1 shadow-2xs disabled:opacity-50"
                        title="Download A4 PDF directly"
                      >
                        {downloadingSaleId === rec.sale.id ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-600" />
                        ) : (
                          <Download className="w-3.5 h-3.5 text-emerald-600" />
                        )}
                        <span>A4 PDF</span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => handleWhatsAppCustomer(rec, e)}
                        className="px-2.5 py-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors flex items-center justify-center gap-1 shadow-2xs"
                        title="Send invoice & warranty verification to customer via WhatsApp"
                      >
                        <Share2 className="w-3.5 h-3.5 text-emerald-600" />
                        <span>WhatsApp</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Original Invoice Preview Slide-over / Modal */}
      {selectedPreviewSale && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden my-8">
            {/* Modal Header */}
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <FileText className="w-5 h-5 text-blue-400" />
                <div>
                  <h3 className="font-extrabold text-base text-white">
                    Invoice Details — {selectedPreviewSale.invoiceNumber}
                  </h3>
                  <p className="text-xs text-slate-400">
                    Date: {(selectedPreviewSale.date || selectedPreviewSale.createdAt || '').slice(0, 10)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPreviewSale(null)}
                className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              {/* Customer & Payment Meta */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3.5 bg-slate-50 rounded-xl border border-slate-200 text-xs">
                <div>
                  <span className="text-slate-400 block font-medium">Customer</span>
                  <strong className="text-slate-900 font-bold">{selectedPreviewSale.customerName || 'Walk-in'}</strong>
                  {selectedPreviewSale.customerPhone && (
                    <span className="text-slate-500 block">{selectedPreviewSale.customerPhone}</span>
                  )}
                </div>

                <div>
                  <span className="text-slate-400 block font-medium">Payment Method</span>
                  <strong className="text-slate-900 font-bold uppercase">{selectedPreviewSale.paymentMethod}</strong>
                  <span className="text-slate-500 block">
                    Cashier: {selectedPreviewSale.cashierName || 'Staff'}
                  </span>
                </div>

                <div>
                  <span className="text-slate-400 block font-medium">Invoice Status</span>
                  {selectedPreviewSale.status === 'refunded' ? (
                    <span className="text-rose-600 font-bold uppercase">REFUNDED / VOID</span>
                  ) : (
                    <span className="text-emerald-600 font-bold uppercase">COMPLETED</span>
                  )}
                </div>
              </div>

              {/* Items Table */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Line Items & Warranties ({selectedPreviewSale.items?.length || 0})
                </h4>
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-100 text-slate-700 font-bold">
                      <tr>
                        <th className="p-2.5">Item & IMEI</th>
                        <th className="p-2.5 text-center">Qty</th>
                        <th className="p-2.5 text-right">Price</th>
                        <th className="p-2.5 text-right">Total</th>
                        <th className="p-2.5">Warranty Given</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(selectedPreviewSale.items || []).map((it, idx) => {
                        const imeis = it.imeiNumbers || (it.imei ? [it.imei] : []);
                        const calc = calculateItemWarranty(it.warranty, selectedPreviewSale.date);

                        return (
                          <tr key={idx} className="hover:bg-slate-50">
                            <td className="p-2.5">
                              <div className="font-bold text-slate-900">{it.productName}</div>
                              {imeis.length > 0 && (
                                <div className="text-[11px] font-mono text-blue-600 mt-0.5">
                                  IMEI: {imeis.join(', ')}
                                </div>
                              )}
                            </td>
                            <td className="p-2.5 text-center font-bold text-slate-800">{it.quantity}</td>
                            <td className="p-2.5 text-right font-mono">{formatBHD(it.unitPrice)}</td>
                            <td className="p-2.5 text-right font-mono font-bold text-slate-900">{formatBHD(it.total)}</td>
                            <td className="p-2.5">
                              {calc.hasWarranty ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                  <ShieldCheck className="w-3 h-3 text-emerald-600" />
                                  {calc.warrantyText}
                                </span>
                              ) : (
                                <span className="text-slate-400 font-medium text-[11px]">
                                  No warranty
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Totals Summary */}
              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between text-xs">
                <div>
                  <span className="text-slate-500 font-medium">Subtotal: {formatBHD(selectedPreviewSale.subtotal)}</span>
                  {selectedPreviewSale.taxAmount > 0 && (
                    <span className="text-slate-500 font-medium ml-3">VAT (10%): {formatBHD(selectedPreviewSale.taxAmount)}</span>
                  )}
                </div>
                <div className="text-right">
                  <span className="text-slate-500 text-xs block">Grand Total</span>
                  <strong className="text-base font-black text-slate-900 font-mono">
                    {formatBHD(selectedPreviewSale.grandTotal)}
                  </strong>
                </div>
              </div>

              {/* Warranty Replacement History Remark on Original Invoice */}
              {(() => {
                const saleReps = storage.getWarrantyReplacementsForSale(
                  selectedPreviewSale.id,
                  selectedPreviewSale.invoiceNumber
                );
                const remarkGroups = buildOriginalInvoiceWarrantyRemarks(
                  selectedPreviewSale,
                  saleReps,
                  state.products
                );
                if (remarkGroups.length === 0) return null;
                return (
                  <div className="p-3.5 rounded-xl border border-violet-300 bg-violet-50/75 space-y-2 text-xs">
                    {remarkGroups.map((g) => (
                      <div key={g.saleItemIndex} className="space-y-1 border-b last:border-b-0 border-violet-200 pb-2 last:pb-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-black text-violet-950 uppercase text-[11px]">
                            WARRANTY REPLACEMENT HISTORY
                          </span>
                          <span className="px-2 py-0.5 rounded bg-violet-100 text-violet-900 font-bold text-[10px]">
                            Replacement Count: {g.replacementCount} {g.replacementCount === 1 ? 'Time' : 'Times'}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] text-slate-700">
                          <div>Original Sale Date: <strong>{g.originalSaleDateDisplay}</strong></div>
                          <div>Original Invoice: <strong className="font-mono">{g.originalInvoiceNumber}</strong></div>
                          <div>Product: <strong>{g.productName}</strong></div>
                          <div>Warranty: <strong>{g.warrantyDuration}</strong></div>
                          <div className="col-span-2">
                            Original Warranty Expiry: <strong className="font-mono text-violet-900">{g.originalWarrantyExpiryDateDisplay}</strong>
                          </div>
                        </div>
                        <div className="pt-1 space-y-0.5 text-[11px] text-slate-800">
                          <div className="font-bold text-slate-700 text-[10.5px]">Replacement History:</div>
                          {g.entries.map((entry) => (
                            <div key={entry.replacementDocumentNumber} className="pl-2">
                              • <strong>{entry.ordinalLabel} Replacement:</strong> {entry.replacementDateDisplay}{' '}
                              <span className="font-mono text-[10px] text-violet-800">[{entry.replacementDocumentNumber}]</span>
                              {(entry.oldSerialImei || entry.newSerialImei) && (
                                <span className="font-mono text-[10px] text-slate-500">
                                  {' '}• {entry.oldSerialImei || '-'} → {entry.newSerialImei || '-'}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>

            {/* Modal Footer with Actions */}
            <div className="px-5 py-3.5 bg-slate-100 border-t border-slate-200 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setSelectedPreviewSale(null)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 bg-white border border-slate-300 rounded-xl transition-colors"
              >
                Close Preview
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDirectDownloadA4(selectedPreviewSale)}
                  className="px-3.5 py-2 text-xs font-bold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl transition-colors shadow-xs flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-slate-600" />
                  <span>Download A4 PDF</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const s = selectedPreviewSale;
                    setSelectedPreviewSale(null);
                    onPrintInvoice(s);
                  }}
                  className="px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-colors shadow-xs flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Open Print & Receipt Viewer</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Warranty Replacement Processing / Customer Replacement Document Modal */}
      {replacementModalState && (
        <WarrantyReplacementModal
          mode={replacementModalState.mode}
          sale={replacementModalState.sale}
          saleItem={replacementModalState.saleItem}
          saleItemIndex={replacementModalState.saleItemIndex}
          initialRecord={replacementModalState.record}
          onClose={() => setReplacementModalState(null)}
        />
      )}
    </div>
  );
};
