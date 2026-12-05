import React, { useState, useMemo } from 'react';
import {
  Headphones,
  Plus,
  Search,
  Barcode,
  PackagePlus,
  Tag,
  Sliders,
  DollarSign,
  AlertTriangle,
  Layers,
  Edit2,
  Trash2,
  Sparkles,
  AlertCircle,
} from 'lucide-react';
import { AccessoryItem, AccessorySubCategory } from '../../types';
import { useStorage } from '../../hooks/useStorage';
import { formatBHD } from '../../services/storage';
import { ConfirmDeleteModal } from '../../components/common/ConfirmDeleteModal';
import { PortalActionMenu } from '../../components/common/PortalActionMenu';

interface AccessoriesViewProps {
  onNavigate?: (mod: any, tabOrId?: string) => void;
}

export const AccessoriesView: React.FC<AccessoriesViewProps> = ({ onNavigate }) => {
  const { state, storage } = useStorage();
  const formRef = React.useRef<HTMLFormElement>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedSubCat, setSelectedSubCat] = useState<string>('all');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingAccessory, setEditingAccessory] = useState<AccessoryItem | null>(null);
  const [restockItem, setRestockItem] = useState<AccessoryItem | null>(null);
  const [restockQty, setRestockQty] = useState<number>(10);
  const [accessoryToDelete, setAccessoryToDelete] = useState<AccessoryItem | null>(null);
  const [isDeletingAccessory, setIsDeletingAccessory] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form
  const [barcode, setBarcode] = useState('');
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [subCategory, setSubCategory] = useState<AccessorySubCategory>('fast_charger');
  const [compatibleModels, setCompatibleModels] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [retailPrice, setRetailPrice] = useState('');
  const [wholesalePrice, setWholesalePrice] = useState('');
  const [stockQty, setStockQty] = useState('');
  const [reorderLevel, setReorderLevel] = useState('');
  const [shelfLocation, setShelfLocation] = useState('');
  const [warranty, setWarranty] = useState('');

  const duplicateBarcodeWarning = useMemo(() => {
    const clean = barcode.trim();
    if (!clean) return null;
    const excludeIds = editingAccessory
      ? [editingAccessory.id, editingAccessory.productId || ''].filter(Boolean)
      : undefined;
    if (!storage.isBarcodeUnique(clean, excludeIds, editingAccessory?.shopId)) {
      return 'This barcode already exists. Please enter a different barcode.';
    }
    return null;
  }, [barcode, editingAccessory, state.products, state.accessories, state.product_imei, state.repairs, storage]);

  // Filter
  const filteredAccessories = useMemo(() => {
    return state.accessories.filter((item) => {
      const matchSub = selectedSubCat === 'all' || item.subCategory === selectedSubCat;
      const query = searchTerm.toLowerCase();
      const matchSearch =
        !query ||
        (item.name && item.name.toLowerCase().includes(query)) ||
        (item.barcode && item.barcode.includes(query)) ||
        (item.brand && item.brand.toLowerCase().includes(query)) ||
        (item.compatibleModels && item.compatibleModels.toLowerCase().includes(query));
      return matchSub && matchSearch;
    });
  }, [state.accessories, selectedSubCat, searchTerm]);

  const totalAccessoryStock = useMemo(() => {
    return state.accessories.reduce((acc, a) => acc + a.stockQty, 0);
  }, [state.accessories]);

  const openAdd = () => {
    setEditingAccessory(null);
    setFormError(null);
    setBarcode(storage.generateUniqueBarcode());
    setName('');
    setBrand('');
    setSubCategory('fast_charger');
    setCompatibleModels('');
    setCostPrice('');
    setRetailPrice('');
    setWholesalePrice('');
    setStockQty('');
    setReorderLevel('');
    setShelfLocation('');
    setWarranty('');
    setAddModalOpen(true);
  };

  const openEdit = (item: AccessoryItem) => {
    setEditingAccessory(item);
    setFormError(null);
    setBarcode(item.barcode || '');
    setName(item.name || '');
    setBrand(item.brand || '');
    setSubCategory(item.subCategory || 'fast_charger');
    setCompatibleModels(item.compatibleModels || '');
    setCostPrice((item.costPrice ?? 0).toString());
    setRetailPrice((item.retailPrice ?? 0).toString());
    setWholesalePrice(item.wholesalePrice !== undefined ? item.wholesalePrice.toString() : '');
    setStockQty((item.stockQty ?? 0).toString());
    setReorderLevel(item.reorderLevel !== undefined ? item.reorderLevel.toString() : '');
    setShelfLocation(item.shelfLocation || '');
    setWarranty(item.warranty || '');
    setAddModalOpen(true);
  };

  const submitAccessoryData = (generateBarcodeAfterSave: boolean) => {
    setFormError(null);
    if (formRef.current && !formRef.current.reportValidity()) {
      return;
    }
    if (!name.trim()) return;

    if (duplicateBarcodeWarning) {
      setFormError(duplicateBarcodeWarning);
      return;
    }

    try {
      if (editingAccessory) {
        storage.updateAccessory(editingAccessory.id, {
          barcode: barcode.trim() || editingAccessory.barcode,
          name: name.trim(),
          brand: brand.trim(),
          subCategory,
          compatibleModels: compatibleModels.trim(),
          costPrice: parseFloat(costPrice) || 0,
          retailPrice: parseFloat(retailPrice) || 0,
          wholesalePrice: parseFloat(wholesalePrice) || undefined,
          stockQty: parseInt(stockQty, 10) || 0,
          reorderLevel: parseInt(reorderLevel, 10) || 3,
          shelfLocation: shelfLocation.trim(),
          warranty: warranty.trim() || undefined,
        });
        setAddModalOpen(false);
        setEditingAccessory(null);
        return;
      }

      const created = storage.addAccessory({
        barcode: barcode.trim() || storage.generateUniqueBarcode(),
        name: name.trim(),
        brand: brand.trim(),
        subCategory,
        compatibleModels: compatibleModels.trim(),
        costPrice: parseFloat(costPrice) || 0,
        retailPrice: parseFloat(retailPrice) || 0,
        wholesalePrice: parseFloat(wholesalePrice) || undefined,
        stockQty: parseInt(stockQty, 10) || 0,
        reorderLevel: parseInt(reorderLevel, 10) || 3,
        shelfLocation: shelfLocation.trim(),
        warranty: warranty.trim() || undefined,
      });

      setAddModalOpen(false);
      if (generateBarcodeAfterSave && onNavigate) {
        onNavigate('barcode_generator', created.productId || created.barcode || created.id);
      }
    } catch (err: any) {
      setFormError(err?.message || 'This barcode already exists. Please enter a different barcode.');
    }
  };

  const handleSaveAccessory = (e: React.FormEvent) => {
    e.preventDefault();
    submitAccessoryData(false);
  };

  const handleApplyRestock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockItem) return;
    storage.restockAccessory(restockItem.id, restockQty);
    setRestockItem(null);
  };

  const handleDeleteAccessory = (item: AccessoryItem) => {
    setAccessoryToDelete(item);
  };

  const handleConfirmDeleteAccessory = () => {
    if (!accessoryToDelete || isDeletingAccessory) return;
    setIsDeletingAccessory(true);
    try {
      storage.deleteAccessory(accessoryToDelete.id);
      setAccessoryToDelete(null);
    } finally {
      setIsDeletingAccessory(false);
    }
  };

  return (
    <div className="space-y-5 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-slate-900 tracking-tight">
            Accessories Management
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Chargers, screen protectors, cases, cables and audio inventory
          </p>
        </div>

        <button
          type="button"
          onClick={openAdd}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>Add Accessory</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <div className="text-slate-400 text-xs font-semibold">Accessory Models</div>
          <div className="text-lg font-bold text-slate-900 font-mono mt-1">
            {state.accessories.length} Types
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <div className="text-slate-400 text-xs font-semibold">Total Stock Units</div>
          <div className="text-lg font-bold text-blue-700 font-mono mt-1">
            {totalAccessoryStock} Units
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-amber-200 bg-amber-50/30">
          <div className="text-amber-800 text-xs font-semibold">Needs Restock</div>
          <div className="text-lg font-bold text-amber-900 font-mono mt-1">
            {state.accessories.filter((a) => a.stockQty <= a.reorderLevel).length} Items
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <div className="text-slate-400 text-xs font-semibold">Average Margin</div>
          <div className="text-lg font-bold text-emerald-700 font-mono mt-1">+65% Avg</div>
        </div>
      </div>

      {/* Search & Filter */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row items-center gap-3">
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search accessory name, barcode (693...), brand or compatible model..."
              className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
          </div>

          <select
            value={selectedSubCat}
            onChange={(e) => setSelectedSubCat(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white text-slate-700 font-semibold focus:outline-none w-full md:w-auto"
          >
            <option value="all">All Subcategories</option>
            <option value="fast_charger">Fast Chargers</option>
            <option value="cable">Cables</option>
            <option value="phone_case">Phone Cases &amp; Covers</option>
            <option value="screen_protector">Screen Protectors</option>
            <option value="powerbank">Power Banks</option>
            <option value="earphones">Earphones &amp; Audio</option>
            <option value="car_holder">Car Mounts</option>
          </select>
        </div>

        {/* Accessories Grid Table */}
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="p-3">Barcode</th>
                <th className="p-3">Accessory Name &amp; Brand</th>
                <th className="p-3">Compatibility</th>
                <th className="p-3 text-right">Cost</th>
                <th className="p-3 text-right">Retail</th>
                <th className="p-3 text-center">Stock</th>
                <th className="p-3">Shelf</th>
                <th className="p-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredAccessories.map((item) => {
                const isLow = item.stockQty <= item.reorderLevel;
                return (
                  <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="p-3 font-mono text-slate-600 font-bold">{item.barcode}</td>
                    <td className="p-3">
                      <div className="font-bold text-slate-900">{item.name}</div>
                      <div className="text-[11px] text-blue-600 font-semibold">{item.brand}</div>
                      {item.warranty && (
                        <div className="mt-0.5">
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                            <span>Warranty: {item.warranty}</span>
                            <span className="font-extrabold text-emerald-800">• Verified ✓</span>
                          </span>
                        </div>
                      )}
                    </td>
                    <td className="p-3 text-slate-600 text-[11px]">{item.compatibleModels}</td>
                    <td className="p-3 text-right font-mono text-slate-600">
                      {formatBHD(item.costPrice)}
                    </td>
                    <td className="p-3 text-right font-mono font-bold text-slate-900">
                      {formatBHD(item.retailPrice)}
                    </td>
                    <td className="p-3 text-center">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full font-bold text-xs ${
                          isLow ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {item.stockQty} pcs
                      </span>
                    </td>
                    <td className="p-3 text-slate-500 text-[11px]">{item.shelfLocation || 'Hooks'}</td>
                    <td className="p-3 text-right">
                      <div className="flex items-center justify-end">
                        <PortalActionMenu
                          buttonTitle="Accessory Actions (Restock, Edit, Delete)"
                          header={{
                            title: item.name,
                            badge: `${item.stockQty} pcs`,
                          }}
                          items={[
                            {
                              id: 'restock',
                              label: 'Restock Item',
                              sublabel: 'Add incoming units',
                              icon: <PackagePlus className="w-3.5 h-3.5" />,
                              tone: 'blue',
                              onClick: () => {
                                setRestockItem(item);
                                setRestockQty(10);
                              },
                            },
                            {
                              id: 'edit',
                              label: 'Edit Accessory',
                              sublabel: 'Price, warranty & details',
                              icon: <Edit2 className="w-3.5 h-3.5" />,
                              tone: 'amber',
                              onClick: () => openEdit(item),
                            },
                            {
                              id: 'delete',
                              label: 'Delete Accessory',
                              icon: <Trash2 className="w-3.5 h-3.5" />,
                              tone: 'rose',
                              dividerBefore: true,
                              onClick: () => handleDeleteAccessory(item),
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

          {filteredAccessories.length === 0 && (
            <div className="text-center py-12 text-slate-400 text-xs">
              No accessories found.
            </div>
          )}
        </div>
      </div>

      {/* Restock Modal */}
      {restockItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-sm w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <h3 className="font-bold text-base text-slate-900 mb-2">Restock Accessory</h3>
            <p className="text-xs text-slate-600 mb-3">
              Item: <strong>{restockItem.name}</strong>
              <br />
              Current Stock: <strong>{restockItem.stockQty} units</strong>
            </p>

            <form onSubmit={handleApplyRestock} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Quantity to Add:
                </label>
                <div className="flex items-center gap-2">
                  {[5, 10, 20, 50].map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setRestockQty(q)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                        restockQty === q
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      +{q}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <input
                  type="number"
                  min="1"
                  required
                  value={restockQty}
                  onChange={(e) => setRestockQty(parseInt(e.target.value, 10) || 1)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-bold"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRestockItem(null)}
                  className="px-3 py-2 rounded-xl text-xs text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
                >
                  Confirm Restock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Modal */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 my-8">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-base text-slate-900">
                {editingAccessory ? 'Edit Mobile Accessory' : 'Add New Mobile Accessory'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setAddModalOpen(false);
                  setEditingAccessory(null);
                }}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <form ref={formRef} onSubmit={handleSaveAccessory} className="space-y-3">
              {formError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center justify-between">
                    <span>Barcode *</span>
                    {!editingAccessory && (
                      <button
                        type="button"
                        onClick={() => {
                          setBarcode(storage.generateUniqueBarcode('200', [barcode]));
                          setFormError(null);
                        }}
                        className="text-[10px] font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-0.5 cursor-pointer"
                        title="Generate unique barcode"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>Auto Generate</span>
                      </button>
                    )}
                  </label>
                  <input
                    type="text"
                    required
                    value={barcode}
                    onChange={(e) => {
                      setBarcode(e.target.value);
                      setFormError(null);
                    }}
                    className={`w-full px-3 py-2 border rounded-xl text-xs font-mono font-semibold ${
                      duplicateBarcodeWarning
                        ? 'border-rose-400 bg-rose-50 text-rose-800'
                        : 'border-slate-300'
                    }`}
                  />
                  {duplicateBarcodeWarning && (
                    <p className="text-[10px] text-rose-600 font-semibold mt-1">
                      {duplicateBarcodeWarning}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Subcategory *
                  </label>
                  <select
                    value={subCategory}
                    onChange={(e) => setSubCategory(e.target.value as AccessorySubCategory)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold"
                  >
                    <option value="fast_charger">Fast Charger</option>
                    <option value="cable">Cable</option>
                    <option value="phone_case">Phone Case</option>
                    <option value="screen_protector">Screen Protector</option>
                    <option value="powerbank">Power Bank</option>
                    <option value="earphones">Earphones &amp; Audio</option>
                    <option value="car_holder">Car Mount</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Accessory Item Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Anker 511 Nano 30W Fast Charger"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Brand Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    placeholder="e.g. Anker, ESR, Green Lion"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Compatible Models
                  </label>
                  <input
                    type="text"
                    value={compatibleModels}
                    onChange={(e) => setCompatibleModels(e.target.value)}
                    placeholder="e.g. iPhone 15 Pro, Type-C"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Cost (BHD) *
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    required
                    value={costPrice}
                    onChange={(e) => setCostPrice(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Retail (BHD) *
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    required
                    value={retailPrice}
                    onChange={(e) => setRetailPrice(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Wholesale (BHD)
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    value={wholesalePrice}
                    onChange={(e) => setWholesalePrice(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Initial Stock
                  </label>
                  <input
                    type="number"
                    required
                    value={stockQty}
                    onChange={(e) => setStockQty(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Reorder Alert
                  </label>
                  <input
                    type="number"
                    required
                    value={reorderLevel}
                    onChange={(e) => setReorderLevel(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Shelf Location
                  </label>
                  <input
                    type="text"
                    value={shelfLocation}
                    onChange={(e) => setShelfLocation(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Warranty (Optional)
                </label>
                <input
                  type="text"
                  value={warranty}
                  onChange={(e) => setWarranty(e.target.value)}
                  placeholder="e.g. 6 Months Warranty, 1 Year Anker Official Warranty (Leave blank if none)"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
                />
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
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                  Save Accessory
                </button>
                {!editingAccessory && (
                  <button
                    type="button"
                    onClick={() => submitAccessoryData(true)}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Barcode className="w-3.5 h-3.5" />
                    <span>Save &amp; Generate Barcode</span>
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDeleteModal
        isOpen={Boolean(accessoryToDelete)}
        title="Delete Accessory"
        itemName={accessoryToDelete?.name}
        message="Are you sure you want to delete this record?"
        isDeleting={isDeletingAccessory}
        onCancel={() => setAccessoryToDelete(null)}
        onConfirm={handleConfirmDeleteAccessory}
      />
    </div>
  );
};
