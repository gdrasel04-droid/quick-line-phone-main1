import React, { useMemo, useState } from 'react';
import {
  Scale,
  AlertTriangle,
  CheckCircle2,
  Settings,
  Download,
  FileSpreadsheet,
  ChevronRight,
  Plus,
  Trash2,
  X,
  Calendar,
  Info,
} from 'lucide-react';
import {
  BalanceSheetConfig,
  BalanceSheetCustomLine,
  StoreSettings,
} from '../../../types';
import {
  BalanceSheetLineItem,
  BalanceSheetResult,
} from '../../../utils/financialReportsEngine';
import {
  downloadReportPdf,
  exportReportToExcel,
} from '../../../utils/universalReportExporter';

export interface OrphanedFinancialEntriesSummary {
  orphanedPaymentIds: string[];
  orphanedAdvanceIds: string[];
  archivedZeroTxCustomerIds: string[];
  totalCount: number;
  totalAmount: number;
}

interface BalanceSheetSectionProps {
  result: BalanceSheetResult;
  asOfDate: string;
  onChangeAsOfDate: (date: string) => void;
  settings: Partial<StoreSettings>;
  shopName: string;
  canManageSettings: boolean;
  onSaveConfig: (config: BalanceSheetConfig) => void;
  orphanedSummary?: OrphanedFinancialEntriesSummary;
  onCleanupOrphanedBalances?: () => {
    removedPayments: number;
    removedCustomerAdvances: number;
    removedArchivedCustomers: number;
  };
  formatBHD: (v?: number) => string;
}

export const BalanceSheetSection: React.FC<BalanceSheetSectionProps> = ({
  result,
  asOfDate,
  onChangeAsOfDate,
  settings,
  shopName,
  canManageSettings,
  onSaveConfig,
  orphanedSummary,
  onCleanupOrphanedBalances,
  formatBHD,
}) => {
  const [drilldownItem, setDrilldownItem] = useState<BalanceSheetLineItem | null>(null);
  const [configOpen, setConfigOpen] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [cleanupBanner, setCleanupBanner] = useState('');

  const initialCfg: BalanceSheetConfig = settings?.balanceSheetConfig || {};
  const [formState, setFormState] = useState<BalanceSheetConfig>(initialCfg);

  const openConfigModal = () => {
    setFormState({
      ...(settings?.balanceSheetConfig || {}),
      customAssets: [...(settings?.balanceSheetConfig?.customAssets || [])],
      customLiabilities: [...(settings?.balanceSheetConfig?.customLiabilities || [])],
      customEquity: [...(settings?.balanceSheetConfig?.customEquity || [])],
    });
    setConfigOpen(true);
  };

  const numOrNull = (val: string): number | null => {
    if (val.trim() === '') return null;
    const parsed = Number(val);
    return Number.isFinite(parsed) ? Number(parsed.toFixed(3)) : null;
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveConfig({
      ...formState,
      updatedAt: new Date().toISOString(),
    });
    setConfigOpen(false);
  };

  const addCustomLine = (field: 'customAssets' | 'customLiabilities' | 'customEquity') => {
    const existing = formState[field] || [];
    const next: BalanceSheetCustomLine = {
      id: `bs_custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label: '',
      amount: 0,
      notes: '',
    };
    setFormState({ ...formState, [field]: [...existing, next] });
  };

  const updateCustomLine = (
    field: 'customAssets' | 'customLiabilities' | 'customEquity',
    idx: number,
    patch: Partial<BalanceSheetCustomLine>
  ) => {
    const list = [...(formState[field] || [])];
    list[idx] = { ...list[idx], ...patch };
    setFormState({ ...formState, [field]: list });
  };

  const removeCustomLine = (
    field: 'customAssets' | 'customLiabilities' | 'customEquity',
    idx: number
  ) => {
    const list = [...(formState[field] || [])];
    list.splice(idx, 1);
    setFormState({ ...formState, [field]: list });
  };

  const handleDownloadPdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await downloadReportPdf({
        fileName: `Balance_Sheet_As_Of_${result.asOfDate}.pdf`,
        title: 'STATEMENT OF FINANCIAL POSITION (BALANCE SHEET)',
        subtitle: `As of ${result.asOfDate} • Assets = Liabilities + Equity Integrity Check`,
        periodLabel: `As of ${result.asOfDate}`,
        settings,
        shopName,
        orientation: 'portrait',
        summaryCards: [
          { label: 'Total Assets', value: formatBHD(result.totalAssets), tone: 'blue' },
          { label: 'Total Liabilities', value: formatBHD(result.totalLiabilities), tone: 'rose' },
          { label: 'Total Equity', value: formatBHD(result.totalEquity), tone: 'emerald' },
          {
            label: result.isBalanced ? 'Balance Equation' : 'Unreconciled Variance',
            value: result.isBalanced ? 'BALANCED (0.000)' : formatBHD(result.balanceDifference),
            tone: result.isBalanced ? 'emerald' : 'amber',
          },
        ],
        sections: [
          {
            title: '1. Assets',
            columns: [
              { key: 'label', label: 'Asset Account', widthRatio: 2.5, bold: true },
              { key: 'source', label: 'Data Source', widthRatio: 1.4 },
              { key: 'amount', label: 'Amount (BHD)', align: 'right', widthRatio: 1.1, bold: true },
            ],
            rows: [
              ...result.assets.map((a) => ({
                label: a.label,
                source: a.source,
                amount: a.amount.toFixed(3),
              })),
              {
                label: 'TOTAL ASSETS',
                source: '',
                amount: result.totalAssets.toFixed(3),
                _isTotal: true,
                _highlight: 'emerald',
              },
            ],
          },
          {
            title: '2. Liabilities',
            columns: [
              { key: 'label', label: 'Liability Account', widthRatio: 2.5, bold: true },
              { key: 'source', label: 'Data Source', widthRatio: 1.4 },
              { key: 'amount', label: 'Amount (BHD)', align: 'right', widthRatio: 1.1, bold: true },
            ],
            rows: [
              ...result.liabilities.map((l) => ({
                label: l.label,
                source: l.source,
                amount: l.amount.toFixed(3),
              })),
              {
                label: 'TOTAL LIABILITIES',
                source: '',
                amount: result.totalLiabilities.toFixed(3),
                _isSubtotal: true,
              },
            ],
          },
          {
            title: '3. Owner Equity & Retained / Accumulated Profit',
            columns: [
              { key: 'label', label: 'Equity Account', widthRatio: 2.5, bold: true },
              { key: 'source', label: 'Data Source', widthRatio: 1.4 },
              { key: 'amount', label: 'Amount (BHD)', align: 'right', widthRatio: 1.1, bold: true },
            ],
            rows: [
              ...result.equity.map((eq) => ({
                label: eq.label,
                source: eq.source,
                amount: eq.amount.toFixed(3),
              })),
              {
                label: 'TOTAL EQUITY',
                source: '',
                amount: result.totalEquity.toFixed(3),
                _isSubtotal: true,
              },
              {
                label: 'TOTAL LIABILITIES & EQUITY',
                source: result.isBalanced ? 'Balanced' : `Diff: ${result.balanceDifference.toFixed(3)}`,
                amount: result.totalLiabilitiesAndEquity.toFixed(3),
                _isTotal: true,
                _highlight: result.isBalanced ? 'emerald' : 'amber',
              },
            ],
          },
        ],
        footerNote:
          result.missingConfigurations.length > 0
            ? `Unconfigured Balance Sheet items: ${result.missingConfigurations.join(', ')}`
            : 'Verified Accounting Statement • No Synthetic Balancing Plugs Applied',
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleDownloadExcel = () => {
    exportReportToExcel({
      fileName: `Balance_Sheet_${result.asOfDate}.xlsx`,
      reportTitle: 'STATEMENT OF FINANCIAL POSITION (BALANCE SHEET)',
      shopName,
      shopAddress: settings?.address || settings?.location,
      shopPhone: settings?.phone,
      shopCr: settings?.crNumber,
      shopVat: settings?.vatNumber,
      periodLabel: `As of ${result.asOfDate}`,
      summaryRows: [
        { label: 'Total Assets (BHD)', value: Number(result.totalAssets.toFixed(3)) },
        { label: 'Total Liabilities (BHD)', value: Number(result.totalLiabilities.toFixed(3)) },
        { label: 'Total Owner Equity (BHD)', value: Number(result.totalEquity.toFixed(3)) },
        {
          label: 'Total Liabilities & Equity (BHD)',
          value: Number(result.totalLiabilitiesAndEquity.toFixed(3)),
        },
        {
          label: 'Balance Difference (Assets - L&E)',
          value: Number(result.balanceDifference.toFixed(3)),
        },
      ],
      sheets: [
        {
          sheetName: 'Balance Sheet',
          title: `Statement of Financial Position as of ${result.asOfDate}`,
          headers: ['Section', 'Account', 'Data Source', 'Configured', 'Amount (BHD)'],
          rows: [
            ...result.assets.map((a) => ['Assets', a.label, a.source, a.isConfigured ? 'Yes' : 'Not Configured', a.amount]),
            ['Assets Total', 'TOTAL ASSETS', '', '', result.totalAssets],
            ...result.liabilities.map((l) => ['Liabilities', l.label, l.source, l.isConfigured ? 'Yes' : 'Not Configured', l.amount]),
            ['Liabilities Total', 'TOTAL LIABILITIES', '', '', result.totalLiabilities],
            ...result.equity.map((eq) => ['Equity', eq.label, eq.source, eq.isConfigured ? 'Yes' : 'Not Configured', eq.amount]),
            ['Equity Total', 'TOTAL EQUITY', '', '', result.totalEquity],
            ['Equation Check', 'TOTAL LIABILITIES & EQUITY', '', '', result.totalLiabilitiesAndEquity],
            ['Variance', 'BALANCE DIFFERENCE (ASSETS - L&E)', '', '', result.balanceDifference],
          ],
        },
        {
          sheetName: 'Net Profit Breakdown',
          title: 'Accumulated Net Profit Schedule',
          headers: ['Component', 'Amount (BHD)'],
          rows: [
            ['Recognized Net Sales Revenue (Excl. VAT)', result.accumulatedNetProfitBreakdown.netSalesRevenueExclVat],
            ['FIFO Cost of Goods Sold', -result.accumulatedNetProfitBreakdown.fifoCogs],
            ['Gross Profit', result.accumulatedNetProfitBreakdown.grossProfit],
            ['Operating Expenses (After Recoverable VAT)', -result.accumulatedNetProfitBreakdown.operatingExpenses],
            ['Staff Payroll & Commission Payouts', -result.accumulatedNetProfitBreakdown.staffPayrollPayouts],
            ['Accumulated Net Profit', result.accumulatedNetProfitBreakdown.accumulatedNetProfit],
          ],
        },
      ],
    });
  };

  const renderSectionTable = (
    title: string,
    items: BalanceSheetLineItem[],
    totalLabel: string,
    totalAmount: number,
    toneClass: string
  ) => (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
        <h3 className="text-sm font-black text-slate-900">{title}</h3>
        <span className={`font-mono font-black text-sm ${toneClass}`}>{formatBHD(totalAmount)}</span>
      </div>
      <div className="divide-y divide-slate-100 text-xs">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setDrilldownItem(item)}
            className="w-full px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <div className="font-semibold text-slate-800 flex items-center gap-2">
                <span className="truncate">{item.label}</span>
                {!item.isConfigured && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                    Not Configured
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-400">
                Source: {item.source} • {item.drilldownDetails.length} detail item(s)
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className={`font-mono font-bold ${item.amount < 0 ? 'text-rose-600' : 'text-slate-900'}`}>
                {formatBHD(item.amount)}
              </span>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </div>
          </button>
        ))}
        <div className="px-5 py-3 bg-slate-50 font-black flex items-center justify-between">
          <span className="text-slate-900 uppercase tracking-wide">{totalLabel}</span>
          <span className={`font-mono ${toneClass}`}>{formatBHD(totalAmount)}</span>
        </div>
      </div>
    </div>
  );

  const accumulatedProfitCard = useMemo(
    () => [
      { label: 'Net Sales (Excl. VAT)', val: result.accumulatedNetProfitBreakdown.netSalesRevenueExclVat },
      { label: 'FIFO COGS', val: -result.accumulatedNetProfitBreakdown.fifoCogs },
      { label: 'Gross Profit', val: result.accumulatedNetProfitBreakdown.grossProfit },
      { label: 'Operating Expenses', val: -result.accumulatedNetProfitBreakdown.operatingExpenses },
      { label: 'Staff Salary & Commission Paid', val: -result.accumulatedNetProfitBreakdown.staffPayrollPayouts },
      { label: 'Accumulated Net Profit', val: result.accumulatedNetProfitBreakdown.accumulatedNetProfit, bold: true },
    ],
    [result.accumulatedNetProfitBreakdown]
  );

  return (
    <div className="space-y-5 animate-in fade-in duration-150">
      {/* Header Control Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center shrink-0">
            <Scale className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-black text-slate-900">
              Statement of Financial Position (Balance Sheet)
            </h3>
            <p className="text-xs text-slate-500">
              Live Cash, Bank, Customer Receivables &amp; FIFO Inventory vs Supplier Payables, Advances &amp; Configured Equity
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs">
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            <span className="font-bold text-slate-600">As of:</span>
            <input
              type="date"
              value={asOfDate}
              onChange={(e) => e.target.value && onChangeAsOfDate(e.target.value)}
              className="bg-transparent font-mono font-bold text-slate-900 focus:outline-none"
            />
          </div>

          {canManageSettings && (
            <button
              type="button"
              onClick={openConfigModal}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Configure Capital / Balances</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={isExportingPdf}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isExportingPdf ? 'Exporting...' : 'Download PDF (A4)'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadExcel}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Download Excel (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* Equation Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="text-[11px] font-bold text-slate-500 uppercase">Total Assets</div>
          <div className="text-2xl font-black font-mono text-blue-700 mt-1">{formatBHD(result.totalAssets)}</div>
          <div className="text-[11px] text-slate-400 mt-1">Cash + Bank + Receivables + FIFO Stock</div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="text-[11px] font-bold text-slate-500 uppercase">Total Liabilities</div>
          <div className="text-2xl font-black font-mono text-rose-700 mt-1">{formatBHD(result.totalLiabilities)}</div>
          <div className="text-[11px] text-slate-400 mt-1">Suppliers + Advances + Consignment + Loans</div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="text-[11px] font-bold text-slate-500 uppercase">Total Owner Equity</div>
          <div className="text-2xl font-black font-mono text-emerald-700 mt-1">{formatBHD(result.totalEquity)}</div>
          <div className="text-[11px] text-slate-400 mt-1">Capital - Drawings + Accumulated Profit</div>
        </div>
        <div
          className={`p-4 rounded-2xl border shadow-xs ${
            result.isBalanced
              ? 'bg-emerald-50/70 border-emerald-300'
              : 'bg-amber-50/80 border-amber-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-slate-700">
              Assets - (Liabilities + Equity)
            </span>
            {result.isBalanced ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-600" />
            )}
          </div>
          <div
            className={`text-2xl font-black font-mono mt-1 ${
              result.isBalanced ? 'text-emerald-700' : 'text-amber-800'
            }`}
          >
            {formatBHD(result.balanceDifference)}
          </div>
          <div className="text-[11px] text-slate-600 mt-1 font-semibold">
            {result.isBalanced
              ? 'Balanced: Assets = Liabilities + Equity'
              : 'Variance shown honestly (no fake plug added)'}
          </div>
        </div>
      </div>

      {/* Missing Configurations Warning */}
      {result.missingConfigurations.length > 0 && (
        <div className="p-4 bg-amber-50 border border-amber-300 rounded-2xl text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">Balance Sheet Opening / Manual Accounts Not Configured Yet</div>
              <div className="text-[11px] text-amber-900 mt-0.5">
                Missing entries: <strong>{result.missingConfigurations.join(', ')}</strong>. Live operational balances are shown without inventing synthetic plugs.
              </div>
            </div>
          </div>
          {canManageSettings && (
            <button
              type="button"
              onClick={openConfigModal}
              className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shrink-0 cursor-pointer"
            >
              Set Opening Capital
            </button>
          )}
        </div>
      )}

      {/* Orphaned / Leftover Entries Cleanup Banner */}
      {orphanedSummary && orphanedSummary.totalCount > 0 && onCleanupOrphanedBalances && canManageSettings && (
        <div className="p-4 bg-rose-50 border border-rose-300 rounded-2xl text-xs text-rose-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Trash2 className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">
                Orphaned or Archived Zero-Invoice Ledger Entries Detected ({orphanedSummary.totalCount})
              </div>
              <div className="text-[11px] text-rose-900 mt-0.5">
                Found leftover entries from deleted invoices or archived customers with no active invoices (
                {orphanedSummary.orphanedPaymentIds.length} payment(s), {orphanedSummary.orphanedAdvanceIds.length} advance entry(s), {orphanedSummary.archivedZeroTxCustomerIds.length} archived customer(s)).
                Cleaning these removes phantom cash/advance balances.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const res = onCleanupOrphanedBalances();
              setCleanupBanner(
                `Cleaned ${res.removedPayments} orphaned payment(s), ${res.removedCustomerAdvances} advance entry(s), and ${res.removedArchivedCustomers} archived zero-history customer(s).`
              );
              setDrilldownItem(null);
            }}
            className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shrink-0 cursor-pointer flex items-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clean Orphaned Entries</span>
          </button>
        </div>
      )}

      {cleanupBanner && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-300 rounded-2xl text-xs text-emerald-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{cleanupBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setCleanupBanner('')}
            className="p-1 text-emerald-700 hover:text-emerald-950"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Three Statements Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div>
          {renderSectionTable(
            'Assets (Current & Configured)',
            result.assets,
            'Total Assets',
            result.totalAssets,
            'text-blue-700'
          )}
        </div>
        <div className="space-y-5">
          {renderSectionTable(
            'Liabilities (Obligations)',
            result.liabilities,
            'Total Liabilities',
            result.totalLiabilities,
            'text-rose-700'
          )}
          {renderSectionTable(
            "Owner's Equity & Accumulated Earnings",
            result.equity,
            'Total Equity',
            result.totalEquity,
            'text-emerald-700'
          )}
        </div>
      </div>

      {/* Accumulated Net Profit Proof Schedule */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <Info className="w-4 h-4 text-indigo-600" />
            <span>Accumulated Net Profit Reconciliation (Included in Equity up to {result.asOfDate})</span>
          </h4>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
          {accumulatedProfitCard.map((row) => (
            <div
              key={row.label}
              className={`p-3 rounded-xl border ${
                row.bold ? 'bg-indigo-50 border-indigo-200' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="text-[10px] font-bold uppercase text-slate-500">{row.label}</div>
              <div
                className={`text-sm font-black font-mono mt-1 ${
                  row.val < 0 ? 'text-rose-600' : row.bold ? 'text-indigo-700' : 'text-slate-900'
                }`}
              >
                {formatBHD(row.val)}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Line Item Drilldown Modal */}
      {drilldownItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h4 className="text-base font-black text-slate-900">{drilldownItem.label}</h4>
                <p className="text-xs text-slate-500">
                  Source: {drilldownItem.source} • Balance: <strong className="font-mono text-slate-900">{formatBHD(drilldownItem.amount)}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrilldownItem(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 text-xs">
              {drilldownItem.drilldownDetails.length === 0 ? (
                <div className="py-6 text-center text-slate-400">
                  No underlying ledger breakdown records for this account.
                </div>
              ) : (
                drilldownItem.drilldownDetails.map((d, idx) => (
                  <div key={idx} className="py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-slate-800">{d.label}</div>
                      {(d.reference || d.notes) && (
                        <div className="text-[11px] text-slate-400 font-mono">
                          {d.reference} {d.notes ? `• ${d.notes}` : ''}
                        </div>
                      )}
                    </div>
                    <div className="font-mono font-bold text-slate-900 shrink-0">
                      {formatBHD(d.amount)}
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div>
                {orphanedSummary && orphanedSummary.totalCount > 0 && onCleanupOrphanedBalances && canManageSettings && (
                  <button
                    type="button"
                    onClick={() => {
                      const res = onCleanupOrphanedBalances();
                      setCleanupBanner(
                        `Cleaned ${res.removedPayments} orphaned payment(s), ${res.removedCustomerAdvances} advance entry(s), and ${res.removedArchivedCustomers} archived zero-history customer(s).`
                      );
                      setDrilldownItem(null);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clean {orphanedSummary.totalCount} Orphaned Entry(s)</span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDrilldownItem(null)}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Balance Sheet Configuration Modal */}
      {configOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="bg-white rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-4 my-8"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h4 className="text-base font-black text-slate-900">Configure Balance Sheet Capital &amp; Accounts</h4>
                <p className="text-xs text-slate-500">Saved permanently per shop branch — never alters live invoices or cash transactions</p>
              </div>
              <button type="button" onClick={() => setConfigOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs max-h-[60vh] overflow-y-auto pr-1">
              {[
                { key: 'openingOwnerCapital', label: 'Opening Owner Capital (BHD)' },
                { key: 'additionalOwnerCapital', label: 'Additional Owner Capital Injected (BHD)' },
                { key: 'ownerDrawings', label: 'Owner Drawings / Withdrawals (BHD)' },
                { key: 'retainedEarnings', label: 'Opening Retained Earnings (BHD)' },
                { key: 'otherAssets', label: 'Fixed / Other Assets (Fixtures, POS, etc.)' },
                { key: 'otherReceivables', label: 'Other Receivables / Security Deposits' },
                { key: 'unpaidExpenses', label: 'Accrued / Unpaid Expenses Liability' },
                { key: 'outstandingLoans', label: 'Outstanding Bank / Owner Loans Liability' },
                { key: 'otherLiabilities', label: 'Other Liabilities (BHD)' },
              ].map((f) => (
                <div key={f.key}>
                  <label className="font-bold text-slate-700 block mb-1">{f.label}</label>
                  <input
                    type="number"
                    step="0.001"
                    placeholder="Leave blank if N/A"
                    value={(formState as any)[f.key] ?? ''}
                    onChange={(e) =>
                      setFormState({ ...formState, [f.key]: numOrNull(e.target.value) })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono font-semibold bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              ))}

              {/* Custom Asset / Liability / Equity Lines */}
              {(
                [
                  { field: 'customAssets', title: 'Custom Asset Lines' },
                  { field: 'customLiabilities', title: 'Custom Liability Lines' },
                  { field: 'customEquity', title: 'Custom Equity Lines' },
                ] as const
              ).map((sec) => (
                <div key={sec.field} className="sm:col-span-2 border border-slate-200 rounded-xl p-3 space-y-2 bg-slate-50/50">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800">{sec.title}</span>
                    <button
                      type="button"
                      onClick={() => addCustomLine(sec.field)}
                      className="flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-600 text-white text-[11px] font-bold cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> Add Line
                    </button>
                  </div>
                  {(formState[sec.field] || []).map((line, i) => (
                    <div key={line.id} className="grid grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        placeholder="Account description"
                        value={line.label}
                        onChange={(e) => updateCustomLine(sec.field, i, { label: e.target.value })}
                        className="col-span-6 px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                      />
                      <input
                        type="number"
                        step="0.001"
                        placeholder="0.000"
                        value={line.amount}
                        onChange={(e) =>
                          updateCustomLine(sec.field, i, { amount: Number(e.target.value) || 0 })
                        }
                        className="col-span-4 px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => removeCustomLine(sec.field, i)}
                        className="col-span-2 p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg flex justify-center cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setConfigOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
              >
                Save Balance Sheet Config
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
