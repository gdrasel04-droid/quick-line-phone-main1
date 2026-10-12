import React, { useState, useMemo, useEffect } from 'react';
import { Customer } from '../../../types';
import { useStorage } from '../../../hooks/useStorage';
import { formatBHD } from '../../../services/storage';
import { Zap, X, AlertCircle, CheckCircle2, ShieldCheck, User, Phone } from 'lucide-react';
import { findDuplicateCustomer, normalizePhoneDigits } from './POSNewCustomerModal';

interface POSQuickCustomerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCustomerCreated: (customer: Customer) => void;
}

export const POSQuickCustomerModal: React.FC<POSQuickCustomerModalProps> = ({
  isOpen,
  onClose,
  onCustomerCreated,
}) => {
  const { state, storage } = useStorage();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('+973 ');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setName('');
      setPhone('+973 ');
      setError(null);
    }
  }, [isOpen]);

  // Check if customer with this phone number already exists
  const existingDuplicate = useMemo(() => {
    return findDuplicateCustomer(state.customers, phone);
  }, [state.customers, phone]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    const localDigits = normalizePhoneDigits(cleanPhone);

    // Requirement 6 & 7: If the mobile number already exists, do NOT create a duplicate customer.
    // Use the existing customer record and automatically attach it to the current sale.
    if (existingDuplicate) {
      if (
        cleanName &&
        (!existingDuplicate.name || existingDuplicate.name.trim().toLowerCase() === 'walk-in customer')
      ) {
        const updated = storage.updateCustomer(existingDuplicate.id, { name: cleanName }) || {
          ...existingDuplicate,
          name: cleanName,
        };
        onCustomerCreated(updated);
      } else {
        onCustomerCreated(existingDuplicate);
      }
      onClose();
      return;
    }

    if (!cleanPhone || cleanPhone === '+973' || localDigits.length < 6) {
      setError('A valid Mobile Number is required.');
      return;
    }

    // Customer Name is optional:
    // - If Name is entered: save customer with that name and mobile.
    // - If Name is left empty: keep "Walk-in Customer" behavior.
    const resolvedName = cleanName || 'Walk-in Customer';

    // Save lightweight quick customer in existing Customer database
    const created = storage.addCustomer({
      name: resolvedName,
      phone: cleanPhone,
      address: 'Bahrain',
    });

    onCustomerCreated(created);
    onClose();
  };

  const handleSelectExisting = () => {
    if (existingDuplicate) {
      const cleanName = name.trim();
      if (
        cleanName &&
        (!existingDuplicate.name || existingDuplicate.name.trim().toLowerCase() === 'walk-in customer')
      ) {
        const updated = storage.updateCustomer(existingDuplicate.id, { name: cleanName }) || {
          ...existingDuplicate,
          name: cleanName,
        };
        onCustomerCreated(updated);
      } else {
        onCustomerCreated(existingDuplicate);
      }
      onClose();
    }
  };

  return (
    <div
      id="pos-quick-customer-modal-backdrop"
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in"
    >
      <div
        id="pos-quick-customer-modal-card"
        className="bg-white rounded-2xl p-5 sm:p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in zoom-in-95"
      >
        <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <Zap className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm sm:text-base text-slate-900 tracking-tight flex items-center gap-2">
                <span>Quick Customer</span>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                  Ctrl+D
                </span>
              </h3>
              <p className="text-[11px] text-slate-500">
                Fast registration for current sale (Customer Name &amp; Mobile Number)
              </p>
            </div>
          </div>
          <button
            type="button"
            id="btn-close-quick-customer-modal"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
            title="Close (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="mb-3.5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        {/* Real-time duplicate customer alert */}
        {existingDuplicate && (
          <div className="mb-3.5 p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-900 space-y-1.5 animate-in fade-in">
            <div className="flex items-center justify-between">
              <span className="font-bold flex items-center gap-1 text-amber-800">
                <ShieldCheck className="w-4 h-4 text-amber-600" />
                Existing Customer Found
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-200 font-mono text-amber-900 font-bold">
                No Duplicate
              </span>
            </div>
            <p className="text-[11px] text-amber-800">
              Phone matches: <strong>{existingDuplicate.name}</strong> ({existingDuplicate.phone})
              {existingDuplicate.balanceDue > 0 && (
                <span className="text-rose-700 font-bold ml-1">
                  • Due: {formatBHD(existingDuplicate.balanceDue)}
                </span>
              )}
            </p>
            <button
              type="button"
              id="btn-quick-select-existing"
              onClick={handleSelectExisting}
              className="w-full mt-1 py-1.5 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Use Existing Customer ({existingDuplicate.name})</span>
            </button>
          </div>
        )}

        <form id="pos-quick-customer-form" onSubmit={handleSubmit} className="space-y-3.5">
          {/* Customer Name (Optional) */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Customer Name <span className="text-slate-400 font-normal">(Optional)</span>
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                id="input-quick-customer-name"
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Optional (leave empty for Walk-in Customer)"
                className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
              />
            </div>
          </div>

          {/* Mobile Number */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Mobile Number <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                id="input-quick-customer-phone"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+973 39XX XXXX"
                className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              id="btn-cancel-quick-customer"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              id="btn-submit-quick-customer"
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>{existingDuplicate ? 'Select Existing Customer' : 'Save & Select'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
