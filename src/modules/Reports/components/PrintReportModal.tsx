import React, { useState } from 'react';
import {
  Printer,
  X,
  Download,
  FileText,
  CheckCircle2,
  Calendar,
  Building2,
  TrendingUp,
  ShoppingBag,
  Receipt,
  Users,
  Truck,
  Wrench,
  Smartphone,
  Layers,
  CreditCard,
  Scale,
  DollarSign,
  AlertCircle,
  Percent,
} from 'lucide-react';
import { Sale, Expense, PurchaseOrder, Customer, Supplier, RepairTicket, Product, CreditNote } from '../../../types';
import { useStorage } from '../../../hooks/useStorage';
import { formatBHD, getSaleRevenue, getSaleCost } from '../../../services/storage';
import { formatDateTime12h } from '../../../utils/dateUtils';

interface PrintReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  periodLabel: string;
  dateFilter: string;
  customStartDate?: string;
  customEndDate?: string;
  searchFilter?: string;
  activeReportTab: string;
  sales: Sale[];
  expenses: Expense[];
  purchases: PurchaseOrder[];
  customers: Customer[];
  suppliers: Supplier[];
  repairs: RepairTicket[];
  products: Product[];
  imeiRecords?: any[];
  creditNotes?: CreditNote[];
}

export const PrintReportModal: React.FC<PrintReportModalProps> = ({
  isOpen,
  onClose,
  periodLabel,
  dateFilter,
  customStartDate,
  customEndDate,
  searchFilter = '',
  activeReportTab,
  sales,
  expenses,
  purchases,
  customers,
  suppliers,
  repairs,
  products,
  imeiRecords = [],
  creditNotes = [],
}) => {
  const { state, storage } = useStorage();
  const canViewCostAndProfit = storage.hasSpecialPermission('viewProfitAndCost');

  // Print customization options
  const [includeTables, setIncludeTables] = useState<boolean>(true);
  const [includeAnalytics, setIncludeAnalytics] = useState<boolean>(true);
  const [reportScope, setReportScope] = useState<'full' | 'focused'>('full');
  const [tableLimit, setTableLimit] = useState<'all' | '20'>('all');
  const [showPdfHint, setShowPdfHint] = useState<boolean>(false);

  if (!isOpen) return null;

  // Metadata & Shop Information
  const storeName = state.settings.shopName || state.settings.storeName || '';
  const crNumber = state.settings.crNumber || '';
  const vatNumber = state.settings.vatEnabled !== false ? (state.settings.vatNumber || '') : 'Exempt / Non-VAT';
  const address = state.settings.address || state.settings.location || '';
  const phone = state.settings.phone || '';
  const email = state.settings.email || '';

  const now = new Date();
  const printTimestamp = now.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }) + ' ' + now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });

  const reportDocNumber = `REP-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(Math.floor(1000 + Math.random() * 9000))}`;

  // 1. Sales Calculations (excluding refunded/voided invoices, deducting period credit notes)
  const activeSales = sales.filter((s) => s.status !== 'refunded');
  const grossSalesBeforeCredits = activeSales.reduce((acc, s) => acc + getSaleRevenue(s), 0);
  const totalCreditNotesAmount = (creditNotes || []).reduce((acc, cn) => acc + (Number(cn.amount) || 0), 0);
  const totalRevenue = Math.max(0, grossSalesBeforeCredits - totalCreditNotesAmount);
  const totalCost = activeSales.reduce((acc, s) => acc + getSaleCost(s), 0);
  const grossProfit = totalRevenue - totalCost;
  const grossMargin = totalRevenue > 0 ? (grossProfit / totalRevenue) * 100 : 0;
  const salesPaid = activeSales.reduce((acc, s) => acc + (s.paidAmount || 0), 0);
  const salesDue = activeSales.reduce((acc, s) => acc + (s.dueAmount || 0), 0);
  const totalDiscount = activeSales.reduce((acc, s) => acc + (s.discount || 0), 0);
  const totalItemsSold = activeSales.reduce((acc, s) => {
    return acc + (s.items || []).reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  }, 0);

  // 2. Purchase Calculations
  const totalPurchases = purchases.reduce((acc, p) => acc + (p.grandTotal || 0), 0);
  const purchasesPaid = purchases.reduce((acc, p) => acc + (p.paidAmount || 0), 0);
  const purchasesDue = purchases.reduce((acc, p) => acc + (p.dueAmount || 0), 0);

  // 3. Expense Calculations
  const periodExpenses = expenses.reduce((acc, e) => acc + (e.amount || 0), 0);
  const netProfit = grossProfit - periodExpenses;
  const netMargin = totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : 0;

  // Expense categories breakdown
  const expenseCategoryMap: Record<string, { label: string; amount: number; count: number }> = {};
  expenses.forEach((e) => {
    const cat = e.category || 'other';
    if (!expenseCategoryMap[cat]) {
      const labels: Record<string, string> = {
        rent: 'Shop Rent',
        electricity_water: 'EWA Electricity & Water',
        utilities: 'Utilities & Telecom',
        salaries: 'Staff Salaries & Advances',
        shop_supplies: 'Shop Supplies & Paper',
        supplies: 'Office Supplies',
        hospitality: 'Customer Hospitality & Tea',
        tea_hospitality: 'Tea & Hospitality',
        cr_fees: 'CR & Govt Fees',
        tools_equipment: 'Workshop Tools & Gear',
        marketing: 'Marketing & Ads',
        maintenance: 'Shop Maintenance',
        other: 'General Operational',
      };
      expenseCategoryMap[cat] = {
        label: labels[cat] || cat.replace('_', ' ').toUpperCase(),
        amount: 0,
        count: 0,
      };
    }
    expenseCategoryMap[cat].amount += e.amount || 0;
    expenseCategoryMap[cat].count += 1;
  });

  const expenseCategoriesList = Object.values(expenseCategoryMap).sort((a, b) => b.amount - a.amount);

  // 4. Customer Due Calculations
  const totalCustomerDue = customers.reduce(
    (acc, c) => acc + (c.dueBalance ?? c.balanceDue ?? 0),
    0
  );
  const customersWithDue = customers.filter(
    (c) => (c.dueBalance ?? c.balanceDue ?? 0) > 0
  );

  // 5. Supplier Due Calculations
  const totalSupplierDue = suppliers.reduce(
    (acc, s) => acc + (s.dueBalance ?? s.balanceDue ?? 0),
    0
  );
  const suppliersWithDue = suppliers.filter(
    (s) => (s.dueBalance ?? s.balanceDue ?? 0) > 0
  );

  // 6. Repair Calculations
  const totalRepairsCount = repairs.length;
  const repairsCompleted = repairs.filter(
    (r) => r.status === 'completed' || r.status === 'delivered'
  ).length;
  const repairsPending = repairs.filter(
    (r) => r.status === 'pending' || r.status === 'in_progress'
  ).length;
  const totalRepairRevenue = repairs.reduce((acc, r) => acc + (r.cost || r.total || 0), 0);

  // 7. Inventory Calculations
  const totalCatalogSkus = products.length;
  const inventoryCostValuation = products.reduce(
    (acc, p) => acc + (p.costPrice || p.purchasePrice || 0) * (p.stock || p.quantity || 0),
    0
  );
  const inventoryRetailValuation = products.reduce(
    (acc, p) => acc + (p.sellingPrice || p.price || 0) * (p.stock || p.quantity || 0),
    0
  );
  const potentialInventoryMargin = inventoryRetailValuation - inventoryCostValuation;
  const lowStockCount = products.filter(
    (p) => (p.stock || p.quantity || 0) <= (p.minStockAlert || 2) && (p.stock || p.quantity || 0) > 0
  ).length;
  const outOfStockCount = products.filter((p) => (p.stock || p.quantity || 0) <= 0).length;

  // 8. IMEI Calculations
  const totalTrackedImeis = imeiRecords.length;
  const inStockImeis = imeiRecords.filter((i) => i.status === 'in_stock' || !i.status).length;
  const soldImeis = imeiRecords.filter((i) => i.status === 'sold').length;

  // 9. Category Breakdown for Sales
  const categoryMap: Record<string, { label: string; revenue: number; count: number }> = {
    phones: { label: 'Mobile Phones', revenue: 0, count: 0 },
    accessories: { label: 'Accessories', revenue: 0, count: 0 },
    spare_parts: { label: 'Spare Parts', revenue: 0, count: 0 },
    services: { label: 'Repairs & Services', revenue: 0, count: 0 },
  };
  sales.forEach((s) => {
    (s.items || []).forEach((item) => {
      const cat = item.category || 'accessories';
      if (!categoryMap[cat]) {
        categoryMap[cat] = {
          label: cat.charAt(0).toUpperCase() + cat.slice(1).replace('_', ' '),
          revenue: 0,
          count: 0,
        };
      }
      categoryMap[cat].revenue += item.total || 0;
      categoryMap[cat].count += item.quantity || 1;
    });
  });
  const categorySalesList = Object.values(categoryMap).filter((c) => c.revenue > 0 || c.count > 0);

  // 10. Payment Methods Breakdown
  const paymentMap: Record<string, { label: string; amount: number; count: number }> = {
    benefit_pay: { label: 'BenefitPay (QR / Mobile IBAN)', amount: 0, count: 0 },
    cash: { label: 'Cash in Shop Till', amount: 0, count: 0 },
    card: { label: 'Debit / Credit POS Card', amount: 0, count: 0 },
    customer_credit: { label: 'Customer Account Credit / Due', amount: 0, count: 0 },
  };
  sales.forEach((s) => {
    const pm = s.paymentMethod || 'cash';
    if (!paymentMap[pm]) {
      paymentMap[pm] = {
        label: pm.replace('_', ' ').toUpperCase(),
        amount: 0,
        count: 0,
      };
    }
    paymentMap[pm].amount += s.paidAmount || s.grandTotal || 0;
    paymentMap[pm].count += 1;
  });
  const paymentMethodsList = Object.values(paymentMap).filter((p) => p.amount > 0 || p.count > 0);

  // Rows limiter for detailed tables
  const displayedSales = tableLimit === '20' ? sales.slice(0, 20) : sales;
  const displayedPurchases = tableLimit === '20' ? purchases.slice(0, 20) : purchases;
  const displayedExpenses = tableLimit === '20' ? expenses.slice(0, 20) : expenses;
  const displayedCustomersDue = tableLimit === '20' ? customersWithDue.slice(0, 20) : customersWithDue;

  const handlePrint = () => {
    window.print();
  };

  const handleSavePdf = () => {
    setShowPdfHint(true);
    setTimeout(() => {
      window.print();
    }, 200);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 print:p-0 print:bg-white print:static print:inset-auto print:overflow-visible">
      {/* Container Modal (Hidden in Print, replaced by #printable-report) */}
      <div className="bg-slate-100 rounded-3xl shadow-2xl border border-slate-300 w-full max-w-5xl max-h-[96vh] flex flex-col overflow-hidden print:border-none print:shadow-none print:max-w-none print:max-h-none print:w-full print:bg-white print:rounded-none">

        {/* Modal Controls Header - NO PRINT */}
        <div className="bg-white px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0 print:hidden">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-100">
              <Printer className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900">
                Print Report &amp; Save PDF
              </h2>
              <p className="text-xs text-slate-500">
                A4-ready ERP business report for {periodLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSavePdf}
              className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs"
            >
              <Download className="w-4 h-4" />
              <span>Save as PDF</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs"
            >
              <Printer className="w-4 h-4" />
              <span>Print A4 Report</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Customization Options Bar - NO PRINT */}
        <div className="bg-slate-50 px-6 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0 print:hidden">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-600">Report Scope:</span>
              <select
                value={reportScope}
                onChange={(e) => setReportScope(e.target.value as any)}
                className="bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="full">Full Comprehensive Audit (Sections 1-14)</option>
                <option value="focused">Focused Executive Summary</option>
              </select>
            </div>

            <label className="flex items-center gap-1.5 cursor-pointer font-medium text-slate-700 select-none">
              <input
                type="checkbox"
                checked={includeAnalytics}
                onChange={(e) => setIncludeAnalytics(e.target.checked)}
                className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-blue-500"
              />
              <span>Include Visual Charts &amp; Analytics</span>
            </label>

            <label className="flex items-center gap-1.5 cursor-pointer font-medium text-slate-700 select-none">
              <input
                type="checkbox"
                checked={includeTables}
                onChange={(e) => setIncludeTables(e.target.checked)}
                className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-blue-500"
              />
              <span>Include Detailed Ledgers</span>
            </label>

            {includeTables && (
              <div className="flex items-center gap-1.5 text-slate-600">
                <span>Rows:</span>
                <select
                  value={tableLimit}
                  onChange={(e) => setTableLimit(e.target.value as any)}
                  className="bg-white border border-slate-300 rounded-md px-2 py-0.5 text-xs font-medium"
                >
                  <option value="all">All Rows</option>
                  <option value="20">Top 20 Recent</option>
                </select>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 text-slate-500 font-mono text-[11px]">
            <span>Active: {periodLabel}</span>
            {searchFilter && (
              <span className="bg-amber-100 text-amber-800 px-2 py-0.5 rounded-md font-bold">
                Search: &ldquo;{searchFilter}&rdquo;
              </span>
            )}
          </div>
        </div>

        {/* Browser PDF Hint Banner - NO PRINT */}
        {showPdfHint && (
          <div className="bg-blue-600 text-white px-6 py-2.5 text-xs flex items-center justify-between gap-3 animate-in fade-in duration-150 print:hidden">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-blue-200 shrink-0" />
              <span>
                <strong>Tip for Saving PDF:</strong> In the browser print dialog, set <strong>Destination</strong> to &ldquo;Save as PDF&rdquo;, <strong>Paper size</strong> to &ldquo;A4&rdquo;, and enable <strong>Background graphics</strong>.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowPdfHint(false)}
              className="text-blue-200 hover:text-white text-[11px] underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Document Scroll Preview / Printable A4 Canvas */}
        <div className="overflow-y-auto p-4 sm:p-8 flex justify-center bg-slate-200/80 print:p-0 print:bg-white print:overflow-visible">

          {/* Actual Printable Document Container */}
          <div
            id="printable-report"
            className="bg-white text-slate-900 w-full max-w-[210mm] min-h-[297mm] p-6 sm:p-8 shadow-lg border border-slate-300 print:shadow-none print:border-none print:p-0 print:m-0 print:w-full print:max-w-none text-xs"
            style={{ fontFamily: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif" }}
          >
            {/* 1. SHOP NAME, CONTACT INFO & REPORT DATE */}
            <div className="border-b-2 border-slate-900 pb-4 mb-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-3">
                    {state.settings.logoUrl ? (
                      <img
                        src={state.settings.logoUrl}
                        alt={storeName}
                        className="h-10 w-auto max-w-[120px] object-contain rounded p-0.5 border border-slate-200"
                      />
                    ) : (
                      <span className="w-2.5 h-6 bg-blue-600 rounded-xs inline-block"></span>
                    )}
                    <h1 className="text-xl font-black tracking-tight text-slate-900 uppercase">
                      {storeName}
                    </h1>
                  </div>
                  <p className="text-[11px] text-slate-600 font-semibold mt-0.5">
                    Mobile Phone Sales, Repair Management &amp; Stock Inventory ERP
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 max-w-md leading-relaxed">
                    {address}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 mt-1 font-mono">
                    <span>Tel: {phone}</span>
                    <span>•</span>
                    <span>Email: {email}</span>
                  </div>
                </div>

                <div className="sm:text-right bg-slate-50 p-3 rounded-xl border border-slate-200 shrink-0">
                  <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                    Official Business Report
                  </div>
                  <div className="text-xs font-black font-mono text-blue-700 mt-0.5">
                    {reportDocNumber}
                  </div>
                  <div className="text-[11px] text-slate-600 mt-1 font-mono">
                    Date: <strong>{printTimestamp}</strong>
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                    CR: {crNumber} | VAT: {vatNumber}
                  </div>
                </div>
              </div>
            </div>

            {/* 2. SELECTED REPORTING PERIOD & PARAMETERS BANNER */}
            <div className="bg-slate-100/80 border border-slate-200 rounded-xl p-3 mb-5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-blue-600 shrink-0" />
                <span className="text-slate-600 font-semibold">Reporting Period:</span>
                <strong className="text-slate-900 font-bold font-mono bg-white px-2 py-0.5 rounded border border-slate-200">
                  {periodLabel}
                </strong>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-mono text-slate-600">
                {customStartDate && customEndDate && (
                  <span>Range: {customStartDate} to {customEndDate}</span>
                )}
                {searchFilter && (
                  <span className="text-amber-800 font-bold bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                    Filter: &ldquo;{searchFilter}&rdquo;
                  </span>
                )}
                <span className="bg-slate-200/80 px-2 py-0.5 rounded font-bold text-slate-700">
                  Currency: Bahraini Dinar (BHD)
                </span>
              </div>
            </div>

            {/* 3 & 4 & 5. EXECUTIVE FINANCIAL OVERVIEW (Sales vs COGS vs Expenses) */}
            <div className="mb-5 report-avoid-break">
              <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-slate-200">
                <h3 className="font-black text-xs uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-blue-600" />
                  <span>Executive Financial Performance &amp; Profitability</span>
                </h3>
                <span className="text-[10px] text-slate-500 font-mono">Figures for Selected Period</span>
              </div>

              <div className={`grid grid-cols-2 ${canViewCostAndProfit ? 'sm:grid-cols-4' : 'sm:grid-cols-2'} gap-2.5`}>
                {/* Gross Revenue */}
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                  <div className="text-[10px] uppercase font-bold text-slate-500">Net Sales Revenue</div>
                  <div className="text-base font-black font-mono text-slate-900 mt-1">
                    {formatBHD(totalRevenue)}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    {sales.length} orders ({totalItemsSold} pcs)
                    {totalCreditNotesAmount > 0 && (
                      <div className="text-[9.5px] font-mono font-bold text-rose-700">
                        Gross: {formatBHD(grossSalesBeforeCredits)} • CN: -{formatBHD(totalCreditNotesAmount)}
                      </div>
                    )}
                  </div>
                </div>

                {/* Total COGS */}
                {canViewCostAndProfit && (
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                    <div className="text-[10px] uppercase font-bold text-slate-500">Cost of Goods (COGS)</div>
                    <div className="text-base font-black font-mono text-slate-700 mt-1">
                      {formatBHD(totalCost)}
                    </div>
                    <div className="text-[10px] text-slate-500 mt-0.5">Direct item costs</div>
                  </div>
                )}

                {/* Gross Profit */}
                {canViewCostAndProfit && (
                  <div className="p-3 bg-emerald-50/50 rounded-xl border border-emerald-200">
                    <div className="text-[10px] uppercase font-bold text-emerald-800">Gross Profit (Margin)</div>
                    <div className="text-base font-black font-mono text-emerald-700 mt-1">
                      {formatBHD(grossProfit)}
                    </div>
                    <div className="text-[10px] font-bold text-emerald-700 mt-0.5 font-mono">
                      Margin: {grossMargin.toFixed(1)}%
                    </div>
                  </div>
                )}

                {/* Net Profit */}
                {canViewCostAndProfit && (
                  <div className={`p-3 rounded-xl border ${netProfit >= 0 ? 'bg-blue-50/50 border-blue-200' : 'bg-rose-50/50 border-rose-200'}`}>
                    <div className={`text-[10px] uppercase font-bold ${netProfit >= 0 ? 'text-blue-800' : 'text-rose-800'}`}>
                      Net Profit (After Expenses)
                    </div>
                    <div className={`text-base font-black font-mono mt-1 ${netProfit >= 0 ? 'text-blue-700' : 'text-rose-700'}`}>
                      {formatBHD(netProfit)}
                    </div>
                    <div className="text-[10px] text-slate-500 mt-0.5 font-mono">
                      Net Margin: {netMargin.toFixed(1)}%
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 4 & 5. PURCHASES & EXPENSES SUMMARIES */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5 report-avoid-break">
              {/* Purchase Summary */}
              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200 mb-2">
                  <h4 className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                    <ShoppingBag className="w-3.5 h-3.5 text-purple-600" />
                    <span>Purchase Summary (Procurement)</span>
                  </h4>
                  <span className="font-mono font-bold text-purple-700">{purchases.length} POs</span>
                </div>
                <div className="space-y-1.5 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Total Purchases Invoiced:</span>
                    <strong className="font-mono font-bold text-slate-900">{formatBHD(totalPurchases)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Total Paid to Suppliers:</span>
                    <span className="font-mono font-semibold text-emerald-700">{formatBHD(purchasesPaid)}</span>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-slate-200">
                    <span className="text-slate-700 font-bold">Period Supplier Due Added:</span>
                    <strong className="font-mono font-bold text-amber-700">{formatBHD(purchasesDue)}</strong>
                  </div>
                </div>
              </div>

              {/* Expense Summary */}
              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200 mb-2">
                  <h4 className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                    <Receipt className="w-3.5 h-3.5 text-rose-600" />
                    <span>Operating Expenses Summary</span>
                  </h4>
                  <span className="font-mono font-bold text-rose-700">{expenses.length} Vouchers</span>
                </div>
                <div className="space-y-1.5 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Total Period Overheads:</span>
                    <strong className="font-mono font-bold text-rose-700">{formatBHD(periodExpenses)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Top Expense Category:</span>
                    <span className="font-semibold text-slate-800 truncate max-w-[160px]">
                      {expenseCategoriesList[0]?.label || 'None recorded'}
                    </span>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-slate-200">
                    <span className="text-slate-700 font-bold">Active Expense Cost Centers:</span>
                    <span className="font-mono font-bold text-slate-800">{expenseCategoriesList.length} Categories</span>
                  </div>
                </div>
              </div>
            </div>

            {/* 6, 7, 8, 9, 10. OPERATIONAL AUDIT MODULES (Customer Due, Supplier Due, Repairs, Inventory, IMEI) */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 mb-5 report-avoid-break">
              {/* 6. Customer Due */}
              <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                <div className="text-[10px] uppercase font-bold text-rose-700 flex items-center gap-1">
                  <Users className="w-3 h-3 text-rose-600" />
                  <span>Customer Due</span>
                </div>
                <div className="text-sm font-black font-mono text-rose-900 mt-1">
                  {formatBHD(totalCustomerDue)}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  {customersWithDue.length} accounts with balance
                </div>
              </div>

              {/* 7. Supplier Due */}
              <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                <div className="text-[10px] uppercase font-bold text-amber-700 flex items-center gap-1">
                  <Truck className="w-3 h-3 text-amber-600" />
                  <span>Supplier Due</span>
                </div>
                <div className="text-sm font-black font-mono text-amber-900 mt-1">
                  {formatBHD(totalSupplierDue)}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  {suppliersWithDue.length} payable accounts
                </div>
              </div>

              {/* 8. Repairs */}
              <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                <div className="text-[10px] uppercase font-bold text-blue-700 flex items-center gap-1">
                  <Wrench className="w-3 h-3 text-blue-600" />
                  <span>Repairs</span>
                </div>
                <div className="text-sm font-black font-mono text-slate-900 mt-1">
                  {totalRepairsCount} Jobs
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  {repairsCompleted} completed ({formatBHD(totalRepairRevenue)})
                </div>
              </div>

              {/* 9. Inventory Stock */}
              <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                <div className="text-[10px] uppercase font-bold text-indigo-700 flex items-center gap-1">
                  <Layers className="w-3 h-3 text-indigo-600" />
                  <span>{canViewCostAndProfit ? 'Stock Valuation' : 'Stock Retail Value'}</span>
                </div>
                <div className="text-sm font-black font-mono text-slate-900 mt-1">
                  {formatBHD(canViewCostAndProfit ? inventoryCostValuation : inventoryRetailValuation)}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  {totalCatalogSkus} SKUs{canViewCostAndProfit ? ` (Retail: ${formatBHD(inventoryRetailValuation)})` : ''}
                </div>
              </div>

              {/* 10. IMEI Tracking */}
              <div className="col-span-2 sm:col-span-1 p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                <div className="text-[10px] uppercase font-bold text-emerald-700 flex items-center gap-1">
                  <Smartphone className="w-3 h-3 text-emerald-600" />
                  <span>IMEI Tracking</span>
                </div>
                <div className="text-sm font-black font-mono text-emerald-900 mt-1">
                  {inStockImeis} In Stock
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  {soldImeis} sold / {totalTrackedImeis} tracked
                </div>
              </div>
            </div>

            {/* 11. EXISTING CHARTS & ANALYTICS VISUALIZERS (Print-Safe Layout) */}
            {includeAnalytics && (
              <div className="mb-5 report-avoid-break">
                <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-slate-200">
                  <h3 className="font-black text-xs uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
                    <TrendingUp className="w-3.5 h-3.5 text-blue-600" />
                    <span>Visual Analytics &amp; Breakdown Distribution</span>
                  </h3>
                  <span className="text-[10px] text-slate-500">Period Ratios</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {/* Category Revenue Distribution */}
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                    <div className="text-[11px] font-bold text-slate-800 mb-2 flex items-center justify-between">
                      <span>Sales by Category</span>
                      <span className="font-mono text-[10px] text-slate-500">{totalItemsSold} pcs</span>
                    </div>
                    <div className="space-y-1.5">
                      {categorySalesList.map((cat, idx) => {
                        const pct = totalRevenue > 0 ? (cat.revenue / totalRevenue) * 100 : 0;
                        return (
                          <div key={idx} className="text-[10px]">
                            <div className="flex justify-between font-medium text-slate-700 mb-0.5">
                              <span>{cat.label}</span>
                              <span className="font-mono font-bold">{formatBHD(cat.revenue)} ({pct.toFixed(0)}%)</span>
                            </div>
                            <div className="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
                              <div
                                className="bg-blue-600 h-1.5 rounded-full"
                                style={{ width: `${Math.min(100, Math.max(5, pct))}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                      {categorySalesList.length === 0 && (
                        <div className="text-[10px] text-slate-400 italic py-2">No category sales in period</div>
                      )}
                    </div>
                  </div>

                  {/* Payment Method Channels */}
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                    <div className="text-[11px] font-bold text-slate-800 mb-2 flex items-center justify-between">
                      <span>Payment Channels</span>
                      <span className="font-mono text-[10px] text-slate-500">Bahrain Rails</span>
                    </div>
                    <div className="space-y-1.5">
                      {paymentMethodsList.map((pm, idx) => {
                        const pct = totalRevenue > 0 ? (pm.amount / totalRevenue) * 100 : 0;
                        return (
                          <div key={idx} className="text-[10px]">
                            <div className="flex justify-between font-medium text-slate-700 mb-0.5">
                              <span className="truncate max-w-[110px]">{pm.label}</span>
                              <span className="font-mono font-bold">{formatBHD(pm.amount)} ({pct.toFixed(0)}%)</span>
                            </div>
                            <div className="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
                              <div
                                className="bg-emerald-600 h-1.5 rounded-full"
                                style={{ width: `${Math.min(100, Math.max(5, pct))}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                      {paymentMethodsList.length === 0 && (
                        <div className="text-[10px] text-slate-400 italic py-2">No payments in period</div>
                      )}
                    </div>
                  </div>

                  {/* Purchases vs Sales Trade Flow */}
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                    <div className="text-[11px] font-bold text-slate-800 mb-2 flex items-center justify-between">
                      <span>Trade Balance &amp; Dues</span>
                      <span className="font-mono text-[10px] text-slate-500">Liquidity</span>
                    </div>
                    <div className="space-y-2 text-[10px]">
                      <div>
                        <div className="flex justify-between text-slate-600">
                          <span>Sales vs Purchases:</span>
                          <span className="font-mono font-bold text-slate-900">
                            {formatBHD(totalRevenue)} vs {formatBHD(totalPurchases)}
                          </span>
                        </div>
                        <div className="flex justify-between text-slate-600 mt-1">
                          <span>Cash In vs Cash Out:</span>
                          <span className="font-mono font-bold text-slate-900">
                            {formatBHD(salesPaid)} vs {formatBHD(purchasesPaid)}
                          </span>
                        </div>
                      </div>
                      <div className="pt-1.5 border-t border-slate-200">
                        <div className="flex justify-between font-semibold">
                          <span>Net Trade Position:</span>
                          <span className={`font-mono font-bold ${totalRevenue >= totalPurchases ? 'text-emerald-700' : 'text-amber-700'}`}>
                            {totalRevenue >= totalPurchases ? '+' : ''}{formatBHD(totalRevenue - totalPurchases)}
                          </span>
                        </div>
                        <div className="flex justify-between text-slate-500 mt-0.5">
                          <span>Receivables / Payables:</span>
                          <span className="font-mono font-semibold text-slate-700">
                            {formatBHD(totalCustomerDue)} / {formatBHD(totalSupplierDue)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 12. DETAILED TABLES (Where Appropriate) */}
            {includeTables && (
              <div className="space-y-4 mb-5">
                {/* 12a. Period Sales Invoices */}
                {displayedSales.length > 0 && (
                  <div className="report-avoid-break">
                    <div className="flex items-center justify-between pb-1 mb-1.5 border-b border-slate-200">
                      <h4 className="font-bold text-xs text-slate-900">
                        Sales Transactions Ledger ({displayedSales.length} of {sales.length})
                      </h4>
                      <span className="text-[10px] text-slate-500 font-mono">BHD</span>
                    </div>
                    <table className="w-full text-left border-collapse text-[10px]">
                      <thead>
                        <tr className="border-b border-slate-300 bg-slate-100/80 text-slate-700 font-bold">
                          <th className="py-1 px-1.5">Date &amp; Time</th>
                          <th className="py-1 px-1.5">Invoice #</th>
                          <th className="py-1 px-1.5">Customer</th>
                          <th className="py-1 px-1.5">Payment</th>
                          <th className="py-1 px-1.5 text-right">Items</th>
                          <th className="py-1 px-1.5 text-right">Total</th>
                          <th className="py-1 px-1.5 text-right">Paid</th>
                          <th className="py-1 px-1.5 text-right">Due</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {displayedSales.map((s, idx) => (
                          <tr key={s.id || idx} className="hover:bg-slate-50">
                            <td className="py-1 px-1.5 font-mono text-slate-600 whitespace-nowrap">
                              {formatDateTime12h(s.date || s.createdAt)}
                            </td>
                            <td className="py-1 px-1.5 font-mono font-bold text-slate-900">
                              {s.invoiceNumber}
                              {s.invoiceType === 'repair' && (
                                <span className="ml-1 px-1 py-0.2 rounded text-[8.5px] font-bold uppercase bg-purple-100 text-purple-800 border border-purple-200">
                                  REPAIR{s.repairTicketNumber ? ` • ${s.repairTicketNumber}` : ''}
                                </span>
                              )}
                            </td>
                            <td className="py-1 px-1.5 font-semibold text-slate-800 truncate max-w-[140px]">
                              {s.customerName || 'Walk-in Customer'}
                            </td>
                            <td className="py-1 px-1.5 capitalize text-slate-600">
                              <div>{s.paymentMethod?.replace('_', ' ')}</div>
                              {s.paymentMethod === 'card' && s.settlementDate && (
                                <div className="text-[8.5px] font-mono text-slate-500">
                                  Settled: {s.settlementDate}
                                </div>
                              )}
                              {s.paymentMethod === 'card' && Boolean(s.cardFeeAmount && s.cardFeeAmount > 0) && (
                                <div className="text-[8.5px] font-mono text-rose-600">
                                  Fee: -{formatBHD(s.cardFeeAmount)}
                                </div>
                              )}
                            </td>
                            <td className="py-1 px-1.5 text-right font-mono">
                              {(s.items || []).reduce((sum, item) => sum + (item.quantity || 1), 0)}
                            </td>
                            <td className="py-1 px-1.5 text-right font-mono font-bold text-slate-900">
                              {formatBHD(s.grandTotal)}
                            </td>
                            <td className="py-1 px-1.5 text-right font-mono text-emerald-700">
                              {formatBHD(s.paidAmount || 0)}
                            </td>
                            <td className="py-1 px-1.5 text-right font-mono font-bold text-amber-700">
                              {formatBHD(s.dueAmount || 0)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t-2 border-slate-300 font-bold bg-slate-50">
                          <td colSpan={5} className="py-1 px-1.5 text-slate-700">
                            Subtotal for Period Sales ({displayedSales.length} records):
                          </td>
                          <td className="py-1 px-1.5 text-right font-mono text-slate-900">
                            {formatBHD(displayedSales.reduce((acc, s) => acc + s.grandTotal, 0))}
                          </td>
                          <td className="py-1 px-1.5 text-right font-mono text-emerald-700">
                            {formatBHD(displayedSales.reduce((acc, s) => acc + (s.paidAmount || 0), 0))}
                          </td>
                          <td className="py-1 px-1.5 text-right font-mono text-amber-700">
                            {formatBHD(displayedSales.reduce((acc, s) => acc + (s.dueAmount || 0), 0))}
                          </td>
                        </tr>
                        {creditNotes.length > 0 && (
                          <>
                            <tr className="border-t border-rose-200 bg-rose-50/60 text-rose-800 font-bold">
                              <td colSpan={5} className="py-1 px-1.5">
                                Less: Credit Notes ({creditNotes.length}) — {creditNotes.map((cn) => `${cn.creditNoteNumber} (${formatBHD(cn.amount)})`).join(', ')}
                              </td>
                              <td className="py-1 px-1.5 text-right font-mono">
                                -{formatBHD(totalCreditNotesAmount)}
                              </td>
                              <td colSpan={2} />
                            </tr>
                            <tr className="border-t border-slate-400 bg-slate-100 font-black text-slate-950">
                              <td colSpan={5} className="py-1 px-1.5">
                                Net Period Sales Total (After Credit Notes):
                              </td>
                              <td className="py-1 px-1.5 text-right font-mono">
                                {formatBHD(Math.max(0, displayedSales.reduce((acc, s) => acc + s.grandTotal, 0) - totalCreditNotesAmount))}
                              </td>
                              <td colSpan={2} />
                            </tr>
                          </>
                        )}
                      </tfoot>
                    </table>
                  </div>
                )}

                {/* 12b. Period Purchase Orders Table */}
                {displayedPurchases.length > 0 && (
                  <div className="report-avoid-break pt-2">
                    <div className="flex items-center justify-between pb-1 mb-1.5 border-b border-slate-200">
                      <h4 className="font-bold text-xs text-slate-900">
                        Purchase Orders Ledger ({displayedPurchases.length} of {purchases.length})
                      </h4>
                      <span className="text-[10px] text-slate-500 font-mono">BHD</span>
                    </div>
                    <table className="w-full text-left border-collapse text-[10px]">
                      <thead>
                        <tr className="border-b border-slate-300 bg-slate-100/80 text-slate-700 font-bold">
                          <th className="py-1 px-1.5">Date &amp; Time</th>
                          <th className="py-1 px-1.5">PO #</th>
                          <th className="py-1 px-1.5">Supplier</th>
                          <th className="py-1 px-1.5">Invoice #</th>
                          <th className="py-1 px-1.5">Status</th>
                          <th className="py-1 px-1.5 text-right">Total</th>
                          <th className="py-1 px-1.5 text-right">Paid</th>
                          <th className="py-1 px-1.5 text-right">Due</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {displayedPurchases.map((p, idx) => (
                          <tr key={p.id || idx} className="hover:bg-slate-50">
                            <td className="py-1 px-1.5 font-mono text-slate-600 whitespace-nowrap">
                              {formatDateTime12h(p.date || p.createdAt)}
                            </td>
                            <td className="py-1 px-1.5 font-mono font-bold text-slate-900">
                              {p.purchaseNumber}
                            </td>
                            <td className="py-1 px-1.5 font-semibold text-slate-800 truncate max-w-[140px]">
                              {p.supplierName || p.supplier || 'Direct Supplier'}
                            </td>
                            <td className="py-1 px-1.5 font-mono text-slate-600">
                              {p.supplierInvoiceNo || '-'}
                            </td>
                            <td className="py-1 px-1.5 capitalize text-slate-600 font-semibold">
                              {p.paymentStatus || 'paid'}
                            </td>
                            <td className="py-1 px-1.5 text-right font-mono font-bold text-slate-900">
                              {formatBHD(p.grandTotal)}
                            </td>
                            <td className="py-1 px-1.5 text-right font-mono text-emerald-700">
                              {formatBHD(p.paidAmount || 0)}
                            </td>
                            <td className="py-1 px-1.5 text-right font-mono font-bold text-amber-700">
                              {formatBHD(p.dueAmount || 0)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t-2 border-slate-300 font-bold bg-slate-50">
                          <td colSpan={5} className="py-1 px-1.5 text-slate-700">
                            Subtotal for Period Purchases ({displayedPurchases.length} records):
                          </td>
                          <td className="py-1 px-1.5 text-right font-mono text-slate-900">
                            {formatBHD(displayedPurchases.reduce((acc, p) => acc + p.grandTotal, 0))}
                          </td>
                          <td className="py-1 px-1.5 text-right font-mono text-emerald-700">
                            {formatBHD(displayedPurchases.reduce((acc, p) => acc + (p.paidAmount || 0), 0))}
                          </td>
                          <td className="py-1 px-1.5 text-right font-mono text-amber-700">
                            {formatBHD(displayedPurchases.reduce((acc, p) => acc + (p.dueAmount || 0), 0))}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}

                {/* 12c. Period Expenses Table */}
                {displayedExpenses.length > 0 && (
                  <div className="report-avoid-break pt-2">
                    <div className="flex items-center justify-between pb-1 mb-1.5 border-b border-slate-200">
                      <h4 className="font-bold text-xs text-slate-900">
                        Operational Expenses Ledger ({displayedExpenses.length} of {expenses.length})
                      </h4>
                      <span className="text-[10px] text-slate-500 font-mono">BHD</span>
                    </div>
                    <table className="w-full text-left border-collapse text-[10px]">
                      <thead>
                        <tr className="border-b border-slate-300 bg-slate-100/80 text-slate-700 font-bold">
                          <th className="py-1 px-1.5">Date</th>
                          <th className="py-1 px-1.5">Voucher #</th>
                          <th className="py-1 px-1.5">Category</th>
                          <th className="py-1 px-1.5">Title / Description</th>
                          <th className="py-1 px-1.5">Paid Via</th>
                          <th className="py-1 px-1.5 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {displayedExpenses.map((e, idx) => (
                          <tr key={e.id || idx} className="hover:bg-slate-50">
                            <td className="py-1 px-1.5 font-mono text-slate-600 whitespace-nowrap">
                              {formatDateTime12h(e.date)}
                            </td>
                            <td className="py-1 px-1.5 font-mono text-slate-900">
                              {e.voucherNumber || `EXP-${idx + 1}`}
                            </td>
                            <td className="py-1 px-1.5 font-semibold text-slate-800 capitalize">
                              {e.category?.replace('_', ' ')}
                            </td>
                            <td className="py-1 px-1.5 text-slate-600 truncate max-w-[180px]">
                              {e.title}
                            </td>
                            <td className="py-1 px-1.5 capitalize text-slate-600">
                              {e.paymentMethod?.replace('_', ' ')}
                            </td>
                            <td className="py-1 px-1.5 text-right font-mono font-bold text-rose-700">
                              {formatBHD(e.amount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t-2 border-slate-300 font-bold bg-slate-50">
                          <td colSpan={5} className="py-1 px-1.5 text-slate-700">
                            Total Period Expenses ({displayedExpenses.length} vouchers):
                          </td>
                          <td className="py-1 px-1.5 text-right font-mono font-bold text-rose-700">
                            {formatBHD(displayedExpenses.reduce((acc, e) => acc + e.amount, 0))}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* 13. FINAL TOTALS & COMPREHENSIVE FINANCIAL BALANCE SHEET */}
            <div className="bg-slate-50 border-2 border-slate-300 rounded-2xl p-4 mb-6 report-avoid-break">
              <div className="flex items-center justify-between pb-2 mb-3 border-b border-slate-200">
                <h4 className="font-black text-xs uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
                  <Scale className="w-4 h-4 text-blue-700" />
                  <span>Comprehensive Executive Financial Statement (Period Totals)</span>
                </h4>
                <span className="font-mono text-[10px] text-slate-500">Bahraini Dinar (BHD)</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                {/* Income Statement Column */}
                <div className="space-y-1.5 border-b sm:border-b-0 sm:border-r border-slate-200 pb-3 sm:pb-0 sm:pr-4">
                  <div className="text-[10px] uppercase font-bold text-slate-400">P&amp;L Statement</div>
                  <div className="flex justify-between py-0.5">
                    <span className="text-slate-700 font-semibold">(+) Gross Sales Revenue:</span>
                    <span className="font-mono font-bold text-slate-900">{formatBHD(totalRevenue)}</span>
                  </div>
                  {canViewCostAndProfit && (
                    <>
                      <div className="flex justify-between py-0.5 text-slate-600">
                        <span>(-) Direct Cost of Goods Sold (COGS):</span>
                        <span className="font-mono font-bold text-slate-700">({formatBHD(totalCost)})</span>
                      </div>
                      <div className="flex justify-between py-1 border-t border-slate-200 text-emerald-800 font-bold bg-emerald-50/60 px-2 rounded">
                        <span>(=) Gross Operating Profit:</span>
                        <span className="font-mono font-black">{formatBHD(grossProfit)} ({grossMargin.toFixed(1)}%)</span>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between py-0.5 text-rose-700">
                    <span>(-) Period Operating Expenses:</span>
                    <span className="font-mono font-bold">({formatBHD(periodExpenses)})</span>
                  </div>
                  {canViewCostAndProfit && (
                    <div className={`flex justify-between py-1.5 border-t-2 border-slate-900 font-bold px-2 rounded ${netProfit >= 0 ? 'bg-blue-50/80 text-blue-900' : 'bg-rose-50/80 text-rose-900'}`}>
                      <span className="text-xs uppercase">(=) Net Operating Profit:</span>
                      <span className="font-mono font-black text-sm">{formatBHD(netProfit)} ({netMargin.toFixed(1)}%)</span>
                    </div>
                  )}
                </div>

                {/* Cash Flow & Balance Position Column */}
                <div className="space-y-1.5">
                  <div className="text-[10px] uppercase font-bold text-slate-400">Cash Flow &amp; Debt Audit</div>
                  <div className="flex justify-between py-0.5">
                    <span className="text-slate-600">Sales Cash Collected:</span>
                    <span className="font-mono font-semibold text-emerald-700">{formatBHD(salesPaid)}</span>
                  </div>
                  <div className="flex justify-between py-0.5 text-slate-600">
                    <span>Purchases Cash Outflow:</span>
                    <span className="font-mono font-semibold text-purple-700">({formatBHD(purchasesPaid)})</span>
                  </div>
                  <div className="flex justify-between py-0.5 text-slate-600">
                    <span>Expense Cash Outflow:</span>
                    <span className="font-mono font-semibold text-rose-700">({formatBHD(periodExpenses)})</span>
                  </div>
                  <div className="flex justify-between py-1 border-t border-slate-200 font-bold text-slate-900 bg-slate-100 px-2 rounded">
                    <span>Net Operating Cash Turnover:</span>
                    <span className="font-mono font-bold">
                      {formatBHD(salesPaid - purchasesPaid - periodExpenses)}
                    </span>
                  </div>
                  <div className="flex justify-between py-0.5 pt-1 text-slate-600 text-[11px]">
                    <span>Total Customer Receivables (All Time):</span>
                    <span className="font-mono font-bold text-rose-700">{formatBHD(totalCustomerDue)}</span>
                  </div>
                  <div className="flex justify-between py-0.5 text-slate-600 text-[11px]">
                    <span>Total Supplier Payables (All Time):</span>
                    <span className="font-mono font-bold text-amber-700">{formatBHD(totalSupplierDue)}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* 14. PREPARED BY / AUTHORIZED SIGNATURE AREA */}
            <div className="border-t-2 border-slate-900 pt-5 mt-6 report-avoid-break">
              <div className="grid grid-cols-3 gap-6 text-center">
                {/* Prepared By Box */}
                <div className="space-y-8">
                  <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                    Prepared By (Accountant / Cashier)
                  </div>
                  <div className="border-b border-slate-400 mx-4"></div>
                  <div className="text-[10px] text-slate-500">
                    Signature &amp; Date
                  </div>
                </div>

                {/* Verified By Box */}
                <div className="space-y-8">
                  <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                    Verified &amp; Approved By (Manager)
                  </div>
                  <div className="border-b border-slate-400 mx-4"></div>
                  <div className="text-[10px] text-slate-500">
                    Signature &amp; Date
                  </div>
                </div>

                {/* Official Stamp Box */}
                <div className="border border-dashed border-slate-300 rounded-xl p-2 h-24 flex flex-col items-center justify-center text-[10px] text-slate-400">
                  <Building2 className="w-5 h-5 mb-1 opacity-30 text-slate-500" />
                  <span>Official Store Seal / Stamp</span>
                </div>
              </div>

              <div className="mt-6 pt-3 border-t border-slate-200 text-center text-[9px] text-slate-400 font-mono flex flex-wrap items-center justify-between gap-2">
                <span>QUICK BILL POS &amp; Inventory ERP System • Kingdom of Bahrain</span>
                <span>Audit ID: {reportDocNumber} • Generated on: {printTimestamp}</span>
                <span>Page 1 of 1 (Continuous A4 Output)</span>
              </div>
            </div>

          </div>
        </div>

      </div>
    </div>
  );
};
