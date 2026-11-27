import React, { useState } from 'react';
import {
  Customer,
  CustomerAdvanceTransaction,
  PaymentMethod,
  Supplier,
  SupplierAdvanceTransaction,
} from '../../types';
import { useStorage } from '../../hooks/useStorage';
import { formatBHD } from '../../services/storage';
import { belongsToPartyShop } from '../../utils/partyLedgerEngine';
import { AlertCircle, CheckCircle2, Edit3, RotateCcw, Wallet, X } from 'lucide-react';

interface PartyAdvanceModalProps {
  partyKind: 'customer' | 'supplier';
  initialCustomer?: Customer | null;
  initialSupplier?: Supplier | null;
  editingTransaction?: {
    partyKind: 'customer' | 'supplier';
    tx: CustomerAdvanceTransaction | SupplierAdvanceTransaction;
    mode: 'edit' | 'reverse';
  } | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export const PartyAdvanceModal: React.FC<PartyAdvanceModalProps> = ({
  partyKind,
  initialCustomer,
  initialSupplier,
  editingTransaction,
  onClose,
  onSuccess,
}) => {
  const { state, storage } = useStorage();
  const today = new Date().toISOString().slice(0, 10);

  const activeShopCustomers = (state.customers || []).filter(
    (c) => belongsToPartyShop(c.shopId, state.activeShopId) && c.status !== 'archived' && c.status !== 'inactive'
  );
  const activeShopSuppliers = (state.suppliers || []).filter(
    (s) => belongsToPartyShop(s.shopId, state.activeShopId) && s.status !== 'archived' && s.status !== 'inactive'
  );

  const effectiveKind = editingTransaction ? editingTransaction.partyKind : partyKind;
  const editTx = editingTransaction?.tx;
  const auditMode = editingTransaction?.mode;

  const [selectedPartyId, setSelectedPartyId] = useState<string>(() => {
    if (editTx) {
      return effectiveKind === 'customer'
        ? (editTx as CustomerAdvanceTransaction).customerId
        : (editTx as SupplierAdvanceTransaction).supplierId;
    }
    if (effectiveKind === 'customer') return initialCustomer?.id || activeShopCustomers[0]?.id || '';
    return initialSupplier?.id || activeShopSuppliers[0]?.id || '';
  });

  const [actionTab, setActionTab] = useState<'deposit' | 'refund' | 'correction'>('deposit');
  const [amount, setAmount] = useState<string>(editTx ? String(editTx.amount) : '');
  const [newCorrectedBal, setNewCorrectedBal] = useState<string>('');
  const [date, setDate] = useState<string>(editTx ? (editTx.date || today).slice(0, 10) : today);
  const [paymentMethod, setPaymentMethod] = useState<string>(
    editTx?.paymentMethod && editTx.paymentMethod !== 'correction' ? editTx.paymentMethod : 'cash'
  );
  const [bankAccountId, setBankAccountId] = useState<string>('');
  const [reference, setReference] = useState<string>(editTx?.reference || '');
  const [notes, setNotes] = useState<string>(editTx?.notes || '');
  const [auditReason, setAuditReason] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedParty =
    effectiveKind === 'customer'
      ? state.customers.find((c) => c.id === selectedPartyId)
      : state.suppliers.find((s) => s.id === selectedPartyId);

  const currentAdvanceBal = Math.max(0, selectedParty?.advanceBalance || 0);
  const bankAccounts = (state.bank_accounts || []).filter((b) => b && b.active !== false && !b.isDeleted);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (editingTransaction && editTx) {
      if (!auditReason.trim()) {
        setErrorMsg('Audit reason is mandatory for non-destructive edits or reversals.');
        return;
      }

      if (auditMode === 'reverse') {
        const res =
          effectiveKind === 'customer'
            ? storage.reverseCustomerAdvanceTransaction({
                transactionId: editTx.id,
                auditReason: auditReason.trim(),
              })
            : storage.reverseSupplierAdvanceTransaction({
                transactionId: editTx.id,
                auditReason: auditReason.trim(),
              });
        if (!res.success) {
          setErrorMsg(res.error || 'Failed to reverse advance transaction.');
          return;
        }
        onSuccess(`Reversed advance entry with immutable audit trail.`);
        onClose();
        return;
      }

      const numAmt = Number(Number(amount).toFixed(3));
      if (isNaN(numAmt) || numAmt <= 0) {
        setErrorMsg('Enter a valid positive amount.');
        return;
      }
      const res =
        effectiveKind === 'customer'
          ? storage.editCustomerAdvanceTransaction({
              transactionId: editTx.id,
              amount: numAmt,
              paymentMethod,
              date: `${date} 12:00`,
              reference: reference.trim() || undefined,
              notes: notes.trim() || undefined,
              auditReason: auditReason.trim(),
            })
          : storage.editSupplierAdvanceTransaction({
              transactionId: editTx.id,
              amount: numAmt,
              paymentMethod,
              date: `${date} 12:00`,
              reference: reference.trim() || undefined,
              notes: notes.trim() || undefined,
              auditReason: auditReason.trim(),
            });
      if (!res.success) {
        setErrorMsg(res.error || 'Failed to edit advance transaction.');
        return;
      }
      onSuccess(`Advance transaction updated (original reversed & replacement recorded).`);
      onClose();
      return;
    }

    if (!selectedPartyId) {
      setErrorMsg(`Please select a ${effectiveKind}.`);
      return;
    }

    if (actionTab === 'correction') {
      const bal = Number(Number(newCorrectedBal).toFixed(3));
      if (newCorrectedBal.trim() === '' || isNaN(bal) || bal < 0) {
        setErrorMsg('Enter a valid target balance of 0 or more.');
        return;
      }
      if (!auditReason.trim()) {
        setErrorMsg('Reason is required for a manual advance correction.');
        return;
      }
      const res =
        effectiveKind === 'customer'
          ? storage.recordCustomerAdvanceCorrection({
              customerId: selectedPartyId,
              newBalance: bal,
              reason: auditReason.trim(),
            })
          : storage.recordSupplierAdvanceCorrection({
              supplierId: selectedPartyId,
              newBalance: bal,
              reason: auditReason.trim(),
            });
      if (!res.success) {
        setErrorMsg(res.error || 'Correction failed.');
        return;
      }
      onSuccess(`Adjusted advance balance to ${formatBHD(bal)}.`);
      onClose();
      return;
    }

    const numAmt = Number(Number(amount).toFixed(3));
    if (isNaN(numAmt) || numAmt <= 0) {
      setErrorMsg('Enter a valid amount greater than zero.');
      return;
    }

    if (actionTab === 'deposit') {
      const res =
        effectiveKind === 'customer'
          ? storage.recordCustomerAdvanceDeposit({
              customerId: selectedPartyId,
              amount: numAmt,
              paymentMethod: paymentMethod as PaymentMethod,
              reference: reference.trim() || undefined,
              notes: notes.trim() || undefined,
              date: `${date} 12:00`,
            })
          : storage.recordSupplierAdvanceDeposit({
              supplierId: selectedPartyId,
              amount: numAmt,
              paymentMethod: paymentMethod as PaymentMethod,
              bankAccountId: paymentMethod !== 'cash' && bankAccountId ? bankAccountId : undefined,
              reference: reference.trim() || undefined,
              notes: notes.trim() || undefined,
              date: `${date} 12:00`,
            });
      if (!res.success) {
        setErrorMsg(res.error || 'Failed to record advance.');
        return;
      }
      onSuccess(
        effectiveKind === 'customer'
          ? `Recorded ${formatBHD(numAmt)} customer advance deposit.`
          : `Recorded ${formatBHD(numAmt)} advance paid to supplier.`
      );
      onClose();
      return;
    }

    // Refund advance
    const res =
      effectiveKind === 'customer'
        ? storage.recordCustomerAdvanceRefund({
            customerId: selectedPartyId,
            amount: numAmt,
            paymentMethod: paymentMethod as PaymentMethod,
            notes: notes.trim() || undefined,
            date: `${date} 12:00`,
          })
        : storage.recordSupplierAdvanceRefund({
            supplierId: selectedPartyId,
            amount: numAmt,
            paymentMethod: paymentMethod as PaymentMethod,
            bankAccountId: paymentMethod !== 'cash' && bankAccountId ? bankAccountId : undefined,
            notes: notes.trim() || undefined,
            date: `${date} 12:00`,
          });
    if (!res.success) {
      setErrorMsg(res.error || 'Failed to refund advance.');
      return;
    }
    onSuccess(`Refunded ${formatBHD(numAmt)} advance.`);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[55] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden text-slate-100 my-auto">
        <div className="px-6 py-4 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${
              auditMode === 'reverse'
                ? 'bg-rose-500/20 text-rose-400'
                : auditMode === 'edit'
                ? 'bg-amber-500/20 text-amber-400'
                : 'bg-emerald-500/20 text-emerald-400'
            }`}>
              {auditMode === 'reverse' ? (
                <RotateCcw className="w-5 h-5" />
              ) : auditMode === 'edit' ? (
                <Edit3 className="w-5 h-5" />
              ) : (
                <Wallet className="w-5 h-5" />
              )}
            </div>
            <div>
              <h3 className="text-base font-bold text-white">
                {auditMode === 'reverse'
                  ? `Reverse ${effectiveKind === 'customer' ? 'Customer' : 'Supplier'} Advance`
                  : auditMode === 'edit'
                  ? `Edit ${effectiveKind === 'customer' ? 'Customer' : 'Supplier'} Advance`
                  : effectiveKind === 'customer'
                  ? 'Customer Advance Ledger'
                  : 'Supplier Advance Payment'}
              </h3>
              <p className="text-xs text-slate-400">
                {editingTransaction
                  ? 'Non-destructive audit flow — preserves full transaction history'
                  : 'Strictly tracked in Advance Ledger & Cash/Bank (never as revenue or VAT)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {!editingTransaction && (
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-950 rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setActionTab('deposit');
                  setErrorMsg(null);
                }}
                className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                  actionTab === 'deposit'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {effectiveKind === 'customer' ? '+ Receive Advance' : '+ Pay Advance'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setActionTab('refund');
                  setErrorMsg(null);
                }}
                className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                  actionTab === 'refund'
                    ? 'bg-amber-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {effectiveKind === 'customer' ? 'Refund Back' : 'Supplier Refund'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setActionTab('correction');
                  setNewCorrectedBal(currentAdvanceBal.toFixed(3));
                  setErrorMsg(null);
                }}
                className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                  actionTab === 'correction'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Adjustment
              </button>
            </div>
          )}

          {!editingTransaction && (
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                {effectiveKind === 'customer' ? 'Select Customer *' : 'Select Supplier / Party *'}
              </label>
              <select
                value={selectedPartyId}
                onChange={(e) => setSelectedPartyId(e.target.value)}
                disabled={Boolean(initialCustomer || initialSupplier)}
                className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500 disabled:opacity-80"
              >
                {effectiveKind === 'customer'
                  ? activeShopCustomers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.phone}) — Adv: {formatBHD(c.advanceBalance || 0)}
                      </option>
                    ))
                  : activeShopSuppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.companyName || s.name} ({s.phone}) — Adv: {formatBHD(s.advanceBalance || 0)}
                      </option>
                    ))}
              </select>
            </div>
          )}

          {selectedParty && (
            <div className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-slate-950/70 border border-slate-800 text-xs">
              <span className="text-slate-400">Current Available Advance Balance</span>
              <span className="font-mono font-bold text-emerald-400 text-sm">
                {formatBHD(currentAdvanceBal)}
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {auditMode === 'reverse' && editTx ? (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs space-y-1">
                <div className="font-bold text-rose-300">
                  Original Entry: {editTx.type.toUpperCase()} — {formatBHD(editTx.amount)}
                </div>
                <div className="text-slate-300">
                  Date: {editTx.date} • Method: {(editTx.paymentMethod || 'cash').toUpperCase()}
                </div>
                <div className="text-slate-400">
                  This marks the original row as Reversed and creates an offsetting reversal entry in both the Advance Ledger and Cash/Bank.
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Audit Reason (Required) *</label>
                <input
                  type="text"
                  required
                  value={auditReason}
                  onChange={(e) => setAuditReason(e.target.value)}
                  placeholder="e.g. Duplicate deposit entry / customer cancelled booking"
                  className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>
          ) : actionTab === 'correction' && !editingTransaction ? (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Corrected Advance Balance (BHD) *</label>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  required
                  value={newCorrectedBal}
                  onChange={(e) => setNewCorrectedBal(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm font-mono text-white focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Audit Reason *</label>
                <input
                  type="text"
                  required
                  value={auditReason}
                  onChange={(e) => setAuditReason(e.target.value)}
                  placeholder="Reason for balance reconciliation..."
                  className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Amount (BHD) *</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.000"
                    className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm font-mono text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Date</label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Method</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value="cash">Cash</option>
                    <option value="benefit_pay">BenefitPay</option>
                    <option value="card">Card / POS</option>
                    <option value="bank_transfer">Bank Transfer</option>
                  </select>
                </div>
              </div>

              {effectiveKind === 'supplier' && paymentMethod !== 'cash' && bankAccounts.length > 0 && !editingTransaction && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Bank Account</label>
                  <select
                    value={bankAccountId}
                    onChange={(e) => setBankAccountId(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value="">General Bank Pool</option>
                    {bankAccounts.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.bankName} — {b.accountName}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Reference #</label>
                  <input
                    type="text"
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    placeholder="Receipt / Transfer Ref"
                    className="w-full px-3.5 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Notes / Remarks</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional notes..."
                    className="w-full px-3.5 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {auditMode === 'edit' && (
                <div>
                  <label className="block text-xs font-semibold text-amber-300 mb-1">Audit Reason (Required) *</label>
                  <input
                    type="text"
                    required
                    value={auditReason}
                    onChange={(e) => setAuditReason(e.target.value)}
                    placeholder="Why is this advance entry being adjusted?"
                    className="w-full px-3.5 py-2.5 bg-slate-800 border border-amber-500/50 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                  />
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`px-5 py-2.5 rounded-xl text-xs font-bold text-white flex items-center gap-1.5 ${
                auditMode === 'reverse'
                  ? 'bg-rose-600 hover:bg-rose-500'
                  : auditMode === 'edit'
                  ? 'bg-amber-600 hover:bg-amber-500'
                  : 'bg-emerald-600 hover:bg-emerald-500'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              {auditMode === 'reverse'
                ? 'Confirm Reversal'
                : auditMode === 'edit'
                ? 'Save Audited Edit'
                : actionTab === 'correction'
                ? 'Apply Adjustment'
                : actionTab === 'refund'
                ? 'Record Refund'
                : effectiveKind === 'customer'
                ? 'Receive Advance'
                : 'Pay Advance'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
