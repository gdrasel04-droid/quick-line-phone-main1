import React, { useState, useMemo } from 'react';
import { Customer } from '../../../types';
import { useStorage } from '../../../hooks/useStorage';
import { formatBHD } from '../../../services/storage';
import { UserPlus, X, AlertCircle, CheckCircle2, ShieldCheck, Mail, MapPin, Phone, User, FileText } from 'lucide-react';

interface POSNewCustomerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCustomerCreated: (customer: Customer) => void;
}

export const normalizePhoneDigits = (phone: string): string => {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('00973')) return digits.slice(5);
  if (digits.startsWith('973') && (digits.length > 8 || phone.trim().startsWith('+973'))) {
    return digits.slice(3);
  }
  return digits;
};

export const findDuplicateCustomer = (
  customers: Customer[],
  phone?: string,
  cprNumber?: string
): Customer | undefined => {
  const inputPhoneDigits = phone ? normalizePhoneDigits(phone) : '';
  const inputCpr = cprNumber ? cprNumber.trim().toLowerCase() : '';

  for (const c of customers) {
    // Check CPR match if CPR is provided
    if (inputCpr && c.cprNumber && c.cprNumber.trim().toLowerCase() === inputCpr) {
      return c;
    }
    // Check Phone match if phone is provided
    if (inputPhoneDigits && inputPhoneDigits.length >= 4 && c.phone) {
      const existingDigits = normalizePhoneDigits(c.phone);
      if (existingDigits && inputPhoneDigits) {
        // Compare last 8 digits (Bahrain standard national mobile number)
        if (existingDigits.length >= 8 && inputPhoneDigits.length >= 8) {
          if (existingDigits.slice(-8) === inputPhoneDigits.slice(-8)) {
            return c;
          }
        } else if (existingDigits === inputPhoneDigits) {
          return c;
        }
      }
    }
  }
  return undefined;
};

export const POSNewCustomerModal: React.FC<POSNewCustomerModalProps> = ({
  isOpen,
  onClose,
  onCustomerCreated,
}) => {
  const { state, storage } = useStorage();

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('+973 ');
  const [cprNumber, setCprNumber] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('Sitra, Bahrain');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Check for duplicate customer in real time as user types
  const existingDuplicate = useMemo(() => {
    return findDuplicateCustomer(state.customers, phone, cprNumber);
  }, [state.customers, phone, cprNumber]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanName = name.trim();
    const cleanPhone = phone.trim();

    if (!cleanName) {
      setError('Customer name is required.');
      return;
    }

    if (!cleanPhone || cleanPhone === '+973' || cleanPhone.replace(/\D/g, '').length < 8) {
      setError('A valid Bahrain phone number (at least 8 digits) is required.');
      return;
    }

    // Duplicate check: if duplicate exists, select the existing customer without creating a duplicate record
    if (existingDuplicate) {
      onCustomerCreated(existingDuplicate);
      onClose();
      return;
    }

    // Save new customer to CRM
    const newCustomer = storage.addCustomer({
      name: cleanName,
      phone: cleanPhone,
      cprNumber: cprNumber.trim() || undefined,
      email: email.trim() || undefined,
      address: address.trim() || 'Sitra, Bahrain',
      notes: notes.trim() || undefined,
    });

    onCustomerCreated(newCustomer);
    onClose();
  };

  const handleSelectExisting = () => {
    if (existingDuplicate) {
      onCustomerCreated(existingDuplicate);
      onClose();
    }
  };

  return (
    <div
      id="pos-new-customer-modal-backdrop"
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in"
    >
      <div
        id="pos-new-customer-modal-card"
        className="bg-white rounded-2xl p-5 sm:p-6 max-w-lg w-full shadow-2xl border border-slate-200 animate-in zoom-in-95 max-h-[92vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm sm:text-base text-slate-900 tracking-tight">
                New Customer (Full Profile)
              </h3>
              <p className="text-[11px] text-slate-500">
                Register complete client contact info, CPR, and CRM details
              </p>
            </div>
          </div>
          <button
            type="button"
            id="btn-close-new-customer-modal"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
            title="Close (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <div className="overflow-y-auto flex-1 py-3.5 space-y-3.5 pr-1">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {/* Real-time duplicate customer alert */}
          {existingDuplicate && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-900 space-y-1.5 animate-in fade-in">
              <div className="flex items-center justify-between">
                <span className="font-bold flex items-center gap-1 text-amber-800">
                  <ShieldCheck className="w-4 h-4 text-amber-600" />
                  Customer already exists in CRM
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-200 font-mono text-amber-900 font-bold">
                  No Duplicates
                </span>
              </div>
              <p className="text-[11px] text-amber-800">
                A customer with this phone/CPR is already registered: <strong>{existingDuplicate.name}</strong> ({existingDuplicate.phone})
                {existingDuplicate.balanceDue > 0 && (
                  <span className="text-rose-700 font-bold ml-1">
                    • Outstanding Due: {formatBHD(existingDuplicate.balanceDue)}
                  </span>
                )}
              </p>
              <button
                type="button"
                id="btn-select-existing-duplicate"
                onClick={handleSelectExisting}
                className="w-full mt-1 py-1.5 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Use Existing Record ({existingDuplicate.name})</span>
              </button>
            </div>
          )}

          <form id="pos-new-customer-form" onSubmit={handleSubmit} className="space-y-3.5">
            {/* 1. Customer Name */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Customer Name <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  id="input-customer-name"
                  required
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Sayed Ali Al-Sitri"
                  className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                />
              </div>
            </div>

            {/* 2. Phone & CPR in 2 Columns */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Phone Number <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    id="input-customer-phone"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+973 39XX XXXX"
                    className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Bahrain CPR / National ID
                </label>
                <input
                  type="text"
                  id="input-customer-cpr"
                  value={cprNumber}
                  onChange={(e) => setCprNumber(e.target.value)}
                  placeholder="e.g. 950123456"
                  maxLength={12}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                />
              </div>
            </div>

            {/* 3. Email */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="email"
                  id="input-customer-email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="customer@domain.com (optional)"
                  className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                />
              </div>
            </div>

            {/* 4. Address */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Address / Area (Bahrain)
              </label>
              <div className="relative">
                <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  id="input-customer-address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="e.g. Sitra, Block 604, Road 412, Shop 12"
                  className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                />
              </div>
            </div>

            {/* 5. Notes */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Customer Notes / Remarks
              </label>
              <div className="relative">
                <FileText className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <textarea
                  id="input-customer-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={2}
                  placeholder="Preferences, company name, special discounts, repair history notes..."
                  className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 focus:outline-hidden resize-none"
                />
              </div>
            </div>
          </form>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between pt-3 border-t border-slate-100 shrink-0 gap-2">
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            Press Esc to cancel • Enter to save
          </span>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              id="btn-cancel-customer-modal"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="pos-new-customer-form"
              id="btn-submit-new-customer"
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{existingDuplicate ? 'Select Existing Customer' : 'Save & Select Customer'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
