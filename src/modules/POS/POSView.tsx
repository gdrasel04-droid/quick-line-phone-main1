import React, { useState, useEffect, useMemo } from 'react';
import { Sale, HeldCart } from '../../types';
import { useStorage } from '../../hooks/useStorage';
import { formatBHD, getSaleRevenue } from '../../services/storage';
import { formatDateTime12h, getBahrainNowDate } from '../../utils/dateUtils';
import { normalizeVatRatePercent } from '../../utils/consignmentVat';
import { POSHoldModal } from './components/POSHoldModal';
import { POSReturnsModal } from './components/POSReturnsModal';
import {
  ShoppingCart,
  PlusCircle,
  Clock3,
  RotateCcw,
  Receipt,
  Search,
  Filter,
  ArrowUpRight,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  User,
  Calendar,
  Printer,
  MessageCircle,
  Zap,
} from 'lucide-react';

interface POSViewProps {
  onSaleCompleted: (sale: Sale, andPrint?: boolean, andWhatsApp?: boolean) => void;
  onOpenReceipt?: (sale: Sale) => void;
  onOpenNewSale?: () => void;
  onOpenQuickSale?: () => void;
  onRestoreHeldCart?: (cart: HeldCart) => void;
}

export const POSView: React.FC<POSViewProps> = ({
  onSaleCompleted,
  onOpenReceipt,
  onOpenNewSale,
  onOpenQuickSale,
  onRestoreHeldCart,
}) => {
  const { state, storage, activeUser } = useStorage();

  // Held & Returns modal visibility state
  const [heldModalOpen, setHeldModalOpen] = useState(false);
  const [returnsModalOpen, setReturnsModalOpen] = useState(false);

  // Search & filter state for recent sales
  const [searchTerm, setSearchTerm] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<string>('all');

  // Keyboard shortcut: F2 to start New Sale
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        if (onOpenNewSale) {
          onOpenNewSale();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onOpenNewSale]);

  const shopSettings = storage.getShopSettings(activeUser?.shopId);
  const vatEnabled = shopSettings.vatEnabled !== false && shopSettings.enableVat !== false;
  const shopVatRate = vatEnabled ? normalizeVatRatePercent(shopSettings.taxRate ?? 10) || 10 : 0;

  // Today's Date in Bahrain (YYYY-MM-DD)
  const todayStr = getBahrainNowDate();

  // Daily POS Financial Metrics (attributing Card POS sales to their selected settlement/accounting date)
  const getSaleAttributionDate = (s: Sale): string => {
    if (s.paymentMethod === 'card' && s.settlementDate) {
      return s.settlementDate.trim().split('T')[0].split(' ')[0].slice(0, 10);
    }
    return (s.date || s.createdAt || '').trim().split('T')[0].split(' ')[0].slice(0, 10);
  };

  const todaySales = useMemo(() => {
    return state.sales.filter(
      (s) => s.status !== 'refunded' && s.date && s.date.startsWith(todayStr)
    );
  }, [state.sales, todayStr]);

  const todayFinancialSales = useMemo(() => {
    return state.sales.filter(
      (s) => s.status !== 'refunded' && getSaleAttributionDate(s) === todayStr
    );
  }, [state.sales, todayStr]);

  const todayRevenue = useMemo(() => {
    return todayFinancialSales.reduce((acc, s) => acc + getSaleRevenue(s), 0);
  }, [todayFinancialSales]);

  const todayVat = useMemo(() => {
    return Number(
      todayFinancialSales.reduce((acc, s) => acc + (Number(s.taxAmount) || 0), 0).toFixed(3)
    );
  }, [todayFinancialSales]);

  const heldCount = (state.heldCarts || state.held_sales || []).length;

  // Filtered recent sales
  const filteredSales = useMemo(() => {
    return state.sales.filter((sale) => {
      const matchPayment =
        paymentFilter === 'all'
          ? true
          : paymentFilter === 'partial'
          ? sale.dueAmount > 0 && sale.paidAmount > 0
          : sale.paymentMethod === paymentFilter;
      const q = searchTerm.toLowerCase().trim();
      const matchQuery =
        !q ||
        (sale.invoiceNumber && sale.invoiceNumber.toLowerCase().includes(q)) ||
        (sale.customerName && sale.customerName.toLowerCase().includes(q)) ||
        (sale.customerPhone && sale.customerPhone.includes(q)) ||
        (sale.items && sale.items.some((it) => it.productName && it.productName.toLowerCase().includes(q)));

      return matchPayment && matchQuery;
    });
  }, [state.sales, paymentFilter, searchTerm]);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Banner / Register Header */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-md shadow-blue-500/20 shrink-0">
            <ShoppingCart className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900 tracking-tight">Point of Sale (POS)</h1>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                Register 01 Active
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Cashier: <strong className="text-slate-700">{activeUser.name}</strong> • Bahrain Standard Time (AST) • {vatEnabled ? `VAT ${shopVatRate}%` : 'VAT Off (0%)'}
            </p>
          </div>
        </div>

        {/* Primary Action: Open Large New Sale Transaction Window */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            id="btn-open-held-sales"
            onClick={() => setHeldModalOpen(true)}
            className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors border border-slate-200"
          >
            <Clock3 className="w-4 h-4 text-amber-600" />
            <span>Held Carts</span>
            {heldCount > 0 && (
              <span className="px-1.5 py-0.2 bg-amber-500 text-slate-950 rounded-full font-bold text-[10px]">
                {heldCount}
              </span>
            )}
          </button>

          <button
            type="button"
            id="btn-open-returns"
            onClick={() => setReturnsModalOpen(true)}
            className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors border border-slate-200"
          >
            <RotateCcw className="w-4 h-4 text-blue-600" />
            <span>Returns &amp; Refunds</span>
          </button>

          <button
            type="button"
            id="btn-start-quick-sale"
            onClick={() => onOpenQuickSale && onOpenQuickSale()}
            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-md shadow-emerald-500/20 transition-all cursor-pointer"
          >
            <Zap className="w-4 h-4" />
            <span>Quick Sale</span>
          </button>

          <button
            type="button"
            id="btn-start-new-sale"
            onClick={() => onOpenNewSale && onOpenNewSale()}
            className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-md hover:shadow-lg shadow-blue-500/25 transition-all cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            <span>New Sale (F2)</span>
          </button>
        </div>
      </div>

      {/* Daily Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
            Today's Sales Count
          </span>
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-extrabold text-slate-900 font-mono">
              {todaySales.length}
            </span>
            <span className="text-xs font-semibold text-slate-400">Invoices</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
            Today's Gross Sales
          </span>
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-extrabold text-blue-700 font-mono">
              {formatBHD(todayRevenue)}
            </span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
            {vatEnabled ? `${shopVatRate}% VAT Collected Today` : 'VAT Collected Today (0%)'}
          </span>
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-extrabold text-emerald-700 font-mono">
              {formatBHD(todayVat)}
            </span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
            Held Transactions
          </span>
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-extrabold text-amber-700 font-mono">
              {heldCount}
            </span>
            <button
              type="button"
              onClick={() => setHeldModalOpen(true)}
              className="text-xs font-bold text-blue-600 hover:underline"
            >
              Resume
            </button>
          </div>
        </div>
      </div>

      {/* Action Banner / Quick Open Window */}
      <div className="bg-gradient-to-r from-blue-900 to-indigo-950 rounded-2xl p-6 text-white shadow-lg flex flex-col sm:flex-row items-center justify-between gap-4 border border-blue-800/40">
        <div className="space-y-1 text-center sm:text-left">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-500/20 text-blue-300 text-xs font-semibold border border-blue-400/20 mb-1">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Fast Desktop Register Modal</span>
          </div>
          <h2 className="text-lg font-bold">Ready to ring up a new customer?</h2>
          <p className="text-xs text-blue-200/80 max-w-xl">
            Launch the high-speed transaction window to search products, scan IMEIs or barcodes, adjust selling rates, apply discounts, and complete payments.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onOpenQuickSale && (
            <button
              type="button"
              onClick={() => onOpenQuickSale()}
              className="px-5 py-3 bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 text-white rounded-xl font-bold text-xs shadow-md transition-all flex items-center gap-2 shrink-0 cursor-pointer"
            >
              <Zap className="w-4 h-4" />
              <span>Open Quick Sale</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenNewSale && onOpenNewSale()}
            className="px-6 py-3 bg-white hover:bg-blue-50 active:bg-blue-100 text-blue-900 rounded-xl font-bold text-xs shadow-md transition-all flex items-center gap-2 shrink-0 cursor-pointer"
          >
            <ShoppingCart className="w-4 h-4 text-blue-600" />
            <span>Launch New Sale Window</span>
          </button>
        </div>
      </div>

      {/* Recent Completed Sales Ledger */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
          <div>
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <Receipt className="w-4 h-4 text-slate-600" />
              <span>Completed Sales Register ({filteredSales.length})</span>
            </h3>
            <p className="text-xs text-slate-500">
              Audit trail of Point of Sale transactions, official tax invoices, and payment statuses
            </p>
          </div>

          <div className="flex items-center gap-2">
            {/* Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search invoice or customer..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs focus:outline-hidden focus:border-blue-500 w-48 sm:w-56"
              />
            </div>

            {/* Payment Filter */}
            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
              className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 focus:outline-hidden focus:border-blue-500"
            >
              <option value="all">All Payments</option>
              <option value="cash">Cash</option>
              <option value="benefit_pay">BenefitPay</option>
              <option value="card">Card</option>
              <option value="customer_credit">Credit / Due</option>
              <option value="customer_advance">Customer Advance</option>
              <option value="partial">Partial Payment</option>
            </select>
          </div>
        </div>

        {/* Sales Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-100/75 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-3 px-4">Invoice #</th>
                <th className="py-3 px-4">Date &amp; Time</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Items</th>
                <th className="py-3 px-4">Payment</th>
                <th className="py-3 px-4 text-right">Grand Total</th>
                <th className="py-3 px-4 text-right">Status</th>
                <th className="py-3 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredSales.slice(0, 15).map((sale) => (
                <tr key={sale.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3 px-4 font-mono font-bold text-blue-700">
                    {sale.invoiceNumber}
                  </td>
                  <td className="py-3 px-4 text-slate-600 font-mono text-[11px] whitespace-nowrap">
                    {formatDateTime12h(sale.date || sale.createdAt)}
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-800">{sale.customerName}</div>
                    {sale.customerPhone && (
                      <div className="text-[10px] text-slate-400 font-mono">{sale.customerPhone}</div>
                    )}
                  </td>
                  <td className="py-3 px-4 text-slate-600">
                    <span className="font-semibold text-slate-800">
                      {sale.items.reduce((acc, it) => acc + it.quantity, 0)} item(s)
                    </span>
                    <div className="text-[11px] text-slate-400 truncate max-w-xs">
                      {sale.items.map((it) => it.productName).join(', ')}
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <span className="capitalize font-semibold text-slate-700">
                      {sale.dueAmount > 0 && sale.paidAmount > 0
                        ? `Partial (${sale.paymentMethod.replace('_', ' ')})`
                        : sale.paymentMethod === 'customer_advance'
                        ? 'Customer Advance'
                        : sale.paymentMethod.replace('_', ' ')}
                    </span>
                    {sale.advanceAmountUsed && sale.advanceAmountUsed > 0 && (
                      <div className="text-[10px] text-emerald-700 font-mono font-medium">
                        Advance Used: {formatBHD(sale.advanceAmountUsed)}
                      </div>
                    )}
                    {sale.paymentMethod === 'card' && sale.settlementDate && (
                      <div className="text-[10px] text-indigo-700 font-mono font-medium">
                        Settled: {sale.settlementDate}
                      </div>
                    )}
                    {sale.paymentMethod === 'card' && Boolean(sale.cardFeeAmount && sale.cardFeeAmount > 0) && (
                      <div className="text-[10px] text-rose-600 font-mono">
                        Fee: -{formatBHD(sale.cardFeeAmount)}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                    {formatBHD(sale.grandTotal)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    {sale.dueAmount > 0 ? (
                      <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                        Due: {formatBHD(sale.dueAmount)}
                      </span>
                    ) : (
                      <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                        Paid
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-center">
                    <div className="inline-flex items-center justify-center gap-1">
                      <button
                        type="button"
                        onClick={() => onSaleCompleted(sale, false, true)}
                        className="p-1.5 text-emerald-600 hover:text-emerald-800 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                        title={
                          sale.customerPhone
                            ? `One-click Send Invoice on WhatsApp to ${sale.customerPhone}`
                            : 'Send Invoice on WhatsApp'
                        }
                      >
                        <MessageCircle className="w-4 h-4 fill-current" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onSaleCompleted(sale)}
                        className="p-1.5 text-blue-600 hover:text-blue-800 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                        title="View & Print Official Tax Invoice / Receipt"
                      >
                        <Printer className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}

              {filteredSales.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400 text-xs">
                    No sales found matching your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Held Carts Modal */}
      {heldModalOpen && (
        <POSHoldModal
          isOpen={heldModalOpen}
          heldCarts={storage.getHeldCarts()}
          onClose={() => setHeldModalOpen(false)}
          onRestoreCart={(cart) => {
            storage.deleteHeldSale(cart.id);
            setHeldModalOpen(false);
            if (onRestoreHeldCart) {
              onRestoreHeldCart(cart);
            } else if (onOpenNewSale) {
              onOpenNewSale();
            }
          }}
          onDeleteHeldCart={(heldId) => {
            storage.deleteHeldSale(heldId);
          }}
        />
      )}

      {/* Returns Modal */}
      {returnsModalOpen && (
        <POSReturnsModal
          isOpen={returnsModalOpen}
          onClose={() => setReturnsModalOpen(false)}
          onReturnCompleted={(ret) => {
            alert(`Return ${ret.returnNumber} processed successfully.`);
          }}
        />
      )}
    </div>
  );
};
