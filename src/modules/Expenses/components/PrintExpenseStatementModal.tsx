import React, { useState } from 'react';
import {
  Printer,
  X,
  Download,
  Building,
  Calendar,
  FileSpreadsheet,
  PieChart,
  Tag,
  CreditCard,
  CheckCircle2,
} from 'lucide-react';
import { ExpenseItem, ExpenseCategory } from '../../../types';
import { useStorage } from '../../../hooks/useStorage';
import { formatBHD } from '../../../services/storage';
import { formatDateTime12h } from '../../../utils/dateUtils';
import { categoryDisplayNames } from './PrintExpenseVoucherModal';

interface PrintExpenseStatementModalProps {
  expenses: ExpenseItem[];
  periodLabel: string;
  categoryFilterLabel: string;
  searchQuery?: string;
  onClose: () => void;
}

export const PrintExpenseStatementModal: React.FC<PrintExpenseStatementModalProps> = ({
  expenses,
  periodLabel,
  categoryFilterLabel,
  searchQuery,
  onClose,
}) => {
  const { state } = useStorage();
  const [paperFormat, setPaperFormat] = useState<'a4' | 'compact'>('a4');

  const shopName = state.settings.storeName || state.settings.shopName || 'Phone POS & Repair';
  const statementFormattedDate = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const totalExpenseSum = expenses.reduce((sum, e) => sum + e.amount, 0);
  const benefitPaySum = expenses
    .filter((e) => e.paymentMethod === 'benefit_pay')
    .reduce((sum, e) => sum + e.amount, 0);
  const cashSum = expenses
    .filter((e) => e.paymentMethod === 'cash')
    .reduce((sum, e) => sum + e.amount, 0);
  const cardOrTransferSum = totalExpenseSum - benefitPaySum - cashSum;

  // Category breakdown for statement
  const categoryMap = new Map<ExpenseCategory, { total: number; count: number }>();
  expenses.forEach((exp) => {
    const curr = categoryMap.get(exp.category) || { total: 0, count: 0 };
    categoryMap.set(exp.category, {
      total: curr.total + exp.amount,
      count: curr.count + 1,
    });
  });

  const categoryBreakdown = Array.from(categoryMap.entries())
    .map(([cat, val]) => ({
      category: cat,
      name: categoryDisplayNames[cat] || cat.replace(/_/g, ' '),
      total: val.total,
      count: val.count,
      pct: totalExpenseSum > 0 ? (val.total / totalExpenseSum) * 100 : 0,
    }))
    .sort((a, b) => b.total - a.total);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/70 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl max-w-5xl w-full overflow-hidden border border-slate-200 animate-in fade-in zoom-in-95 my-4">
        {/* Action Header / Controls (hidden during print) */}
        <div className="bg-slate-900 text-white p-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-rose-400" />
            <div>
              <div className="font-bold text-sm">Shop Expenses Statement Preview</div>
              <div className="text-[11px] text-slate-400">
                Period: {periodLabel} &bull; {expenses.length} Records &bull; Total:{' '}
                {formatBHD(totalExpenseSum)}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Format toggle */}
            <div className="bg-slate-800 p-1 rounded-lg flex items-center text-xs">
              <button
                type="button"
                onClick={() => setPaperFormat('a4')}
                className={`px-3 py-1 rounded-md font-medium transition-all ${
                  paperFormat === 'a4'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Standard (A4)
              </button>
              <button
                type="button"
                onClick={() => setPaperFormat('compact')}
                className={`px-3 py-1 rounded-md font-medium transition-all ${
                  paperFormat === 'compact'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Compact
              </button>
            </div>

            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-semibold text-xs transition-colors shadow-xs"
              title="Save or export statement as PDF via browser print dialog"
            >
              <Download className="w-4 h-4" />
              <span>Save as PDF</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs transition-colors shadow-xs"
            >
              <Printer className="w-4 h-4" />
              <span>Print Statement</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Paper Canvas */}
        <div className="p-4 sm:p-6 bg-slate-100 flex justify-center max-h-[82vh] overflow-y-auto">
          <div
            id="printable-expense-statement"
            className={`bg-white shadow-md rounded-xl p-6 sm:p-8 font-sans text-slate-800 ${
              paperFormat === 'compact' ? 'w-[750px] text-xs' : 'w-full max-w-4xl text-sm'
            }`}
          >
            {/* Header */}
            <div className="border-b-2 border-slate-800 pb-5 mb-5">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Building className="w-5 h-5 text-rose-600 print:text-slate-900" />
                    <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
                      {shopName}
                    </h1>
                  </div>
                  {state.settings.tagline && (
                    <div className="text-xs text-slate-500 font-medium">
                      {state.settings.tagline}
                    </div>
                  )}
                  {Boolean(state.settings.address || state.settings.location) && (
                    <div className="text-xs text-slate-600">
                      {state.settings.address || state.settings.location}
                    </div>
                  )}
                  {(state.settings.phone || state.settings.email) && (
                    <div className="text-xs text-slate-600 font-mono flex items-center gap-3">
                      {state.settings.phone && <span>Tel: {state.settings.phone}</span>}
                      {state.settings.email && <span>Email: {state.settings.email}</span>}
                    </div>
                  )}
                  {(state.settings.crNumber || state.settings.vatNumber) && (
                    <div className="text-[11px] text-slate-500 font-mono pt-0.5">
                      {state.settings.crNumber && <span>CR No: {state.settings.crNumber}</span>}
                      {state.settings.crNumber && state.settings.vatNumber && <span> | </span>}
                      {state.settings.vatNumber && <span>VAT TRN: {state.settings.vatNumber}</span>}
                    </div>
                  )}
                </div>

                <div className="text-left sm:text-right bg-rose-50/80 p-3 sm:p-3.5 rounded-xl border border-rose-200 min-w-[200px]">
                  <div className="text-[11px] font-bold text-rose-900 tracking-wider uppercase">
                    Shop Expense Statement
                  </div>
                  <div className="text-[10px] text-rose-700 font-medium">كشف مصاريف المحل</div>
                  <div className="mt-2 text-xs">
                    <span className="text-slate-500">Statement Date: </span>
                    <span className="font-mono font-bold text-slate-900">
                      {statementFormattedDate}
                    </span>
                  </div>
                  <div className="text-xs mt-0.5">
                    <span className="text-slate-500">Period: </span>
                    <span className="font-bold text-slate-900">{periodLabel}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Scope / Filter Criteria Information */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 mb-5 text-xs grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <span className="text-slate-400 font-medium block text-[10px] uppercase">
                  Selected Period
                </span>
                <span className="font-bold text-slate-800">{periodLabel}</span>
              </div>
              <div>
                <span className="text-slate-400 font-medium block text-[10px] uppercase">
                  Category Filter
                </span>
                <span className="font-bold text-slate-800">{categoryFilterLabel}</span>
              </div>
              <div>
                <span className="text-slate-400 font-medium block text-[10px] uppercase">
                  Search Filter
                </span>
                <span className="font-bold text-slate-800">
                  {searchQuery ? `"${searchQuery}"` : 'All records (No keyword)'}
                </span>
              </div>
            </div>

            {/* Summary KPI Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
              <div className="bg-rose-50/80 border border-rose-200 p-3 rounded-xl">
                <div className="text-[11px] font-bold text-rose-800 uppercase">
                  Total Expenses
                </div>
                <div className="text-lg font-black text-rose-700 font-mono mt-1">
                  {formatBHD(totalExpenseSum)}
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl">
                <div className="text-[11px] font-bold text-slate-600 uppercase">
                  Total Entries
                </div>
                <div className="text-lg font-black text-slate-900 font-mono mt-1">
                  {expenses.length} Records
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl">
                <div className="text-[11px] font-bold text-slate-600 uppercase">
                  BenefitPay
                </div>
                <div className="text-lg font-bold text-slate-800 font-mono mt-1">
                  {formatBHD(benefitPaySum)}
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl">
                <div className="text-[11px] font-bold text-slate-600 uppercase">
                  Cash &amp; Other
                </div>
                <div className="text-lg font-bold text-emerald-800 font-mono mt-1">
                  {formatBHD(cashSum + cardOrTransferSum)}
                </div>
              </div>
            </div>

            {/* Category Breakdown Mini-Table (if multiple categories present) */}
            {categoryBreakdown.length > 1 && (
              <div className="mb-6">
                <h3 className="font-bold text-xs uppercase tracking-wider text-slate-800 mb-2 flex items-center gap-1.5">
                  <PieChart className="w-3.5 h-3.5 text-rose-600" />
                  <span>Category Spending Breakdown / تفصيل المصاريف</span>
                </h3>
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                        <th className="py-2 px-3">Category</th>
                        <th className="py-2 px-3 text-center">Entries</th>
                        <th className="py-2 px-3 text-right">Amount (BHD)</th>
                        <th className="py-2 px-3 text-right">Share (%)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-slate-700">
                      {categoryBreakdown.map((item) => (
                        <tr key={item.category}>
                          <td className="py-1.5 px-3 font-semibold">{item.name}</td>
                          <td className="py-1.5 px-3 text-center font-mono">{item.count}</td>
                          <td className="py-1.5 px-3 text-right font-mono font-bold text-slate-900">
                            {formatBHD(item.total)}
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono text-slate-600">
                            {item.pct.toFixed(1)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Detailed Expense Records Table */}
            <div className="mb-6">
              <h3 className="font-bold text-xs uppercase tracking-wider text-slate-800 mb-2 flex items-center gap-1.5">
                <FileSpreadsheet className="w-3.5 h-3.5 text-rose-600" />
                <span>Expense Records / سجل المعاملات</span>
              </h3>
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                      <th className="py-2 px-2.5">Date</th>
                      <th className="py-2 px-2.5">Expense Title</th>
                      <th className="py-2 px-2.5">Category</th>
                      <th className="py-2 px-2.5">Paid To / Vendor</th>
                      <th className="py-2 px-2.5">Payment Method</th>
                      <th className="py-2 px-2.5">Receipt #</th>
                      <th className="py-2 px-2.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-slate-700">
                    {expenses.map((exp) => {
                      const catName =
                        categoryDisplayNames[exp.category] || exp.category.replace(/_/g, ' ');
                      const vendor = exp.paidTo && exp.paidTo.trim() ? exp.paidTo.trim() : '-';
                      return (
                        <tr key={exp.id} className="hover:bg-slate-50/50">
                          <td className="py-2 px-2.5 font-mono text-[11px] whitespace-nowrap text-slate-500">
                            {formatDateTime12h(exp.date)}
                          </td>
                          <td className="py-2 px-2.5 font-medium text-slate-900">
                            <div>{exp.title}</div>
                            {exp.notes && (
                              <div className="text-[10px] text-slate-400 italic mt-0.5">
                                {exp.notes}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-2.5 whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-800">
                              {catName}
                            </span>
                          </td>
                          <td className="py-2 px-2.5 text-slate-700 text-[11px] whitespace-nowrap">
                            {vendor}
                          </td>
                          <td className="py-2 px-2.5 uppercase text-[10px] font-semibold text-slate-600 whitespace-nowrap">
                            {exp.paymentMethod.replace('_', ' ')}
                          </td>
                          <td className="py-2 px-2.5 font-mono text-[10px] text-slate-500 whitespace-nowrap">
                            {exp.receiptNumber || exp.referenceNo || '-'}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono font-bold text-rose-700 whitespace-nowrap">
                            {formatBHD(exp.amount)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 border-t-2 border-slate-300 font-bold">
                      <td colSpan={6} className="py-2.5 px-3 text-right uppercase text-slate-700">
                        Total Expenses / إجمالي المصاريف:
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-sm text-rose-700 whitespace-nowrap">
                        {formatBHD(totalExpenseSum)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Statement Footer / Authorization */}
            <div className="pt-6 border-t-2 border-slate-200 text-xs text-slate-500">
              <div className="grid grid-cols-2 gap-8 pt-4 pb-4">
                <div className="border-t border-slate-400 pt-2 text-center sm:text-left">
                  <div className="font-semibold text-slate-700">
                    Prepared By (Accountant / Staff)
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1">Signature: ___________________</div>
                </div>
                <div className="border-t border-slate-400 pt-2 text-center sm:text-right">
                  <div className="font-semibold text-slate-700">
                    Authorized Signatory &amp; Shop Stamp
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1">{shopName}</div>
                </div>
              </div>

              <div className="text-center text-[11px] text-slate-400 mt-4 border-t border-slate-100 pt-3">
                This document is a formal expense statement generated by {shopName}.
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
