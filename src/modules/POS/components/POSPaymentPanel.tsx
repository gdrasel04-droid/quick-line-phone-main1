import React, { useState, useMemo } from 'react';
import { Customer, PaymentMethod, SaleItem } from '../../../types';
import { useStorage } from '../../../hooks/useStorage';
import { formatBHD } from '../../../services/storage';
import {
  computeSaleInvoiceTotals,
} from '../../../utils/invoiceDiscountSummary';
import { normalizeVatRatePercent, roundBHD } from '../../../utils/consignmentVat';
import {
  DollarSign,
  CreditCard,
  QrCode,
  Users,
  Split,
  UserPlus,
  ArrowRight,
  AlertCircle,
  Banknote,
  CheckCircle2,
  Calendar
} from 'lucide-react';

interface POSPaymentPanelProps {
  cart: SaleItem[];
  selectedCustomer: Customer | null;
  onSelectCustomer: (customer: Customer | null) => void;
  onOpenQuickCustomerModal: () => void;
  discountAmount: number;
  discountType: 'fixed' | 'percent';
  onDiscountChange: (amount: number, type: 'fixed' | 'percent') => void;
  onCompleteSale: (checkoutData: {
    paymentMethod: PaymentMethod;
    paidAmount: number;
    dueAmount: number;
    advanceAmountUsed?: number;
    notes?: string;
    splitDetails?: { cash?: number; benefitPay?: number; card?: number };
    cardFeePercentage?: number;
    cardFeeAmount?: number;
    grossSaleAmount?: number;
    netSalesAmount?: number;
    settlementDate?: string;
    expectedSettlementAmount?: number;
  }) => void;
  isProcessing?: boolean;
}

export const POSPaymentPanel: React.FC<POSPaymentPanelProps> = ({
  cart,
  selectedCustomer,
  onSelectCustomer,
  onOpenQuickCustomerModal,
  discountAmount,
  discountType,
  onDiscountChange,
  onCompleteSale,
  isProcessing = false,
}) => {
  const { state, storage } = useStorage();

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [isPartialPayment, setIsPartialPayment] = useState<boolean>(false);
  const [partialReceivedMethod, setPartialReceivedMethod] = useState<'cash' | 'benefit_pay' | 'card'>('cash');
  const [partialPaidInput, setPartialPaidInput] = useState<string>('');
  const [cashTendered, setCashTendered] = useState<string>('');
  const [orderNotes, setOrderNotes] = useState('');
  const [benefitRef, setBenefitRef] = useState('');
  const [cardAuthRef, setCardAuthRef] = useState('');
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  // Customer Advance Balance state
  const [useAdvance, setUseAdvance] = useState<boolean>(false);
  const [advanceAmountToUse, setAdvanceAmountToUse] = useState<string>('');
  const [advanceConfirmed, setAdvanceConfirmed] = useState<boolean>(false);
  const [advanceRemainderMethod, setAdvanceRemainderMethod] = useState<'cash' | 'benefit_pay' | 'card' | 'customer_credit'>('cash');

  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  const [settlementDate, setSettlementDate] = useState<string>(todayStr);

  const addDaysToDate = (baseDateStr: string, days: number): string => {
    try {
      const parts = baseDateStr.split('-');
      if (parts.length === 3) {
        const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
        d.setDate(d.getDate() + days);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
      }
    } catch {
      // fallback
    }
    return baseDateStr;
  };

  // Split payment state
  const [splitMethod1, setSplitMethod1] = useState<'cash' | 'benefit_pay' | 'card'>('cash');
  const [splitMethod2, setSplitMethod2] = useState<'benefit_pay' | 'card' | 'cash'>('benefit_pay');
  const [splitAmount1, setSplitAmount1] = useState<string>('');

  // Customer search state
  const [customerSearch, setCustomerSearch] = useState('');
  const [isCustomerDropdownOpen, setIsCustomerDropdownOpen] = useState(false);

  const currentShopId = storage.isSuperAdmin()
    ? storage.resolveNewItemShopId()
    : storage.getActiveShopId();
  const shopSettings = storage.getShopSettings(currentShopId);
  const vatEnabled = shopSettings.vatEnabled !== false && shopSettings.enableVat !== false;
  const taxRatePercent = vatEnabled
    ? normalizeVatRatePercent(shopSettings.taxRate ?? 10)
    : 0;

  // Calculations
  const { subtotal, discountValue, taxableAmount, taxAmount, grandTotal } = useMemo(() => {
    const res = computeSaleInvoiceTotals({
      items: cart,
      discountInput: discountAmount,
      discountType,
      vatEnabled,
      defaultTaxRatePercent: taxRatePercent,
    });
    return {
      subtotal: res.subtotal,
      discountValue: res.discount,
      taxableAmount: res.taxableAmount,
      taxAmount: res.taxAmount,
      grandTotal: res.grandTotal,
    };
  }, [cart, discountAmount, discountType, vatEnabled, taxRatePercent]);

  // Split payment remainder
  const splitPart1 = roundBHD(Math.min(grandTotal, Math.max(0, parseFloat(splitAmount1) || 0)));
  const splitPart2 = roundBHD(Math.max(0, grandTotal - splitPart1));

  // Partial payment calculations
  const partialPaidAmount = roundBHD(Math.min(grandTotal, Math.max(0, parseFloat(partialPaidInput) || 0)));
  const partialDueAmount = roundBHD(Math.max(0, grandTotal - partialPaidAmount));

  // Cash change calculation
  const tenderedNum = parseFloat(cashTendered) || grandTotal;
  const changeDue = roundBHD(Math.max(0, tenderedNum - grandTotal));

  // Customer Advance Balance memo & calculations
  const customerAdvanceBalance = selectedCustomer?.advanceBalance || 0;
  const effectiveAdvanceAmount = useMemo(() => {
    if (!useAdvance || customerAdvanceBalance <= 0) return 0;
    const maxAllowed = Math.min(customerAdvanceBalance, grandTotal);
    if (advanceAmountToUse === '') return maxAllowed;
    const parsed = parseFloat(advanceAmountToUse);
    if (isNaN(parsed) || parsed <= 0) return 0;
    return Math.min(maxAllowed, Number(parsed.toFixed(3)));
  }, [useAdvance, customerAdvanceBalance, grandTotal, advanceAmountToUse]);

  // Card POS Fee calculations (Shop-specific & applied ONLY when paymentMethod === 'card')
  const isCardFeeEnabled = Boolean(shopSettings.cardFeeEnabled);
  const cardFeePercentage = shopSettings.cardFeePercentage ?? 2.5;
  const isCardPayment = !isPartialPayment && paymentMethod === 'card';
  const cardFeeAmount = isCardPayment && isCardFeeEnabled
    ? Number(((grandTotal * cardFeePercentage) / 100).toFixed(3))
    : 0;
  const netSalesAmount = isCardPayment && isCardFeeEnabled
    ? Number(Math.max(0, grandTotal - cardFeeAmount).toFixed(3))
    : grandTotal;

  // Filtered customer list
  const filteredCustomers = useMemo(() => {
    if (!customerSearch.trim()) return state.customers.slice(0, 8);
    const q = customerSearch.toLowerCase().trim();
    return state.customers.filter(
      (c) =>
        (c.name && c.name.toLowerCase().includes(q)) ||
        (c.phone && c.phone.includes(q)) ||
        (c.cprNumber && c.cprNumber.includes(q))
    );
  }, [state.customers, customerSearch]);

  // Handle Quick Cash Buttons (Bahrain Dinars)
  const handleQuickCash = (amount: number) => {
    setCashTendered(amount.toFixed(3));
  };

  // Submit Sale handler with strict verification
  const handleCheckout = () => {
    setCheckoutError(null);

    if (cart.length === 0) {
      setCheckoutError('Cannot checkout: Cart is empty.');
      return;
    }

    // STRICT CHECK: For mobile phones, exact IMEI must be selected!
    for (let i = 0; i < cart.length; i++) {
      const it = cart[i];
      if (it.category === 'phones') {
        if (!it.imeiNumbers || it.imeiNumbers.length === 0 || !it.imeiNumbers[0]) {
          setCheckoutError(
            `⚠️ IMEI is required for "${it.productName}". Please assign an IMEI before completing the sale.`
          );
          return;
        }
      }
    }

    // Customer Credit & Partial Payment Validation
    if (!isPartialPayment && paymentMethod === 'customer_credit') {
      if (!selectedCustomer || selectedCustomer.id === 'cust_walkin') {
        setCheckoutError(
          'Customer Credit / Due requires selecting a registered customer account. Please select or register a customer first.'
        );
        return;
      }
    }

    if (isPartialPayment && partialDueAmount > 0) {
      if (!selectedCustomer || selectedCustomer.id === 'cust_walkin') {
        setCheckoutError(
          'Partial Payment with a remaining Due balance requires selecting a registered customer account. Please select or register a customer first.'
        );
        return;
      }
    }

    // Prepare payment distribution
    let paidAmount = grandTotal;
    let dueAmount = 0;
    let effectivePaymentMethod: PaymentMethod = isPartialPayment ? partialReceivedMethod : paymentMethod;
    let splitDetails: { cash?: number; benefitPay?: number; card?: number } | undefined = undefined;

    if (useAdvance && effectiveAdvanceAmount > 0) {
      if (!advanceConfirmed) {
        setCheckoutError('Please confirm deducting the customer advance balance before checking out.');
        return;
      }
      const remainderAfterAdvance = Math.max(0, Number((grandTotal - effectiveAdvanceAmount).toFixed(3)));
      if (remainderAfterAdvance === 0) {
        paidAmount = grandTotal;
        dueAmount = 0;
        effectivePaymentMethod = 'customer_advance';
      } else if (advanceRemainderMethod === 'customer_credit') {
        paidAmount = effectiveAdvanceAmount;
        dueAmount = remainderAfterAdvance;
        effectivePaymentMethod = 'customer_credit';
      } else {
        paidAmount = grandTotal;
        dueAmount = 0;
        effectivePaymentMethod = advanceRemainderMethod;
      }
    } else if (!isPartialPayment && paymentMethod === 'customer_credit') {
      paidAmount = 0;
      dueAmount = grandTotal;
      effectivePaymentMethod = 'customer_credit';
    } else if (isPartialPayment) {
      paidAmount = partialPaidAmount;
      dueAmount = partialDueAmount;
      effectivePaymentMethod = paidAmount > 0 ? partialReceivedMethod : 'customer_credit';
    } else if (paymentMethod === 'split') {
      paidAmount = grandTotal;
      splitDetails = {
        [splitMethod1 === 'benefit_pay' ? 'benefitPay' : splitMethod1]: splitPart1,
        [splitMethod2 === 'benefit_pay' ? 'benefitPay' : splitMethod2]: splitPart2,
      };
    }

    let notes = orderNotes.trim();
    if (useAdvance && effectiveAdvanceAmount > 0) {
      notes += ` [Customer Advance Used: ${formatBHD(effectiveAdvanceAmount)}]`;
    }
    if (effectivePaymentMethod === 'benefit_pay' && benefitRef) {
      notes += ` [BenefitPay Ref: ${benefitRef}]`;
    } else if (effectivePaymentMethod === 'card' && cardAuthRef) {
      notes += ` [Card Auth: ${cardAuthRef}]`;
    }

    onCompleteSale({
      paymentMethod: effectivePaymentMethod,
      paidAmount,
      dueAmount,
      advanceAmountUsed: (useAdvance && effectiveAdvanceAmount > 0) ? effectiveAdvanceAmount : undefined,
      notes: notes || undefined,
      splitDetails,
      cardFeePercentage: isCardPayment && isCardFeeEnabled ? cardFeePercentage : undefined,
      cardFeeAmount: isCardPayment && isCardFeeEnabled ? cardFeeAmount : undefined,
      grossSaleAmount: grandTotal,
      netSalesAmount: isCardPayment && isCardFeeEnabled ? netSalesAmount : grandTotal,
      settlementDate: isCardPayment ? settlementDate : undefined,
      expectedSettlementAmount: isCardPayment ? (isCardFeeEnabled ? netSalesAmount : grandTotal) : undefined,
    });
  };

  return (
    <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col gap-3.5">
      {/* Customer Header & Selector */}
      <div className="relative">
        <div className="flex items-center justify-between text-xs mb-1">
          <span className="font-bold text-slate-700 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-blue-600" />
            <span>Customer:</span>
          </span>
          <button
            type="button"
            onClick={onOpenQuickCustomerModal}
            className="text-[11px] font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1"
          >
            <UserPlus className="w-3 h-3" />
            <span>+ New (F3)</span>
          </button>
        </div>

        {/* Selected Customer Pill or Search Toggle */}
        <div
          onClick={() => setIsCustomerDropdownOpen(!isCustomerDropdownOpen)}
          className="p-2 bg-white border border-slate-300 rounded-xl flex items-center justify-between cursor-pointer hover:border-blue-400 transition-colors"
        >
          <div>
            <div className="font-bold text-xs text-slate-900">
              {selectedCustomer ? selectedCustomer.name : 'Walk-in Customer (General)'}
            </div>
            <div className="text-[11px] text-slate-500 font-mono">
              {selectedCustomer?.phone || 'Walk-in / General'}
              {selectedCustomer?.cprNumber && ` • CPR: ${selectedCustomer.cprNumber}`}
            </div>
          </div>

          {selectedCustomer && selectedCustomer.dueBalance > 0 ? (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
              Due: {formatBHD(selectedCustomer.dueBalance)}
            </span>
          ) : (
            <span className="text-[10px] font-bold text-slate-400">Change</span>
          )}
        </div>

        {/* Searchable Customer Dropdown */}
        {isCustomerDropdownOpen && (
          <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-30 p-2 text-xs animate-in fade-in">
            <input
              type="text"
              autoFocus
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
              placeholder="Search customer name, phone, CPR..."
              className="w-full p-2 mb-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            <div className="max-h-40 overflow-y-auto divide-y divide-slate-100">
              <button
                type="button"
                onClick={() => {
                  onSelectCustomer(null);
                  setIsCustomerDropdownOpen(false);
                  setUseAdvance(false);
                  setAdvanceConfirmed(false);
                  setAdvanceAmountToUse('');
                }}
                className="w-full p-2 text-left hover:bg-slate-50 rounded font-semibold text-slate-700"
              >
                Walk-in Customer (General)
              </button>
              {filteredCustomers.map((cust) => (
                <button
                  key={cust.id}
                  type="button"
                  onClick={() => {
                    onSelectCustomer(cust);
                    setIsCustomerDropdownOpen(false);
                    setUseAdvance(false);
                    setAdvanceConfirmed(false);
                    setAdvanceAmountToUse('');
                  }}
                  className="w-full p-2 text-left hover:bg-slate-50 rounded flex items-center justify-between gap-1"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 truncate">{cust.name}</div>
                    <div className="text-[11px] text-slate-400 font-mono truncate">{cust.phone}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {cust.advanceBalance && cust.advanceBalance > 0 ? (
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                        Adv: +{formatBHD(cust.advanceBalance)}
                      </span>
                    ) : null}
                    {cust.dueBalance > 0 && (
                      <span className="text-[10px] font-bold text-amber-700 font-mono">
                        Due: {formatBHD(cust.dueBalance)}
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Customer advance deposit reminder - ONLY if customer has positive advance balance */}
      {selectedCustomer && (selectedCustomer.advanceBalance || 0) > 0 && (
        <div className="p-2.5 bg-emerald-50 border border-emerald-300 rounded-xl text-xs text-emerald-950 flex items-center justify-between animate-in fade-in">
          <div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              <span className="font-bold text-emerald-950">Customer Advance Deposit:</span>
            </div>
            <span className="text-[10.5px] text-emerald-700">Available client deposit held by shop</span>
          </div>
          <div className="text-right">
            <span className="font-mono font-bold text-emerald-900 text-sm block">
              +{formatBHD(selectedCustomer.advanceBalance || 0)}
            </span>
            {!useAdvance ? (
              <button
                type="button"
                onClick={() => {
                  setUseAdvance(true);
                  setAdvanceConfirmed(true);
                  setAdvanceAmountToUse(Math.min(selectedCustomer.advanceBalance || 0, grandTotal).toFixed(3));
                  setIsPartialPayment(false);
                }}
                className="text-[10px] font-bold text-emerald-800 bg-emerald-200/90 hover:bg-emerald-300 px-2 py-0.5 rounded cursor-pointer transition-colors mt-0.5 inline-block"
              >
                Use Advance
              </button>
            ) : (
              <span className="text-[10px] font-bold text-emerald-800 bg-emerald-200/70 px-1.5 py-0.5 rounded">
                Active in Payment
              </span>
            )}
          </div>
        </div>
      )}

      {/* Financial Summary */}
      <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1.5 text-xs">
        <div className="flex justify-between text-slate-600">
          <span>Subtotal:</span>
          <span className="font-mono font-semibold">{formatBHD(subtotal)}</span>
        </div>

        {/* Order Discount Row */}
        <div className="flex items-center justify-between text-slate-600">
          <div className="flex items-center gap-1.5">
            <span>Discount:</span>
            <div className="flex items-center bg-slate-100 rounded-md p-0.5 text-[10px]">
              <button
                type="button"
                onClick={() => onDiscountChange(discountAmount, 'fixed')}
                className={`px-1.5 py-0.5 rounded ${
                  discountType === 'fixed' ? 'bg-white font-bold text-blue-600 shadow-2xs' : 'text-slate-500'
                }`}
              >
                BHD
              </button>
              <button
                type="button"
                onClick={() => onDiscountChange(discountAmount, 'percent')}
                className={`px-1.5 py-0.5 rounded ${
                  discountType === 'percent' ? 'bg-white font-bold text-blue-600 shadow-2xs' : 'text-slate-500'
                }`}
              >
                %
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <input
              type="number"
              min="0"
              step={discountType === 'fixed' ? '0.500' : '1'}
              value={discountAmount || ''}
              onChange={(e) => onDiscountChange(parseFloat(e.target.value) || 0, discountType)}
              placeholder="0"
              className="w-16 px-1.5 py-0.5 border border-slate-200 rounded text-right font-mono text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            {discountValue > 0 && (
              <span className="font-mono font-semibold text-rose-600">
                -{formatBHD(discountValue)}
              </span>
            )}
          </div>
        </div>

        {/* VAT */}
        <div className="flex justify-between text-slate-600">
          <span>
            {vatEnabled && taxRatePercent > 0
              ? `Bahrain VAT (${taxRatePercent}% NBR):`
              : 'Bahrain VAT (Disabled - 0%):'}
          </span>
          <span className="font-mono">{formatBHD(taxAmount)}</span>
        </div>

        {/* Grand Total */}
        <div className="pt-2 border-t border-slate-200 flex justify-between items-baseline">
          <span className="font-extrabold text-sm text-slate-900">
            Grand Total {isCardPayment && isCardFeeEnabled ? '(Gross)' : ''}:
          </span>
          <span className="font-mono font-black text-xl text-blue-600">
            {formatBHD(grandTotal)}
          </span>
        </div>

        {/* Card POS Fee Deduction Breakdown */}
        {isCardPayment && isCardFeeEnabled && (
          <div className="p-2.5 bg-indigo-50/85 border border-indigo-200 rounded-xl space-y-1 text-xs animate-in fade-in">
            <div className="flex justify-between text-indigo-900 font-semibold">
              <span className="flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-indigo-600" />
                <span>Card POS Fee ({cardFeePercentage}%):</span>
              </span>
              <span className="font-mono font-bold text-rose-600">
                -{formatBHD(cardFeeAmount)}
              </span>
            </div>
            <div className="pt-1 border-t border-indigo-200/70 flex justify-between font-bold">
              <span className="text-indigo-950 font-extrabold">Recognized Net Sales:</span>
              <span className="font-mono font-black text-indigo-700">
                {formatBHD(netSalesAmount)}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Payment Method Selector */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <div className="text-[11px] font-bold text-slate-600 uppercase">
            Payment Method
          </div>
          {selectedCustomer && (selectedCustomer.advanceBalance || 0) > 0 && (
            <span className="text-[10px] font-mono font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
              Advance: {formatBHD(selectedCustomer.advanceBalance || 0)}
            </span>
          )}
        </div>

        {/* "Use Advance Balance" Card - ONLY shown if customer has positive advance balance */}
        {selectedCustomer && (selectedCustomer.advanceBalance || 0) > 0 && (
          <div
            className={`p-2.5 rounded-xl border transition-all ${
              useAdvance
                ? 'bg-emerald-50/90 border-emerald-400 shadow-xs'
                : 'bg-emerald-50/30 hover:bg-emerald-50/60 border-emerald-200'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className={`p-1.5 rounded-lg shrink-0 ${useAdvance ? 'bg-emerald-600 text-white' : 'bg-emerald-100 text-emerald-800'}`}>
                  <Banknote className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                    <span>Use Advance Balance</span>
                    <span className="text-[10px] font-mono font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.2 rounded">
                      Avail: {formatBHD(selectedCustomer.advanceBalance || 0)}
                    </span>
                  </div>
                  <div className="text-[10.5px] text-slate-500 truncate">
                    {useAdvance ? 'Deducting from deposit on confirmation' : 'Apply customer deposit towards invoice'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (useAdvance) {
                    setUseAdvance(false);
                    setAdvanceConfirmed(false);
                    setAdvanceAmountToUse('');
                  } else {
                    setUseAdvance(true);
                    setAdvanceConfirmed(true);
                    setAdvanceAmountToUse(Math.min(selectedCustomer.advanceBalance || 0, grandTotal).toFixed(3));
                    setIsPartialPayment(false);
                  }
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer shrink-0 ${
                  useAdvance
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-white text-emerald-800 border border-emerald-300 hover:bg-emerald-50'
                }`}
              >
                {useAdvance ? '✓ Using Advance' : 'Apply Advance'}
              </button>
            </div>

            {useAdvance && (
              <div className="mt-2 pt-2 border-t border-emerald-200/80 space-y-2 text-xs animate-in fade-in">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-700 mb-0.5">
                      Advance Amount:
                    </label>
                    <div className="relative flex items-center">
                      <span className="absolute left-2 text-[11px] font-mono font-bold text-slate-500">BD</span>
                      <input
                        type="number"
                        min="0.001"
                        max={Math.min(selectedCustomer.advanceBalance || 0, grandTotal)}
                        step="0.001"
                        value={advanceAmountToUse}
                        onChange={(e) => setAdvanceAmountToUse(e.target.value)}
                        className="w-full pl-7 pr-2 py-1 border border-emerald-300 rounded-lg text-xs font-mono font-bold focus:ring-1 focus:ring-emerald-500 bg-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-700 mb-0.5">
                      Remaining Amount:
                    </label>
                    <div className="py-1 px-2 bg-white border border-slate-200 rounded-lg font-mono font-bold text-slate-900 text-xs flex items-center h-[28px]">
                      {formatBHD(Math.max(0, Number((grandTotal - effectiveAdvanceAmount).toFixed(3))))}
                    </div>
                  </div>
                </div>

                {Number((grandTotal - effectiveAdvanceAmount).toFixed(3)) > 0 && (
                  <div className="p-2 bg-amber-50/80 border border-amber-200 rounded-lg space-y-1">
                    <span className="font-bold text-[10px] text-amber-950 block">
                      Pay remainder ({formatBHD(Number((grandTotal - effectiveAdvanceAmount).toFixed(3)))}) via:
                    </span>
                    <div className="grid grid-cols-4 gap-1">
                      {[
                        { id: 'cash' as const, label: 'Cash' },
                        { id: 'card' as const, label: 'Card' },
                        { id: 'benefit_pay' as const, label: 'Benefit' },
                        { id: 'customer_credit' as const, label: 'Due' },
                      ].map((rem) => (
                        <button
                          key={rem.id}
                          type="button"
                          onClick={() => setAdvanceRemainderMethod(rem.id)}
                          className={`px-1 py-1 rounded text-[10px] font-bold transition-all cursor-pointer ${
                            advanceRemainderMethod === rem.id
                              ? 'bg-blue-600 text-white shadow-xs'
                              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {rem.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <label className="flex items-center gap-2 cursor-pointer pt-0.5 select-none">
                  <input
                    type="checkbox"
                    checked={advanceConfirmed}
                    onChange={(e) => setAdvanceConfirmed(e.target.checked)}
                    className="w-3.5 h-3.5 rounded text-emerald-600 focus:ring-emerald-500"
                  />
                  <span className="text-[10.5px] font-bold text-emerald-950">
                    Confirm deducting {formatBHD(effectiveAdvanceAmount)} from advance balance
                  </span>
                </label>
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-3 gap-1.5 text-[11px]">
          {[
            { id: 'cash', label: 'Cash', icon: DollarSign },
            { id: 'card', label: 'Card', icon: CreditCard },
            { id: 'benefit_pay', label: 'BenefitPay', icon: QrCode },
            { id: 'customer_credit', label: 'Credit/Due', icon: Banknote },
            { id: 'partial', label: 'Partial Pay', icon: Users },
            { id: 'split', label: 'Split', icon: Split },
          ].map((m) => {
            const Icon = m.icon;
            const isSelected = m.id === 'partial' ? isPartialPayment : (!isPartialPayment && paymentMethod === m.id);
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  if (m.id === 'partial') {
                    setIsPartialPayment(true);
                    setPaymentMethod(partialReceivedMethod);
                  } else {
                    setIsPartialPayment(false);
                    setPaymentMethod(m.id as PaymentMethod);
                    setPartialPaidInput('');
                    if (m.id === 'cash' || m.id === 'benefit_pay' || m.id === 'card') {
                      setPartialReceivedMethod(m.id);
                    }
                  }
                }}
                className={`py-2 px-1 rounded-xl flex flex-col items-center gap-1 font-bold transition-all ${
                  isSelected
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="truncate">{m.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {isPartialPayment && (
        <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-xl space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-amber-950">Received Via:</span>
            <div className="inline-flex rounded-lg border border-amber-300 bg-white p-0.5 text-[10px]">
              {[
                { id: 'cash' as const, label: 'Cash' },
                { id: 'benefit_pay' as const, label: 'BenefitPay' },
                { id: 'card' as const, label: 'Card' },
              ].map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    setPartialReceivedMethod(ch.id);
                    setPaymentMethod(ch.id);
                  }}
                  className={`px-2 py-0.5 rounded font-bold ${
                    partialReceivedMethod === ch.id ? 'bg-blue-600 text-white' : 'text-slate-600'
                  }`}
                >
                  {ch.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Amount Actually Received (BD):
            </label>
            <input
              type="number"
              min="0"
              max={grandTotal}
              step="0.001"
              value={partialPaidInput}
              onChange={(e) => setPartialPaidInput(e.target.value)}
              placeholder="0.000"
              className="w-full px-2.5 py-1.5 bg-white border border-amber-300 rounded-lg text-xs font-mono font-bold"
            />
          </div>
          <div className="pt-1.5 border-t border-amber-200/80 flex items-center justify-between">
            <span className="font-bold text-amber-950">Remaining Balance (Due):</span>
            <span className="font-mono font-black text-rose-700">{formatBHD(partialDueAmount)}</span>
          </div>
        </div>
      )}

      {/* Payment Method Specific Panels */}
      {paymentMethod === 'cash' && (
        <div className="p-2.5 bg-white rounded-xl border border-slate-200 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-700">Cash Tendered:</span>
            <div className="relative w-32">
              <input
                type="number"
                step="0.500"
                value={cashTendered}
                onChange={(e) => setCashTendered(e.target.value)}
                placeholder={grandTotal.toFixed(3)}
                className="w-full px-2 py-1 border border-slate-300 rounded-lg text-right font-mono font-bold text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Quick Denomination Pills (Bahrain Dinars) */}
          <div className="flex items-center gap-1 overflow-x-auto text-[10px]">
            <button
              type="button"
              onClick={() => setCashTendered(grandTotal.toFixed(3))}
              className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded"
            >
              Exact
            </button>
            {[5, 10, 20, 50].map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => handleQuickCash(amt)}
                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold font-mono rounded"
              >
                {amt} BD
              </button>
            ))}
          </div>

          {/* Change Return */}
          <div className="pt-1.5 border-t border-slate-100 flex justify-between font-bold">
            <span className="text-slate-600">Change Due to Customer:</span>
            <span className="font-mono text-emerald-700 font-black">
              {formatBHD(changeDue)}
            </span>
          </div>
        </div>
      )}

      {paymentMethod === 'benefit_pay' && (
        <div className="p-3 bg-red-50/70 border border-red-200 rounded-xl space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-red-900 font-bold">
              <QrCode className="w-4 h-4 text-red-600" />
              <span>BenefitPay (Bahrain Fawri+)</span>
            </div>
            {state.settings.phone && (
              <span className="font-mono font-bold text-red-950 text-xs">
                {state.settings.phone}
              </span>
            )}
          </div>
          <input
            type="text"
            value={benefitRef}
            onChange={(e) => setBenefitRef(e.target.value)}
            placeholder="Enter BenefitPay Ref / Fawri+ ID (Optional)..."
            className="w-full px-2.5 py-1.5 bg-white border border-red-200 rounded-lg text-xs font-mono focus:outline-none focus:ring-1 focus:ring-red-500"
          />
        </div>
      )}

      {paymentMethod === 'card' && (
        <div className="p-3 bg-indigo-50/70 border border-indigo-200 rounded-xl space-y-2.5 text-xs animate-in fade-in">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-bold text-indigo-950">
              <CreditCard className="w-4 h-4 text-indigo-600" />
              <span>Card / POS Surcharge</span>
            </div>
            {isCardFeeEnabled ? (
              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-indigo-600 text-white font-mono">
                {cardFeePercentage}% Active
              </span>
            ) : (
              <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-200 text-slate-600">
                Fee Disabled (0%)
              </span>
            )}
          </div>

          {isCardFeeEnabled ? (
            <div className="p-2.5 bg-white border border-indigo-100 rounded-lg space-y-1.5 text-xs shadow-2xs">
              <div className="flex items-center justify-between text-slate-600">
                <span>Card POS Fee Rate:</span>
                <span className="font-mono font-bold text-indigo-900">{cardFeePercentage}%</span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>Gross Sale Amount:</span>
                <span className="font-mono font-semibold text-slate-900">{formatBHD(grandTotal)}</span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>Card POS Fee:</span>
                <span className="font-mono font-bold text-rose-600">-{formatBHD(cardFeeAmount)}</span>
              </div>
              <div className="pt-1.5 border-t border-slate-200 flex items-center justify-between font-bold">
                <span className="text-indigo-950 font-extrabold">Net Sales Amount:</span>
                <span className="font-mono font-black text-indigo-700">{formatBHD(netSalesAmount)}</span>
              </div>
              <p className="text-[10px] text-slate-400 pt-0.5 leading-tight">
                Customer pays {formatBHD(grandTotal)}. Card POS fee {formatBHD(cardFeeAmount)} is deducted once from net sales and recognized profit.
              </p>
            </div>
          ) : (
            <p className="text-[11px] text-slate-500 leading-tight">
              Card POS fee is deactivated in Settings. Customer pays gross amount {formatBHD(grandTotal)} with zero surcharge.
            </p>
          )}

          <div className="space-y-1 pt-0.5">
            <span className="font-bold text-slate-700">Card POS Terminal Reference:</span>
            <input
              type="text"
              value={cardAuthRef}
              onChange={(e) => setCardAuthRef(e.target.value)}
              placeholder="Auth Code / Terminal Ref # (Optional)..."
              className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          {/* Settlement / Accounting Date Selector */}
          <div className="p-2.5 bg-white border border-indigo-200 rounded-lg space-y-2 text-xs shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-indigo-950 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                <span>Settlement / Accounting Date:</span>
              </span>
              <span className="text-[10px] font-mono text-indigo-600 font-bold bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-100">
                Card Attribution
              </span>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="date"
                value={settlementDate}
                onChange={(e) => setSettlementDate(e.target.value)}
                className="flex-1 px-2.5 py-1.5 bg-white border border-indigo-300 rounded-lg text-xs font-mono font-bold text-indigo-950 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>

            {/* Delay Presets for weekends and bank holidays */}
            <div className="flex items-center gap-1 flex-wrap text-[10px]">
              <span className="text-slate-400 font-medium mr-0.5">Delay:</span>
              <button
                type="button"
                onClick={() => setSettlementDate(todayStr)}
                className={`px-2 py-0.5 rounded font-mono font-semibold border transition-colors cursor-pointer ${
                  settlementDate === todayStr
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                    : 'bg-white text-slate-700 border-indigo-200 hover:bg-indigo-50'
                }`}
                title="Same calendar day as actual sale transaction"
              >
                Same Day (T+0)
              </button>
              <button
                type="button"
                onClick={() => setSettlementDate(addDaysToDate(todayStr, 1))}
                className={`px-2 py-0.5 rounded font-mono font-semibold border transition-colors cursor-pointer ${
                  settlementDate === addDaysToDate(todayStr, 1)
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                    : 'bg-white text-slate-700 border-indigo-200 hover:bg-indigo-50'
                }`}
                title="Next calendar day bank deposit (Standard POS T+1)"
              >
                Next Day (T+1)
              </button>
              <button
                type="button"
                onClick={() => setSettlementDate(addDaysToDate(todayStr, 2))}
                className={`px-2 py-0.5 rounded font-mono font-semibold border transition-colors cursor-pointer ${
                  settlementDate === addDaysToDate(todayStr, 2)
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                    : 'bg-white text-slate-700 border-indigo-200 hover:bg-indigo-50'
                }`}
                title="Weekend delay (Friday/Saturday) settlement"
              >
                +2 Days (Weekend)
              </button>
              <button
                type="button"
                onClick={() => setSettlementDate(addDaysToDate(todayStr, 3))}
                className={`px-2 py-0.5 rounded font-mono font-semibold border transition-colors cursor-pointer ${
                  settlementDate === addDaysToDate(todayStr, 3)
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                    : 'bg-white text-slate-700 border-indigo-200 hover:bg-indigo-50'
                }`}
                title="Bank holiday or long weekend delay settlement"
              >
                +3 Days (Holiday)
              </button>
            </div>

            <div className="pt-1.5 border-t border-indigo-100 text-[11px] text-slate-600 space-y-1">
              <div className="flex justify-between">
                <span>Actual Sale Date:</span>
                <strong className="font-mono text-slate-800">{todayStr}</strong>
              </div>
              <div className="flex justify-between">
                <span>Expected Bank Settlement:</span>
                <strong className="font-mono text-indigo-700">
                  {formatBHD(isCardFeeEnabled ? netSalesAmount : grandTotal)} on {settlementDate}
                </strong>
              </div>
              <p className="text-slate-500 pt-0.5 text-[10px] leading-tight">
                Stock deduction and original transaction record stay on actual sale date ({todayStr}). Net revenue and profit are attributed to {settlementDate} in accounting reports.
              </p>
            </div>
          </div>
        </div>
      )}

      {paymentMethod === 'split' && (
        <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-2 text-xs">
          <div className="font-bold text-slate-800 text-[11px]">Split Payment Breakdown:</div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] text-slate-500 mb-0.5">Method 1 (Cash/Card)</label>
              <input
                type="number"
                step="0.500"
                value={splitAmount1}
                onChange={(e) => setSplitAmount1(e.target.value)}
                placeholder="0.000 BD"
                className="w-full px-2 py-1 border border-slate-300 rounded-lg text-xs font-mono font-bold"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-500 mb-0.5">Method 2 (Remainder)</label>
              <div className="w-full px-2 py-1 bg-slate-100 border border-slate-200 rounded-lg text-xs font-mono font-bold text-blue-600">
                {formatBHD(splitPart2)}
              </div>
            </div>
          </div>
        </div>
      )}

      {paymentMethod === 'customer_credit' && (
        <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-xl text-xs space-y-1">
          <div className="font-bold text-amber-900">On-Account Due / Customer Credit</div>
          <p className="text-[11px] text-amber-700 leading-relaxed">
            The grand total of <strong>{formatBHD(grandTotal)}</strong> will be added to{' '}
            <strong>{selectedCustomer?.name || 'Customer'}</strong>&apos;s ledger.
          </p>
        </div>
      )}

      {/* Checkout Error Message */}
      {checkoutError && (
        <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-semibold flex items-center gap-1.5 animate-in fade-in">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{checkoutError}</span>
        </div>
      )}

      {/* Complete Sale Button */}
      <button
        type="button"
        onClick={handleCheckout}
        disabled={isProcessing || cart.length === 0}
        className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-99 text-white font-extrabold text-sm shadow-md transition-all flex items-center justify-between disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
      >
        <span className="flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5" />
          <span>Complete Sale (F9)</span>
        </span>
        <span className="font-mono text-base font-black bg-emerald-700/60 px-2.5 py-0.5 rounded-lg">
          {formatBHD(grandTotal)}
        </span>
      </button>
    </div>
  );
};
