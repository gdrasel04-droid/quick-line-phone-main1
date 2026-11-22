import React from 'react';
import { Printer, X, Download, Building, CheckCircle2, DollarSign, Calendar, User, FileText, Tag } from 'lucide-react';
import { ExpenseItem } from '../../../types';
import { useStorage } from '../../../hooks/useStorage';
import { formatBHD } from '../../../services/storage';
import { formatDateTime12h } from '../../../utils/dateUtils';

interface PrintExpenseVoucherModalProps {
  expense: ExpenseItem;
  onClose: () => void;
}

export const categoryDisplayNames: Record<string, string> = {
  rent: 'Shop Rent',
  electricity_water: 'Electricity & Water (EWA)',
  utilities: 'Utilities (Internet & Phone)',
  salaries: 'Staff Salaries',
  shop_supplies: 'Shop Consumables',
  supplies: 'Shop Supplies & Tools',
  hospitality: 'Hospitality',
  tea_hospitality: 'Tea & Hospitality',
  cr_fees: 'CR & Gov Fees',
  tools_equipment: 'Tools & Equipment',
  marketing: 'Marketing',
  maintenance: 'Maintenance',
  other: 'Other Expense',
};

export const PrintExpenseVoucherModal: React.FC<PrintExpenseVoucherModalProps> = ({
  expense,
  onClose,
}) => {
  const { state } = useStorage();

  const shopName = state.settings.storeName || state.settings.shopName || 'Phone POS & Repair';
  const voucherNumber = expense.receiptNumber || expense.referenceNo || `VCH-${expense.id.slice(-6).toUpperCase()}`;
  const categoryLabel = categoryDisplayNames[expense.category] || expense.category.replace(/_/g, ' ');
  const paidTo = expense.paidTo && expense.paidTo.trim() ? expense.paidTo.trim() : 'Shop Vendor / Cash Payee';
  const recordedBy = expense.recordedBy || 'Authorized Staff';

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/70 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full overflow-hidden border border-slate-200 animate-in fade-in zoom-in-95 my-4">
        {/* Action Header / Controls (hidden during print) */}
        <div className="bg-slate-900 text-white p-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-2">
            <Printer className="w-5 h-5 text-emerald-400" />
            <div>
              <div className="font-bold text-sm">Expense Payment Voucher</div>
              <div className="text-[11px] text-slate-400">
                {voucherNumber} &bull; {expense.title}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-semibold text-xs transition-colors shadow-xs"
              title="Save or export voucher as PDF via browser print dialog"
            >
              <Download className="w-4 h-4" />
              <span>Save as PDF</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition-colors shadow-xs"
            >
              <Printer className="w-4 h-4" />
              <span>Print Voucher</span>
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
            id="printable-voucher"
            className="bg-white shadow-md rounded-xl p-6 sm:p-8 font-sans text-slate-800 w-full max-w-2xl text-sm"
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

                <div className="text-left sm:text-right bg-rose-50/80 p-3 sm:p-3.5 rounded-xl border border-rose-200">
                  <div className="text-[11px] font-bold text-rose-900 tracking-wider uppercase">
                    Expense Payment Voucher
                  </div>
                  <div className="text-[10px] text-rose-700 font-medium">سند صرف مصاريف</div>
                  <div className="mt-2 text-xs">
                    <span className="text-slate-500">Voucher No: </span>
                    <span className="font-mono font-bold text-slate-900">{voucherNumber}</span>
                  </div>
                  <div className="text-xs mt-0.5">
                    <span className="text-slate-500">Date: </span>
                    <span className="font-mono font-bold text-slate-900">{formatDateTime12h(expense.date)}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Voucher Amount Callout */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">
                  Amount Paid / المبلغ المدفوع
                </span>
                <span className="text-2xl font-black text-rose-700 font-mono">
                  {formatBHD(expense.amount)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="px-3 py-1 rounded-full text-xs font-bold uppercase bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Paid via {expense.paymentMethod.replace('_', ' ')}</span>
                </span>
              </div>
            </div>

            {/* Voucher Details Grid */}
            <div className="border border-slate-200 rounded-xl overflow-hidden mb-6">
              <table className="w-full text-left text-xs border-collapse">
                <tbody>
                  <tr className="border-b border-slate-200">
                    <td className="w-1/3 py-2.5 px-3.5 bg-slate-50 font-bold text-slate-600 border-r border-slate-200">
                      Expense Title / Description
                    </td>
                    <td className="py-2.5 px-3.5 font-semibold text-slate-900">
                      {expense.title}
                    </td>
                  </tr>
                  <tr className="border-b border-slate-200">
                    <td className="py-2.5 px-3.5 bg-slate-50 font-bold text-slate-600 border-r border-slate-200">
                      Expense Category
                    </td>
                    <td className="py-2.5 px-3.5">
                      <span className="inline-block px-2.5 py-0.5 rounded-md font-semibold text-xs bg-slate-100 text-slate-800 border border-slate-200">
                        {categoryLabel}
                      </span>
                    </td>
                  </tr>
                  <tr className="border-b border-slate-200">
                    <td className="py-2.5 px-3.5 bg-slate-50 font-bold text-slate-600 border-r border-slate-200">
                      Paid To / Vendor
                    </td>
                    <td className="py-2.5 px-3.5 font-medium text-slate-800">
                      {paidTo}
                    </td>
                  </tr>
                  <tr className="border-b border-slate-200">
                    <td className="py-2.5 px-3.5 bg-slate-50 font-bold text-slate-600 border-r border-slate-200">
                      Payment Method
                    </td>
                    <td className="py-2.5 px-3.5 font-medium text-slate-800 uppercase">
                      {expense.paymentMethod.replace('_', ' ')}
                    </td>
                  </tr>
                  <tr className="border-b border-slate-200">
                    <td className="py-2.5 px-3.5 bg-slate-50 font-bold text-slate-600 border-r border-slate-200">
                      Receipt / Reference Number
                    </td>
                    <td className="py-2.5 px-3.5 font-mono text-slate-800">
                      {expense.receiptNumber || expense.referenceNo || '-'}
                    </td>
                  </tr>
                  <tr className="border-b border-slate-200">
                    <td className="py-2.5 px-3.5 bg-slate-50 font-bold text-slate-600 border-r border-slate-200">
                      Notes &amp; Remarks
                    </td>
                    <td className="py-2.5 px-3.5 text-slate-600 italic">
                      {expense.notes && expense.notes.trim() ? expense.notes : 'None'}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3.5 bg-slate-50 font-bold text-slate-600 border-r border-slate-200">
                      Recorded By
                    </td>
                    <td className="py-2.5 px-3.5 font-semibold text-slate-800">
                      {recordedBy}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Signature and Approval Blocks */}
            <div className="mt-8 pt-6 border-t-2 border-slate-200">
              <div className="grid grid-cols-3 gap-6 text-center text-xs">
                <div className="pt-8 border-t border-slate-400">
                  <div className="font-bold text-slate-800">Prepared / Recorded By</div>
                  <div className="text-[11px] text-slate-500 mt-1">{recordedBy}</div>
                </div>
                <div className="pt-8 border-t border-slate-400">
                  <div className="font-bold text-slate-800">Approved By (Manager)</div>
                  <div className="text-[11px] text-slate-500 mt-1">Authorized Stamp</div>
                </div>
                <div className="pt-8 border-t border-slate-400">
                  <div className="font-bold text-slate-800">Receiver / Payee Signature</div>
                  <div className="text-[11px] text-slate-500 mt-1">{paidTo}</div>
                </div>
              </div>

              <div className="text-center text-[11px] text-slate-400 mt-8 pt-3 border-t border-slate-100">
                Official shop expenditure voucher generated by {shopName}.
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
