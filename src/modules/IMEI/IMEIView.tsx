import React, { useState, useMemo } from 'react';
import {
  Smartphone,
  Search,
  Plus,
  Filter,
  CheckCircle2,
  Tag,
  ShieldCheck,
  Calendar,
  Building2,
  Receipt,
  User,
  ExternalLink,
  Edit,
  Trash2,
  Barcode,
  AlertTriangle,
  ShieldAlert,
  Info,
  X,
  Sparkles,
} from 'lucide-react';
import { IMEIPhone, PhoneCondition, PhoneStatus } from '../../types';
import { useStorage } from '../../hooks/useStorage';
import { formatBHD, getRolePermissionsForUser } from '../../services/storage';
import { PortalActionMenu } from '../../components/common/PortalActionMenu';

interface IMEIViewProps {
  onNavigate?: (mod: any, tabOrId?: string) => void;
}

export const IMEIView: React.FC<IMEIViewProps> = ({ onNavigate }) => {
  const { state, storage } = useStorage();
  const formRef = React.useRef<HTMLFormElement>(null);

  // User role & permissions
  const activeUser = storage.getActiveUser();
  const permissions = getRolePermissionsForUser(activeUser);
  const canViewCost = permissions.canViewProfitAndCost;
  const canEdit =
    permissions.isSuperAdmin ||
    permissions.isAdmin ||
    permissions.canEditProductPricesAndStock ||
    permissions.actions?.edit;
  const canDelete =
    permissions.isSuperAdmin ||
    permissions.isAdmin ||
    permissions.canDeleteRecords;

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('in_stock');
  const [brandFilter, setBrandFilter] = useState<string>('all');
  const [conditionFilter, setConditionFilter] = useState<string>('all');

  // Modals
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [selectedPhoneDetails, setSelectedPhoneDetails] = useState<IMEIPhone | null>(null);
  const [editingPhone, setEditingPhone] = useState<IMEIPhone | null>(null);
  const [deletePhoneTarget, setDeletePhoneTarget] = useState<IMEIPhone | null>(null);
  const [isDeletingPhone, setIsDeletingPhone] = useState(false);
  const [deletePhoneError, setDeletePhoneError] = useState<string | null>(null);
  const deletingPhoneRef = React.useRef(false);
  const [blockedDeleteTarget, setBlockedDeleteTarget] = useState<{
    phone: IMEIPhone;
    linkCheck: ReturnType<typeof storage.checkIMEIDeviceLinks>;
  } | null>(null);

  // Toast / feedback message
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((cur) => (cur === msg ? null : cur));
    }, 4500);
  };

  // Add form fields
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [color, setColor] = useState('');
  const [storageCap, setStorageCap] = useState('');
  const [imei1, setImei1] = useState('');
  const [imei2, setImei2] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [barcode, setBarcode] = useState('');
  const [condition, setCondition] = useState<PhoneCondition>('new');
  const [purchaseCost, setPurchaseCost] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [warrantyPeriod, setWarrantyPeriod] = useState('');
  const [notes, setNotes] = useState('');
  const [addErrorMessage, setAddErrorMessage] = useState<string | null>(null);

  // Edit form fields
  const [editBrand, setEditBrand] = useState('');
  const [editModel, setEditModel] = useState('');
  const [editColor, setEditColor] = useState('');
  const [editStorageCap, setEditStorageCap] = useState('');
  const [editImei1, setEditImei1] = useState('');
  const [editImei2, setEditImei2] = useState('');
  const [editSerialNumber, setEditSerialNumber] = useState('');
  const [editBarcode, setEditBarcode] = useState('');
  const [editCondition, setEditCondition] = useState<PhoneCondition>('new');
  const [editStatus, setEditStatus] = useState<PhoneStatus>('in_stock');
  const [editPurchaseCost, setEditPurchaseCost] = useState('');
  const [editSellingPrice, setEditSellingPrice] = useState('');
  const [editSupplierId, setEditSupplierId] = useState('');
  const [editWarrantyPeriod, setEditWarrantyPeriod] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editErrorMessage, setEditErrorMessage] = useState<string | null>(null);

  // Validation helpers
  const validateImeiField = (val: string, label: string) => {
    const clean = val.trim();
    if (!clean) return null;
    if (!/^\d+$/.test(clean)) {
      return `${label} must contain numeric digits only (no letters or special characters).`;
    }
    if (clean.length < 14 || clean.length > 16) {
      return `${label} must be 14 to 16 numeric digits (standard GSM IMEI is 15 digits). Provided: ${clean.length} digits.`;
    }
    return null;
  };

  const checkDuplicateImeis = (
    clean1: string,
    clean2: string,
    excludePhoneId?: string
  ): string | null => {
    if (clean1 && clean2 && clean1 === clean2) {
      return 'Primary IMEI 1 and Secondary IMEI 2 cannot be identical numbers.';
    }

    const phones = state.imeiPhones || [];
    for (const p of phones) {
      if (excludePhoneId && p.id === excludePhoneId) continue;

      const p1 = (p.imei1 || '').trim().toLowerCase();
      const p2 = (p.imei2 || '').trim().toLowerCase();

      if (clean1 && (p1 === clean1.toLowerCase() || (p2 && p2 === clean1.toLowerCase()))) {
        return `Duplicate IMEI detected: Primary IMEI "${clean1}" is already assigned to "${p.brand} ${p.model}" (Status: ${p.status.replace('_', ' ')}).`;
      }
      if (clean2 && (p1 === clean2.toLowerCase() || (p2 && p2 === clean2.toLowerCase()))) {
        return `Duplicate IMEI detected: Secondary IMEI "${clean2}" is already assigned to "${p.brand} ${p.model}" (Status: ${p.status.replace('_', ' ')}).`;
      }
    }
    return null;
  };

  const handleStartEdit = (phone: IMEIPhone) => {
    setEditingPhone(phone);
    setEditBrand(phone.brand || '');
    setEditModel(phone.model || '');
    setEditColor(phone.color || '');
    setEditStorageCap(phone.storage || '');
    setEditCondition(phone.condition || 'new');
    setEditStatus(phone.status || 'in_stock');
    setEditImei1(phone.imei1 || '');
    setEditImei2(phone.imei2 || '');
    setEditSerialNumber(phone.serialNumber || '');
    setEditBarcode(phone.barcode || '');
    setEditPurchaseCost(String(phone.purchaseCost ?? phone.purchasePrice ?? ''));
    setEditSellingPrice(String(phone.sellingPrice ?? ''));
    setEditSupplierId(phone.supplierId || '');
    setEditWarrantyPeriod(phone.warrantyPeriod || phone.warranty || '');
    setEditNotes(phone.notes || '');
    setEditErrorMessage(null);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPhone) return;

    const clean1 = editImei1.trim();
    const clean2 = editImei2.trim();

    if (!clean1) {
      setEditErrorMessage('Primary IMEI 1 is required.');
      return;
    }
    if (!editModel.trim()) {
      setEditErrorMessage('Model Name is required.');
      return;
    }

    const imei1Err = validateImeiField(clean1, 'Primary IMEI 1');
    if (imei1Err) {
      setEditErrorMessage(imei1Err);
      return;
    }

    if (clean2) {
      const imei2Err = validateImeiField(clean2, 'Secondary IMEI 2');
      if (imei2Err) {
        setEditErrorMessage(imei2Err);
        return;
      }
    }

    const dupErr = checkDuplicateImeis(clean1, clean2, editingPhone.id);
    if (dupErr) {
      setEditErrorMessage(dupErr);
      return;
    }

    const costVal = parseFloat(editPurchaseCost) || 0;
    const sellVal = parseFloat(editSellingPrice) || 0;
    const supplierObj = state.suppliers.find((s) => s.id === editSupplierId);
    const cleanBarcode = editBarcode.trim();

    if (
      cleanBarcode &&
      cleanBarcode !== (editingPhone.barcode || '').trim() &&
      !storage.isBarcodeUnique(
        cleanBarcode,
        [editingPhone.id, editingPhone.productId || ''].filter(Boolean),
        editingPhone.shopId
      )
    ) {
      setEditErrorMessage('This barcode already exists. Please enter a different barcode.');
      return;
    }

    try {
      storage.updateIMEIPhone(editingPhone.id, {
        brand: editBrand.trim(),
        model: editModel.trim(),
        color: editColor.trim(),
        storage: editStorageCap,
        condition: editCondition,
        status: editStatus,
        imei1: clean1,
        imei2: clean2 || undefined,
        serialNumber: editSerialNumber.trim() || undefined,
        barcode: cleanBarcode || undefined,
        purchasePrice: costVal,
        purchaseCost: costVal,
        sellingPrice: sellVal,
        supplierId: editSupplierId || undefined,
        supplierName: supplierObj ? supplierObj.companyName : undefined,
        warranty: editWarrantyPeriod.trim(),
        warrantyPeriod: editWarrantyPeriod.trim(),
        notes: editNotes.trim() || undefined,
      });
    } catch (err) {
      setEditErrorMessage(
        err instanceof Error ? err.message : 'This barcode already exists. Please enter a different barcode.'
      );
      return;
    }

    const updatedImei = clean1;
    const updatedName = `${editBrand.trim()} ${editModel.trim()}`;
    setEditingPhone(null);
    setEditErrorMessage(null);
    showToast(`Device "${updatedName}" (IMEI: ${updatedImei}) updated and saved.`);
  };

  const handleStartDelete = (phone: IMEIPhone) => {
    const linkCheck = storage.checkIMEIDeviceLinks(phone);
    if (linkCheck.isLinked) {
      setBlockedDeleteTarget({ phone, linkCheck });
    } else {
      setDeletePhoneError(null);
      setDeletePhoneTarget(phone);
    }
  };

  const handleConfirmDelete = () => {
    if (!deletePhoneTarget || isDeletingPhone || deletingPhoneRef.current) return;
    deletingPhoneRef.current = true;
    setIsDeletingPhone(true);
    setDeletePhoneError(null);
    try {
      const imei = deletePhoneTarget.imei1;
      const name = `${deletePhoneTarget.brand} ${deletePhoneTarget.model}`;
      const result = storage.deleteIMEIPhone(deletePhoneTarget.id);
      if (result.success) {
        setDeletePhoneTarget(null);
        showToast(`Device "${name}" (IMEI: ${imei}) successfully deleted.`);
      } else {
        setDeletePhoneError(result.error || 'Failed to delete device record.');
      }
    } finally {
      deletingPhoneRef.current = false;
      setIsDeletingPhone(false);
    }
  };

  // Filter phones
  const filteredPhones = useMemo(() => {
    return state.imeiPhones.filter((phone) => {
      const matchStatus = statusFilter === 'all' || phone.status === statusFilter;
      const matchBrand = brandFilter === 'all' || phone.brand.toLowerCase() === brandFilter.toLowerCase();
      const matchCondition = conditionFilter === 'all' || phone.condition === conditionFilter;

      const query = searchTerm.toLowerCase().trim();
      const matchSearch =
        !query ||
        (phone.imei1 && phone.imei1.toLowerCase().includes(query)) ||
        (phone.imei2 && phone.imei2.toLowerCase().includes(query)) ||
        (phone.serialNumber && phone.serialNumber.toLowerCase().includes(query)) ||
        (phone.barcode && phone.barcode.toLowerCase().includes(query)) ||
        (phone.productName && phone.productName.toLowerCase().includes(query)) ||
        (phone.model && phone.model.toLowerCase().includes(query)) ||
        (phone.brand && phone.brand.toLowerCase().includes(query)) ||
        (phone.soldCustomerName && phone.soldCustomerName.toLowerCase().includes(query)) ||
        (phone.soldInvoiceNo && phone.soldInvoiceNo.toLowerCase().includes(query));

      return matchStatus && matchBrand && matchCondition && matchSearch;
    });
  }, [state.imeiPhones, statusFilter, brandFilter, conditionFilter, searchTerm]);

  // Quick stats
  const totalInStock = state.imeiPhones.filter((p) => p.status === 'in_stock').length;
  const inStockValuation = state.imeiPhones
    .filter((p) => p.status === 'in_stock')
    .reduce((sum, p) => sum + (p.purchasePrice ?? p.purchaseCost ?? 0), 0);

  const matchedInventoryItem = useMemo(() => {
    if (!model.trim() && !barcode.trim()) return undefined;
    return storage.findMatchingInventoryProductForPhone({
      brand: brand.trim(),
      model: model.trim(),
      storage: storageCap,
      color: color.trim(),
      barcode: barcode.trim() || undefined,
    });
  }, [storage, brand, model, storageCap, color, barcode, state.products]);

  const submitPhoneData = (generateBarcodeAfterSave: boolean) => {
    if (formRef.current && !formRef.current.reportValidity()) {
      return;
    }
    const clean1 = imei1.trim();
    const clean2 = imei2.trim();

    if (!clean1 || !model.trim()) {
      setAddErrorMessage('Primary IMEI 1 and Model Name are required.');
      return;
    }

    const err1 = validateImeiField(clean1, 'Primary IMEI 1');
    if (err1) {
      setAddErrorMessage(err1);
      return;
    }
    if (clean2) {
      const err2 = validateImeiField(clean2, 'Secondary IMEI 2');
      if (err2) {
        setAddErrorMessage(err2);
        return;
      }
    }

    const dupErr = checkDuplicateImeis(clean1, clean2);
    if (dupErr) {
      setAddErrorMessage(dupErr);
      return;
    }

    setAddErrorMessage(null);

    const supplierObj = state.suppliers.find((s) => s.id === supplierId);
    const costVal = parseFloat(purchaseCost) || 0;
    const sellVal = parseFloat(sellingPrice) || 0;
    const resolvedBarcode =
      barcode.trim() ||
      (generateBarcodeAfterSave ? storage.generateUniqueBarcode() : undefined);

    if (
      resolvedBarcode &&
      !storage.isBarcodeUnique(resolvedBarcode, matchedInventoryItem ? [matchedInventoryItem.id] : undefined)
    ) {
      setAddErrorMessage('This barcode already exists. Please enter a different barcode.');
      return;
    }

    let created: IMEIPhone;
    try {
      created = storage.addIMEIPhone({
        brand: brand.trim(),
        model: model.trim(),
        color: color.trim(),
        storage: storageCap,
        imei1: clean1,
        imei2: clean2 || undefined,
        serialNumber: serialNumber.trim() || undefined,
        barcode: resolvedBarcode,
        condition,
        purchasePrice: costVal,
        purchaseCost: costVal,
        sellingPrice: sellVal,
        status: 'in_stock',
        supplierId: supplierId || undefined,
        supplierName: supplierObj ? supplierObj.companyName : undefined,
        purchaseDate: new Date().toISOString().split('T')[0],
        warranty: warrantyPeriod,
        warrantyPeriod,
        notes: notes || undefined,
      });
    } catch (err) {
      setAddErrorMessage(
        err instanceof Error ? err.message : 'This barcode already exists. Please enter a different barcode.'
      );
      return;
    }

    setAddModalOpen(false);
    // Reset
    setBrand('');
    setColor('');
    setStorageCap('');
    setWarrantyPeriod('');
    setSupplierId('');
    setImei1('');
    setImei2('');
    setSerialNumber('');
    setBarcode('');
    setModel('');
    setPurchaseCost('');
    setSellingPrice('');
    setNotes('');
    setAddErrorMessage(null);
    showToast(`Device "${brand.trim()} ${model.trim()}" (IMEI: ${clean1}) registered successfully.`);

    if (generateBarcodeAfterSave && onNavigate) {
      onNavigate('barcode_generator', created.id);
    }
  };

  const handleCreatePhone = (e: React.FormEvent) => {
    e.preventDefault();
    submitPhoneData(false);
  };

  return (
    <div className="space-y-5 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-slate-900 tracking-tight">
            Mobile Phone IMEI Management
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Individual device serial tracking, warranty ledger, and inventory history
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setAddErrorMessage(null);
            setBarcode(storage.generateUniqueBarcode());
            setAddModalOpen(true);
          }}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-sm transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>Add Phone with IMEI</span>
        </button>
      </div>

      {/* KPI summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <div className="text-slate-400 text-xs font-semibold">Total Tracked Handsets</div>
          <div className="text-lg font-bold text-slate-900 font-mono mt-1">
            {state.imeiPhones.length} Devices
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-purple-200 bg-purple-50/30">
          <div className="text-purple-800 text-xs font-semibold">In Stock Right Now</div>
          <div className="text-lg font-bold text-purple-900 font-mono mt-1">
            {totalInStock} Available
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <div className="text-slate-400 text-xs font-semibold">In-Stock Capital Value</div>
          <div className="text-lg font-bold text-slate-900 font-mono mt-1">
            {formatBHD(inStockValuation)}
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/30">
          <div className="text-emerald-800 text-xs font-semibold">Sold Devices</div>
          <div className="text-lg font-bold text-emerald-900 font-mono mt-1">
            {state.imeiPhones.filter((p) => p.status === 'sold').length} Handsets
          </div>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row items-center gap-3">
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by 15-digit IMEI number, phone model, customer name or invoice..."
              className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-purple-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
            {/* Status Filter */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white text-slate-700 font-semibold focus:outline-none"
            >
              <option value="all">All Status</option>
              <option value="in_stock">In Stock (Available)</option>
              <option value="sold">Sold</option>
              <option value="in_repair">In Repair</option>
              <option value="reserved">Reserved</option>
            </select>

            {/* Brand Filter */}
            <select
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white text-slate-700 font-semibold focus:outline-none"
            >
              <option value="all">All Brands</option>
              <option value="Apple">Apple</option>
              <option value="Samsung">Samsung</option>
              <option value="Xiaomi">Xiaomi</option>
              <option value="Honor">Honor</option>
            </select>

            {/* Condition Filter */}
            <select
              value={conditionFilter}
              onChange={(e) => setConditionFilter(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white text-slate-700 font-semibold focus:outline-none"
            >
              <option value="all">All Conditions</option>
              <option value="new">Brand New (Sealed)</option>
              <option value="used_grade_a">Used Grade A</option>
              <option value="used_grade_b">Used Grade B</option>
            </select>
          </div>
        </div>

        {/* Devices Table */}
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="p-3">Device Model &amp; Specs</th>
                <th className="p-3 font-mono">IMEI 1 &amp; IMEI 2</th>
                <th className="p-3">Condition</th>
                {canViewCost && <th className="p-3 text-right">Cost</th>}
                <th className="p-3 text-right">Sell Price</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3">Supplier / Sold To</th>
                <th className="p-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredPhones.map((phone) => {
                const isSold = phone.status === 'sold';
                return (
                  <tr key={phone.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="p-3">
                      <div className="font-bold text-slate-900">
                        {phone.brand} {phone.model}
                      </div>
                      <div className="text-[11px] text-slate-500 font-medium">
                        {phone.color} • {phone.storage}
                      </div>
                    </td>

                    <td className="p-3">
                      <div className="font-mono font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded inline-block text-[11px]">
                        {phone.imei1}
                      </div>
                      {phone.imei2 && (
                        <div className="font-mono text-slate-400 text-[10px] mt-0.5">
                          IMEI 2: {phone.imei2}
                        </div>
                      )}
                    </td>

                    <td className="p-3">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold capitalize ${
                          phone.condition === 'new'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-blue-100 text-blue-800'
                        }`}
                      >
                        {phone.condition.replace('_', ' ')}
                      </span>
                    </td>

                    {canViewCost && (
                      <td className="p-3 text-right font-mono text-slate-600">
                        {formatBHD(phone.purchaseCost)}
                      </td>
                    )}

                    <td className="p-3 text-right font-mono font-bold text-slate-900">
                      {formatBHD(phone.sellingPrice)}
                    </td>

                    <td className="p-3 text-center">
                      <span
                        className={`inline-block px-2.5 py-1 rounded-full font-bold text-[10px] uppercase tracking-wider ${
                          isSold
                            ? 'bg-slate-100 text-slate-600'
                            : phone.status === 'in_stock'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {phone.status.replace('_', ' ')}
                      </span>
                    </td>

                    <td className="p-3">
                      {isSold ? (
                        <div className="text-[11px]">
                          <div className="font-semibold text-slate-900">
                            {phone.soldCustomerName}
                          </div>
                          <div className="text-slate-400 font-mono text-[10px]">
                            Inv: {phone.soldInvoiceNo} ({phone.soldDate})
                          </div>
                        </div>
                      ) : (
                        <div className="text-[11px] text-slate-600">
                          {phone.supplierName || 'Wholesale Stock'}
                        </div>
                      )}
                    </td>

                    <td className="p-3 text-right">
                      <div className="flex items-center justify-end">
                        <PortalActionMenu
                          buttonTitle="Device Actions (Details, Edit, Delete)"
                          header={{
                            title: phone.imei1,
                            badge: phone.status.replace('_', ' '),
                          }}
                          items={[
                            {
                              id: 'details',
                              label: 'Device Timeline & Details',
                              sublabel: 'View complete device history',
                              icon: <Info className="w-3.5 h-3.5" />,
                              tone: 'purple',
                              onClick: () => setSelectedPhoneDetails(phone),
                            },
                            {
                              id: 'edit',
                              label: 'Edit Device Record',
                              sublabel: 'IMEI numbers, condition & details',
                              icon: <Edit className="w-3.5 h-3.5" />,
                              tone: 'blue',
                              hidden: !canEdit,
                              onClick: () => handleStartEdit(phone),
                            },
                            {
                              id: 'delete',
                              label: 'Delete Device Record',
                              icon: <Trash2 className="w-3.5 h-3.5" />,
                              tone: 'rose',
                              dividerBefore: true,
                              hidden: !canDelete,
                              onClick: () => handleStartDelete(phone),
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

          {filteredPhones.length === 0 && (
            <div className="text-center py-12 text-slate-400 text-xs">
              No IMEI phones match the current filters.
            </div>
          )}
        </div>
      </div>

      {/* MODAL 1: Add New Phone with IMEI */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 my-8">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-purple-600" />
                <h3 className="font-bold text-base text-slate-900">Register Phone with IMEI</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAddModalOpen(false);
                  setAddErrorMessage(null);
                }}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            {addErrorMessage && (
              <div className="mb-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="flex-1 font-semibold">{addErrorMessage}</div>
                <button
                  type="button"
                  onClick={() => setAddErrorMessage(null)}
                  className="text-rose-400 hover:text-rose-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <form ref={formRef} onSubmit={handleCreatePhone} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Brand *
                  </label>
                  <select
                    required
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold"
                  >
                    <option value="">Select Brand...</option>
                    <option value="Apple">Apple</option>
                    <option value="Samsung">Samsung</option>
                    <option value="Xiaomi">Xiaomi</option>
                    <option value="Honor">Honor</option>
                    <option value="Huawei">Huawei</option>
                    <option value="Google Pixel">Google Pixel</option>
                    <option value="OnePlus">OnePlus</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Condition *
                  </label>
                  <select
                    value={condition}
                    onChange={(e) => setCondition(e.target.value as PhoneCondition)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold"
                  >
                    <option value="new">Brand New Sealed</option>
                    <option value="used_grade_a">Used Grade A (Pristine)</option>
                    <option value="used_grade_b">Used Grade B (Minor wear)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Model Name *
                </label>
                <input
                  type="text"
                  required
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="e.g. iPhone 15 Pro Max / Galaxy S24 Ultra"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Color
                  </label>
                  <input
                    type="text"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    placeholder="e.g. Natural Titanium / Black"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Storage Capacity
                  </label>
                  <select
                    value={storageCap}
                    onChange={(e) => setStorageCap(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
                  >
                    <option value="">Select Storage...</option>
                    <option value="64GB">64GB</option>
                    <option value="128GB">128GB</option>
                    <option value="256GB">256GB</option>
                    <option value="512GB">512GB</option>
                    <option value="1TB">1TB</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Primary IMEI 1 (15 digits) *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={18}
                    value={imei1}
                    onChange={(e) => setImei1(e.target.value)}
                    placeholder="e.g. 358920114829104"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-bold text-purple-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Secondary IMEI 2 (eSIM)
                  </label>
                  <input
                    type="text"
                    maxLength={18}
                    value={imei2}
                    onChange={(e) => setImei2(e.target.value)}
                    placeholder="e.g. 358920114829112"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Serial Number (Optional)
                  </label>
                  <input
                    type="text"
                    value={serialNumber}
                    onChange={(e) => setSerialNumber(e.target.value)}
                    placeholder="e.g. F2LLQ08GP0W1"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Barcode / SKU
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={barcode}
                      onChange={(e) => {
                        setBarcode(e.target.value);
                        if (addErrorMessage) setAddErrorMessage(null);
                      }}
                      placeholder="e.g. 195949042829"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setBarcode(
                          storage.generateUniqueBarcode('200', barcode.trim() ? [barcode.trim()] : [])
                        );
                        if (addErrorMessage) setAddErrorMessage(null);
                      }}
                      className="px-2.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                      title="Generate fresh unique barcode"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Auto</span>
                    </button>
                  </div>
                </div>
              </div>

              {model.trim() && (
                <div className="px-3 py-2 rounded-xl bg-purple-50 border border-purple-200 text-[11px] text-purple-900 flex items-center justify-between">
                  <span className="font-semibold">
                    {matchedInventoryItem
                      ? `Links to Inventory Item: ${matchedInventoryItem.name} (Current Stock: ${matchedInventoryItem.stock})`
                      : `Auto-creates & links Inventory Item: ${storage.buildPhoneProductName({ brand, model })}`}
                  </span>
                  <CheckCircle2 className="w-4 h-4 text-purple-600 shrink-0" />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Purchase Cost (BHD) *
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    required
                    value={purchaseCost}
                    onChange={(e) => setPurchaseCost(e.target.value)}
                    placeholder="425.000"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Selling Price (BHD) *
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    required
                    value={sellingPrice}
                    onChange={(e) => setSellingPrice(e.target.value)}
                    placeholder="469.000"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Supplier Wholesaler
                  </label>
                  <select
                    value={supplierId}
                    onChange={(e) => setSupplierId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
                  >
                    <option value="">Select Supplier (Optional)</option>
                    {state.suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.companyName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Warranty Period
                  </label>
                  <input
                    type="text"
                    value={warrantyPeriod}
                    onChange={(e) => setWarrantyPeriod(e.target.value)}
                    placeholder="e.g. 1 Year Apple Official"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 flex-wrap">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                  Save Handset with IMEI
                </button>
                <button
                  type="button"
                  onClick={() => submitPhoneData(true)}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Barcode className="w-3.5 h-3.5" />
                  <span>Save &amp; Generate Barcode</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: View Phone Timeline / Details */}
      {selectedPhoneDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-purple-600" />
                <h3 className="font-bold text-base text-slate-900">
                  {selectedPhoneDetails.brand} {selectedPhoneDetails.model}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPhoneDetails(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="bg-purple-50 p-3 rounded-xl border border-purple-200 space-y-1">
                <div className="flex justify-between">
                  <span className="text-purple-800 font-semibold">IMEI 1:</span>
                  <span className="font-mono font-bold text-purple-950">{selectedPhoneDetails.imei1}</span>
                </div>
                {selectedPhoneDetails.imei2 && (
                  <div className="flex justify-between">
                    <span className="text-purple-800">IMEI 2:</span>
                    <span className="font-mono text-purple-950">{selectedPhoneDetails.imei2}</span>
                  </div>
                )}
                <div className="flex justify-between pt-1 border-t border-purple-200">
                  <span className="text-purple-800">Condition / Status:</span>
                  <span className="capitalize font-bold text-purple-950">
                    {selectedPhoneDetails.condition.replace('_', ' ')} • {selectedPhoneDetails.status.replace('_', ' ')}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <div className="flex justify-between text-slate-600">
                  <span>Color &amp; Storage:</span>
                  <span className="font-semibold text-slate-900">{selectedPhoneDetails.color} ({selectedPhoneDetails.storage})</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Purchase Date:</span>
                  <span className="font-mono">{selectedPhoneDetails.purchaseDate}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Wholesale Supplier:</span>
                  <span>{selectedPhoneDetails.supplierName || 'Not linked'}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Purchase Cost:</span>
                  <span className="font-mono font-semibold">{formatBHD(selectedPhoneDetails.purchaseCost)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Retail Price:</span>
                  <span className="font-mono font-bold text-slate-900">{formatBHD(selectedPhoneDetails.sellingPrice)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Warranty:</span>
                  <span className="font-medium text-emerald-700">{selectedPhoneDetails.warrantyPeriod}</span>
                </div>

                {selectedPhoneDetails.status === 'sold' && (
                  <div className="mt-3 p-2.5 rounded-xl bg-slate-100 border border-slate-200 space-y-1">
                    <div className="font-bold text-slate-800">Sale History Details</div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Customer:</span>
                      <span className="font-semibold">{selectedPhoneDetails.soldCustomerName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Invoice:</span>
                      <span className="font-mono font-semibold text-blue-700">{selectedPhoneDetails.soldInvoiceNo}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Sale Date:</span>
                      <span className="font-mono">{selectedPhoneDetails.soldDate}</span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-4 border-t border-slate-200 mt-4">
              <button
                type="button"
                onClick={() => setSelectedPhoneDetails(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Edit Device & IMEI Record */}
      {editingPhone && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 my-8">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Edit className="w-5 h-5 text-blue-600" />
                <div>
                  <h3 className="font-bold text-base text-slate-900">Edit Device &amp; IMEI Record</h3>
                  <p className="text-[11px] text-slate-400">
                    ID: {editingPhone.id} • Registered {editingPhone.purchaseDate}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingPhone(null);
                  setEditErrorMessage(null);
                }}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {editErrorMessage && (
              <div className="mb-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="flex-1 font-semibold">{editErrorMessage}</div>
                <button
                  type="button"
                  onClick={() => setEditErrorMessage(null)}
                  className="text-rose-400 hover:text-rose-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Brand *
                  </label>
                  <select
                    required
                    value={editBrand}
                    onChange={(e) => setEditBrand(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold"
                  >
                    <option value="">Select Brand...</option>
                    <option value="Apple">Apple</option>
                    <option value="Samsung">Samsung</option>
                    <option value="Xiaomi">Xiaomi</option>
                    <option value="Honor">Honor</option>
                    <option value="Huawei">Huawei</option>
                    <option value="Google Pixel">Google Pixel</option>
                    <option value="OnePlus">OnePlus</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Condition *
                  </label>
                  <select
                    value={editCondition}
                    onChange={(e) => setEditCondition(e.target.value as PhoneCondition)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold"
                  >
                    <option value="new">Brand New Sealed</option>
                    <option value="used_grade_a">Used Grade A (Pristine)</option>
                    <option value="used_grade_b">Used Grade B (Minor wear)</option>
                    <option value="used_grade_c">Used Grade C (Heavy wear)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Model Name *
                </label>
                <input
                  type="text"
                  required
                  value={editModel}
                  onChange={(e) => setEditModel(e.target.value)}
                  placeholder="e.g. iPhone 15 Pro Max"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Color
                  </label>
                  <input
                    type="text"
                    value={editColor}
                    onChange={(e) => setEditColor(e.target.value)}
                    placeholder="e.g. Natural Titanium"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Storage Capacity
                  </label>
                  <select
                    value={editStorageCap}
                    onChange={(e) => setEditStorageCap(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
                  >
                    <option value="">Select Storage...</option>
                    <option value="64GB">64GB</option>
                    <option value="128GB">128GB</option>
                    <option value="256GB">256GB</option>
                    <option value="512GB">512GB</option>
                    <option value="1TB">1TB</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Primary IMEI 1 (15 digits) *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={18}
                    value={editImei1}
                    onChange={(e) => setEditImei1(e.target.value)}
                    placeholder="e.g. 358920114829104"
                    className="w-full px-3 py-2 border border-blue-300 focus:border-blue-500 rounded-xl text-xs font-mono font-bold text-blue-900 bg-blue-50/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Secondary IMEI 2 (eSIM)
                  </label>
                  <input
                    type="text"
                    maxLength={18}
                    value={editImei2}
                    onChange={(e) => setEditImei2(e.target.value)}
                    placeholder="e.g. 358920114829112"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Serial Number (Optional)
                  </label>
                  <input
                    type="text"
                    value={editSerialNumber}
                    onChange={(e) => setEditSerialNumber(e.target.value)}
                    placeholder="e.g. F2LLQ08GP0W1"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Barcode / SKU (Optional)
                  </label>
                  <input
                    type="text"
                    value={editBarcode}
                    onChange={(e) => setEditBarcode(e.target.value)}
                    placeholder="e.g. 195949042829"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Purchase Cost (BHD) *
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    required
                    value={editPurchaseCost}
                    onChange={(e) => setEditPurchaseCost(e.target.value)}
                    placeholder="425.000"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Selling Price (BHD) *
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    required
                    value={editSellingPrice}
                    onChange={(e) => setEditSellingPrice(e.target.value)}
                    placeholder="469.000"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Inventory Status *
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as PhoneStatus)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold capitalize"
                  >
                    <option value="in_stock">In Stock (Available)</option>
                    <option value="sold">Sold</option>
                    <option value="in_repair">In Repair</option>
                    <option value="reserved">Reserved</option>
                    <option value="returned">Returned</option>
                    <option value="defective">Defective</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Warranty Period
                  </label>
                  <input
                    type="text"
                    value={editWarrantyPeriod}
                    onChange={(e) => setEditWarrantyPeriod(e.target.value)}
                    placeholder="e.g. 1 Year Official Warranty"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Supplier Wholesaler
                </label>
                <select
                  value={editSupplierId}
                  onChange={(e) => setEditSupplierId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
                >
                  <option value="">Select Supplier (Optional)</option>
                  {state.suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.companyName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Device Notes / Remarks (Optional)
                </label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Battery health, physical condition notes, customer request..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setEditingPhone(null);
                    setEditErrorMessage(null);
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  <Edit className="w-3.5 h-3.5" />
                  <span>Save Changes</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: Unsafe Deletion Blocked Modal */}
      {blockedDeleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-start gap-3 mb-4">
              <div className="p-2.5 rounded-xl bg-amber-100 text-amber-700 shrink-0">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div className="flex-1">
                <h3 className="font-bold text-base text-slate-900">
                  Deletion Blocked: Device Linked
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Accounting &amp; audit trail integrity protection
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBlockedDeleteTarget(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
                <div className="font-bold text-slate-900">
                  {blockedDeleteTarget.phone.brand} {blockedDeleteTarget.phone.model}
                </div>
                <div className="font-mono text-purple-700 font-semibold">
                  IMEI: {blockedDeleteTarget.phone.imei1}
                </div>
              </div>

              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-amber-900 space-y-2">
                <div className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Cannot delete this device record</span>
                </div>
                <p className="text-[11px] leading-relaxed text-amber-800">
                  This device is referenced in confirmed historical transactions or accounting logs.
                  Deleting it would corrupt sales audit trails, customer warranty claims, or supplier records.
                </p>
              </div>

              <div className="space-y-2 pt-1">
                <div className="font-bold text-slate-700 text-[11px] uppercase tracking-wider">
                  Associated Records Detected:
                </div>
                <ul className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {blockedDeleteTarget.linkCheck.reasons.map((reason, idx) => (
                    <li
                      key={idx}
                      className="p-2 bg-slate-100 rounded-lg text-slate-700 text-[11px] flex items-start gap-2"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-1.5 shrink-0" />
                      <span className="font-medium">{reason}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="p-2.5 bg-blue-50 rounded-xl border border-blue-200 text-blue-800 text-[11px] flex items-start gap-2">
                <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <p>
                  To keep system financial integrity intact, linked transaction records are not altered.
                  You can edit the device specs or update remarks if required.
                </p>
              </div>
            </div>

            <div className="flex justify-end pt-4 border-t border-slate-200 mt-4">
              <button
                type="button"
                onClick={() => setBlockedDeleteTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
              >
                Understood
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: Delete Confirmation Dialog */}
      {deletePhoneTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-start gap-3 mb-4">
              <div className="p-2.5 rounded-xl bg-rose-100 text-rose-700 shrink-0">
                <Trash2 className="w-6 h-6" />
              </div>
              <div className="flex-1">
                <h3 className="font-bold text-base text-slate-900">
                  Confirm Device Deletion
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Permanently remove device from shop inventory
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeletePhoneTarget(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
                <div className="font-bold text-slate-900 text-sm">
                  {deletePhoneTarget.brand} {deletePhoneTarget.model}
                </div>
                <div className="text-slate-500">
                  {deletePhoneTarget.color} • {deletePhoneTarget.storage} • {deletePhoneTarget.condition.replace('_', ' ')}
                </div>
                <div className="font-mono text-purple-700 font-bold mt-1">
                  IMEI: {deletePhoneTarget.imei1}
                </div>
                {deletePhoneTarget.imei2 && (
                  <div className="font-mono text-slate-500 text-[10px]">
                    IMEI 2: {deletePhoneTarget.imei2}
                  </div>
                )}
              </div>

              <div className="p-3 bg-rose-50 rounded-xl border border-rose-200 text-rose-900 text-[11px] leading-relaxed">
                <span className="font-semibold block mb-0.5">Stock Adjustment Notice:</span>
                Are you sure you want to delete this record? This device is unlinked from sales, purchases, and repair tickets. Deleting it will permanently
                remove it from tracking and decrement the matched inventory product stock by 1.
              </div>
              {deletePhoneError && (
                <div className="p-2.5 bg-rose-100 border border-rose-300 rounded-xl text-rose-900 text-[11px] font-semibold">
                  {deletePhoneError}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-4 border-t border-slate-200 mt-4">
              <button
                type="button"
                disabled={isDeletingPhone}
                onClick={() => {
                  setDeletePhoneError(null);
                  setDeletePhoneTarget(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingPhone}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isDeletingPhone ? 'Deleting...' : 'Confirm Delete'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 animate-in fade-in slide-in-from-bottom-3">
          <div className="bg-slate-900 text-white text-xs font-semibold px-4 py-3 rounded-xl shadow-xl flex items-center gap-2 border border-slate-800">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{toastMessage}</span>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              className="ml-2 text-slate-400 hover:text-white"
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
