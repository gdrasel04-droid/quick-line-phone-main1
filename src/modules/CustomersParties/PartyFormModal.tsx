import React, { useEffect, useMemo, useState } from 'react';
import { Customer, PaymentMethod, Supplier } from '../../types';
import { useStorage } from '../../hooks/useStorage';
import {
  findCustomerDuplicates,
  findSupplierDuplicates,
} from '../../utils/partyLedgerEngine';
import { X, User, Building2, Wallet, AlertCircle, AlertTriangle } from 'lucide-react';

export interface PartyFormSuccessMeta {
  mode: 'customer' | 'supplier';
  partyId: string;
  partyName: string;
  isNew: boolean;
}

interface PartyFormModalProps {
  mode: 'customer' | 'supplier';
  editingCustomer?: Customer | null;
  editingSupplier?: Supplier | null;
  onClose: () => void;
  onSuccess: (message: string, meta?: PartyFormSuccessMeta) => void;
}

export const PartyFormModal: React.FC<PartyFormModalProps> = ({
  mode,
  editingCustomer,
  editingSupplier,
  onClose,
  onSuccess,
}) => {
  const { state, storage } = useStorage();
  const isEditing = Boolean(editingCustomer || editingSupplier);
  const today = new Date().toISOString().slice(0, 10);

  // Customer fields
  const [custName, setCustName] = useState(editingCustomer?.name || '');
  const [custPhone, setCustPhone] = useState(editingCustomer?.phone || '');
  const [custCpr, setCustCpr] = useState(editingCustomer?.cprNumber || '');
  const [custAddress, setCustAddress] = useState(editingCustomer?.address || '');
  const [custEmail, setCustEmail] = useState(editingCustomer?.email || '');
  const [custNotes, setCustNotes] = useState(editingCustomer?.notes || '');

  // Supplier fields
  const [supCompany, setSupCompany] = useState(
    editingSupplier?.companyName || editingSupplier?.name || ''
  );
  const [supPartyType, setSupPartyType] = useState<'wholesale' | 'supplier' | 'distributor'>(
    editingSupplier?.partyType || 'wholesale'
  );
  const [supContact, setSupContact] = useState(editingSupplier?.contactPerson || '');
  const [supPhone, setSupPhone] = useState(editingSupplier?.phone || '');
  const [supCr, setSupCr] = useState(editingSupplier?.crNumber || '');
  const [supCpr, setSupCpr] = useState(editingSupplier?.cprNumber || '');
  const [supVat, setSupVat] = useState(editingSupplier?.vatNumber || '');
  const [supAddress, setSupAddress] = useState(editingSupplier?.address || '');
  const [supEmail, setSupEmail] = useState(editingSupplier?.email || '');
  const [supTerms, setSupTerms] = useState(editingSupplier?.paymentTerms || 'Cash / Net 15');
  const [supNotes, setSupNotes] = useState(editingSupplier?.notes || '');

  // Optional Opening Advance (when adding a new customer or supplier)
  const [openingAdvAmount, setOpeningAdvAmount] = useState('');
  const [openingAdvDate, setOpeningAdvDate] = useState(today);
  const [openingAdvMethod, setOpeningAdvMethod] = useState<string>('cash');
  const [openingAdvBankId, setOpeningAdvBankId] = useState<string>('');
  const [openingAdvNotes, setOpeningAdvNotes] = useState('');
  const [confirmSeparateName, setConfirmSeparateName] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const bankAccounts = (state.bank_accounts || []).filter((b) => b && b.active !== false && !b.isDeleted);

  const targetShopId = useMemo(() => {
    if (editingCustomer?.shopId) return editingCustomer.shopId;
    if (editingSupplier?.shopId) return editingSupplier.shopId;
    const activeResolved = storage.getActiveShopId();
    if (activeResolved && activeResolved !== 'all') return activeResolved;
    return storage.resolveNewItemShopId();
  }, [editingCustomer?.shopId, editingSupplier?.shopId, storage]);

  const activeNameInput = mode === 'customer' ? custName : supCompany;
  const activePhoneInput = mode === 'customer' ? custPhone : supPhone;

  useEffect(() => {
    setConfirmSeparateName(false);
    setErrorMsg(null);
  }, [activeNameInput, activePhoneInput, mode]);

  const duplicateCheck = useMemo(() => {
    if (mode === 'customer') {
      return findCustomerDuplicates(state.customers || [], {
        name: custName,
        phone: custPhone,
        shopId: targetShopId,
        excludeId: editingCustomer?.id,
      });
    }
    return findSupplierDuplicates(state.suppliers || [], {
      name: supCompany,
      phone: supPhone,
      shopId: targetShopId,
      excludeId: editingSupplier?.id,
    });
  }, [
    mode,
    state.customers,
    state.suppliers,
    custName,
    custPhone,
    supCompany,
    supPhone,
    targetShopId,
    editingCustomer?.id,
    editingSupplier?.id,
  ]);

  const isHardBlocked = Boolean(duplicateCheck.exactMatch || duplicateCheck.phoneMatch);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const advNum = Number(openingAdvAmount || 0);
    if (openingAdvAmount.trim() !== '' && (isNaN(advNum) || advNum < 0)) {
      setErrorMsg('Opening advance amount cannot be negative.');
      return;
    }

    if (mode === 'customer') {
      const cleanName = custName.trim().replace(/\s+/g, ' ');
      const cleanPhone = custPhone.trim();
      if (!cleanName || !cleanPhone) {
        setErrorMsg('Customer name and mobile number are required.');
        return;
      }

      if (duplicateCheck.exactMatch) {
        const isArch = duplicateCheck.exactMatch.status === 'archived' || duplicateCheck.exactMatch.status === 'inactive';
        setErrorMsg(
          `Duplicate blocked: Customer "${duplicateCheck.exactMatch.name}" with mobile "${duplicateCheck.exactMatch.phone}" already exists in this shop${isArch ? ' (currently Archived — switch filter to Archived and Restore it)' : ''}. Edit the name or mobile number before saving.`
        );
        return;
      }
      if (duplicateCheck.phoneMatch) {
        const isArch = duplicateCheck.phoneMatch.status === 'archived' || duplicateCheck.phoneMatch.status === 'inactive';
        setErrorMsg(
          `Duplicate mobile blocked: Mobile number "${cleanPhone}" is already registered to customer "${duplicateCheck.phoneMatch.name}"${isArch ? ' (currently Archived)' : ''}. Please edit the mobile number before saving.`
        );
        return;
      }
      if (duplicateCheck.nameMatch && !confirmSeparateName) {
        setErrorMsg(
          `A customer named "${duplicateCheck.nameMatch.name}" (${duplicateCheck.nameMatch.phone || 'no mobile'}) already exists. Edit the name or confirm below that this is a separate customer with a different mobile number.`
        );
        return;
      }

      if (editingCustomer) {
        storage.updateCustomer(editingCustomer.id, {
          name: cleanName,
          phone: cleanPhone,
          cprNumber: custCpr.trim() || undefined,
          address: custAddress.trim() || undefined,
          email: custEmail.trim() || undefined,
          notes: custNotes.trim() || undefined,
        });
        onSuccess(`Updated customer "${cleanName}".`, {
          mode: 'customer',
          partyId: editingCustomer.id,
          partyName: cleanName,
          isNew: false,
        });
        onClose();
        return;
      }

      let created: Customer;
      try {
        created = storage.addCustomer(
          {
            name: cleanName,
            phone: cleanPhone,
            shopId: targetShopId,
            status: 'active',
            cprNumber: custCpr.trim() || undefined,
            address: custAddress.trim() || undefined,
            email: custEmail.trim() || undefined,
            notes: custNotes.trim() || undefined,
          },
          { allowSameNameDifferentPhone: true, failOnDuplicate: true }
        );
      } catch (err: any) {
        setErrorMsg(err?.message || 'Unable to save customer record. Please check the details and try again.');
        return;
      }

      if (!created || !created.id) {
        setErrorMsg('Failed to save customer record into local database.');
        return;
      }

      if (advNum > 0) {
        const res = storage.recordCustomerAdvanceDeposit({
          customerId: created.id,
          amount: advNum,
          paymentMethod: openingAdvMethod as PaymentMethod,
          date: `${openingAdvDate} 12:00`,
          reference: 'OPENING-ADV',
          notes: openingAdvNotes.trim() || 'Opening Customer Advance Deposit',
        });
        if (!res.success) {
          setErrorMsg(res.error || 'Customer created, but failed to record opening advance.');
          return;
        }
      }

      onSuccess(
        `Added customer "${created.name}"${advNum > 0 ? ` with ${advNum.toFixed(3)} BHD opening advance.` : '.'}`,
        {
          mode: 'customer',
          partyId: created.id,
          partyName: created.name,
          isNew: true,
        }
      );
      onClose();
      return;
    }

    // Supplier mode
    const cleanCompany = supCompany.trim().replace(/\s+/g, ' ');
    const cleanSupPhone = supPhone.trim();
    if (!cleanCompany || !cleanSupPhone) {
      setErrorMsg('Company / Party name and mobile number are required.');
      return;
    }

    if (duplicateCheck.exactMatch) {
      const existingSup = duplicateCheck.exactMatch as Supplier;
      const isArch = existingSup.status === 'archived' || existingSup.status === 'inactive';
      setErrorMsg(
        `Duplicate blocked: Supplier "${existingSup.companyName || existingSup.name}" with mobile "${existingSup.phone}" already exists in this shop${isArch ? ' (currently Archived)' : ''}. Edit the name or mobile number before saving.`
      );
      return;
    }
    if (duplicateCheck.phoneMatch) {
      const existingSup = duplicateCheck.phoneMatch as Supplier;
      const isArch = existingSup.status === 'archived' || existingSup.status === 'inactive';
      setErrorMsg(
        `Duplicate mobile blocked: Mobile number "${cleanSupPhone}" is already registered to supplier "${existingSup.companyName || existingSup.name}"${isArch ? ' (currently Archived)' : ''}. Please edit the mobile number before saving.`
      );
      return;
    }
    if (duplicateCheck.nameMatch && !confirmSeparateName) {
      const existingSup = duplicateCheck.nameMatch as Supplier;
      setErrorMsg(
        `A supplier/party named "${existingSup.companyName || existingSup.name}" (${existingSup.phone || 'no mobile'}) already exists. Edit the name or confirm below that this is a separate party with a different mobile number.`
      );
      return;
    }

    if (editingSupplier) {
      storage.updateSupplier(editingSupplier.id, {
        companyName: cleanCompany,
        name: cleanCompany,
        partyType: supPartyType,
        contactPerson: supContact.trim() || cleanCompany,
        phone: cleanSupPhone,
        crNumber: supCr.trim() || undefined,
        cprNumber: supCpr.trim() || undefined,
        vatNumber: supVat.trim() || undefined,
        address: supAddress.trim() || 'Manama, Bahrain',
        email: supEmail.trim() || undefined,
        paymentTerms: supTerms.trim() || undefined,
        notes: supNotes.trim() || undefined,
      });
      onSuccess(`Updated supplier "${cleanCompany}".`, {
        mode: 'supplier',
        partyId: editingSupplier.id,
        partyName: cleanCompany,
        isNew: false,
      });
      onClose();
      return;
    }

    let createdSup: Supplier;
    try {
      createdSup = storage.addSupplier(
        {
          companyName: cleanCompany,
          name: cleanCompany,
          shopId: targetShopId,
          partyType: supPartyType,
          contactPerson: supContact.trim() || cleanCompany,
          phone: cleanSupPhone,
          crNumber: supCr.trim() || undefined,
          cprNumber: supCpr.trim() || undefined,
          vatNumber: supVat.trim() || undefined,
          address: supAddress.trim() || 'Manama, Bahrain',
          email: supEmail.trim() || undefined,
          paymentTerms: supTerms.trim() || undefined,
          notes: supNotes.trim() || undefined,
        },
        { allowSameNameDifferentPhone: true, failOnDuplicate: true }
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to save supplier record. Please check the details and try again.');
      return;
    }

    if (!createdSup || !createdSup.id) {
      setErrorMsg('Failed to save supplier record into local database.');
      return;
    }

    if (advNum > 0) {
      const res = storage.recordSupplierAdvanceDeposit({
        supplierId: createdSup.id,
        amount: advNum,
        paymentMethod: openingAdvMethod as PaymentMethod,
        bankAccountId: openingAdvMethod !== 'cash' && openingAdvBankId ? openingAdvBankId : undefined,
        date: `${openingAdvDate} 12:00`,
        reference: 'OPENING-SADV',
        notes: openingAdvNotes.trim() || 'Opening Advance Paid to Supplier',
      });
      if (!res.success) {
        setErrorMsg(res.error || 'Supplier created, but failed to record opening advance.');
        return;
      }
    }

    onSuccess(
      `Added ${supPartyType} party "${createdSup.companyName}"${advNum > 0 ? ` with ${advNum.toFixed(3)} BHD opening advance.` : '.'}`,
      {
        mode: 'supplier',
        partyId: createdSup.id,
        partyName: createdSup.companyName || createdSup.name || cleanCompany,
        isNew: true,
      }
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden text-slate-100 my-auto">
        <div className="px-6 py-4 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${mode === 'customer' ? 'bg-cyan-500/20 text-cyan-400' : 'bg-indigo-500/20 text-indigo-400'}`}>
              {mode === 'customer' ? <User className="w-5 h-5" /> : <Building2 className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="text-base font-bold text-white">
                {isEditing
                  ? mode === 'customer'
                    ? 'Edit Customer Profile'
                    : 'Edit Supplier / Party Profile'
                  : mode === 'customer'
                  ? 'Add New Customer'
                  : 'Add Wholesale / Supplier Party'}
              </h3>
              <p className="text-xs text-slate-400">
                {mode === 'customer'
                  ? 'Retail & CRM customer directory (kept strictly separate from suppliers)'
                  : 'Wholesale, distributor, or hardware vendor record'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          {duplicateCheck.exactMatch && (
            <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/45 text-rose-200 text-xs font-medium">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <div>
                <div className="font-bold text-rose-300">
                  Duplicate {mode === 'customer' ? 'Customer' : 'Supplier / Party'} Blocked
                </div>
                <div>
                  A record with the same name and mobile number (
                  <span className="font-semibold">
                    {mode === 'customer'
                      ? (duplicateCheck.exactMatch as Customer).name
                      : (duplicateCheck.exactMatch as Supplier).companyName ||
                        (duplicateCheck.exactMatch as Supplier).name}
                  </span>{' '}
                  • <span className="font-mono">{duplicateCheck.exactMatch.phone}</span>) already exists. Please edit the name or mobile number before saving.
                </div>
              </div>
            </div>
          )}

          {!duplicateCheck.exactMatch && duplicateCheck.phoneMatch && (
            <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/45 text-rose-200 text-xs font-medium">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <div>
                <div className="font-bold text-rose-300">Mobile Number Already Registered</div>
                <div>
                  Mobile <span className="font-mono font-semibold">{activePhoneInput}</span> already belongs to{' '}
                  <span className="font-semibold">
                    {mode === 'customer'
                      ? (duplicateCheck.phoneMatch as Customer).name
                      : (duplicateCheck.phoneMatch as Supplier).companyName ||
                        (duplicateCheck.phoneMatch as Supplier).name}
                  </span>
                  . Please change the mobile number before saving.
                </div>
              </div>
            </div>
          )}

          {!duplicateCheck.exactMatch && !duplicateCheck.phoneMatch && duplicateCheck.nameMatch && (
            <div className="px-3.5 py-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-100 text-xs space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                <div>
                  <span className="font-bold text-amber-300">Matching Name Found: </span>
                  {mode === 'customer'
                    ? (duplicateCheck.nameMatch as Customer).name
                    : (duplicateCheck.nameMatch as Supplier).companyName ||
                      (duplicateCheck.nameMatch as Supplier).name}{' '}
                  ({duplicateCheck.nameMatch.phone || 'no mobile'}) already exists. Edit the name/mobile or confirm if this is a separate party.
                </div>
              </div>
              <label className="flex items-center gap-2 text-[11px] font-semibold text-amber-200 cursor-pointer select-none pl-6">
                <input
                  type="checkbox"
                  checked={confirmSeparateName}
                  onChange={(e) => setConfirmSeparateName(e.target.checked)}
                  className="rounded border-amber-500/60 bg-slate-900 text-amber-500 focus:ring-amber-500"
                />
                I confirm this is a separate {mode === 'customer' ? 'customer' : 'supplier/party'} with a different mobile number
              </label>
            </div>
          )}

          {errorMsg && (
            <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs font-medium">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {mode === 'customer' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-300 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={custName}
                  onChange={(e) => setCustName(e.target.value)}
                  placeholder="e.g. Ali Hasan Mohamed"
                  className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Mobile / WhatsApp Number *</label>
                <input
                  type="tel"
                  required
                  value={custPhone}
                  onChange={(e) => setCustPhone(e.target.value)}
                  placeholder="+973 3311 2233"
                  className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm font-mono text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">CPR Number</label>
                <input
                  type="text"
                  value={custCpr}
                  onChange={(e) => setCustCpr(e.target.value)}
                  placeholder="9-digit Bahrain CPR"
                  className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm font-mono text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Email (Optional)</label>
                <input
                  type="email"
                  value={custEmail}
                  onChange={(e) => setCustEmail(e.target.value)}
                  placeholder="customer@email.com"
                  className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Address / Area</label>
                <input
                  type="text"
                  value={custAddress}
                  onChange={(e) => setCustAddress(e.target.value)}
                  placeholder="e.g. Riffa, Sitra, Manama"
                  className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-300 mb-1">Remarks / Notes</label>
                <textarea
                  rows={2}
                  value={custNotes}
                  onChange={(e) => setCustNotes(e.target.value)}
                  placeholder="Customer preferences or account notes..."
                  className="w-full px-3.5 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 resize-none"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Company / Party Name *</label>
                <input
                  type="text"
                  required
                  value={supCompany}
                  onChange={(e) => setSupCompany(e.target.value)}
                  placeholder="e.g. Gulf Mobiles Wholesale W.L.L"
                  className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Party Category</label>
                <select
                  value={supPartyType}
                  onChange={(e) => setSupPartyType(e.target.value as any)}
                  className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-indigo-500"
                >
                  <option value="wholesale">Wholesale Party</option>
                  <option value="supplier">Supplier</option>
                  <option value="distributor">Distributor</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Contact Person</label>
                <input
                  type="text"
                  value={supContact}
                  onChange={(e) => setSupContact(e.target.value)}
                  placeholder="Account Manager Name"
                  className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Mobile / WhatsApp Number *</label>
                <input
                  type="tel"
                  required
                  value={supPhone}
                  onChange={(e) => setSupPhone(e.target.value)}
                  placeholder="+973 1700 4400"
                  className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm font-mono text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">CR Number</label>
                <input
                  type="text"
                  value={supCr}
                  onChange={(e) => setSupCr(e.target.value)}
                  placeholder="CR Registration #"
                  className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm font-mono text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">VAT TRN (15-digit)</label>
                <input
                  type="text"
                  value={supVat}
                  onChange={(e) => setSupVat(e.target.value)}
                  placeholder="2000..."
                  className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm font-mono text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">CPR Number (Optional)</label>
                <input
                  type="text"
                  value={supCpr}
                  onChange={(e) => setSupCpr(e.target.value)}
                  placeholder="Representative CPR"
                  className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm font-mono text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Payment Terms</label>
                <input
                  type="text"
                  value={supTerms}
                  onChange={(e) => setSupTerms(e.target.value)}
                  placeholder="Cash / Net 15 / Net 30"
                  className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Email (Optional)</label>
                <input
                  type="email"
                  value={supEmail}
                  onChange={(e) => setSupEmail(e.target.value)}
                  placeholder="accounts@supplier.bh"
                  className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Address / Location</label>
                <input
                  type="text"
                  value={supAddress}
                  onChange={(e) => setSupAddress(e.target.value)}
                  placeholder="Exhibition Road, Manama"
                  className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-300 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={supNotes}
                  onChange={(e) => setSupNotes(e.target.value)}
                  placeholder="Credit arrangements, bank IBAN, or vendor notes..."
                  className="w-full px-3.5 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 resize-none"
                />
              </div>
            </div>
          )}

          {!isEditing && (
            <div className="pt-3 border-t border-slate-800 space-y-3">
              <div className="flex items-center gap-2 text-emerald-400">
                <Wallet className="w-4 h-4" />
                <span className="text-xs font-bold uppercase tracking-wider">
                  {mode === 'customer'
                    ? 'Optional Opening Advance Received'
                    : 'Optional Opening Advance Paid to Supplier'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                {mode === 'customer'
                  ? 'Recorded strictly in the Customer Advance Ledger & Cash/Bank (never counted as sales revenue or VAT).'
                  : 'Recorded strictly in the Supplier Advance Ledger & Cash/Bank as a prepayment asset (never as expense or VAT).'}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Amount (BHD)</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    value={openingAdvAmount}
                    onChange={(e) => setOpeningAdvAmount(e.target.value)}
                    placeholder="0.000"
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm font-mono text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Date</label>
                  <input
                    type="date"
                    value={openingAdvDate}
                    onChange={(e) => setOpeningAdvDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Payment Method</label>
                  <select
                    value={openingAdvMethod}
                    onChange={(e) => setOpeningAdvMethod(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value="cash">Cash</option>
                    <option value="benefit_pay">BenefitPay</option>
                    <option value="card">Card / POS</option>
                    <option value="bank_transfer">Bank Transfer</option>
                  </select>
                </div>
              </div>
              {mode === 'supplier' && openingAdvMethod !== 'cash' && bankAccounts.length > 0 && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Bank Account (Optional)</label>
                  <select
                    value={openingAdvBankId}
                    onChange={(e) => setOpeningAdvBankId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500"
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
              {Number(openingAdvAmount || 0) > 0 && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Advance Remarks</label>
                  <input
                    type="text"
                    value={openingAdvNotes}
                    onChange={(e) => setOpeningAdvNotes(e.target.value)}
                    placeholder="Optional receipt or deposit reference..."
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isHardBlocked || (Boolean(duplicateCheck.nameMatch) && !confirmSeparateName)}
              className={`px-5 py-2.5 rounded-xl text-xs font-bold text-white shadow-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                mode === 'customer'
                  ? 'bg-cyan-600 hover:bg-cyan-500 shadow-cyan-900/30'
                  : 'bg-indigo-600 hover:bg-indigo-500 shadow-indigo-900/30'
              }`}
            >
              {isEditing
                ? 'Save Changes'
                : mode === 'customer'
                ? 'Create Customer'
                : 'Create Supplier / Party'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
