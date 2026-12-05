import React, { useState, useRef } from 'react';
import {
  Building2,
  Search,
  Plus,
  Phone,
  Mail,
  Receipt,
  DollarSign,
  AlertCircle,
  FileCheck,
  CheckCircle2,
  Edit3,
  Trash2,
  Archive,
  RotateCcw,
  AlertTriangle,
  FileText,
  Download,
  FileSpreadsheet,
} from 'lucide-react';
import { Supplier } from '../../types';
import { useStorage } from '../../hooks/useStorage';
import { formatBHD } from '../../services/storage';
import { formatDateTime12h } from '../../utils/dateUtils';
import { downloadReportPdf, exportReportToExcel } from '../../utils/universalReportExporter';
import { SupplierStatementModal } from './components/SupplierStatementModal';
import { PortalActionMenu } from '../../components/common/PortalActionMenu';

export const SuppliersView: React.FC = () => {
  const { state, storage } = useStorage();

  const [searchTerm, setSearchTerm] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [supplierToDelete, setSupplierToDelete] = useState<Supplier | null>(null);
  const deletingSupplierRef = useRef(false);
  const [selectedSupplier, setSelectedSupplier] = useState<Supplier | null>(null);
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('bank_transfer');
  const [actionNotice, setActionNotice] = useState<string>('');
  const [statementSupplier, setStatementSupplier] = useState<Supplier | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const permissions = storage.getUserPermissions();
  const canDeleteSupplier = permissions.isSuperAdmin || permissions.isAdmin || permissions.canDeleteRecords;
  const canEditSupplier = permissions.isSuperAdmin || permissions.isAdmin || permissions.actions.edit;

  // Add Form
  const [companyName, setCompanyName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [vatNumber, setVatNumber] = useState('');
  const [crNumber, setCrNumber] = useState('');
  const [notes, setNotes] = useState('');

  // Edit Form
  const [editCompanyName, setEditCompanyName] = useState('');
  const [editContactPerson, setEditContactPerson] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editVatNumber, setEditVatNumber] = useState('');
  const [editCrNumber, setEditCrNumber] = useState('');
  const [editNotes, setEditNotes] = useState('');

  const hasSupplierHistory = (s: Supplier): boolean => {
    const compLower = (s.companyName || s.name || '').trim().toLowerCase();
    const hasDue = (s.balanceDue || 0) > 0.0001 || (s.dueBalance || 0) > 0.0001;
    const hasPurchases = state.purchases.some(
      (p) => p.supplierId === s.id || (compLower && (p.supplierName || p.supplier || '').trim().toLowerCase() === compLower)
    );
    const hasPayments = state.payments.some(
      (p) => p.partyId === s.id || (compLower && (p.partyName || '').trim().toLowerCase() === compLower)
    );
    const hasProducts = state.products.some(
      (p) => p.supplierId === s.id || (compLower && (p.supplierName || p.supplier || '').trim().toLowerCase() === compLower)
    );
    return hasDue || hasPurchases || hasPayments || hasProducts || (s.totalPurchased || 0) > 0 || (s.totalPurchases || 0) > 0;
  };

  const filteredSuppliers = state.suppliers.filter((s) => {
    const isArchived = s.status === 'archived' || s.status === 'inactive';
    if (!showArchived && isArchived) return false;
    const query = searchTerm.toLowerCase();
    return (
      !query ||
      (s.companyName && s.companyName.toLowerCase().includes(query)) ||
      (s.contactPerson && s.contactPerson.toLowerCase().includes(query)) ||
      (s.phone && s.phone.toLowerCase().includes(query)) ||
      (s.crNumber && s.crNumber.toLowerCase().includes(query)) ||
      (s.cprNumber && s.cprNumber.toLowerCase().includes(query)) ||
      (s.vatNumber && s.vatNumber.includes(query)) ||
      (s.notes && s.notes.toLowerCase().includes(query))
    );
  });

  const totalSupplierDue = state.suppliers.reduce((sum, s) => sum + (s.balanceDue || 0), 0);

  const handleOpenEditSupplier = (sup: Supplier) => {
    setEditingSupplier(sup);
    setEditCompanyName(sup.companyName || sup.name || '');
    setEditContactPerson(sup.contactPerson || '');
    setEditPhone(sup.phone || '');
    setEditEmail(sup.email || '');
    setEditAddress(sup.address || '');
    setEditVatNumber(sup.vatNumber || '');
    setEditCrNumber(sup.crNumber || sup.cprNumber || '');
    setEditNotes(sup.notes || '');
  };

  const handleSaveEditSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSupplier || !editCompanyName.trim()) return;

    const updated = storage.updateSupplier(editingSupplier.id, {
      companyName: editCompanyName.trim(),
      name: editCompanyName.trim(),
      contactPerson: editContactPerson.trim() || editCompanyName.trim(),
      phone: editPhone.trim(),
      email: editEmail.trim() || undefined,
      address: editAddress.trim(),
      crNumber: editCrNumber.trim() || undefined,
      cprNumber: editCrNumber.trim() || undefined,
      vatNumber: editVatNumber.trim() || undefined,
      notes: editNotes.trim() || undefined,
    });

    if (updated && selectedSupplier?.id === editingSupplier.id) {
      setSelectedSupplier(updated);
    }
    setEditingSupplier(null);
    setActionNotice(`Supplier "${editCompanyName.trim()}" updated (all linked purchases & history preserved).`);
    setTimeout(() => setActionNotice(''), 4000);
  };

  const handleConfirmDeleteSupplier = () => {
    if (!supplierToDelete || deletingSupplierRef.current) return;
    deletingSupplierRef.current = true;
    try {
      const res = storage.deleteOrArchiveSupplier(supplierToDelete.id);
      if (res.success) {
        if (selectedSupplier?.id === supplierToDelete.id) {
          setSelectedSupplier(null);
        }
        setActionNotice(res.message);
        setTimeout(() => setActionNotice(''), 5000);
      }
      setSupplierToDelete(null);
    } finally {
      deletingSupplierRef.current = false;
    }
  };

  const handleAddSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyName.trim()) return;

    storage.addSupplier({
      companyName: companyName.trim(),
      contactPerson: contactPerson.trim() || companyName.trim(),
      phone: phone.trim(),
      email: email.trim() || undefined,
      address: address.trim(),
      crNumber: crNumber.trim() || undefined,
      cprNumber: crNumber.trim() || undefined,
      vatNumber: vatNumber.trim() || undefined,
      notes: notes.trim() || undefined,
    });

    setAddModalOpen(false);
    setCompanyName('');
    setContactPerson('');
    setPhone('');
    setEmail('');
    setAddress('');
    setVatNumber('');
    setCrNumber('');
    setNotes('');
  };

  const handlePaySupplier = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSupplier) return;
    const amountNum = parseFloat(payAmount) || 0;
    if (amountNum <= 0) return;

    storage.recordSupplierPayment(selectedSupplier.id, amountNum, payMethod);
    setPayModalOpen(false);
    setPayAmount('');
    setSelectedSupplier(null);
  };

  const shopSettings = storage.getShopSettings();
  const shopName = shopSettings?.storeName || shopSettings?.shopName || 'Phone POS & Repair';

  const handleDownloadSuppliersPdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const fDue = filteredSuppliers.reduce((s, x) => s + (x.dueBalance ?? x.balanceDue ?? 0), 0);
      const fPurch = filteredSuppliers.reduce((s, x) => s + (x.totalPurchased || x.totalPurchases || 0), 0);
      await downloadReportPdf({
        fileName: `Suppliers_Directory_${new Date().toISOString().slice(0, 10)}.pdf`,
        title: 'SUPPLIER & WHOLESALER DIRECTORY',
        subtitle: `${filteredSuppliers.length} Matching Vendor(s)`,
        periodLabel: showArchived ? 'All Vendors (Incl. Archived)' : 'Active Vendors',
        settings: shopSettings,
        shopName,
        orientation: 'landscape',
        summaryCards: [
          { label: 'Vendors Listed', value: String(filteredSuppliers.length), tone: 'blue' },
          { label: 'Total Stock Sourced', value: formatBHD(fPurch), tone: 'slate' },
          { label: 'Total Payable Due', value: formatBHD(fDue), tone: fDue > 0 ? 'rose' : 'emerald' },
        ],
        sections: [
          {
            title: `Suppliers (${filteredSuppliers.length})`,
            columns: [
              { key: 'comp', label: 'Company Name', widthRatio: 1.7, bold: true },
              { key: 'contact', label: 'Contact', widthRatio: 1.1 },
              { key: 'phone', label: 'Phone', widthRatio: 0.95 },
              { key: 'trn', label: 'VAT TRN', widthRatio: 1.0 },
              { key: 'purch', label: 'Total Purchased', align: 'right', widthRatio: 1.0 },
              { key: 'due', label: 'Due (BHD)', align: 'right', widthRatio: 1.0, bold: true },
            ],
            rows: filteredSuppliers.map((s) => ({
              comp: s.companyName || s.name || '-',
              contact: s.contactPerson || '-',
              phone: s.phone || '-',
              trn: s.vatNumber || '-',
              purch: (s.totalPurchased || s.totalPurchases || 0).toFixed(3),
              due: (s.dueBalance ?? s.balanceDue ?? 0).toFixed(3),
            })),
          },
        ],
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleDownloadSuppliersExcel = () => {
    exportReportToExcel({
      fileName: `Suppliers_Directory_${new Date().toISOString().slice(0, 10)}.xlsx`,
      reportTitle: 'SUPPLIER & WHOLESALER DIRECTORY',
      shopName,
      shopAddress: shopSettings?.address || shopSettings?.location,
      shopPhone: shopSettings?.phone,
      shopCr: shopSettings?.crNumber,
      shopVat: shopSettings?.vatNumber,
      periodLabel: `Filtered (${filteredSuppliers.length} Vendors)`,
      summaryRows: [
        { label: 'Filtered Outstanding Due (BHD)', value: filteredSuppliers.reduce((s, x) => s + (x.dueBalance ?? x.balanceDue ?? 0), 0) },
      ],
      sheets: [
        {
          sheetName: 'Suppliers',
          headers: ['Company Name', 'Contact Person', 'Phone', 'Email', 'CR / CPR', 'VAT TRN', 'Address', 'Total Purchased', 'Due Balance', 'Status', 'Notes'],
          rows: filteredSuppliers.map((s) => [
            s.companyName || s.name || '',
            s.contactPerson || '',
            s.phone || '',
            s.email || '',
            s.crNumber || s.cprNumber || '',
            s.vatNumber || '',
            s.address || '',
            s.totalPurchased || s.totalPurchases || 0,
            s.dueBalance ?? s.balanceDue ?? 0,
            s.status || 'active',
            s.notes || '',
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
            Supplier &amp; Wholesaler Management
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Telecom distributors, mobile phone importers and accessory suppliers in Bahrain
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadSuppliersPdf}
            disabled={isExportingPdf}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white font-bold text-xs shadow-xs transition-all cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{isExportingPdf ? 'Exporting...' : 'Download PDF (A4)'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadSuppliersExcel}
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
            <span>Add Supplier</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <div className="text-slate-400 text-xs font-semibold">Active Wholesalers</div>
          <div className="text-lg font-bold text-slate-900 font-mono mt-1">
            {state.suppliers.length} Vendors
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-rose-200 bg-rose-50/30">
          <div className="text-rose-800 text-xs font-semibold">Payable Due to Suppliers</div>
          <div className="text-lg font-bold text-rose-900 font-mono mt-1">
            {formatBHD(totalSupplierDue)}
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <div className="text-slate-400 text-xs font-semibold">Total Stock Sourced</div>
          <div className="text-lg font-bold text-blue-700 font-mono mt-1">
            {formatBHD(state.suppliers.reduce((a, b) => a + b.totalPurchased, 0))}
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <div className="text-slate-400 text-xs font-semibold">VAT Tax Registered</div>
          <div className="text-lg font-bold text-emerald-700 font-mono mt-1">
            {state.suppliers.filter((s) => !!s.vatNumber).length} Vendors
          </div>
        </div>
      </div>

      {/* Search & Listing */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row items-center gap-3">
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search wholesaler name, contact person, phone number, CPR/CR or VAT TRN..."
              className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
          </div>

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

        {/* Suppliers Table */}
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="p-3">Company Name</th>
                <th className="p-3">Contact Person &amp; Phone</th>
                <th className="p-3">Bahrain VAT TRN</th>
                <th className="p-3 text-right">Total Purchased</th>
                <th className="p-3 text-right">Balance Due</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredSuppliers.map((supplier) => {
                const hasDue = supplier.balanceDue > 0;
                return (
                  <tr key={supplier.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="p-3">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-slate-900">{supplier.companyName}</span>
                        {(supplier.status === 'archived' || supplier.status === 'inactive') && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[9px] font-bold uppercase">
                            Archived
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">{supplier.address}</div>
                      {supplier.notes && (
                        <div className="text-[10px] text-amber-800 truncate max-w-xs mt-0.5 flex items-center gap-1">
                          <FileText className="w-2.5 h-2.5 shrink-0 text-amber-600" />
                          <span className="truncate">{supplier.notes}</span>
                        </div>
                      )}
                    </td>

                    <td className="p-3">
                      <div className="font-semibold text-slate-800">{supplier.contactPerson}</div>
                      <div className="font-mono text-slate-500 text-[11px]">{supplier.phone}</div>
                      {supplier.email && (
                        <div className="text-[10px] text-slate-400">{supplier.email}</div>
                      )}
                    </td>

                    <td className="p-3 font-mono text-slate-600">
                      {supplier.vatNumber ? (
                        <span className="bg-slate-100 px-2 py-0.5 rounded text-[11px] font-semibold block w-fit">
                          VAT: {supplier.vatNumber}
                        </span>
                      ) : (
                        <span className="text-slate-400 italic block">Not Registered</span>
                      )}
                      {(supplier.crNumber || supplier.cprNumber) && (
                        <span className="text-[10px] text-slate-500 block mt-0.5">
                          CPR/CR: {supplier.crNumber || supplier.cprNumber}
                        </span>
                      )}
                    </td>

                    <td className="p-3 text-right font-mono text-slate-700">
                      {formatBHD(supplier.totalPurchased)}
                    </td>

                    <td className="p-3 text-right font-mono font-bold">
                      {hasDue ? (
                        <span className="text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full">
                          {formatBHD(supplier.balanceDue)}
                        </span>
                      ) : (
                        <span className="text-emerald-700">0.000 BD</span>
                      )}
                    </td>

                    <td className="p-3 text-right">
                      <div className="flex items-center justify-end">
                        <PortalActionMenu
                          buttonTitle="Supplier Actions (Pay Due, Details, Statement, Edit, Archive/Delete)"
                          header={{
                            title: supplier.companyName,
                            badge:
                              supplier.status === 'archived' || supplier.status === 'inactive'
                                ? 'Archived'
                                : hasDue
                                ? `${formatBHD(Number(supplier.balanceDue ?? supplier.dueBalance ?? 0))} Due`
                                : 'Active',
                          }}
                          items={[
                            {
                              id: 'pay_due',
                              label: 'Pay Due Balance',
                              sublabel: 'Record supplier payment',
                              icon: <DollarSign className="w-3.5 h-3.5" />,
                              tone: 'rose',
                              hidden: !hasDue,
                              onClick: () => {
                                setSelectedSupplier(supplier);
                                const due = Number(supplier.balanceDue ?? supplier.dueBalance ?? 0);
                                setPayAmount(due > 0 ? due.toString() : '');
                                setPayModalOpen(true);
                              },
                            },
                            {
                              id: 'details',
                              label: 'View Details & Ledger',
                              icon: <FileCheck className="w-3.5 h-3.5" />,
                              tone: 'default',
                              onClick: () => setSelectedSupplier(supplier),
                            },
                            {
                              id: 'statement',
                              label: 'Statement (PDF & WhatsApp)',
                              sublabel: 'Download PDF or share via WhatsApp',
                              icon: <Receipt className="w-3.5 h-3.5" />,
                              tone: 'purple',
                              hidden: !storage.hasFeatureAccess('action.customer_supplier_statements', supplier.shopId),
                              onClick: () => setStatementSupplier(supplier),
                            },
                            {
                              id: 'edit',
                              label: 'Edit Supplier',
                              sublabel: 'Update vendor & tax details',
                              icon: <Edit3 className="w-3.5 h-3.5" />,
                              tone: 'amber',
                              hidden: !canEditSupplier,
                              onClick: () => handleOpenEditSupplier(supplier),
                            },
                            {
                              id: 'restore',
                              label: 'Restore Supplier',
                              icon: <RotateCcw className="w-3.5 h-3.5" />,
                              tone: 'emerald',
                              dividerBefore: true,
                              hidden: !(canDeleteSupplier && (supplier.status === 'archived' || supplier.status === 'inactive')),
                              onClick: () => {
                                storage.restoreSupplier(supplier.id);
                                setActionNotice(`Supplier "${supplier.companyName}" restored to active vendors.`);
                                setTimeout(() => setActionNotice(''), 3500);
                              },
                            },
                            {
                              id: 'delete_archive',
                              label: hasSupplierHistory(supplier) ? 'Archive Supplier' : 'Delete Supplier',
                              sublabel: hasSupplierHistory(supplier) ? 'Preserves financial history' : 'Permanently remove record',
                              icon: <Trash2 className="w-3.5 h-3.5" />,
                              tone: 'rose',
                              dividerBefore: true,
                              hidden: !(canDeleteSupplier && supplier.status !== 'archived' && supplier.status !== 'inactive'),
                              onClick: () => setSupplierToDelete(supplier),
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

          {filteredSuppliers.length === 0 && (
            <div className="text-center py-12 text-slate-400 text-xs">
              No suppliers found matching query.
            </div>
          )}
        </div>
      </div>

      {/* Modal 1: Add Supplier */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-base text-slate-900">Add New Wholesaler / Supplier</h3>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddSupplier} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Company Name *</label>
                <input
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="e.g. Al Ghalia Telecom W.L.L."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Contact Person *</label>
                  <input
                    type="text"
                    required
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    placeholder="e.g. Mansoor"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Bahrain Phone *</label>
                  <input
                    type="text"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+973 17XX XXXX"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="sales@supplier.bh"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">VAT TRN (Tax No)</label>
                  <input
                    type="text"
                    value={vatNumber}
                    onChange={(e) => setVatNumber(e.target.value)}
                    placeholder="e.g. 200001234500002"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">CPR / CR Number</label>
                <input
                  type="text"
                  value={crNumber}
                  onChange={(e) => setCrNumber(e.target.value)}
                  placeholder="e.g. CR 12345-1 or CPR"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Office Address</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="e.g. Manama Souq / Tubli, Bahrain"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Notes / Remarks</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Payment terms, account details, or delivery notes..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl resize-none"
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
                  Save Supplier
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Settle Supplier Due */}
      {payModalOpen && selectedSupplier && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-sm w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <h3 className="font-bold text-base text-slate-900 mb-1">Pay Supplier Due</h3>
            <p className="text-xs text-slate-500 mb-4">
              Wholesaler: <strong>{selectedSupplier.companyName}</strong>
              <br />
              Total Outstanding Due:{' '}
              <strong className="text-rose-800">{formatBHD(selectedSupplier.balanceDue)}</strong>
            </p>

            <form onSubmit={handlePaySupplier} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Payment Amount to Send (BHD) *
                </label>
                <input
                  type="number"
                  step="0.001"
                  max={selectedSupplier.balanceDue}
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono font-bold text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Payment Method</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold"
                >
                  <option value="bank_transfer">Bank Transfer (IBAN)</option>
                  <option value="benefit_pay">BenefitPay</option>
                  <option value="cheque">Cheque</option>
                  <option value="cash">Cash</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayModalOpen(false)}
                  className="px-3 py-2 rounded-xl text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold"
                >
                  Record Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Details */}
      {selectedSupplier && !payModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-base text-slate-900">{selectedSupplier.companyName}</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleOpenEditSupplier(selectedSupplier)}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedSupplier(null)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500">Contact:</span>
                  <span className="font-semibold">{selectedSupplier.contactPerson} ({selectedSupplier.phone})</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">CPR / CR:</span>
                  <span className="font-mono">{selectedSupplier.crNumber || selectedSupplier.cprNumber || 'N/A'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Email:</span>
                  <span>{selectedSupplier.email || 'N/A'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">VAT TRN:</span>
                  <span className="font-mono">{selectedSupplier.vatNumber || 'N/A'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Address:</span>
                  <span>{selectedSupplier.address}</span>
                </div>
                {selectedSupplier.notes && (
                  <div className="pt-1 border-t border-slate-200">
                    <span className="text-slate-500 block">Notes:</span>
                    <span className="text-slate-700">{selectedSupplier.notes}</span>
                  </div>
                )}
                <div className="flex justify-between pt-1 border-t border-slate-200">
                  <span className="text-slate-500">Total Purchases:</span>
                  <span className="font-mono font-bold text-slate-900">{formatBHD(selectedSupplier.totalPurchased)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Balance Due:</span>
                  <span className="font-mono font-bold text-rose-700">{formatBHD(selectedSupplier.balanceDue)}</span>
                </div>
              </div>

              {/* Purchase Orders from this supplier */}
              <div>
                <div className="font-bold text-slate-800 mb-1.5">Purchase Orders:</div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {state.purchases
                    .filter(
                      (p) =>
                        p.supplierId === selectedSupplier.id ||
                        (p.supplierName &&
                          p.supplierName.toLowerCase() === selectedSupplier.companyName.toLowerCase())
                    )
                    .map((p) => (
                      <div
                        key={p.id}
                        className="p-2 rounded-lg border border-slate-200 flex items-center justify-between"
                      >
                        <div>
                          <span className="font-mono font-bold text-blue-700">{p.purchaseNumber}</span>
                          <span className="text-slate-400 ml-2 font-mono text-[10px]">{formatDateTime12h(p.date || p.createdAt)}</span>
                        </div>
                        <div className="font-mono font-bold">{formatBHD(p.grandTotal)}</div>
                      </div>
                    ))}
                  {state.purchases.filter(
                    (p) =>
                      p.supplierId === selectedSupplier.id ||
                      (p.supplierName &&
                        p.supplierName.toLowerCase() === selectedSupplier.companyName.toLowerCase())
                  ).length === 0 && (
                    <div className="text-slate-400 italic py-2">No POs recorded under this vendor yet.</div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-4 mt-3 border-t border-slate-200">
              {storage.hasFeatureAccess('action.customer_supplier_statements', selectedSupplier.shopId) && (
                <button
                  type="button"
                  onClick={() => {
                    const sup = selectedSupplier;
                    setSelectedSupplier(null);
                    setStatementSupplier(sup);
                  }}
                  className="px-3 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Statement &amp; PDF</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedSupplier(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 4: Edit Supplier / Party */}
      {editingSupplier && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-bold text-base text-slate-900">Edit Supplier / Party</h3>
                <p className="text-[11px] text-slate-500">
                  Updates this supplier while keeping all purchase invoices, payments &amp; due linked.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingSupplier(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveEditSupplier} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Supplier Name *</label>
                <input
                  type="text"
                  required
                  value={editCompanyName}
                  onChange={(e) => setEditCompanyName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Contact Person</label>
                  <input
                    type="text"
                    value={editContactPerson}
                    onChange={(e) => setEditContactPerson(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Mobile Number *</label>
                  <input
                    type="text"
                    required
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">CPR / CR Number</label>
                  <input
                    type="text"
                    value={editCrNumber}
                    onChange={(e) => setEditCrNumber(e.target.value)}
                    placeholder="CPR or CR No."
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">VAT TRN (Tax No)</label>
                  <input
                    type="text"
                    value={editVatNumber}
                    onChange={(e) => setEditVatNumber(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                  />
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
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Notes</label>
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
                  onClick={() => setEditingSupplier(null)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold shadow-xs"
                >
                  Update Supplier
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 5: Admin Supplier Delete / Archive Confirmation */}
      {supplierToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-start gap-3 mb-3">
              <div className="p-2.5 bg-amber-100 text-amber-800 rounded-xl shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-base text-slate-900">
                  {hasSupplierHistory(supplierToDelete) ? 'Archive Supplier / Party' : 'Delete Supplier / Party'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {supplierToDelete.companyName} ({supplierToDelete.phone})
                </p>
              </div>
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-2 mb-4">
              {hasSupplierHistory(supplierToDelete) ? (
                <>
                  <p className="font-semibold text-amber-900">
                    This supplier has linked purchase records, inventory items, or payable due ({formatBHD(supplierToDelete.balanceDue)}).
                  </p>
                  <p className="text-slate-600 leading-relaxed">
                    To protect historical Purchases, Payments, Supplier Due, Inventory, COGS, and Reports, this record will be marked as <strong>Archived / Inactive</strong> instead of permanently deleted. All historical records remain preserved.
                  </p>
                </>
              ) : (
                <p className="text-slate-700 leading-relaxed">
                  This supplier has no linked purchase invoices, payments, or payable due. Confirming will permanently delete this supplier record.
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSupplierToDelete(null)}
                className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteSupplier}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs flex items-center gap-1.5"
              >
                {hasSupplierHistory(supplierToDelete) ? (
                  <>
                    <Archive className="w-3.5 h-3.5" />
                    <span>Confirm Archive</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Confirm Delete</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 6: Supplier Statement, PDF & WhatsApp Sharing */}
      {statementSupplier && (
        <SupplierStatementModal
          supplier={statementSupplier}
          onClose={() => setStatementSupplier(null)}
        />
      )}
    </div>
  );
};
