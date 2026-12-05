import React, { useState, useRef } from 'react';
import {
  Users,
  Search,
  Plus,
  Phone,
  CreditCard,
  Banknote,
  Receipt,
  FileText,
  DollarSign,
  AlertCircle,
  MapPin,
  CheckCircle,
  Printer,
  Edit3,
  Trash2,
  Archive,
  RotateCcw,
  AlertTriangle,
  Download,
  FileSpreadsheet,
} from 'lucide-react';
import { Customer } from '../../types';
import { useStorage } from '../../hooks/useStorage';
import { formatBHD } from '../../services/storage';
import { formatDateTime12h } from '../../utils/dateUtils';
import { downloadReportPdf, exportReportToExcel } from '../../utils/universalReportExporter';
import { CustomerStatementModal } from './components/CustomerStatementModal';
import { CollectDueModal } from '../PaymentsDue/CollectDueModal';
import { PortalActionMenu } from '../../components/common/PortalActionMenu';

export const CustomersView: React.FC = () => {
  const { state, storage } = useStorage();

  const [searchTerm, setSearchTerm] = useState('');
  const [filterDueOnly, setFilterDueOnly] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  // Modals
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [customerToDelete, setCustomerToDelete] = useState<Customer | null>(null);
  const deletingCustomerRef = useRef(false);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [statementCustomer, setStatementCustomer] = useState<Customer | null>(null);
  const [collectDueCustomer, setCollectDueCustomer] = useState<Customer | null>(null);
  const [actionNotice, setActionNotice] = useState<string>('');
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  // Advance Deposit / Refund / Correction Modal state
  const [advanceModalCustomer, setAdvanceModalCustomer] = useState<Customer | null>(null);
  const [advanceActionTab, setAdvanceActionTab] = useState<'deposit' | 'refund' | 'correction'>('deposit');
  const [advanceAmountInput, setAdvanceAmountInput] = useState('');
  const [advancePaymentMethod, setAdvancePaymentMethod] = useState<'cash' | 'card' | 'benefit_pay' | 'bank_transfer'>('cash');
  const [advanceReference, setAdvanceReference] = useState('');
  const [advanceNotes, setAdvanceNotes] = useState('');
  const [advanceCorrectionBalance, setAdvanceCorrectionBalance] = useState('');
  const [advanceCorrectionReason, setAdvanceCorrectionReason] = useState('');
  const [advanceSubmitting, setAdvanceSubmitting] = useState(false);
  const permissions = storage.getUserPermissions();
  const canDeleteCustomer = permissions.isSuperAdmin || permissions.isAdmin || permissions.canDeleteRecords;
  const canEditCustomer = permissions.isSuperAdmin || permissions.isAdmin || permissions.actions.edit;

  // New / Edit customer form
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [cprNumber, setCprNumber] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');

  // Edit customer form state
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editCprNumber, setEditCprNumber] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editNotes, setEditNotes] = useState('');

  // Customer details notes editing
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState('');

  const getCustomerTotalPaid = (c: Customer): number => {
    return storage.getCustomerTotalPaid(c);
  };

  const handleAdvanceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!advanceModalCustomer) return;

    setAdvanceSubmitting(true);
    try {
      const activeUser = storage.getActiveUser();

      if (advanceActionTab === 'deposit') {
        const amount = parseFloat(advanceAmountInput);
        if (isNaN(amount) || amount <= 0) {
          alert('Please enter a valid deposit amount greater than zero.');
          setAdvanceSubmitting(false);
          return;
        }

        const res = storage.recordCustomerAdvanceDeposit({
          customerId: advanceModalCustomer.id,
          amount,
          paymentMethod: advancePaymentMethod,
          reference: advanceReference.trim() || undefined,
          notes: advanceNotes.trim() || undefined,
          cashierName: activeUser?.name || 'Staff',
        });

        if (res.success && res.customer) {
          const updatedCust = res.customer;
          if (selectedCustomer?.id === updatedCust.id) {
            setSelectedCustomer(updatedCust);
          }
          setActionNotice(`Advance deposit of ${formatBHD(amount)} recorded for ${updatedCust.name}. New advance balance: ${formatBHD(updatedCust.advanceBalance || 0)}.`);
          setTimeout(() => setActionNotice(''), 5000);
        } else if (!res.success && res.error) {
          alert(res.error);
          return;
        }
      } else if (advanceActionTab === 'refund') {
        const amount = parseFloat(advanceAmountInput);
        if (isNaN(amount) || amount <= 0) {
          alert('Please enter a valid refund amount greater than zero.');
          setAdvanceSubmitting(false);
          return;
        }

        const res = storage.recordCustomerAdvanceRefund({
          customerId: advanceModalCustomer.id,
          amount,
          paymentMethod: advancePaymentMethod,
          notes: advanceNotes.trim() || undefined,
          cashierName: activeUser?.name || 'Staff',
        });

        if (res.success && res.customer) {
          const updatedCust = res.customer;
          if (selectedCustomer?.id === updatedCust.id) {
            setSelectedCustomer(updatedCust);
          }
          setActionNotice(`Advance refund of ${formatBHD(amount)} returned to ${updatedCust.name}. Remaining advance: ${formatBHD(updatedCust.advanceBalance || 0)}.`);
          setTimeout(() => setActionNotice(''), 5000);
        } else if (!res.success && res.error) {
          alert(res.error);
          return;
        }
      } else if (advanceActionTab === 'correction') {
        const newBal = parseFloat(advanceCorrectionBalance);
        if (isNaN(newBal) || newBal < 0) {
          alert('Please enter a valid balance of 0 or greater.');
          setAdvanceSubmitting(false);
          return;
        }
        if (!advanceCorrectionReason.trim()) {
          alert('Please provide a reason or note for this audit correction.');
          setAdvanceSubmitting(false);
          return;
        }

        const res = storage.recordCustomerAdvanceCorrection({
          customerId: advanceModalCustomer.id,
          newBalance: newBal,
          reason: advanceCorrectionReason.trim(),
          cashierName: activeUser?.name || 'Admin',
        });

        if (res.success && res.customer) {
          const updatedCust = res.customer;
          if (selectedCustomer?.id === updatedCust.id) {
            setSelectedCustomer(updatedCust);
          }
          setActionNotice(`Advance balance corrected to ${formatBHD(newBal)} for ${updatedCust.name}.`);
          setTimeout(() => setActionNotice(''), 5000);
        } else if (!res.success && res.error) {
          alert(res.error);
          return;
        }
      }

      setAdvanceModalCustomer(null);
      setAdvanceAmountInput('');
      setAdvanceReference('');
      setAdvanceNotes('');
      setAdvanceCorrectionBalance('');
      setAdvanceCorrectionReason('');
      setAdvanceActionTab('deposit');
    } catch (err: any) {
      alert(err.message || 'Operation failed');
    } finally {
      setAdvanceSubmitting(false);
    }
  };

  const hasCustomerHistory = (c: Customer): boolean => {
    const nameLower = (c.name || '').trim().toLowerCase();
    const isWalkInName = nameLower === 'walk-in customer';
    const hasDue = (c.balanceDue || 0) > 0.0001 || (c.dueBalance || 0) > 0.0001;
    const hasSales = state.sales.some(
      (s) => s.customerId === c.id || (!isWalkInName && nameLower && (s.customerName || '').trim().toLowerCase() === nameLower)
    );
    const hasPayments = state.payments.some(
      (p) => p.partyId === c.id || (!isWalkInName && nameLower && (p.partyName || '').trim().toLowerCase() === nameLower)
    );
    const hasRepairs = state.repairs.some(
      (r) => r.customerId === c.id || (!isWalkInName && nameLower && (r.customerName || '').trim().toLowerCase() === nameLower)
    );
    return hasDue || hasSales || hasPayments || hasRepairs || (c.totalPurchases || 0) > 0;
  };

  const filteredCustomers = state.customers.filter((c) => {
    const isArchived = c.status === 'archived' || c.status === 'inactive';
    if (!showArchived && isArchived) return false;
    const matchDue = filterDueOnly ? c.balanceDue > 0 : true;
    const query = searchTerm.toLowerCase();
    const matchSearch =
      !query ||
      (c.name && c.name.toLowerCase().includes(query)) ||
      (c.phone && c.phone.toLowerCase().includes(query)) ||
      (c.cprNumber && c.cprNumber.includes(query)) ||
      (c.email && c.email.toLowerCase().includes(query)) ||
      (c.notes && c.notes.toLowerCase().includes(query));
    return matchDue && matchSearch;
  });

  const totalCustomerDue = state.customers.reduce((acc, c) => acc + c.balanceDue, 0);
  const totalCustomerPaid = state.customers.reduce((acc, c) => acc + getCustomerTotalPaid(c), 0);
  const totalCustomerAdvance = state.customers.reduce((acc, c) => acc + (c.advanceBalance || 0), 0);

  const handleOpenEditCustomer = (cust: Customer) => {
    setEditingCustomer(cust);
    setEditName(cust.name || '');
    setEditPhone(cust.phone || '');
    setEditCprNumber(cust.cprNumber || '');
    setEditEmail(cust.email || '');
    setEditAddress(cust.address || '');
    setEditNotes(cust.notes || '');
  };

  const handleSaveEditCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCustomer || !editName.trim()) return;

    const updated = storage.updateCustomer(editingCustomer.id, {
      name: editName.trim(),
      phone: editPhone.trim(),
      cprNumber: editCprNumber.trim() || undefined,
      email: editEmail.trim() || undefined,
      address: editAddress.trim() || undefined,
      notes: editNotes.trim() || undefined,
    });

    if (updated && selectedCustomer?.id === editingCustomer.id) {
      setSelectedCustomer(updated);
    }
    setEditingCustomer(null);
    setActionNotice(`Customer "${editName.trim()}" updated (all linked invoices & history preserved).`);
    setTimeout(() => setActionNotice(''), 4000);
  };

  const handleConfirmDeleteCustomer = () => {
    if (!customerToDelete || deletingCustomerRef.current) return;
    deletingCustomerRef.current = true;
    try {
      const res = storage.deleteOrArchiveCustomer(customerToDelete.id);
      if (res.success) {
        if (selectedCustomer?.id === customerToDelete.id) {
          setSelectedCustomer(null);
        }
        setActionNotice(res.message);
        setTimeout(() => setActionNotice(''), 5000);
      }
      setCustomerToDelete(null);
    } finally {
      deletingCustomerRef.current = false;
    }
  };

  const handleForceDeleteCustomer = () => {
    if (!customerToDelete || deletingCustomerRef.current) return;
    deletingCustomerRef.current = true;
    try {
      const res = storage.forceDeleteCustomerAndBalances(customerToDelete.id);
      if (res.success) {
        if (selectedCustomer?.id === customerToDelete.id) {
          setSelectedCustomer(null);
        }
        setActionNotice(res.message);
        setTimeout(() => setActionNotice(''), 5000);
        setCustomerToDelete(null);
      } else {
        setActionNotice(res.message);
        setTimeout(() => setActionNotice(''), 5000);
      }
    } finally {
      deletingCustomerRef.current = false;
    }
  };

  const handleAddCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    storage.addCustomer({
      name: name.trim(),
      phone: phone.trim(),
      email: email.trim() || undefined,
      cprNumber: cprNumber.trim() || undefined,
      address: address.trim(),
      notes: notes.trim() || undefined,
    });

    setAddModalOpen(false);
    setName('');
    setPhone('');
    setEmail('');
    setCprNumber('');
    setAddress('');
    setNotes('');
  };

  const handleSaveCustomerNotes = () => {
    if (!selectedCustomer) return;
    const updatedNotes = notesDraft.trim();
    storage.updateCustomer(selectedCustomer.id, { notes: updatedNotes || undefined });
    setSelectedCustomer({
      ...selectedCustomer,
      notes: updatedNotes || undefined,
    });
    setIsEditingNotes(false);
  };

  const shopSettings = storage.getShopSettings();
  const shopName = shopSettings?.storeName || shopSettings?.shopName || 'Phone POS & Repair';

  const handleDownloadCustomersPdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const fDue = filteredCustomers.reduce((s, c) => s + (c.dueBalance ?? c.balanceDue ?? 0), 0);
      const fAdv = filteredCustomers.reduce((s, c) => s + (c.advanceBalance || 0), 0);
      await downloadReportPdf({
        fileName: `Customers_Directory_${new Date().toISOString().slice(0, 10)}.pdf`,
        title: 'CUSTOMER DIRECTORY & CREDIT LEDGER',
        subtitle: `${filteredCustomers.length} Customer Record(s)`,
        periodLabel: filterDueOnly ? 'Outstanding Due Only' : 'All Matching Customers',
        settings: shopSettings,
        shopName,
        orientation: 'landscape',
        summaryCards: [
          { label: 'Total Customers', value: String(filteredCustomers.length), tone: 'blue' },
          { label: 'Total Receivables Due', value: formatBHD(fDue), tone: fDue > 0 ? 'amber' : 'emerald' },
          { label: 'Total Advances Held', value: formatBHD(fAdv), tone: 'indigo' },
        ],
        sections: [
          {
            title: `Customers (${filteredCustomers.length})`,
            columns: [
              { key: 'name', label: 'Customer Name', widthRatio: 1.6, bold: true },
              { key: 'phone', label: 'Phone', widthRatio: 1.0 },
              { key: 'cpr', label: 'CPR', widthRatio: 0.9 },
              { key: 'purch', label: 'Purchased', align: 'right', widthRatio: 0.9 },
              { key: 'paid', label: 'Paid', align: 'right', widthRatio: 0.9 },
              { key: 'due', label: 'Due (BHD)', align: 'right', widthRatio: 0.9, bold: true },
              { key: 'adv', label: 'Advance', align: 'right', widthRatio: 0.85 },
            ],
            rows: filteredCustomers.map((c) => ({
              name: c.name,
              phone: c.phone || '-',
              cpr: c.cprNumber || '-',
              purch: (c.totalPurchases || 0).toFixed(3),
              paid: getCustomerTotalPaid(c).toFixed(3),
              due: (c.dueBalance ?? c.balanceDue ?? 0).toFixed(3),
              adv: (c.advanceBalance || 0).toFixed(3),
            })),
          },
        ],
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleDownloadCustomersExcel = () => {
    exportReportToExcel({
      fileName: `Customers_Directory_${new Date().toISOString().slice(0, 10)}.xlsx`,
      reportTitle: 'CUSTOMER DIRECTORY & CREDIT LEDGER',
      shopName,
      shopAddress: shopSettings?.address || shopSettings?.location,
      shopPhone: shopSettings?.phone,
      shopCr: shopSettings?.crNumber,
      shopVat: shopSettings?.vatNumber,
      periodLabel: `Filtered (${filteredCustomers.length} Clients)`,
      summaryRows: [
        { label: 'Filtered Outstanding Due (BHD)', value: filteredCustomers.reduce((s, c) => s + (c.dueBalance ?? c.balanceDue ?? 0), 0) },
        { label: 'Filtered Advance Balances (BHD)', value: filteredCustomers.reduce((s, c) => s + (c.advanceBalance || 0), 0) },
      ],
      sheets: [
        {
          sheetName: 'Customers',
          headers: ['Customer Name', 'Phone', 'CPR Number', 'Email', 'Address', 'Total Purchases', 'Total Paid', 'Current Due', 'Advance Balance', 'Status', 'Notes'],
          rows: filteredCustomers.map((c) => [
            c.name,
            c.phone || '',
            c.cprNumber || '',
            c.email || '',
            c.address || '',
            c.totalPurchases || 0,
            getCustomerTotalPaid(c),
            c.dueBalance ?? c.balanceDue ?? 0,
            c.advanceBalance || 0,
            c.status || 'active',
            c.notes || '',
          ]),
        },
      ],
    });
  };

  return (
    <div className="space-y-5 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-slate-900 tracking-tight">
            Customer Directory &amp; Credit Ledger
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Client contacts, CPR records, purchase history, and outstanding balance tracking
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadCustomersPdf}
            disabled={isExportingPdf}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white font-bold text-xs shadow-xs transition-all cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{isExportingPdf ? 'Exporting...' : 'Download PDF (A4)'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadCustomersExcel}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shadow-xs transition-all cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Download Excel (.xlsx)</span>
          </button>
          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Customer</span>
          </button>
        </div>
      </div>

      {/* Stats Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <div className="text-slate-400 text-xs font-semibold">Registered Clients</div>
          <div className="text-lg font-bold text-slate-900 font-mono mt-1">
            {state.customers.length} People
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/20">
          <div className="text-emerald-700 text-xs font-semibold">Total Paid (Collected)</div>
          <div className="text-lg font-bold text-emerald-800 font-mono mt-1">
            {formatBHD(totalCustomerPaid)}
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-emerald-300 bg-emerald-50/50">
          <div className="text-emerald-800 text-xs font-semibold">Customer Advance Balance</div>
          <div className="text-lg font-bold text-emerald-900 font-mono mt-1">
            {formatBHD(totalCustomerAdvance)}
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-amber-200 bg-amber-50/30">
          <div className="text-amber-800 text-xs font-semibold">Total Customer Due</div>
          <div className="text-lg font-bold text-amber-900 font-mono mt-1">
            {formatBHD(totalCustomerDue)}
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <div className="text-slate-400 text-xs font-semibold">Accounts with Due</div>
          <div className="text-lg font-bold text-slate-900 font-mono mt-1">
            {state.customers.filter((c) => c.balanceDue > 0).length} Clients
          </div>
        </div>
      </div>

      {/* Filter & Search */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row items-center gap-3">
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search customer name, Bahrain phone (+973), or CPR..."
              className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
          </div>

          <label className="flex items-center gap-2 cursor-pointer bg-slate-50 border border-slate-200 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 select-none">
            <input
              type="checkbox"
              checked={filterDueOnly}
              onChange={(e) => setFilterDueOnly(e.target.checked)}
              className="w-4 h-4 rounded text-blue-600"
            />
            <span>Show Outstanding Due Only</span>
          </label>

          <label className="flex items-center gap-2 cursor-pointer bg-slate-50 border border-slate-200 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 select-none">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="w-4 h-4 rounded text-blue-600"
            />
            <span>Show Archived / Inactive</span>
          </label>
        </div>

        {actionNotice && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 font-semibold flex items-center justify-between">
            <span>{actionNotice}</span>
            <button type="button" onClick={() => setActionNotice('')} className="text-emerald-600 hover:text-emerald-900">
              ✕
            </button>
          </div>
        )}

        {/* Customer Table */}
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="p-3">Customer Name</th>
                <th className="p-3">Phone &amp; CPR</th>
                <th className="p-3">Location</th>
                <th className="p-3 text-right">Total Purchases</th>
                <th className="p-3 text-right">Total Paid</th>
                <th className="p-3 text-right">Advance Balance</th>
                <th className="p-3 text-right">Outstanding Due</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredCustomers.map((customer) => {
                const hasDue = customer.balanceDue > 0;
                return (
                  <tr key={customer.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="p-3">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-slate-900">{customer.name}</span>
                        {(customer.status === 'archived' || customer.status === 'inactive') && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[9px] font-bold uppercase">
                            Archived
                          </span>
                        )}
                      </div>
                      {customer.email && (
                        <div className="text-[11px] text-slate-400">{customer.email}</div>
                      )}
                      {customer.notes && (
                        <div className="text-[10px] text-amber-800 truncate max-w-xs mt-0.5 flex items-center gap-1">
                          <FileText className="w-2.5 h-2.5 shrink-0 text-amber-600" />
                          <span className="truncate">{customer.notes}</span>
                        </div>
                      )}
                    </td>

                    <td className="p-3">
                      <div className="font-mono text-slate-800 font-semibold">{customer.phone}</div>
                      {customer.cprNumber ? (
                        <div className="font-mono text-slate-500 text-[10px]">
                          CPR: {customer.cprNumber}
                        </div>
                      ) : (
                        <div className="text-slate-400 text-[10px]">No CPR</div>
                      )}
                    </td>

                    <td className="p-3 text-slate-600 text-[11px]">
                      {customer.address || '—'}
                    </td>

                    <td className="p-3 text-right font-mono text-slate-700">
                      {formatBHD(customer.totalPurchases)}
                    </td>

                    <td className="p-3 text-right font-mono font-semibold text-emerald-700">
                      {formatBHD(getCustomerTotalPaid(customer))}
                    </td>

                    <td className="p-3 text-right font-mono font-bold">
                      {(customer.advanceBalance || 0) > 0 ? (
                        <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                          +{formatBHD(customer.advanceBalance || 0)}
                        </span>
                      ) : (
                        <span className="text-slate-400 font-normal">0.000 BD</span>
                      )}
                    </td>

                    <td className="p-3 text-right font-mono font-bold">
                      {hasDue ? (
                        <button
                          type="button"
                          onClick={() => setCollectDueCustomer(customer)}
                          className="text-amber-700 bg-amber-50 hover:bg-amber-100 hover:text-amber-900 px-2 py-0.5 rounded-full cursor-pointer transition-colors"
                          title="Click to Collect Due / Receive Payment"
                        >
                          {formatBHD(customer.balanceDue)}
                        </button>
                      ) : (
                        <span className="text-emerald-700">0.000 BD</span>
                      )}
                    </td>

                    <td className="p-3 text-right">
                      <div className="flex items-center justify-end">
                        <PortalActionMenu
                          buttonTitle="Customer Actions (Advance, Collect Due, Statement, History, Edit, Delete)"
                          header={{
                            title: customer.name,
                            badge:
                              customer.status === 'archived' || customer.status === 'inactive'
                                ? 'Archived'
                                : hasDue
                                ? `${formatBHD(customer.balanceDue)} Due`
                                : (customer.advanceBalance || 0) > 0.0001
                                ? `Adv ${formatBHD(customer.advanceBalance || 0)}`
                                : 'Active',
                          }}
                          items={[
                            {
                              id: 'advance',
                              label: 'Record Advance Deposit',
                              sublabel: 'Deposit, refund or adjust advance',
                              icon: <Plus className="w-3.5 h-3.5" />,
                              tone: 'emerald',
                              onClick: () => {
                                setAdvanceModalCustomer(customer);
                                setAdvanceAmountInput('');
                                setAdvanceReference('');
                                setAdvanceNotes('');
                                setAdvancePaymentMethod('cash');
                              },
                            },
                            {
                              id: 'collect_due',
                              label: 'Collect Due Payment',
                              sublabel: `Due: ${formatBHD(customer.balanceDue)}`,
                              icon: <DollarSign className="w-3.5 h-3.5" />,
                              tone: 'amber',
                              hidden: !hasDue,
                              onClick: () => setCollectDueCustomer(customer),
                            },
                            {
                              id: 'statement',
                              label: 'Print / Share Statement',
                              sublabel: 'PDF & WhatsApp customer statement',
                              icon: <Printer className="w-3.5 h-3.5" />,
                              tone: 'blue',
                              hidden: !storage.hasFeatureAccess('action.customer_supplier_statements', customer.shopId),
                              onClick: () => setStatementCustomer(customer),
                            },
                            {
                              id: 'history',
                              label: 'View Account History',
                              sublabel: 'Invoices, payments & advances',
                              icon: <Receipt className="w-3.5 h-3.5" />,
                              tone: 'indigo',
                              onClick: () => setSelectedCustomer(customer),
                            },
                            {
                              id: 'edit',
                              label: 'Edit Customer Details',
                              icon: <Edit3 className="w-3.5 h-3.5" />,
                              tone: 'amber',
                              dividerBefore: true,
                              hidden: !canEditCustomer,
                              onClick: () => handleOpenEditCustomer(customer),
                            },
                            {
                              id: 'restore',
                              label: 'Restore Customer',
                              icon: <RotateCcw className="w-3.5 h-3.5" />,
                              tone: 'emerald',
                              dividerBefore: true,
                              hidden: !(canDeleteCustomer && (customer.status === 'archived' || customer.status === 'inactive')),
                              onClick: () => {
                                storage.restoreCustomer(customer.id);
                                setActionNotice(`Customer "${customer.name}" restored to active directory.`);
                                setTimeout(() => setActionNotice(''), 3500);
                              },
                            },
                            {
                              id: 'delete_archive',
                              label:
                                customer.status === 'archived' || customer.status === 'inactive'
                                  ? 'Delete Customer Permanently'
                                  : hasCustomerHistory(customer)
                                  ? 'Archive or Delete Customer'
                                  : 'Delete Customer',
                              sublabel:
                                customer.status === 'archived' || customer.status === 'inactive'
                                  ? 'Permanently remove & clear advances'
                                  : hasCustomerHistory(customer)
                                  ? 'Archive or permanent clear'
                                  : 'Permanently remove record',
                              icon: <Trash2 className="w-3.5 h-3.5" />,
                              tone: 'rose',
                              dividerBefore: !canEditCustomer,
                              hidden: !canDeleteCustomer,
                              onClick: () => setCustomerToDelete(customer),
                            },
                          ]}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {filteredCustomers.length === 0 && (
            <div className="text-center py-12 text-slate-400 text-xs">
              No matching customer accounts found.
            </div>
          )}
        </div>
      </div>

      {/* Modal 1: Add Customer */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-base text-slate-900">Add New Customer</h3>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddCustomer} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Ali Ahmed Salman"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Bahrain Phone Number (+973) *
                </label>
                <input
                  type="text"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+973 39XX XXXX"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    CPR Number (Bahrain ID)
                  </label>
                  <input
                    type="text"
                    value={cprNumber}
                    onChange={(e) => setCprNumber(e.target.value)}
                    placeholder="e.g. 910212345"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="user@domain.com"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Address</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Block 604, Sitra, Bahrain"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Customer Notes / Remarks</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Preferences, trade-in requests, special discounts or remarks..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl resize-none focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold shadow-xs"
                >
                  Save Customer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Collect Due Payment */}
      {collectDueCustomer && (
        <CollectDueModal
          customer={collectDueCustomer}
          onClose={() => setCollectDueCustomer(null)}
        />
      )}

      {/* Modal 3: View Customer History */}
      {selectedCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-bold text-base text-slate-900">{selectedCustomer.name}</h3>
                <div className="text-xs text-slate-500 font-mono">{selectedCustomer.phone}</div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleOpenEditCustomer(selectedCustomer)}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold transition-colors"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
                {storage.hasFeatureAccess('action.customer_supplier_statements', selectedCustomer.shopId) && (
                  <button
                    type="button"
                    onClick={() => setStatementCustomer(selectedCustomer)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition-colors"
                    title="Print Customer Statement"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Statement</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedCustomer(null)}
                  className="text-slate-400 hover:text-slate-600 p-1"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="space-y-3.5 text-xs">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div>
                  <span className="text-slate-400 text-[11px] block">CPR Number</span>
                  <span className="font-mono font-semibold text-slate-800">{selectedCustomer.cprNumber || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[11px] block">Address</span>
                  <span className="font-semibold text-slate-800 truncate block">{selectedCustomer.address || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[11px] block">Member Since</span>
                  <span className="font-mono font-medium text-slate-700">{formatDateTime12h(selectedCustomer.createdAt) || 'N/A'}</span>
                </div>
                <div className="bg-white p-2 rounded-lg border border-slate-200">
                  <span className="text-slate-500 text-[11px] block font-medium">Total Purchases</span>
                  <span className="font-mono font-bold text-slate-900 text-sm">{formatBHD(selectedCustomer.totalPurchases)}</span>
                </div>
                <div className="bg-emerald-50/70 p-2 rounded-lg border border-emerald-200">
                  <span className="text-emerald-700 text-[11px] block font-medium">Total Paid</span>
                  <span className="font-mono font-bold text-emerald-800 text-sm">{formatBHD(getCustomerTotalPaid(selectedCustomer))}</span>
                </div>
                <div className="bg-emerald-100/60 p-2 rounded-lg border border-emerald-300">
                  <div className="flex items-center justify-between">
                    <span className="text-emerald-900 text-[11px] block font-medium">Advance Balance</span>
                    <button
                      type="button"
                      onClick={() => {
                        setAdvanceModalCustomer(selectedCustomer);
                        setAdvanceAmountInput('');
                        setAdvanceReference('');
                        setAdvanceNotes('');
                        setAdvancePaymentMethod('cash');
                      }}
                      className="text-[10px] font-bold text-emerald-800 bg-emerald-200/90 hover:bg-emerald-300 px-1.5 py-0.5 rounded cursor-pointer transition-colors"
                      title="Deposit Advance to Customer"
                    >
                      + Deposit
                    </button>
                  </div>
                  <span className="font-mono font-bold text-emerald-950 text-sm">+{formatBHD(selectedCustomer.advanceBalance || 0)}</span>
                </div>
                <div className="bg-amber-50/70 p-2 rounded-lg border border-amber-200">
                  <div className="flex items-center justify-between">
                    <span className="text-amber-800 text-[11px] block font-medium">Outstanding Due</span>
                    {selectedCustomer.balanceDue > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const cust = selectedCustomer;
                          setSelectedCustomer(null);
                          setCollectDueCustomer(cust);
                        }}
                        className="text-[10px] font-bold text-amber-800 bg-amber-200/80 hover:bg-amber-300 px-1.5 py-0.5 rounded cursor-pointer"
                      >
                        Collect Due
                      </button>
                    )}
                  </div>
                  <span className="font-mono font-bold text-amber-900 text-sm">{formatBHD(selectedCustomer.balanceDue)}</span>
                </div>
              </div>

              {/* Customer Notes */}
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div className="flex items-center justify-between mb-1.5">
                  <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-blue-600" />
                    <span>Customer Notes</span>
                  </div>
                  {!isEditingNotes && (
                    <button
                      type="button"
                      onClick={() => {
                        setNotesDraft(selectedCustomer.notes || '');
                        setIsEditingNotes(true);
                      }}
                      className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 hover:underline"
                    >
                      {selectedCustomer.notes ? 'Edit Notes' : '+ Add Notes'}
                    </button>
                  )}
                </div>
                {isEditingNotes ? (
                  <div className="space-y-2 mt-1">
                    <textarea
                      rows={2}
                      value={notesDraft}
                      onChange={(e) => setNotesDraft(e.target.value)}
                      placeholder="Remarks, customer preferences, device inquiries, or billing instructions..."
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white"
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setIsEditingNotes(false)}
                        className="px-2.5 py-1 text-[11px] text-slate-600 hover:bg-slate-200 rounded-md font-medium"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveCustomerNotes}
                        className="px-2.5 py-1 text-[11px] bg-blue-600 text-white font-bold rounded-md hover:bg-blue-700 shadow-xs"
                      >
                        Save Notes
                      </button>
                    </div>
                  </div>
                ) : selectedCustomer.notes ? (
                  <p className="text-slate-700 text-xs leading-relaxed whitespace-pre-wrap bg-white p-2.5 rounded-lg border border-slate-200/80">
                    {selectedCustomer.notes}
                  </p>
                ) : (
                  <p className="text-slate-400 text-xs italic">
                    No notes recorded for this customer.
                  </p>
                )}
              </div>

              {/* Related sales */}
              <div>
                <div className="font-bold text-slate-800 mb-1.5">Sales Invoices for Customer:</div>
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {state.sales
                    .filter((s) => s.customerId === selectedCustomer.id)
                    .map((s) => (
                      <div
                        key={s.id}
                        className="p-2 rounded-lg border border-slate-200 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div>
                            <span className="font-mono font-bold text-blue-700">{s.invoiceNumber}</span>
                            <span className="text-slate-400 ml-2 font-mono text-[10px]">
                              {formatDateTime12h(s.date || s.createdAt)}
                            </span>
                          </div>
                          {s.dueAmount > 0 && (
                            <div className="text-[10px] font-mono mt-0.5 flex items-center gap-2">
                              <span className="text-emerald-700 font-semibold">
                                Paid: {formatBHD(s.paidAmount)}
                              </span>
                              <span className="text-amber-700 font-bold">
                                Due: {formatBHD(s.dueAmount)}
                              </span>
                            </div>
                          )}
                        </div>
                        <div className="text-right">
                          <div className="font-mono font-bold text-slate-900">
                            {formatBHD(s.grandTotal)}
                          </div>
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                              s.dueAmount > 0
                                ? s.paidAmount > 0
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-rose-100 text-rose-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {s.dueAmount > 0 ? (s.paidAmount > 0 ? 'Partial' : 'Due') : 'Paid'}
                          </span>
                        </div>
                      </div>
                    ))}
                  {state.sales.filter((s) => s.customerId === selectedCustomer.id).length === 0 && (
                    <div className="text-slate-400 italic py-2 text-[11px]">No invoices recorded under this account yet.</div>
                  )}
                </div>
              </div>

              {/* Related payments / due settlements */}
              <div>
                <div className="font-bold text-slate-800 mb-1.5">Payment Receipts &amp; Settlements:</div>
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {state.payments
                    .filter((p) => p.partyId === selectedCustomer.id)
                    .map((p) => (
                      <div
                        key={p.id}
                        className="p-2 rounded-lg border border-slate-200 flex items-center justify-between bg-emerald-50/20"
                      >
                        <div>
                          <span className="font-mono font-bold text-emerald-700">{p.voucherNo}</span>
                          <span className="text-slate-400 ml-2 font-mono text-[10px]">{formatDateTime12h(p.date)}</span>
                          {p.notes && <div className="text-[10px] text-slate-500 truncate max-w-xs">{p.notes}</div>}
                        </div>
                        <div className="text-right">
                          <div className="font-mono font-bold text-emerald-700">+{formatBHD(p.amount)}</div>
                          <span className="text-[10px] text-slate-500 uppercase">{p.paymentMethod.replace('_', ' ')}</span>
                        </div>
                      </div>
                    ))}
                  {state.payments.filter((p) => p.partyId === selectedCustomer.id).length === 0 && (
                    <div className="text-slate-400 italic py-1 text-[11px]">No separate payment receipts recorded.</div>
                  )}
                </div>
              </div>

              {/* Customer Advance Balance Ledger */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <div className="font-bold text-slate-800 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                    <span>Customer Advance Ledger (Deposits &amp; Invoiced Deductions):</span>
                  </div>
                  <span className="font-mono text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                    Available: {formatBHD(selectedCustomer.advanceBalance || 0)}
                  </span>
                </div>
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {storage.getCustomerAdvanceHistory(selectedCustomer.id).map((tx) => (
                    <div
                      key={tx.id}
                      className={`p-2 rounded-lg border flex items-center justify-between ${
                        tx.type === 'deposit'
                          ? 'border-emerald-200 bg-emerald-50/30'
                          : tx.type === 'deduction'
                          ? 'border-blue-200 bg-blue-50/30'
                          : tx.type === 'refund'
                          ? 'border-rose-200 bg-rose-50/30'
                          : 'border-purple-200 bg-purple-50/30'
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold uppercase ${
                            tx.type === 'deposit'
                              ? 'bg-emerald-100 text-emerald-800'
                              : tx.type === 'deduction'
                              ? 'bg-blue-100 text-blue-800'
                              : tx.type === 'refund'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-purple-100 text-purple-800'
                          }`}>
                            {tx.type === 'deposit'
                              ? 'Advance Deposit'
                              : tx.type === 'deduction'
                              ? `Used on ${tx.invoiceNumber || 'Invoice'}`
                              : tx.type === 'refund'
                              ? 'Refund Paid'
                              : 'Correction'}
                          </span>
                          <span className="text-slate-400 font-mono text-[10px]">{formatDateTime12h(tx.date || tx.createdAt)}</span>
                        </div>
                        {tx.notes && <div className="text-[10px] text-slate-500 truncate max-w-xs mt-0.5">{tx.notes}</div>}
                        {tx.reference && <div className="text-[10px] text-slate-400 font-mono">Ref: {tx.reference}</div>}
                      </div>
                      <div className="text-right">
                        <div className={`font-mono font-bold ${
                          tx.type === 'deposit'
                            ? 'text-emerald-700'
                            : tx.type === 'deduction'
                            ? 'text-blue-700'
                            : tx.type === 'refund'
                            ? 'text-rose-700'
                            : 'text-purple-700'
                        }`}>
                          {tx.type === 'deposit' || (tx.type === 'correction' && tx.balanceAfter >= tx.previousBalance) ? '+' : '-'}{formatBHD(tx.amount)}
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono">
                          Bal: {formatBHD(tx.balanceAfter)}
                        </div>
                      </div>
                    </div>
                  ))}
                  {storage.getCustomerAdvanceHistory(selectedCustomer.id).length === 0 && (
                    <div className="text-slate-400 italic py-1 text-[11px]">No advance deposits or deductions recorded for this customer.</div>
                  )}
                </div>
              </div>

              {/* Related repairs */}
              <div>
                <div className="font-bold text-slate-800 mb-1.5">Repair Jobs for Customer:</div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {state.repairs
                    .filter((r) => r.customerId === selectedCustomer.id || r.customerPhone === selectedCustomer.phone)
                    .map((r) => (
                      <div
                        key={r.id}
                        className="p-2 rounded-lg border border-slate-200 flex items-center justify-between"
                      >
                        <div>
                          <span className="font-mono font-bold text-purple-700">{r.ticketNumber}</span>
                          <span className="ml-2 font-medium">{r.deviceModel}</span>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100">
                          {r.status}
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-4 mt-3 border-t border-slate-200">
              {storage.hasFeatureAccess('action.customer_supplier_statements', selectedCustomer.shopId) && (
                <button
                  type="button"
                  onClick={() => setStatementCustomer(selectedCustomer)}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-colors"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Statement</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedCustomer(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 4: Customer Account Statement */}
      {statementCustomer && (
        <CustomerStatementModal
          customer={statementCustomer}
          onClose={() => setStatementCustomer(null)}
        />
      )}

      {/* Modal 5: Edit Customer */}
      {editingCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-bold text-base text-slate-900">Edit Customer Record</h3>
                <p className="text-[11px] text-slate-500">
                  Updates this customer while keeping all invoices, payments &amp; due linked.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingCustomer(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveEditCustomer} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Mobile Number (+973) *
                </label>
                <input
                  type="text"
                  required
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    CPR Number (Bahrain ID)
                  </label>
                  <input
                    type="text"
                    value={editCprNumber}
                    onChange={(e) => setEditCprNumber(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Address</label>
                <input
                  type="text"
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Customer Notes / Remarks</label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingCustomer(null)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold shadow-xs"
                >
                  Update Customer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 6: Admin Customer Delete / Archive Confirmation */}
      {customerToDelete && (() => {
        const elig = storage.getCustomerDeletionEligibility(customerToDelete.id);
        const canForceClearAdvances =
          !elig.canDeletePermanently &&
          elig.counts.sales === 0 &&
          elig.counts.invoices === 0 &&
          elig.counts.repairs === 0 &&
          elig.counts.creditNotes === 0 &&
          elig.counts.cheques === 0 &&
          elig.dueBalance <= 0.0001;
        const alreadyArchived = customerToDelete.status === 'archived' || customerToDelete.status === 'inactive';

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
              <div className="flex items-start gap-3 mb-3">
                <div className="p-2.5 bg-amber-100 text-amber-800 rounded-xl shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900">
                    {elig.canDeletePermanently
                      ? 'Delete Customer Account'
                      : canForceClearAdvances
                      ? 'Archive or Permanently Delete Customer'
                      : 'Archive Customer Account'}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {customerToDelete.name} ({customerToDelete.phone})
                  </p>
                </div>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-2 mb-4">
                {elig.canDeletePermanently ? (
                  <p className="text-slate-700 leading-relaxed">
                    This customer has no linked sales invoices, payments, advances, or outstanding due. Confirming will permanently remove this customer record.
                  </p>
                ) : canForceClearAdvances ? (
                  <>
                    <p className="font-semibold text-amber-900">
                      This customer has 0 active invoices/repairs, but carries {elig.reasons.join(', ')}.
                    </p>
                    <p className="text-slate-600 leading-relaxed">
                      You can <strong>Archive</strong> to preserve advance/payment ledger entries, or choose <strong>Delete Permanently &amp; Clear Balances</strong> to wipe the customer and their advance/orphan payment entries from reports completely.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-semibold text-amber-900">
                      This customer has linked active history ({elig.reasons.join(', ')}).
                    </p>
                    <p className="text-slate-600 leading-relaxed">
                      To protect historical Sales, Profit, Cash, Bank, and Invoice totals, this record can be marked as <strong>Archived / Inactive</strong> instead of permanently deleted. Delete linked invoices/repairs first if you want a permanent removal.
                    </p>
                  </>
                )}
              </div>

              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCustomerToDelete(null)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 text-xs font-semibold"
                >
                  Cancel
                </button>
                {canForceClearAdvances && (
                  <button
                    type="button"
                    onClick={handleForceDeleteCustomer}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Permanently &amp; Clear</span>
                  </button>
                )}
                {(!alreadyArchived || elig.canDeletePermanently) && (
                  <button
                    type="button"
                    onClick={handleConfirmDeleteCustomer}
                    className={`px-4 py-2 rounded-xl text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer ${
                      elig.canDeletePermanently
                        ? 'bg-rose-600 hover:bg-rose-700 text-white'
                        : 'bg-amber-500 hover:bg-amber-600 text-white'
                    }`}
                  >
                    {!elig.canDeletePermanently ? (
                      <>
                        <Archive className="w-3.5 h-3.5" />
                        <span>{canForceClearAdvances ? 'Archive Only' : 'Confirm Archive'}</span>
                      </>
                    ) : (
                      <>
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Confirm Delete</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal 7: Manage Customer Advance (Deposit, Refund, Correction) */}
      {advanceModalCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-bold text-base text-slate-900">
                  {advanceActionTab === 'deposit'
                    ? 'Record Customer Advance Deposit'
                    : advanceActionTab === 'refund'
                    ? 'Refund Customer Advance'
                    : 'Advance Balance Correction'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {advanceActionTab === 'deposit'
                    ? 'Client deposits funds in advance with shop (kept strictly separate from due)'
                    : advanceActionTab === 'refund'
                    ? 'Return unused deposited funds back to customer'
                    : 'Audit adjustment for bookkeeping corrections'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdvanceModalCustomer(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            {/* Action Switcher Tabs */}
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl mb-3 text-xs font-bold">
              <button
                type="button"
                onClick={() => setAdvanceActionTab('deposit')}
                className={`py-1.5 rounded-lg transition-all ${
                  advanceActionTab === 'deposit'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                + Deposit
              </button>
              <button
                type="button"
                disabled={(advanceModalCustomer.advanceBalance || 0) <= 0}
                onClick={() => setAdvanceActionTab('refund')}
                className={`py-1.5 rounded-lg transition-all ${
                  (advanceModalCustomer.advanceBalance || 0) <= 0
                    ? 'opacity-40 cursor-not-allowed text-slate-400'
                    : advanceActionTab === 'refund'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title={(advanceModalCustomer.advanceBalance || 0) <= 0 ? 'No advance balance available to refund' : undefined}
              >
                Refund
              </button>
              <button
                type="button"
                onClick={() => setAdvanceActionTab('correction')}
                className={`py-1.5 rounded-lg transition-all ${
                  advanceActionTab === 'correction'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Correction
              </button>
            </div>

            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl mb-3 flex items-center justify-between text-xs">
              <div>
                <span className="font-bold text-slate-900 block">{advanceModalCustomer.name}</span>
                <span className="font-mono text-slate-500 text-[11px]">{advanceModalCustomer.phone}</span>
              </div>
              <div className="text-right">
                <span className="text-[10px] font-bold text-emerald-800 uppercase block">Available Advance</span>
                <span className="font-mono font-bold text-emerald-900 text-sm">
                  {formatBHD(advanceModalCustomer.advanceBalance || 0)}
                </span>
              </div>
            </div>

            <form onSubmit={handleAdvanceSubmit} className="space-y-3 text-xs">
              {advanceActionTab !== 'correction' ? (
                <>
                  <div>
                    <label className="block font-bold text-slate-800 mb-1">
                      {advanceActionTab === 'deposit' ? 'Deposit Amount (BD) *' : 'Refund Amount (BD) *'}
                    </label>
                    <div className="relative flex items-center">
                      <span className="absolute left-3 text-xs font-mono font-bold text-slate-400">BD</span>
                      <input
                        type="number"
                        step="0.001"
                        min="0.001"
                        max={advanceActionTab === 'refund' ? advanceModalCustomer.advanceBalance || 0 : undefined}
                        required
                        autoFocus
                        placeholder="0.000"
                        value={advanceAmountInput}
                        onChange={(e) => setAdvanceAmountInput(e.target.value)}
                        className="w-full pl-10 pr-4 py-2 text-sm font-mono font-bold border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                      />
                    </div>
                    {advanceActionTab === 'refund' && (
                      <span className="text-[10px] text-slate-500 mt-0.5 block">
                        Maximum refundable: {formatBHD(advanceModalCustomer.advanceBalance || 0)}
                      </span>
                    )}
                  </div>

                  <div>
                    <label className="block font-bold text-slate-800 mb-1">
                      {advanceActionTab === 'deposit' ? 'Received Via *' : 'Paid Out Via *'}
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { id: 'cash' as const, label: 'Cash in Hand' },
                        { id: 'benefit_pay' as const, label: 'BenefitPay' },
                        { id: 'card' as const, label: 'Card / POS' },
                        { id: 'bank_transfer' as const, label: 'Bank Transfer' },
                      ].map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setAdvancePaymentMethod(m.id)}
                          className={`p-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer text-center ${
                            advancePaymentMethod === m.id
                              ? advanceActionTab === 'refund'
                                ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                                : 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                              : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {advanceActionTab === 'deposit' && (
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Payment Reference / Trx ID (Optional)</label>
                      <input
                        type="text"
                        placeholder="e.g. BenefitPay Ref # or Card Auth #"
                        value={advanceReference}
                        onChange={(e) => setAdvanceReference(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Notes / Remarks (Optional)</label>
                    <textarea
                      rows={2}
                      placeholder={advanceActionTab === 'deposit' ? 'e.g. Pre-order deposit for iPhone...' : 'e.g. Customer cancelled order, refunded deposit'}
                      value={advanceNotes}
                      onChange={(e) => setAdvanceNotes(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl resize-none"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block font-bold text-slate-800 mb-1">Target New Advance Balance (BD) *</label>
                    <div className="relative flex items-center">
                      <span className="absolute left-3 text-xs font-mono font-bold text-slate-400">BD</span>
                      <input
                        type="number"
                        step="0.001"
                        min="0"
                        required
                        autoFocus
                        placeholder="0.000"
                        value={advanceCorrectionBalance}
                        onChange={(e) => setAdvanceCorrectionBalance(e.target.value)}
                        className="w-full pl-10 pr-4 py-2 text-sm font-mono font-bold border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                      />
                    </div>
                    <span className="text-[10px] text-slate-500 mt-0.5 block">
                      Current balance: {formatBHD(advanceModalCustomer.advanceBalance || 0)}
                    </span>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-800 mb-1">Reason for Correction (Required) *</label>
                    <textarea
                      rows={2}
                      required
                      placeholder="e.g. Bookkeeping typo correction, authorized manual reconciliation..."
                      value={advanceCorrectionReason}
                      onChange={(e) => setAdvanceCorrectionReason(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl resize-none"
                    />
                  </div>
                </>
              )}

              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900">
                <span className="font-bold block">✓ Safe Isolation Notice:</span>
                Customer Advance is kept strictly separate from Customer Due. Outstanding due balances and receivables remain untouched.
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setAdvanceModalCustomer(null)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={advanceSubmitting}
                  className={`px-4 py-2 rounded-xl text-white font-bold shadow-xs cursor-pointer flex items-center gap-1.5 ${
                    advanceActionTab === 'deposit'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : advanceActionTab === 'refund'
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-indigo-600 hover:bg-indigo-700'
                  }`}
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    {advanceSubmitting
                      ? 'Processing...'
                      : advanceActionTab === 'deposit'
                      ? 'Confirm Advance Deposit'
                      : advanceActionTab === 'refund'
                      ? 'Process Advance Refund'
                      : 'Save Balance Correction'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
