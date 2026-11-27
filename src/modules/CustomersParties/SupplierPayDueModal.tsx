import React, { useMemo, useState } from 'react';
import { Supplier } from '../../types';
import { useStorage } from '../../hooks/useStorage';
import { formatBHD } from '../../services/storage';
import { belongsToPartyShop, matchesSupplierRecord } from '../../utils/partyLedgerEngine';
import { Building2, CheckCircle2, AlertCircle, X, Wallet } from 'lucide-react';

interface SupplierPayDueModalProps {
  supplier: Supplier;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export const SupplierPayDueModal: React.FC<SupplierPayDueModalProps> = ({
  supplier,
  onClose,
  onSuccess,
}) => {
  const { state, storage } = useStorage();

  const unpaidPOs = useMemo(() => {
    return (state.purchases || []).filter(
      (po) =>
        belongsToPartyShop(po.shopId, state.activeShopId) &&
        matchesSupplierRecord(supplier, po) &&
        (po.dueAmount || 0) > 0.0001
    );
  }, [state.purchases, state.activeShopId, supplier]);

  const totalDue = Math.max(0, supplier.dueBalance ?? supplier.balanceDue ?? 0);
  const availableAdvance = Math.max(0, supplier.advanceBalance || 0);

  const [selectedPoId, setSelectedPoId] = useState<string>(unpaidPOs[0]?.id || 'account');
  const [amount, setAmount] = useState<string>(() => {
    if (unpaidPOs[0]) return unpaidPOs[0].dueAmount.toFixed(3);
    return totalDue.toFixed(3);
  });
  const [paymentMethod, setPaymentMethod] = useState<string>('bank_transfer');
  const [notes, setNotes] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedPO = unpaidPOs.find((p) => p.id === selectedPoId);

  const handleSelectTarget = (nextId: string) => {
    setSelectedPoId(nextId);
    const matched = unpaidPOs.find((p) => p.id === nextId);
    if (matched) {
      setAmount(matched.dueAmount.toFixed(3));
    } else {
      setAmount(totalDue.toFixed(3));
    }
    setErrorMsg(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const numAmt = Number(Number(amount).toFixed(3));
    if (isNaN(numAmt) || numAmt <= 0) {
      setErrorMsg('Please enter a payment amount greater than zero.');
      return;
    }

    if (paymentMethod === 'supplier_advance') {
      if (numAmt > availableAdvance + 0.0001) {
        setErrorMsg(`Available supplier advance is only ${formatBHD(availableAdvance)}.`);
        return;
      }
      if (!selectedPO) {
        setErrorMsg('Select a specific unpaid Purchase Order to adjust supplier advance against it.');
        return;
      }
      const advRes = storage.deductSupplierAdvance({
        supplierId: supplier.id,
        amount: Math.min(numAmt, selectedPO.dueAmount),
        purchaseNumber: selectedPO.purchaseNumber,
        purchaseId: selectedPO.id,
        notes: notes.trim() || `Advance adjusted against ${selectedPO.purchaseNumber}`,
      });
      if (!advRes.success) {
        setErrorMsg(advRes.error || 'Failed to apply supplier advance.');
        return;
      }
      storage.payPurchaseOrder(
        selectedPO.id,
        Math.min(numAmt, selectedPO.dueAmount),
        'supplier_advance',
        notes.trim() || `Adjusted from Supplier Advance Ledger`
      );
      onSuccess(`Applied ${formatBHD(Math.min(numAmt, selectedPO.dueAmount))} supplier advance to ${selectedPO.purchaseNumber}.`);
      onClose();
      return;
    }

    if (selectedPO) {
      storage.payPurchaseOrder(
        selectedPO.id,
        numAmt,
        paymentMethod,
        notes.trim() || `Payable settlement for ${selectedPO.purchaseNumber}`
      );
      onSuccess(`Paid ${formatBHD(Math.min(numAmt, selectedPO.dueAmount))} towards ${selectedPO.purchaseNumber}.`);
      onClose();
      return;
    }

    if (numAmt > totalDue + 0.0001 && totalDue > 0) {
      setErrorMsg(`Payment cannot exceed supplier payable balance of ${formatBHD(totalDue)}.`);
      return;
    }

    storage.settleSupplierDue(
      supplier.id,
      numAmt,
      paymentMethod,
      notes.trim() || `Supplier account settlement`
    );
    onSuccess(`Settled ${formatBHD(numAmt)} payable for ${supplier.companyName || supplier.name}.`);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden text-slate-100">
        <div className="px-5 py-4 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center">
              <Building2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Pay Supplier Payable</h3>
              <p className="text-[11px] text-slate-400">{supplier.companyName || supplier.name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30">
              <div className="text-[11px] text-amber-300 font-semibold">Payable Balance</div>
              <div className="text-base font-extrabold font-mono text-amber-400 mt-0.5">{formatBHD(totalDue)}</div>
            </div>
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
              <div className="text-[11px] text-emerald-300 font-semibold">Available Advance</div>
              <div className="text-base font-extrabold font-mono text-emerald-400 mt-0.5">{formatBHD(availableAdvance)}</div>
            </div>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">Apply To</label>
            <select
              value={selectedPoId}
              onChange={(e) => handleSelectTarget(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-amber-500"
            >
              {unpaidPOs.map((po) => (
                <option key={po.id} value={po.id}>
                  {po.purchaseNumber} — Due {formatBHD(po.dueAmount)}
                </option>
              ))}
              <option value="account">General Supplier Payable Account ({formatBHD(totalDue)})</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Amount (BHD) *</label>
              <input
                type="number"
                step="0.001"
                min="0.001"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm font-mono text-white focus:outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Method</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-amber-500"
              >
                <option value="bank_transfer">Bank Transfer</option>
                <option value="cash">Cash</option>
                <option value="benefit_pay">BenefitPay</option>
                <option value="card">Card</option>
                {availableAdvance > 0 && selectedPO && (
                  <option value="supplier_advance">
                    Apply Supplier Advance ({formatBHD(availableAdvance)})
                  </option>
                )}
              </select>
            </div>
          </div>

          {paymentMethod === 'supplier_advance' && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs">
              <Wallet className="w-4 h-4 shrink-0" />
              <span>Adjusts against prepaid supplier advance without double-counting Cash/Bank.</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">Notes / Reference</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Transfer reference or payment remarks..."
              className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              Record Supplier Payment
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
