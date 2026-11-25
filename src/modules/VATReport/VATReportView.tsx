import React, { useState, useMemo } from 'react';
import {
  Calculator,
  ShieldCheck,
  Calendar,
  Search,
  Download,
  Printer,
  Filter,
  CheckCircle2,
  AlertTriangle,
  Info,
  DollarSign,
  Building2,
  Users,
  FileText,
  Clock,
  ArrowUpRight,
  ArrowDownRight,
  RotateCcw,
  Plus,
  X,
  SlidersHorizontal,
  ChevronRight,
  TrendingUp,
  Tag,
  Boxes,
  Percent,
  Check,
  AlertCircle,
} from 'lucide-react';
import { useStorage } from '../../hooks/useStorage';
import { formatBHD } from '../../services/storage';
import { formatDateTime12h } from '../../utils/dateUtils';
import {
  computeVatReport,
  exportVatReportToExcel,
  generateVatReturnPdfBlob,
  generateSalesVatInvoicesPdfBlob,
  generateOutputVatInvoicesPdfBlob,
  saveVatRecoveryOverride,
  saveVatManualAdjustment,
  VatReportCalculationResult,
} from '../../utils/vatReportService';
import { normalizeVatRatePercent } from '../../utils/consignmentVat';
import { resolveSaleVatPresentation } from '../../utils/invoiceDiscountSummary';
import {
  getSynthesizedAuditLogs,
  recordAuditEvent,
  exportAuditLogsToExcel,
  generateAuditLogsPdfBlob,
} from '../../utils/auditLogger';
import {
  Sale,
  PurchaseOrder,
  AuditLogEntry,
  AuditActionCategory,
  PurchaseVatRecoveryOverride,
} from '../../types';
import { FileSpreadsheet, Lock } from 'lucide-react';

interface VATReportViewProps {
  initialTab?: 'vat_report' | 'audit_log';
  onNavigateToSettings?: () => void;
  onPrintInvoice?: (sale: Sale) => void;
}

export type VatDateFilter =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'this_quarter'
  | 'this_year'
  | 'custom';

export const VATReportView: React.FC<VATReportViewProps> = ({
  initialTab = 'vat_report',
  onNavigateToSettings,
  onPrintInvoice,
}) => {
  const { state, storage, activeUser } = useStorage();

  const [activeTab, setActiveTab] = useState<'vat_report' | 'audit_log'>(initialTab);
  const [vatSubTab, setVatSubTab] = useState<
    'overview' | 'sales_ledger' | 'input_ledger' | 'credit_notes' | 'periodic' | 'checklist'
  >('overview');
  const [dateFilter, setDateFilter] = useState<VatDateFilter>('this_month');
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [auditCategoryFilter, setAuditCategoryFilter] = useState<string>('all');
  const [recoveryModalSupplier, setRecoveryModalSupplier] = useState<any | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [isExportingSalesVatPdf, setIsExportingSalesVatPdf] = useState<boolean>(false);
  const [isExportingOutputVatPdf, setIsExportingOutputVatPdf] = useState<boolean>(false);
  const [isExportingAuditPdf, setIsExportingAuditPdf] = useState<boolean>(false);
  const [showAllAuditRows, setShowAllAuditRows] = useState<boolean>(false);
  const [showAllVatSales, setShowAllVatSales] = useState<boolean>(false);
  const [notification, setNotification] = useState<string | null>(null);

  // Manual VAT Adjustment Modal
  const [adjustmentModalOpen, setAdjustmentModalOpen] = useState<boolean>(false);
  const [adjType, setAdjType] = useState<'output_vat_adjustment' | 'input_vat_adjustment' | 'bad_debt_relief' | 'other_adjustment'>('output_vat_adjustment');
  const [adjDirection, setAdjDirection] = useState<'increase_payable' | 'decrease_payable'>('decrease_payable');
  const [adjAmount, setAdjAmount] = useState<string>('');
  const [adjReference, setAdjReference] = useState<string>('');
  const [adjReason, setAdjReason] = useState<string>('');

  // Active Shop Information & VAT status
  const currentShopId = state.activeShopId || 'branch_1';
  const shopSettings = storage.getShopSettings(currentShopId);
  const shopName = shopSettings.shopName || shopSettings.storeName || '';
  const shopCr = shopSettings.crNumber || '';
  const shopVatNumber = shopSettings.vatNumber || '';

  // Requirement: Show VAT Report only when VAT is enabled for that shop
  const isVatEnabled = shopSettings.vatEnabled !== false && shopSettings.enableVat !== false;

  // Date boundary calculations
  const { startDateStr, endDateStr, periodLabel } = useMemo(() => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const y = now.getFullYear();
    const m = now.getMonth();
    const d = now.getDate();

    const toStr = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

    if (dateFilter === 'today') {
      const today = toStr(now);
      return { startDateStr: today, endDateStr: today, periodLabel: `Today (${today})` };
    }
    if (dateFilter === 'yesterday') {
      const yDate = new Date(y, m, d - 1);
      const yStr = toStr(yDate);
      return { startDateStr: yStr, endDateStr: yStr, periodLabel: `Yesterday (${yStr})` };
    }
    if (dateFilter === 'this_week') {
      const dayOfWeek = now.getDay(); // 0 is Sun
      const start = new Date(y, m, d - dayOfWeek);
      const end = new Date(y, m, d + (6 - dayOfWeek));
      return {
        startDateStr: toStr(start),
        endDateStr: toStr(end),
        periodLabel: `This Week (${toStr(start)} to ${toStr(end)})`,
      };
    }
    if (dateFilter === 'this_month') {
      const start = new Date(y, m, 1);
      const end = new Date(y, m + 1, 0);
      const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
      return {
        startDateStr: toStr(start),
        endDateStr: toStr(end),
        periodLabel: `${monthNames[m]} ${y}`,
      };
    }
    if (dateFilter === 'last_month') {
      const start = new Date(y, m - 1, 1);
      const end = new Date(y, m, 0);
      const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
      const lm = m === 0 ? 11 : m - 1;
      const ly = m === 0 ? y - 1 : y;
      return {
        startDateStr: toStr(start),
        endDateStr: toStr(end),
        periodLabel: `${monthNames[lm]} ${ly}`,
      };
    }
    if (dateFilter === 'this_quarter') {
      const q = Math.floor(m / 3);
      const start = new Date(y, q * 3, 1);
      const end = new Date(y, (q + 1) * 3, 0);
      return {
        startDateStr: toStr(start),
        endDateStr: toStr(end),
        periodLabel: `Quarter ${q + 1} (${y})`,
      };
    }
    if (dateFilter === 'this_year') {
      const start = new Date(y, 0, 1);
      const end = new Date(y, 11, 31);
      return {
        startDateStr: toStr(start),
        endDateStr: toStr(end),
        periodLabel: `Full Year ${y}`,
      };
    }
    if (dateFilter === 'custom') {
      const s = customStartDate || '2026-01-01';
      const e = customEndDate || toStr(now);
      return {
        startDateStr: s,
        endDateStr: e,
        periodLabel: `Custom (${s} to ${e})`,
      };
    }
    return { startDateStr: '', endDateStr: '', periodLabel: 'All Dates' };
  }, [dateFilter, customStartDate, customEndDate]);

  // Compute live VAT Report metrics for active shop & period
  const vatCalculation: VatReportCalculationResult = useMemo(() => {
    return computeVatReport({
      sales: state.sales || [],
      purchases: state.purchases || [],
      suppliers: state.suppliers || [],
      consignmentBatches: state.consignment_batches || [],
      expenses: state.expenses || [],
      creditNotes: state.credit_notes || [],
      settings: shopSettings,
      periodLabel,
      startDate: startDateStr,
      endDate: endDateStr,
      shopId: currentShopId,
    });
  }, [
    state.sales,
    state.purchases,
    state.suppliers,
    state.consignment_batches,
    state.expenses,
    state.credit_notes,
    shopSettings,
    periodLabel,
    startDateStr,
    endDateStr,
    currentShopId,
  ]);

  // Unified Audit Trail Logs (Immutable Read-Only View)
  const auditLogs: AuditLogEntry[] = useMemo(() => {
    return getSynthesizedAuditLogs({
      sales: state.sales || [],
      purchases: state.purchases || [],
      payments: state.payments || [],
      stockMovements: state.stock_movements || [],
      staffAssignmentLogs: state.staff_assignment_logs || [],
      expenses: state.expenses || [],
      bankAccounts: state.bank_accounts || [],
      cheques: state.cheques || [],
      businessPayments: state.business_payments || [],
      shopId: currentShopId,
      branches: state.branches || [],
      users: state.users || [],
    });
  }, [
    state.sales,
    state.purchases,
    state.payments,
    state.stock_movements,
    state.staff_assignment_logs,
    state.expenses,
    state.bank_accounts,
    state.cheques,
    state.business_payments,
    currentShopId,
    state.branches,
    state.users,
  ]);

  // Filtered Audit Logs based on category, search, and date
  const filteredAuditLogs = useMemo(() => {
    return auditLogs.filter((log) => {
      // Date filter
      if (startDateStr && log.timestamp.slice(0, 10) < startDateStr) return false;
      if (endDateStr && log.timestamp.slice(0, 10) > endDateStr) return false;

      // Category filter
      if (auditCategoryFilter !== 'all' && log.actionCategory !== auditCategoryFilter) {
        return false;
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesRef = log.reference.toLowerCase().includes(q);
        const matchesUser = log.userName.toLowerCase().includes(q);
        const matchesShop = log.shopName.toLowerCase().includes(q);
        const matchesLabel = log.actionLabel.toLowerCase().includes(q);
        const matchesDetails = log.details.toLowerCase().includes(q);
        return matchesRef || matchesUser || matchesShop || matchesLabel || matchesDetails;
      }

      return true;
    });
  }, [auditLogs, startDateStr, endDateStr, auditCategoryFilter, searchQuery]);

  // Filtered Sales in VAT Report
  const filteredVatSales = useMemo(() => {
    const list = (state.sales || []).filter((s) => {
      if (currentShopId && currentShopId !== 'all') {
        const matchesShop = s.shopId === currentShopId || (!s.shopId && currentShopId === 'branch_1');
        if (!matchesShop) return false;
      }
      const d = s.date || s.createdAt;
      if (startDateStr && d && d.slice(0, 10) < startDateStr) return false;
      if (endDateStr && d && d.slice(0, 10) > endDateStr) return false;
      return true;
    });

    if (!searchQuery.trim()) return list;
    const q = searchQuery.toLowerCase().trim();
    return list.filter(
      (s) =>
        s.invoiceNumber.toLowerCase().includes(q) ||
        (s.customerName && s.customerName.toLowerCase().includes(q)) ||
        (s.customerPhone && s.customerPhone.includes(q))
    );
  }, [state.sales, currentShopId, startDateStr, endDateStr, searchQuery]);

  // Filtered Suppliers in VAT Report
  const filteredSupplierSummaries = useMemo(() => {
    if (!searchQuery.trim()) return vatCalculation.supplierSummaries;
    const q = searchQuery.toLowerCase().trim();
    return vatCalculation.supplierSummaries.filter(
      (s) =>
        s.supplierName.toLowerCase().includes(q) ||
        s.trn.toLowerCase().includes(q)
    );
  }, [vatCalculation.supplierSummaries, searchQuery]);

  // Helper to download a PDF Blob safely
  const triggerVatPdfDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Handle PDF Export for NBR Return
  const handleExportVatPdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const blob = await generateVatReturnPdfBlob({
        result: vatCalculation,
        settings: shopSettings,
        shopName,
        shopCr,
        shopVatNumber,
        sales: state.sales || [],
      });
      triggerVatPdfDownload(
        blob,
        `bahrain_nbr_vat_return_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_').toLowerCase()}.pdf`
      );
      setNotification('Complete Bahrain NBR VAT Return PDF downloaded successfully!');
      setTimeout(() => setNotification(null), 3500);
    } catch (err) {
      console.error('Failed to export VAT PDF', err);
    } finally {
      setIsExportingPdf(false);
    }
  };

  // Handle Sales VAT Invoice(s) PDF Export
  const handleExportSalesVatInvoicesPdf = async (
    targetSales: Sale[] = filteredVatSales,
    invoiceRef?: string
  ) => {
    if (isExportingSalesVatPdf) return;
    setIsExportingSalesVatPdf(true);
    try {
      const blob = await generateSalesVatInvoicesPdfBlob({
        sales: targetSales,
        settings: shopSettings,
        periodLabel,
        shopName,
        shopCr,
        shopVatNumber,
        customers: state.customers || [],
        products: state.products || [],
        salesmen: state.salesmen || [],
        imeiPhones: state.imeiPhones || [],
        searchQuery: invoiceRef ? '' : searchQuery,
      });
      const safeRef = invoiceRef
        ? `sales_vat_invoice_${invoiceRef.replace(/[^a-zA-Z0-9_-]+/g, '_')}.pdf`
        : `sales_vat_invoices_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_').toLowerCase()}.pdf`;
      triggerVatPdfDownload(blob, safeRef);
      setNotification(
        invoiceRef
          ? `Sales VAT Invoice PDF (${invoiceRef}) downloaded!`
          : `Sales VAT Invoices PDF (${targetSales.length} invoices) downloaded!`
      );
      setTimeout(() => setNotification(null), 3500);
    } catch (err) {
      console.error('Failed to export Sales VAT Invoices PDF', err);
    } finally {
      setIsExportingSalesVatPdf(false);
    }
  };

  // Handle Output VAT Invoice(s) PDF Export
  const handleExportOutputVatInvoicesPdf = async (targetSales: Sale[] = filteredVatSales) => {
    if (isExportingOutputVatPdf) return;
    setIsExportingOutputVatPdf(true);
    try {
      const blob = await generateOutputVatInvoicesPdfBlob({
        sales: targetSales,
        result: vatCalculation,
        settings: shopSettings,
        periodLabel,
        shopName,
        shopCr,
        shopVatNumber,
        customers: state.customers || [],
        products: state.products || [],
        salesmen: state.salesmen || [],
        imeiPhones: state.imeiPhones || [],
        searchQuery,
      });
      triggerVatPdfDownload(
        blob,
        `output_vat_invoices_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_').toLowerCase()}.pdf`
      );
      setNotification(`Output VAT Invoices PDF (${targetSales.length} invoices) downloaded!`);
      setTimeout(() => setNotification(null), 3500);
    } catch (err) {
      console.error('Failed to export Output VAT Invoices PDF', err);
    } finally {
      setIsExportingOutputVatPdf(false);
    }
  };

  // Handle Excel (.xlsx) Export for VAT
  const handleExportVatExcel = () => {
    exportVatReportToExcel(
      vatCalculation,
      shopSettings,
      shopName || 'QUICK BILL',
      `bahrain_vat_return_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_').toLowerCase()}.xlsx`
    );
    setNotification('Multi-sheet Bahrain VAT Return Excel (.xlsx) downloaded!');
    setTimeout(() => setNotification(null), 3500);
  };

  // Handle Audit PDF Export
  const handleExportAuditPdf = async () => {
    if (isExportingAuditPdf) return;
    setIsExportingAuditPdf(true);
    try {
      const blob = await generateAuditLogsPdfBlob({
        logs: filteredAuditLogs,
        periodLabel,
        shopName,
        shopCr,
        categoryFilter: auditCategoryFilter,
        searchFilter: searchQuery,
        settings: shopSettings,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `audit_compliance_trail_${periodLabel.replace(/\s+/g, '_').toLowerCase()}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setNotification('Audit Trail A4 PDF downloaded successfully!');
      setTimeout(() => setNotification(null), 3500);
    } catch (err) {
      console.error('Failed to export Audit PDF', err);
    } finally {
      setIsExportingAuditPdf(false);
    }
  };

  // Handle Audit Excel (.xlsx) Export
  const handleExportAuditExcel = () => {
    exportAuditLogsToExcel({
      logs: filteredAuditLogs,
      periodLabel,
      shopName: shopName || 'QUICK BILL',
      settings: shopSettings,
      fileName: `audit_trail_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_').toLowerCase()}.xlsx`,
    });
    setNotification('System Audit Log Excel (.xlsx) downloaded!');
    setTimeout(() => setNotification(null), 3500);
  };

  // Save Recovery Override
  const handleSaveSupplierRecovery = (supplierId: string, override: PurchaseVatRecoveryOverride, customPercent = 100) => {
    saveVatRecoveryOverride(supplierId, override, customPercent);
    setRecoveryModalSupplier(null);
    setNotification('VAT Input Tax recovery status updated!');
    setTimeout(() => setNotification(null), 3000);
  };

  // Save Manual VAT Adjustment
  const handleCreateAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(adjAmount);
    if (isNaN(num) || num <= 0) {
      alert('Please enter a valid adjustment amount.');
      return;
    }
    const typeLabels = {
      output_vat_adjustment: 'Output Tax Adjustment (Sales)',
      input_vat_adjustment: 'Input Tax Adjustment (Purchases)',
      bad_debt_relief: 'Bad Debt Relief Claim',
      other_adjustment: 'Other Statutory VAT Adjustment',
    };

    const newAdj = saveVatManualAdjustment({
      date: new Date().toISOString().slice(0, 10),
      type: adjType,
      typeLabel: typeLabels[adjType],
      direction: adjDirection,
      amount: num,
      referenceNo: adjReference.trim() || `VAT-ADJ-${Date.now().toString().slice(-4)}`,
      reason: adjReason.trim() || 'Manual tax audit adjustment',
      recordedBy: activeUser?.name || 'Admin',
      shopId: currentShopId,
    });

    // Record in Audit Trail
    recordAuditEvent({
      userId: activeUser?.id,
      userName: activeUser?.name || 'Admin',
      userRole: activeUser?.role || 'admin',
      shopId: currentShopId,
      shopName,
      action: 'vat_adjustment',
      actionLabel: `VAT Adjustment: ${typeLabels[adjType]}`,
      actionCategory: 'vat_adjustments',
      reference: newAdj.referenceNo,
      amount: num,
      vatAmount: num,
      vatAdjustmentType: adjType === 'bad_debt_relief' ? 'bad_debt' : adjType === 'output_vat_adjustment' ? 'credit_note' : 'input_vat',
      vatImpact: adjDirection === 'increase_payable' ? num : -num,
      details: `${newAdj.reason} • Amount: ${formatBHD(num)} (${adjDirection === 'increase_payable' ? 'Payable +' : 'Credit -'})`,
    });

    setAdjustmentModalOpen(false);
    setAdjAmount('');
    setAdjReference('');
    setAdjReason('');
    setNotification('VAT Adjustment recorded and logged in Audit Trail!');
    setTimeout(() => setNotification(null), 3500);
  };

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Top Banner / Breadcrumb */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
              {activeTab === 'vat_report' ? <Calculator className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
                <span>{activeTab === 'vat_report' ? 'Bahrain VAT Report & Return' : 'System Audit & Compliance Log'}</span>
                {isVatEnabled && (
                  <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
                    VAT 10% Active
                  </span>
                )}
              </h1>
              <p className="text-xs text-slate-500">
                {shopName || 'Store'}{shopCr ? <> • CR: <span className="font-mono font-bold text-slate-700">{shopCr}</span></> : null}
                {isVatEnabled && shopVatNumber ? (
                  <> • TRN: <span className="font-mono font-bold text-slate-700">{shopVatNumber}</span></>
                ) : null}
              </p>
            </div>
          </div>
        </div>

        {/* Tab Switcher & Export Controls */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex rounded-xl bg-slate-200/80 p-1 border border-slate-300">
            {isVatEnabled && (
              <button
                type="button"
                onClick={() => setActiveTab('vat_report')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'vat_report'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>VAT Return Report</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('audit_log')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'audit_log'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>System Audit Log</span>
            </button>
          </div>

          {activeTab === 'vat_report' && isVatEnabled && (
            <>
              <button
                type="button"
                onClick={() => setAdjustmentModalOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs transition-colors shadow-xs cursor-pointer border border-amber-400"
                title="Record manual VAT adjustment, bad debt relief, or return correction"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>VAT Adjustment</span>
              </button>
              <button
                type="button"
                onClick={handleExportVatPdf}
                disabled={isExportingPdf}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-xs transition-colors shadow-xs cursor-pointer whitespace-nowrap"
                title="Download complete Bahrain NBR VAT return & audit schedule PDF"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isExportingPdf ? 'Exporting NBR...' : 'NBR Report PDF'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleExportSalesVatInvoicesPdf(filteredVatSales)}
                disabled={isExportingSalesVatPdf}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-xs transition-colors shadow-xs cursor-pointer whitespace-nowrap"
                title="Download complete Sales VAT Invoices PDF (all filtered invoices with itemized discounts, taxable base, VAT rate & totals)"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{isExportingSalesVatPdf ? 'Exporting...' : 'Sales VAT PDF'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleExportOutputVatInvoicesPdf(filteredVatSales)}
                disabled={isExportingOutputVatPdf}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white font-bold text-xs transition-colors shadow-xs cursor-pointer whitespace-nowrap"
                title="Download Output VAT Invoices PDF (invoice-level & item-level VAT breakdown)"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isExportingOutputVatPdf ? 'Exporting...' : 'Output VAT PDF'}</span>
              </button>
              <button
                type="button"
                onClick={handleExportVatExcel}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs transition-colors shadow-xs cursor-pointer whitespace-nowrap"
                title="Export full multi-sheet VAT workbook to Excel (.xlsx)"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Download Excel (.xlsx)</span>
              </button>
            </>
          )}

          {activeTab === 'audit_log' && (
            <>
              <button
                type="button"
                onClick={handleExportAuditPdf}
                disabled={isExportingAuditPdf}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-xs transition-colors shadow-xs cursor-pointer whitespace-nowrap"
                title="Download A4 System Audit Trail PDF"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isExportingAuditPdf ? 'Exporting...' : 'Download PDF (A4)'}</span>
              </button>
              <button
                type="button"
                onClick={handleExportAuditExcel}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs transition-colors shadow-xs cursor-pointer whitespace-nowrap"
                title="Export ALL filtered Audit Trail events to Excel (.xlsx)"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Download Excel (.xlsx)</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Notification Toast */}
      {notification && (
        <div className="bg-emerald-600 text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between shadow-xs animate-in fade-in">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4" />
            <span>{notification}</span>
          </div>
          <button type="button" onClick={() => setNotification(null)} className="text-emerald-200 hover:text-white">
            ✕
          </button>
        </div>
      )}

      {/* Date Filter & Search Strip */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Quick Date Range Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0 scrollbar-none text-xs">
            <span className="text-slate-400 font-bold uppercase text-[10px] mr-1 flex items-center gap-1">
              <Calendar className="w-3 h-3" /> Period:
            </span>
            {(
              [
                { id: 'today', label: 'Today' },
                { id: 'yesterday', label: 'Yesterday' },
                { id: 'this_week', label: 'This Week' },
                { id: 'this_month', label: 'This Month' },
                { id: 'last_month', label: 'Last Month' },
                { id: 'this_quarter', label: 'Quarter' },
                { id: 'this_year', label: 'Year' },
                { id: 'custom', label: 'Custom' },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setDateFilter(btn.id)}
                className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  dateFilter === btn.id
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>

          {/* Search Box */}
          <div className="relative w-full md:w-72 shrink-0">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={activeTab === 'vat_report' ? 'Search invoice, supplier, TRN...' : 'Search audit by user, reference...'}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-blue-500 focus:outline-hidden"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 text-xs font-bold"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* Custom Date Pickers when 'custom' selected */}
        {dateFilter === 'custom' && (
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 text-xs">
            <span className="font-bold text-slate-700">Custom Date Range:</span>
            <div className="flex items-center gap-2">
              <label className="text-slate-500 font-semibold">From:</label>
              <input
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="px-2.5 py-1 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono font-bold"
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-slate-500 font-semibold">To:</label>
              <input
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="px-2.5 py-1 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono font-bold"
              />
            </div>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* 1. VAT REPORT TAB CONTENT                                                 */}
      {/* ========================================================================= */}
      {activeTab === 'vat_report' && (
        <>
          {/* Check: Show VAT Report ONLY when VAT is enabled for that shop */}
          {!isVatEnabled ? (
            <div className="bg-amber-50 rounded-3xl border border-amber-300 p-8 text-center space-y-4 max-w-2xl mx-auto shadow-xs">
              <div className="w-14 h-14 bg-amber-100 text-amber-700 rounded-2xl flex items-center justify-center mx-auto border border-amber-200">
                <AlertCircle className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <h3 className="text-lg font-black text-amber-950">
                  VAT Reporting is Disabled for {shopName}
                </h3>
                <p className="text-xs text-amber-800 leading-relaxed">
                  VAT calculations, output tax, and input tax declarations are hidden because VAT is currently turned off for this shop branch in Settings.
                </p>
              </div>
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('audit_log')}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs transition-colors cursor-pointer"
                >
                  View System Audit Log
                </button>
                {onNavigateToSettings && (
                  <button
                    type="button"
                    onClick={onNavigateToSettings}
                    className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs transition-colors shadow-xs cursor-pointer"
                  >
                    Open VAT Settings
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Executive Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* 1. Output VAT (Sales) */}
                <div className="bg-white rounded-2xl border border-slate-200 p-4.5 shadow-xs space-y-2">
                  <div className="flex items-center justify-between text-slate-500 text-xs font-bold uppercase tracking-wider">
                    <span>Output VAT (Sales)</span>
                    <span className="p-1 rounded-lg bg-emerald-50 text-emerald-700">
                      <ArrowUpRight className="w-4 h-4" />
                    </span>
                  </div>
                  <div className="text-2xl font-black font-mono text-emerald-700">
                    {formatBHD(vatCalculation.netOutputVat)}
                  </div>
                  <div className="text-[11px] text-slate-500 flex justify-between border-t border-slate-100 pt-1.5">
                    <span>Taxable Sales (Net):</span>
                    <span className="font-mono font-bold text-slate-700">{formatBHD(vatCalculation.taxableSalesNet)}</span>
                  </div>
                </div>

                {/* 2. Total Input VAT Billed (Purchases) */}
                <div className="bg-white rounded-2xl border border-slate-200 p-4.5 shadow-xs space-y-2">
                  <div className="flex items-center justify-between text-slate-500 text-xs font-bold uppercase tracking-wider">
                    <span>Total Input VAT (Purchases)</span>
                    <span className="p-1 rounded-lg bg-blue-50 text-blue-700">
                      <ArrowDownRight className="w-4 h-4" />
                    </span>
                  </div>
                  <div className="text-2xl font-black font-mono text-blue-700">
                    {formatBHD(vatCalculation.totalInputVatBilled)}
                  </div>
                  <div className="text-[11px] text-slate-500 flex justify-between border-t border-slate-100 pt-1.5">
                    <span>Net Purchases Cost (Incl. Exp):</span>
                    <span className="font-mono font-bold text-slate-700">{formatBHD(vatCalculation.totalPurchasesNet)}</span>
                  </div>
                </div>

                {/* 3. Eligible Recoverable Input VAT */}
                <div className="bg-white rounded-2xl border border-slate-200 p-4.5 shadow-xs space-y-2">
                  <div className="flex items-center justify-between text-slate-500 text-xs font-bold uppercase tracking-wider">
                    <span>Eligible Recoverable VAT</span>
                    <span className="p-1 rounded-lg bg-indigo-50 text-indigo-700">
                      <Percent className="w-4 h-4" />
                    </span>
                  </div>
                  <div className="text-2xl font-black font-mono text-indigo-700">
                    {formatBHD(vatCalculation.eligibleRecoverableInputVat)}
                  </div>
                  <div className="text-[11px] text-slate-500 flex justify-between border-t border-slate-100 pt-1.5">
                    <span>Disallowed / Blocked:</span>
                    <span className="font-mono font-bold text-rose-600">-{formatBHD(vatCalculation.nonRecoverableInputVat)}</span>
                  </div>
                </div>

                {/* 4. Estimated Net VAT Position (Payable or Credit) */}
                <div
                  className={`rounded-2xl border p-4.5 shadow-xs space-y-2 ${
                    vatCalculation.position === 'payable'
                      ? 'bg-rose-50/80 border-rose-300'
                      : 'bg-emerald-50/80 border-emerald-300'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider">
                    <span className={vatCalculation.position === 'payable' ? 'text-rose-900' : 'text-emerald-900'}>
                      {vatCalculation.position === 'payable' ? 'Estimated Net VAT Payable' : 'Estimated Net VAT Credit'}
                    </span>
                    <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                      vatCalculation.position === 'payable' ? 'bg-rose-200 text-rose-950' : 'bg-emerald-200 text-emerald-950'
                    }`}>
                      {vatCalculation.position === 'payable' ? 'To NBR' : 'Refund / Credit'}
                    </span>
                  </div>
                  <div className={`text-2xl font-black font-mono ${
                    vatCalculation.position === 'payable' ? 'text-rose-700' : 'text-emerald-700'
                  }`}>
                    {formatBHD(Math.abs(vatCalculation.estimatedNetVat))}
                  </div>
                  <div className="text-[11px] text-slate-600 border-t border-slate-200 pt-1.5 flex justify-between">
                    <span>Prev Period Variance:</span>
                    <span className="font-mono font-bold">
                      {vatCalculation.previousPeriodComparison.variance >= 0 ? '+' : ''}
                      {formatBHD(vatCalculation.previousPeriodComparison.variance)}
                    </span>
                  </div>
                </div>
              </div>

              {/* VAT Return Sub-Tabs Switcher */}
              <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-2xl border border-slate-200 w-fit text-xs">
                {[
                  { id: 'overview', label: 'NBR Boxes & Supplier Audit' },
                  { id: 'sales_ledger', label: `Sales Output Ledger (${vatCalculation.salesVatLedger.length})` },
                  { id: 'input_ledger', label: `Input VAT Ledger (${vatCalculation.inputVatLedger.length})` },
                  { id: 'credit_notes', label: `Credit Notes & Adj (${vatCalculation.creditNoteLedger.length + vatCalculation.manualAdjustments.length})` },
                  { id: 'periodic', label: 'Monthly & Quarterly' },
                  { id: 'checklist', label: `NBR Pre-Filing Check (${vatCalculation.nbrChecklist.filter((c) => !c.passed).length} alerts)` },
                ].map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setVatSubTab(st.id as any)}
                    className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer whitespace-nowrap ${
                      vatSubTab === st.id
                        ? 'bg-white text-blue-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              {/* Statutory Note on Input VAT Recoverability & NBR Filing Notice */}
              <div className="p-3 bg-blue-50/80 border border-blue-200 rounded-xl text-xs text-blue-950 flex items-start gap-2.5">
                <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <div className="leading-relaxed">
                  <strong>Bahrain NBR Standard Preparation Return (Decree-Law No. 48 of 2018):</strong> Standard-rated (10%), zero-rated (0%), exempt, and out-of-scope supplies alongside PO, consignment, and VAT-eligible expenses are reconciled below. Export the NBR PDF or Excel workbook for manual submission on the official NBR portal.
                </div>
              </div>

              {vatSubTab === 'overview' && (
                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                      <Calculator className="w-4 h-4 text-blue-600" />
                      <span>Bahrain NBR VAT Return Return Boxes &amp; Tax Treatment Summary</span>
                    </h3>
                    <span className="text-[11px] font-mono text-slate-500">
                      Compared vs {vatCalculation.previousPeriodComparison.previousPeriodLabel}:{' '}
                      <strong>{formatBHD(vatCalculation.previousPeriodComparison.prevEstimatedNetVat)}</strong>
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                          <th className="py-2 px-3 w-20">NBR Box</th>
                          <th className="py-2 px-3">Supply / Deduction Classification</th>
                          <th className="py-2 px-3 text-right">Net Base (BHD)</th>
                          <th className="py-2 px-3 text-right">VAT Amount (BHD)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        <tr>
                          <td className="py-2 px-3 font-mono font-bold text-slate-700">Box 1</td>
                          <td className="py-2 px-3">Standard-Rated Domestic Sales ({vatCalculation.taxRate}%)</td>
                          <td className="py-2 px-3 text-right font-mono">{formatBHD(vatCalculation.taxableSalesNet)}</td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700">{formatBHD(vatCalculation.outputVatCollected)}</td>
                        </tr>
                        <tr>
                          <td className="py-2 px-3 font-mono font-bold text-slate-700">Box 2</td>
                          <td className="py-2 px-3">Zero-Rated Supplies (0%)</td>
                          <td className="py-2 px-3 text-right font-mono">{formatBHD(vatCalculation.zeroRatedSalesAmount)}</td>
                          <td className="py-2 px-3 text-right font-mono">0.000 BHD</td>
                        </tr>
                        <tr>
                          <td className="py-2 px-3 font-mono font-bold text-slate-700">Box 3</td>
                          <td className="py-2 px-3">Exempt Supplies</td>
                          <td className="py-2 px-3 text-right font-mono">{formatBHD(vatCalculation.exemptSalesAmount)}</td>
                          <td className="py-2 px-3 text-right font-mono">0.000 BHD</td>
                        </tr>
                        <tr>
                          <td className="py-2 px-3 font-mono font-bold text-slate-700">Box 3b</td>
                          <td className="py-2 px-3">Out-of-Scope Transactions</td>
                          <td className="py-2 px-3 text-right font-mono">{formatBHD(vatCalculation.outOfScopeSalesAmount)}</td>
                          <td className="py-2 px-3 text-right font-mono">0.000 BHD</td>
                        </tr>
                        <tr>
                          <td className="py-2 px-3 font-mono font-bold text-slate-700">Box 4</td>
                          <td className="py-2 px-3">Sales Refunds &amp; Credit Notes ({vatCalculation.salesRefundCount})</td>
                          <td className="py-2 px-3 text-right font-mono text-rose-600">-{formatBHD(vatCalculation.salesRefundNetAmount)}</td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-rose-600">-{formatBHD(vatCalculation.salesRefundVatCredit)}</td>
                        </tr>
                        <tr className="bg-emerald-50/70 font-bold">
                          <td className="py-2 px-3 font-mono">A</td>
                          <td className="py-2 px-3">Total Net Output VAT Due (A)</td>
                          <td className="py-2 px-3 text-right font-mono">{formatBHD(Math.max(0, vatCalculation.taxableSalesNet - vatCalculation.salesRefundNetAmount))}</td>
                          <td className="py-2 px-3 text-right font-mono text-emerald-800">{formatBHD(vatCalculation.netOutputVat)}</td>
                        </tr>
                        <tr>
                          <td className="py-2 px-3 font-mono font-bold text-slate-700">Box 5</td>
                          <td className="py-2 px-3">
                            Input Supplies (PO + Consignment + VAT Expenses {vatCalculation.expenseInputVatBilled > 0 ? `incl. ${formatBHD(vatCalculation.expenseInputVatBilled)} exp VAT` : ''})
                          </td>
                          <td className="py-2 px-3 text-right font-mono">{formatBHD(vatCalculation.totalPurchasesNet)}</td>
                          <td className="py-2 px-3 text-right font-mono text-blue-700">{formatBHD(vatCalculation.totalInputVatBilled)}</td>
                        </tr>
                        <tr>
                          <td className="py-2 px-3 font-mono font-bold text-slate-700">Box 6</td>
                          <td className="py-2 px-3">Blocked / Non-Recoverable Input Tax</td>
                          <td className="py-2 px-3 text-right font-mono">-</td>
                          <td className="py-2 px-3 text-right font-mono text-rose-600">-{formatBHD(vatCalculation.nonRecoverableInputVat)}</td>
                        </tr>
                        <tr className="bg-blue-50/70 font-bold">
                          <td className="py-2 px-3 font-mono">B</td>
                          <td className="py-2 px-3">Eligible Recoverable Input Tax (B)</td>
                          <td className="py-2 px-3 text-right font-mono">{formatBHD(vatCalculation.totalPurchasesNet)}</td>
                          <td className="py-2 px-3 text-right font-mono text-blue-800">{formatBHD(vatCalculation.eligibleRecoverableInputVat)}</td>
                        </tr>
                        <tr>
                          <td className="py-2 px-3 font-mono font-bold text-slate-700">Box 8</td>
                          <td className="py-2 px-3">Manual Adjustments &amp; Bad Debt Relief ({vatCalculation.manualAdjustments.length})</td>
                          <td className="py-2 px-3 text-right font-mono">-</td>
                          <td className="py-2 px-3 text-right font-mono font-bold">{formatBHD(vatCalculation.totalVatAdjustmentsImpact)}</td>
                        </tr>
                        <tr className={vatCalculation.position === 'payable' ? 'bg-rose-50 font-black' : 'bg-emerald-50 font-black'}>
                          <td className="py-2.5 px-3 font-mono">NET</td>
                          <td className="py-2.5 px-3">
                            {vatCalculation.position === 'payable' ? 'Estimated Net VAT Payable to NBR (A - B + C)' : 'Estimated Net VAT Credit Carry-Forward (A - B + C)'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">-</td>
                          <td className={`py-2.5 px-3 text-right font-mono text-sm ${vatCalculation.position === 'payable' ? 'text-rose-700' : 'text-emerald-700'}`}>
                            {formatBHD(vatCalculation.estimatedNetVat)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {vatSubTab === 'overview' && (
                <>
              {/* Supplier-wise Purchases / Input VAT Breakdown */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden space-y-3 p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-blue-600" />
                      <span>Supplier-wise Input VAT &amp; Recoverability Audit (PO + Consignment + VAT Expenses)</span>
                    </h3>
                    <p className="text-xs text-slate-500">
                      Total Input Base: {formatBHD(vatCalculation.totalPurchasesGross)} • Eligible Reclaimable VAT:{' '}
                      <strong className="text-indigo-700">{formatBHD(vatCalculation.eligibleRecoverableInputVat)}</strong>
                      {vatCalculation.consignmentPurchasesNet > 0 && (
                        <span>
                          {' '}• Incl. Consignment Net: <strong className="text-purple-700">{formatBHD(vatCalculation.consignmentPurchasesNet)}</strong>{' '}
                          (Input VAT: <strong className="text-purple-700">{formatBHD(vatCalculation.consignmentInputVatBilled)}</strong>)
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                        <th className="py-2.5 px-3">Supplier Name</th>
                        <th className="py-2.5 px-3 font-mono">TRN Number</th>
                        <th className="py-2.5 px-3 text-center">Status</th>
                        <th className="py-2.5 px-3 text-center">Docs</th>
                        <th className="py-2.5 px-3 text-right">Net Purchases</th>
                        <th className="py-2.5 px-3 text-right">Input VAT Billed</th>
                        <th className="py-2.5 px-3 text-center">Recovery Status</th>
                        <th className="py-2.5 px-3 text-right">Eligible VAT</th>
                        <th className="py-2.5 px-3 text-right">Disallowed VAT</th>
                        <th className="py-2.5 px-3 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredSupplierSummaries.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="py-6 text-center text-slate-400">
                            No purchases recorded for this period matching search criteria.
                          </td>
                        </tr>
                      ) : (
                        filteredSupplierSummaries.map((s) => (
                          <tr key={s.supplierId} className="hover:bg-slate-50 transition-colors">
                            <td className="py-2.5 px-3 font-bold text-slate-900">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span>{s.supplierName}</span>
                                {(s.sourceTypes || []).includes('consignment') && (
                                  <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 border border-purple-200 text-[9px] font-bold uppercase">
                                    Consignment
                                  </span>
                                )}
                                {(s.sourceTypes || []).includes('expense') && (
                                  <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 border border-indigo-200 text-[9px] font-bold uppercase">
                                    Expense VAT
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-slate-700 font-semibold">{s.trn}</td>
                            <td className="py-2.5 px-3 text-center">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                s.isRegistered
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                  : 'bg-amber-100 text-amber-800 border border-amber-200'
                              }`}>
                                {s.isRegistered ? 'Registered TRN' : 'Unregistered'}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-center font-bold text-slate-700">{s.purchaseCount}</td>
                            <td className="py-2.5 px-3 text-right font-mono text-slate-800">{formatBHD(s.netPurchases)}</td>
                            <td className="py-2.5 px-3 text-right font-mono text-blue-700 font-bold">{formatBHD(s.totalInputVat)}</td>
                            <td className="py-2.5 px-3 text-center">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                s.recoveryPercentage === 100
                                  ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                  : s.recoveryPercentage === 0
                                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                  : 'bg-purple-50 text-purple-700 border border-purple-200'
                              }`}>
                                {s.recoveryPercentage}% ({s.recoveryOverride === 'fully_recoverable' ? 'Eligible' : s.recoveryOverride === 'non_recoverable' ? 'Blocked' : 'Custom'})
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-indigo-700">{formatBHD(s.eligibleRecoverableVat)}</td>
                            <td className="py-2.5 px-3 text-right font-mono text-rose-600 font-semibold">{formatBHD(s.nonRecoverableVat)}</td>
                            <td className="py-2.5 px-3 text-center">
                              <button
                                type="button"
                                onClick={() => setRecoveryModalSupplier(s)}
                                className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[10px] transition-colors cursor-pointer"
                              >
                                Adjust
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
                </>
              )}

              {(vatSubTab === 'overview' || vatSubTab === 'sales_ledger') && (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden space-y-3 p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                      <FileText className="w-4 h-4 text-emerald-600" />
                      <span>Sales &amp; Output VAT Schedule ({filteredVatSales.length} Invoices)</span>
                    </h3>
                    <p className="text-xs text-slate-500">
                      Total Output Tax Collected: <strong className="text-emerald-700">{formatBHD(vatCalculation.outputVatCollected)}</strong>
                      {vatCalculation.salesRefundCount > 0 && (
                        <span> • Returns / Credit Notes: <strong className="text-rose-600">-{formatBHD(vatCalculation.salesRefundVatCredit)}</strong></span>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => handleExportSalesVatInvoicesPdf(filteredVatSales)}
                      disabled={isExportingSalesVatPdf}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-bold cursor-pointer"
                      title="Download Sales VAT Invoices PDF for all matching invoices"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{isExportingSalesVatPdf ? 'Exporting...' : 'Sales VAT Invoices PDF'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportOutputVatInvoicesPdf(filteredVatSales)}
                      disabled={isExportingOutputVatPdf}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-xs font-bold cursor-pointer"
                      title="Download Output VAT Invoice-Level & Item-Level Breakdown PDF"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{isExportingOutputVatPdf ? 'Exporting...' : 'Output VAT PDF'}</span>
                    </button>
                    {filteredVatSales.length > 50 && (
                      <button
                        type="button"
                        onClick={() => setShowAllVatSales((v) => !v)}
                        className="px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                      >
                        {showAllVatSales ? 'Show First 50' : `Show All ${filteredVatSales.length} Invoices`}
                      </button>
                    )}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Invoice No.</th>
                        <th className="py-2.5 px-3">Customer</th>
                        <th className="py-2.5 px-3 text-center">Status</th>
                        <th className="py-2.5 px-3 text-center">Payment</th>
                        <th className="py-2.5 px-3 text-right">Taxable Net</th>
                        <th className="py-2.5 px-3 text-center">VAT Rate</th>
                        <th className="py-2.5 px-3 text-right">Output VAT</th>
                        <th className="py-2.5 px-3 text-right">Total (Incl. VAT)</th>
                        <th className="py-2.5 px-3 text-center">VAT PDF</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredVatSales.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="py-6 text-center text-slate-400">
                            No sales invoices found for this period.
                          </td>
                        </tr>
                      ) : (
                        (showAllVatSales ? filteredVatSales : filteredVatSales.slice(0, 50)).map((sale) => {
                          const saleNetTaxable = Math.max(
                            0,
                            Number(
                              (
                                (Number(sale.subtotal) || 0) -
                                Math.max(0, Number(sale.discount) || 0)
                              ).toFixed(3)
                            )
                          );
                          const saleVatMeta = resolveSaleVatPresentation(sale, state.settings);
                          const rowVatRate = saleVatMeta.isVatApplied
                            ? saleVatMeta.taxRatePercent || normalizeVatRatePercent(sale.taxRate) || vatCalculation.taxRate
                            : 0;
                          return (
                          <tr key={sale.id} className="hover:bg-slate-50 transition-colors">
                            <td className="py-2.5 px-3 font-mono text-slate-600">{sale.date || sale.createdAt?.slice(0, 10)}</td>
                            <td className="py-2.5 px-3 font-mono font-bold text-blue-600">
                              {onPrintInvoice ? (
                                <button
                                  type="button"
                                  onClick={() => onPrintInvoice(sale)}
                                  className="hover:underline cursor-pointer"
                                >
                                  {sale.invoiceNumber}
                                </button>
                              ) : (
                                sale.invoiceNumber
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-semibold text-slate-800">{sale.customerName || 'Walk-in'}</td>
                            <td className="py-2.5 px-3 text-center">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                sale.status === 'refunded'
                                  ? 'bg-rose-100 text-rose-800'
                                  : sale.dueAmount > 0
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}>
                                {sale.status === 'refunded' ? 'Refunded / Void' : sale.dueAmount > 0 ? 'Partial Due' : 'Paid'}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-center font-bold text-slate-600 uppercase text-[10px]">
                              {sale.paymentMethod?.replace('_', ' ') || 'cash'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-slate-800">{formatBHD(saleNetTaxable)}</td>
                            <td className="py-2.5 px-3 text-center font-bold text-slate-600">{rowVatRate}%</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700">
                              {formatBHD(sale.taxAmount || 0)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                              {formatBHD(sale.grandTotal)}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <button
                                type="button"
                                onClick={() => handleExportSalesVatInvoicesPdf([sale], sale.invoiceNumber)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-[10px] transition-colors cursor-pointer"
                                title={`Download Sales VAT Invoice PDF for ${sale.invoiceNumber}`}
                              >
                                <Download className="w-3 h-3" />
                                <span>PDF</span>
                              </button>
                            </td>
                          </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
              )}

              {vatSubTab === 'input_ledger' && (
                <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-3">
                  <h3 className="text-sm font-black text-slate-900">
                    Input VAT Document Ledger (Purchases, Consignment &amp; VAT Expenses) — {vatCalculation.inputVatLedger.length} Entries
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                          <th className="py-2 px-3">Date</th>
                          <th className="py-2 px-3">Source</th>
                          <th className="py-2 px-3">Reference</th>
                          <th className="py-2 px-3">Supplier / Payee</th>
                          <th className="py-2 px-3 font-mono">TRN</th>
                          <th className="py-2 px-3 text-right">Net Cost</th>
                          <th className="py-2 px-3 text-right">Input VAT</th>
                          <th className="py-2 px-3 text-right">Recoverable</th>
                          <th className="py-2 px-3 text-right">Disallowed</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {vatCalculation.inputVatLedger.length === 0 ? (
                          <tr>
                            <td colSpan={9} className="py-6 text-center text-slate-400">
                              No input VAT documents recorded in this period.
                            </td>
                          </tr>
                        ) : (
                          vatCalculation.inputVatLedger.map((r) => (
                            <tr key={r.id} className="hover:bg-slate-50">
                              <td className="py-2 px-3 font-mono text-slate-600">{r.date}</td>
                              <td className="py-2 px-3 font-bold text-slate-700">{r.sourceType}</td>
                              <td className="py-2 px-3 font-mono font-bold text-blue-700">{r.reference}</td>
                              <td className="py-2 px-3 font-semibold text-slate-800">{r.supplierName}</td>
                              <td className="py-2 px-3 font-mono text-slate-600">{r.supplierTrn || '-'}</td>
                              <td className="py-2 px-3 text-right font-mono">{formatBHD(r.netAmount)}</td>
                              <td className="py-2 px-3 text-right font-mono text-blue-700">{formatBHD(r.inputVat)}</td>
                              <td className="py-2 px-3 text-right font-mono font-bold text-indigo-700">{formatBHD(r.recoverableVat)}</td>
                              <td className="py-2 px-3 text-right font-mono text-rose-600">{formatBHD(r.nonRecoverableVat)}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {vatSubTab === 'credit_notes' && (
                <div className="space-y-4">
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-3">
                    <h3 className="text-sm font-black text-slate-900">
                      Credit Notes &amp; Refund Output VAT Credits ({vatCalculation.creditNoteLedger.length})
                    </h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                            <th className="py-2 px-3">Date</th>
                            <th className="py-2 px-3">Type</th>
                            <th className="py-2 px-3">Reference</th>
                            <th className="py-2 px-3">Original Invoice</th>
                            <th className="py-2 px-3">Customer</th>
                            <th className="py-2 px-3 text-right">Net Credit</th>
                            <th className="py-2 px-3 text-right">VAT Credit</th>
                            <th className="py-2 px-3">Reason</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {vatCalculation.creditNoteLedger.length === 0 ? (
                            <tr>
                              <td colSpan={8} className="py-6 text-center text-slate-400">
                                No refunded invoices or credit notes recorded in this period.
                              </td>
                            </tr>
                          ) : (
                            vatCalculation.creditNoteLedger.map((cn) => (
                              <tr key={cn.id} className="hover:bg-slate-50">
                                <td className="py-2 px-3 font-mono text-slate-600">{cn.date}</td>
                                <td className="py-2 px-3 font-bold text-rose-700">{cn.source}</td>
                                <td className="py-2 px-3 font-mono font-bold text-slate-800">{cn.reference}</td>
                                <td className="py-2 px-3 font-mono text-blue-700">{cn.originalInvoice || '-'}</td>
                                <td className="py-2 px-3 font-semibold">{cn.customerName}</td>
                                <td className="py-2 px-3 text-right font-mono">{formatBHD(cn.netAmount)}</td>
                                <td className="py-2 px-3 text-right font-mono font-bold text-rose-700">-{formatBHD(cn.vatCredit)}</td>
                                <td className="py-2 px-3 text-slate-600">{cn.reason}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-black text-slate-900">
                        Manual VAT Adjustments &amp; Bad Debt Relief ({vatCalculation.manualAdjustments.length})
                      </h3>
                      <button
                        type="button"
                        onClick={() => setAdjustmentModalOpen(true)}
                        className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs cursor-pointer"
                      >
                        + Add Adjustment
                      </button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                            <th className="py-2 px-3">Date</th>
                            <th className="py-2 px-3">Type</th>
                            <th className="py-2 px-3">Ref</th>
                            <th className="py-2 px-3 text-right">Impact on Payable</th>
                            <th className="py-2 px-3">Recorded By</th>
                            <th className="py-2 px-3">Reason</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {vatCalculation.manualAdjustments.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="py-6 text-center text-slate-400">
                                No manual VAT adjustments recorded for this period.
                              </td>
                            </tr>
                          ) : (
                            vatCalculation.manualAdjustments.map((adj) => (
                              <tr key={adj.id}>
                                <td className="py-2 px-3 font-mono">{adj.date}</td>
                                <td className="py-2 px-3 font-bold">{adj.typeLabel}</td>
                                <td className="py-2 px-3 font-mono">{adj.referenceNo}</td>
                                <td className={`py-2 px-3 text-right font-mono font-bold ${adj.direction === 'increase_payable' ? 'text-rose-700' : 'text-emerald-700'}`}>
                                  {adj.direction === 'increase_payable' ? '+' : '-'}{formatBHD(adj.amount)}
                                </td>
                                <td className="py-2 px-3">{adj.recordedBy}</td>
                                <td className="py-2 px-3 text-slate-600">{adj.reason}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {vatSubTab === 'periodic' && (
                <div className="grid grid-cols-1 gap-5">
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-3">
                    <h3 className="text-sm font-black text-slate-900">Quarterly NBR VAT Summary ({vatCalculation.quarterlyVatSummary.length} Quarters)</h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                            <th className="py-2 px-3">Quarter</th>
                            <th className="py-2 px-3 text-right">Taxable Sales Net</th>
                            <th className="py-2 px-3 text-right">Output VAT</th>
                            <th className="py-2 px-3 text-right">Refund Credit</th>
                            <th className="py-2 px-3 text-right">Net Output VAT</th>
                            <th className="py-2 px-3 text-right">Recoverable Input</th>
                            <th className="py-2 px-3 text-right">Net VAT Payable</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {vatCalculation.quarterlyVatSummary.map((q) => (
                            <tr key={q.periodKey} className="hover:bg-slate-50">
                              <td className="py-2 px-3 font-bold text-slate-900">{q.label}</td>
                              <td className="py-2 px-3 text-right font-mono">{formatBHD(q.taxableSalesNet)}</td>
                              <td className="py-2 px-3 text-right font-mono text-emerald-700">{formatBHD(q.outputVat)}</td>
                              <td className="py-2 px-3 text-right font-mono text-rose-600">-{formatBHD(q.refundVatCredit)}</td>
                              <td className="py-2 px-3 text-right font-mono font-bold">{formatBHD(q.netOutputVat)}</td>
                              <td className="py-2 px-3 text-right font-mono text-blue-700">{formatBHD(q.recoverableInputVat)}</td>
                              <td className="py-2 px-3 text-right font-mono font-black">{formatBHD(q.netVatPayable)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-3">
                    <h3 className="text-sm font-black text-slate-900">Monthly NBR VAT Breakdown ({vatCalculation.monthlyVatSummary.length} Months)</h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                            <th className="py-2 px-3">Month</th>
                            <th className="py-2 px-3 text-right">Taxable Sales Net</th>
                            <th className="py-2 px-3 text-right">Output VAT</th>
                            <th className="py-2 px-3 text-right">Refund Credit</th>
                            <th className="py-2 px-3 text-right">Net Output VAT</th>
                            <th className="py-2 px-3 text-right">Recoverable Input</th>
                            <th className="py-2 px-3 text-right">Net VAT Payable</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {vatCalculation.monthlyVatSummary.map((m) => (
                            <tr key={m.periodKey} className="hover:bg-slate-50">
                              <td className="py-2 px-3 font-mono font-bold text-slate-900">{m.label}</td>
                              <td className="py-2 px-3 text-right font-mono">{formatBHD(m.taxableSalesNet)}</td>
                              <td className="py-2 px-3 text-right font-mono text-emerald-700">{formatBHD(m.outputVat)}</td>
                              <td className="py-2 px-3 text-right font-mono text-rose-600">-{formatBHD(m.refundVatCredit)}</td>
                              <td className="py-2 px-3 text-right font-mono font-bold">{formatBHD(m.netOutputVat)}</td>
                              <td className="py-2 px-3 text-right font-mono text-blue-700">{formatBHD(m.recoverableInputVat)}</td>
                              <td className="py-2 px-3 text-right font-mono font-black">{formatBHD(m.netVatPayable)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {vatSubTab === 'checklist' && (
                <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-3">
                  <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-blue-600" />
                    <span>Bahrain NBR Pre-Filing Validation Checklist</span>
                  </h3>
                  <div className="space-y-2.5">
                    {vatCalculation.nbrChecklist.map((item) => (
                      <div
                        key={item.id}
                        className={`p-3.5 rounded-xl border flex items-start gap-3 text-xs ${
                          item.passed
                            ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                            : item.severity === 'error'
                            ? 'bg-rose-50/80 border-rose-300 text-rose-950'
                            : 'bg-amber-50/80 border-amber-300 text-amber-950'
                        }`}
                      >
                        {item.passed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <AlertTriangle className={`w-4 h-4 shrink-0 mt-0.5 ${item.severity === 'error' ? 'text-rose-600' : 'text-amber-600'}`} />
                        )}
                        <div>
                          <div className="font-bold">{item.label}</div>
                          <div className="text-[11px] opacity-85 mt-0.5">{item.detail}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* ========================================================================= */}
      {/* 2. SYSTEM AUDIT LOG TAB CONTENT                                           */}
      {/* ========================================================================= */}
      {activeTab === 'audit_log' && (
        <div className="space-y-4">
          {/* Read-Only Compliance Notice */}
          <div className="p-3 bg-slate-900 text-slate-100 rounded-xl text-xs flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                <strong>Read-Only Immutable Audit Trail:</strong> Financial, inventory, bank, cheque, and VAT compliance events cannot be edited or deleted.
              </span>
            </div>
            <span className="text-[11px] font-mono text-slate-300 whitespace-nowrap">
              {filteredAuditLogs.length} Verified Events
            </span>
          </div>

          {/* Audit Action Category Filters */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none text-xs">
            <span className="text-slate-400 font-bold uppercase text-[10px] mr-1 flex items-center gap-1 shrink-0">
              <Filter className="w-3 h-3" /> Category:
            </span>
            {(
              [
                { id: 'all', label: 'All Actions' },
                { id: 'sales', label: 'Sales' },
                { id: 'purchases', label: 'Purchases' },
                { id: 'invoice_edits', label: 'Invoice Edits' },
                { id: 'returns_refunds', label: 'Returns & Refunds' },
                { id: 'payments', label: 'Payments & Expenses' },
                { id: 'bank_accounts', label: 'Bank Accounts' },
                { id: 'cheques_pdc', label: 'Cheques & PDC' },
                { id: 'stock_adjustments', label: 'Stock Adjustments' },
                { id: 'vat_adjustments', label: 'VAT Adjustments' },
              ] as const
            ).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setAuditCategoryFilter(cat.id)}
                className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  auditCategoryFilter === cat.id
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Audit Trail Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-blue-600" />
                  <span>Compliance &amp; Operational Audit Trail</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Showing {filteredAuditLogs.length} verified transaction events in selected period (full filtered set exported to PDF &amp; Excel)
                </p>
              </div>
              {filteredAuditLogs.length > 100 && (
                <button
                  type="button"
                  onClick={() => setShowAllAuditRows((v) => !v)}
                  className="px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer shrink-0"
                >
                  {showAllAuditRows ? 'Show Latest 100' : `Show All ${filteredAuditLogs.length} Events`}
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                    <th className="py-2.5 px-3">Date &amp; Time</th>
                    <th className="py-2.5 px-3">User &amp; Role</th>
                    <th className="py-2.5 px-3">Shop Branch</th>
                    <th className="py-2.5 px-3">Action</th>
                    <th className="py-2.5 px-3">Reference No.</th>
                    <th className="py-2.5 px-3 text-right">Amount (BHD)</th>
                    <th className="py-2.5 px-3 text-right">VAT Impact</th>
                    <th className="py-2.5 px-3">Before / After &amp; Audit Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAuditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        No audit events recorded for this period matching criteria.
                      </td>
                    </tr>
                  ) : (
                    (showAllAuditRows ? filteredAuditLogs : filteredAuditLogs.slice(0, 100)).map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                          {log.dateTime}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-slate-900">{log.userName}</div>
                          <div className="text-[10px] text-slate-400 uppercase font-semibold">
                            {log.userRole || 'staff'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-700 whitespace-nowrap">
                          {log.shopName}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            log.actionCategory === 'sales'
                              ? 'bg-emerald-100 text-emerald-800'
                              : log.actionCategory === 'purchases'
                              ? 'bg-blue-100 text-blue-800'
                              : log.actionCategory === 'bank_accounts'
                              ? 'bg-indigo-100 text-indigo-800'
                              : log.actionCategory === 'cheques_pdc'
                              ? 'bg-purple-100 text-purple-800'
                              : log.actionCategory === 'returns_refunds'
                              ? 'bg-rose-100 text-rose-800'
                              : log.actionCategory === 'vat_adjustments'
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-slate-100 text-slate-800'
                          }`}>
                            {log.actionLabel}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold text-blue-600">
                          {log.reference}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-800">
                          {typeof log.amount === 'number' ? formatBHD(log.amount) : '-'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold">
                          {typeof log.vatImpact === 'number' && log.vatImpact !== 0 ? (
                            <span className={log.vatImpact > 0 ? 'text-emerald-700' : 'text-rose-600'}>
                              {log.vatImpact > 0 ? `+${formatBHD(log.vatImpact)}` : formatBHD(log.vatImpact)}
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 max-w-sm break-words space-y-1">
                          {(log.beforeValue || log.afterValue) && (
                            <div className="text-[10px] font-mono bg-slate-100 border border-slate-200 rounded px-1.5 py-0.5 text-slate-800">
                              <span className="text-slate-500">{log.beforeValue || 'N/A'}</span>
                              <span className="mx-1 text-blue-600 font-bold">→</span>
                              <span className="font-bold">{log.afterValue || 'N/A'}</span>
                            </div>
                          )}
                          <div>{log.details}</div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: ADJUST SUPPLIER RECOVERY STATUS                                   */}
      {/* ========================================================================= */}
      {recoveryModalSupplier && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4 animate-in fade-in">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="text-base font-black text-slate-900">
                VAT Recovery Status: {recoveryModalSupplier.supplierName}
              </h3>
              <button
                type="button"
                onClick={() => setRecoveryModalSupplier(null)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <div className="text-xs text-slate-600 space-y-2">
              <p>
                <strong>Supplier TRN:</strong> <span className="font-mono">{recoveryModalSupplier.trn}</span>
              </p>
              <p>
                <strong>Total Input VAT on Invoices:</strong>{' '}
                <span className="font-mono font-bold text-blue-700">{formatBHD(recoveryModalSupplier.totalInputVat)}</span>
              </p>
            </div>

            <div className="space-y-2 pt-2">
              <label className="text-xs font-bold text-slate-700 block">Select VAT Recoverability Rule:</label>
              <button
                type="button"
                onClick={() => handleSaveSupplierRecovery(recoveryModalSupplier.supplierId, 'fully_recoverable', 100)}
                className="w-full text-left p-3 rounded-xl border border-slate-200 hover:border-blue-500 hover:bg-blue-50/50 transition-colors cursor-pointer text-xs space-y-0.5"
              >
                <div className="font-bold text-blue-700">100% Eligible Business Input Tax</div>
                <div className="text-[11px] text-slate-500">Full VAT amount is reclaimable on the tax return.</div>
              </button>

              <button
                type="button"
                onClick={() => handleSaveSupplierRecovery(recoveryModalSupplier.supplierId, 'non_recoverable', 0)}
                className="w-full text-left p-3 rounded-xl border border-slate-200 hover:border-rose-500 hover:bg-rose-50/50 transition-colors cursor-pointer text-xs space-y-0.5"
              >
                <div className="font-bold text-rose-700">0% Non-Recoverable / Blocked</div>
                <div className="text-[11px] text-slate-500">Unregistered supplier, personal use, or statutory blocked expense.</div>
              </button>

              <button
                type="button"
                onClick={() => handleSaveSupplierRecovery(recoveryModalSupplier.supplierId, 'custom', 50)}
                className="w-full text-left p-3 rounded-xl border border-slate-200 hover:border-purple-500 hover:bg-purple-50/50 transition-colors cursor-pointer text-xs space-y-0.5"
              >
                <div className="font-bold text-purple-700">50% Partial Apportionment</div>
                <div className="text-[11px] text-slate-500">Mixed business/private use or partial exempt apportionment.</div>
              </button>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setRecoveryModalSupplier(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: RECORD VAT MANUAL ADJUSTMENT                                       */}
      {/* ========================================================================= */}
      {adjustmentModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateAdjustment}
            className="bg-white rounded-3xl p-6 max-w-lg w-full shadow-2xl space-y-4 animate-in fade-in"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Plus className="w-4 h-4 text-amber-600" />
                <span>Record VAT Adjustment &amp; Audit Entry</span>
              </h3>
              <button
                type="button"
                onClick={() => setAdjustmentModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Adjustment Type:</label>
                <select
                  value={adjType}
                  onChange={(e) => setAdjType(e.target.value as any)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
                >
                  <option value="output_vat_adjustment">Output Tax Adjustment (Sales / Credit Note)</option>
                  <option value="input_vat_adjustment">Input Tax Adjustment (Purchases / Debit Note)</option>
                  <option value="bad_debt_relief">Bad Debt Relief Claim (Unpaid Customer Debt)</option>
                  <option value="other_adjustment">Other Statutory Tax Adjustment</option>
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Effect on Tax Payable to NBR:</label>
                <div className="grid grid-cols-2 gap-2">
                  <label className={`p-2.5 rounded-xl border text-center font-bold cursor-pointer transition-colors ${
                    adjDirection === 'decrease_payable' ? 'bg-emerald-50 border-emerald-400 text-emerald-800' : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}>
                    <input
                      type="radio"
                      name="adjDir"
                      checked={adjDirection === 'decrease_payable'}
                      onChange={() => setAdjDirection('decrease_payable')}
                      className="hidden"
                    />
                    <span>Decrease Payable (Tax Credit -)</span>
                  </label>
                  <label className={`p-2.5 rounded-xl border text-center font-bold cursor-pointer transition-colors ${
                    adjDirection === 'increase_payable' ? 'bg-rose-50 border-rose-400 text-rose-800' : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}>
                    <input
                      type="radio"
                      name="adjDir"
                      checked={adjDirection === 'increase_payable'}
                      onChange={() => setAdjDirection('increase_payable')}
                      className="hidden"
                    />
                    <span>Increase Payable (Tax Due +)</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Adjustment Amount (BHD):</label>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  required
                  placeholder="e.g. 15.000"
                  value={adjAmount}
                  onChange={(e) => setAdjAmount(e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold text-sm"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Reference Document / Note #:</label>
                <input
                  type="text"
                  placeholder="e.g. CN-2026-0042 or NBR-CORR-01"
                  value={adjReference}
                  onChange={(e) => setAdjReference(e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Reason &amp; Statutory Justification:</label>
                <textarea
                  rows={2}
                  required
                  placeholder="Reason for tax correction or bad debt relief under Bahrain VAT regulations..."
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjustmentModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold shadow-xs"
              >
                Record Adjustment
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
