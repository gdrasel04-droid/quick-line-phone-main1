import React, { useState, useMemo } from 'react';
import {
  X,
  Coins,
  Percent,
  Wallet,
  Plus,
  Trash2,
  ShieldCheck,
  Tag,
  AlertCircle,
  Check,
  Briefcase,
} from 'lucide-react';
import {
  UserStaff,
  StaffCommissionType,
  StaffItemCommissionRate,
} from '../../../types';
import { useStorage } from '../../../hooks/useStorage';
import { formatBHD } from '../../../services/storage';

interface OverrideRow {
  targetKey: string;
  targetLabel: string;
  commissionType: 'percentage' | 'sales_percentage' | 'fixed_per_item';
  rate: number;
}

interface StaffCommissionConfigModalProps {
  staff: UserStaff;
  onClose: () => void;
  onSaved: (updated: UserStaff, message: string) => void;
}

export const StaffCommissionConfigModal: React.FC<StaffCommissionConfigModalProps> = ({
  staff,
  onClose,
  onSaved,
}) => {
  const { state, storage } = useStorage();

  const [monthlySalary, setMonthlySalary] = useState<string>(
    staff.monthlySalary && staff.monthlySalary > 0 ? String(staff.monthlySalary) : ''
  );
  const [commissionType, setCommissionType] = useState<StaffCommissionType>(
    staff.commissionType || 'none'
  );
  const [commissionRate, setCommissionRate] = useState<string>(
    staff.commissionRate !== undefined && staff.commissionRate > 0 ? String(staff.commissionRate) : ''
  );
  const [profitBlockSize, setProfitBlockSize] = useState<string>(
    staff.profitBlockSize !== undefined && staff.profitBlockSize > 0
      ? String(staff.profitBlockSize)
      : '5'
  );
  const [commissionPerBlock, setCommissionPerBlock] = useState<string>(
    staff.commissionPerBlock !== undefined && staff.commissionPerBlock > 0
      ? String(staff.commissionPerBlock)
      : '0.250'
  );
  const [fixedAmountPerItem, setFixedAmountPerItem] = useState<string>(
    staff.fixedAmountPerItem !== undefined && staff.fixedAmountPerItem > 0
      ? String(staff.fixedAmountPerItem)
      : '0.500'
  );

  const [eligibleCategories, setEligibleCategories] = useState<string[]>(
    staff.eligibleCategories || []
  );
  const [excludedProductIds, setExcludedProductIds] = useState<string[]>(
    staff.excludedProductIds || []
  );
  const [itemRates, setItemRates] = useState<OverrideRow[]>(() => {
    const raw = (staff.itemRates || {}) as Record<string, StaffItemCommissionRate>;
    if (Array.isArray(raw)) return raw as any;
    return Object.entries(raw).map(([targetKey, cfg]) => {
      let targetLabel = targetKey;
      if (targetKey.startsWith('category:')) {
        targetLabel = `Category: ${targetKey.slice('category:'.length)}`;
      } else if (targetKey.startsWith('product:')) {
        const pid = targetKey.slice('product:'.length);
        const foundProd = (state.products || []).find((p) => p.id === pid);
        targetLabel = foundProd ? foundProd.name : `Product: ${pid}`;
      }
      const cType =
        cfg?.commissionType === 'sales_percentage' || cfg?.commissionType === 'fixed_per_item'
          ? cfg.commissionType
          : 'percentage';
      return {
        targetKey,
        targetLabel,
        commissionType: cType,
        rate: Number(cfg?.rate || 0),
      };
    });
  });
  const [alsoEnableAsFieldAgent, setAlsoEnableAsFieldAgent] = useState<boolean>(
    Boolean(staff.alsoEnableAsFieldAgent)
  );

  // Override builder states
  const [overrideTargetType, setOverrideTargetType] = useState<'category' | 'product'>('category');
  const [overrideTargetValue, setOverrideTargetValue] = useState<string>('');
  const [overrideRateType, setOverrideRateType] = useState<
    'percentage' | 'sales_percentage' | 'fixed_per_item'
  >('percentage');
  const [overrideRateValue, setOverrideRateValue] = useState<string>('');
  const [excludedSearch, setExcludedSearch] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');

  const staffShopId = staff.shopId || 'branch_1';
  const shopProducts = useMemo(() => {
    return (state.products || []).filter(
      (p) => (p.shopId || 'branch_1') === staffShopId && p.status !== 'archived'
    );
  }, [state.products, staffShopId]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    (state.product_categories || []).forEach((c) => {
      if (c.name && (!c.shopId || c.shopId === staffShopId)) set.add(c.name.trim());
    });
    shopProducts.forEach((p) => {
      if (p.categoryName) set.add(p.categoryName.trim());
      else if (p.category) set.add(String(p.category).trim());
    });
    return Array.from(set).filter(Boolean).sort();
  }, [state.product_categories, shopProducts, staffShopId]);

  const filteredExcludeProducts = useMemo(() => {
    const q = excludedSearch.trim().toLowerCase();
    return shopProducts
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          (p.sku && p.sku.toLowerCase().includes(q)) ||
          (p.barcode && p.barcode.toLowerCase().includes(q))
      )
      .slice(0, 40);
  }, [shopProducts, excludedSearch]);

  const toggleCategoryEligibility = (cat: string) => {
    setEligibleCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const toggleProductExclusion = (prodId: string) => {
    setExcludedProductIds((prev) =>
      prev.includes(prodId) ? prev.filter((id) => id !== prodId) : [...prev, prodId]
    );
  };

  const handleAddOverride = () => {
    if (!overrideTargetValue.trim()) {
      setErrorMsg('Please select a category or product for the override rule.');
      return;
    }
    const valNum = parseFloat(overrideRateValue);
    if (isNaN(valNum) || valNum < 0) {
      setErrorMsg('Please enter a valid positive rate/amount for the override rule.');
      return;
    }
    const targetKey = `${overrideTargetType}:${overrideTargetValue.trim()}`;
    const targetLabel =
      overrideTargetType === 'category'
        ? overrideTargetValue.trim()
        : shopProducts.find((p) => p.id === overrideTargetValue)?.name || overrideTargetValue;

    setErrorMsg('');
    setItemRates((prev) => {
      const filtered = prev.filter((r) => r.targetKey !== targetKey);
      return [
        ...filtered,
        {
          targetKey,
          targetLabel,
          commissionType: overrideRateType,
          rate: valNum,
        },
      ];
    });
    setOverrideTargetValue('');
    setOverrideRateValue('');
  };

  const handleRemoveOverride = (targetKey: string) => {
    setItemRates((prev) => prev.filter((r) => r.targetKey !== targetKey));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const parsedSalary = monthlySalary.trim() ? parseFloat(monthlySalary) : 0;
    if (isNaN(parsedSalary) || parsedSalary < 0) {
      setErrorMsg('Monthly salary must be 0 or greater.');
      return;
    }

    let finalType: StaffCommissionType = commissionType;
    let finalRate = 0;
    let finalBlockSize = 5;
    let finalPerBlock = 0;
    let finalFixedPerItem = 0;

    if (finalType === 'percentage' || finalType === 'sales_percentage') {
      const r = parseFloat(commissionRate);
      if (isNaN(r) || r <= 0 || r > 100) {
        setErrorMsg('Commission percentage must be between 0.1% and 100%.');
        return;
      }
      finalRate = r;
    } else if (finalType === 'fixed_block') {
      const bs = parseFloat(profitBlockSize);
      const pb = parseFloat(commissionPerBlock);
      if (isNaN(bs) || bs <= 0 || isNaN(pb) || pb <= 0) {
        setErrorMsg('Profit block size and commission per block must both be greater than 0.');
        return;
      }
      finalBlockSize = bs;
      finalPerBlock = pb;
    } else if (finalType === 'fixed_per_item') {
      const fpi = parseFloat(fixedAmountPerItem);
      if (isNaN(fpi) || fpi <= 0) {
        setErrorMsg('Fixed amount per item must be greater than 0.');
        return;
      }
      finalFixedPerItem = fpi;
    }

    const itemRatesRecord: Record<string, StaffItemCommissionRate> = {};
    itemRates.forEach((row) => {
      if (!row.targetKey) return;
      itemRatesRecord[row.targetKey] = {
        commissionType: row.commissionType,
        rate: Number(row.rate || 0),
      };
    });

    const updated = storage.updateStaff(staff.id, {
      monthlySalary: Number(parsedSalary.toFixed(3)),
      commissionType: finalType,
      commissionRate: finalRate,
      profitBlockSize: finalBlockSize,
      commissionPerBlock: finalPerBlock,
      fixedAmountPerItem: finalFixedPerItem,
      eligibleCategories: eligibleCategories.length > 0 ? eligibleCategories : undefined,
      excludedProductIds: excludedProductIds.length > 0 ? excludedProductIds : undefined,
      itemRates: Object.keys(itemRatesRecord).length > 0 ? itemRatesRecord : undefined,
    });

    if (Boolean(staff.alsoEnableAsFieldAgent) !== alsoEnableAsFieldAgent) {
      storage.linkStaffToFieldAgent(staff.id, alsoEnableAsFieldAgent);
    }

    const latestUser =
      storage.getAllUsersRaw().find((u) => u.id === staff.id) || updated || staff;
    onSaved(
      latestUser,
      `Updated salary & commission settings for ${staff.name}. Future sales will use the updated rule; past sales remain locked.`
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95">
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
              <Coins className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black text-slate-900">
                Salary &amp; Commission Settings — {staff.name}
              </h3>
              <p className="text-[11px] text-slate-500">
                Role: <strong className="text-slate-700">{staff.customRoleName || staff.role}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Snapshot Safety Notice */}
          <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <div className="text-[11px] leading-relaxed">
              <strong>Snapshot Protection:</strong> Changing commission rates affects <strong>future sales only</strong>. Past completed invoices retain their saved commission snapshot permanently.
            </div>
          </div>

          {/* 1. Monthly Fixed Salary */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
            <label className="font-bold text-slate-800 flex items-center gap-1.5">
              <Wallet className="w-4 h-4 text-indigo-600" />
              <span>Monthly Base Salary (BHD)</span>
            </label>
            <div className="relative">
              <input
                type="number"
                step="0.001"
                min="0"
                value={monthlySalary}
                onChange={(e) => setMonthlySalary(e.target.value)}
                placeholder="0.000"
                className="w-full px-3 py-2 pr-12 border border-slate-300 rounded-xl bg-white font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-slate-400">
                BHD
              </span>
            </div>
          </div>

          {/* 2. Primary Commission Model (5 Models) */}
          <div className="p-4 rounded-2xl bg-indigo-50/40 border border-indigo-200/80 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-indigo-950 flex items-center gap-1.5">
                <Percent className="w-4 h-4 text-indigo-600" />
                <span>Commission Calculation Model</span>
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                5 Models Supported
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {[
                { id: 'none', title: 'No Commission', desc: 'Salary only (0.000 BHD)' },
                { id: 'percentage', title: '% of Profit', desc: 'Percentage of net profit' },
                { id: 'sales_percentage', title: '% of Sales', desc: 'Percentage of net sales' },
                { id: 'fixed_per_item', title: 'Fixed Per Item', desc: 'Flat BHD per eligible qty' },
                { id: 'fixed_block', title: 'Fixed Profit Block', desc: 'e.g. Every 5 BHD profit' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setCommissionType(m.id as StaffCommissionType)}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    commissionType === m.id
                      ? 'bg-white border-indigo-600 ring-2 ring-indigo-200 shadow-xs'
                      : 'bg-white/70 border-slate-200 hover:bg-white text-slate-600'
                  }`}
                >
                  <span className="block font-bold text-slate-900">{m.title}</span>
                  <span className="block text-[10px] text-slate-500 mt-0.5">{m.desc}</span>
                </button>
              ))}
            </div>

            {(commissionType === 'percentage' || commissionType === 'sales_percentage') && (
              <div className="p-3 rounded-xl bg-white border border-emerald-200 space-y-1.5">
                <label className="block font-bold text-emerald-900">
                  {commissionType === 'percentage'
                    ? 'Commission Rate (% of Actual Gross Profit)'
                    : 'Commission Rate (% of Net Sales Amount)'}
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    max="100"
                    value={commissionRate}
                    onChange={(e) => setCommissionRate(e.target.value)}
                    placeholder="e.g. 10"
                    className="w-full px-3 py-2 pr-8 border border-emerald-300 rounded-lg font-mono font-bold text-slate-900"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 font-bold text-emerald-700">
                    %
                  </span>
                </div>
              </div>
            )}

            {commissionType === 'fixed_per_item' && (
              <div className="p-3 rounded-xl bg-white border border-indigo-200 space-y-1.5">
                <label className="block font-bold text-indigo-900">
                  Fixed Commission Per Item Sold (BHD)
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    value={fixedAmountPerItem}
                    onChange={(e) => setFixedAmountPerItem(e.target.value)}
                    placeholder="0.500"
                    className="w-full px-3 py-2 pr-12 border border-indigo-300 rounded-lg font-mono font-bold text-slate-900"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 font-mono font-bold text-indigo-700">
                    BHD
                  </span>
                </div>
              </div>
            )}

            {commissionType === 'fixed_block' && (
              <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-amber-900 mb-1">
                    Every Profit Block (BHD)
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    value={profitBlockSize}
                    onChange={(e) => setProfitBlockSize(e.target.value)}
                    className="w-full px-3 py-2 border border-amber-300 rounded-lg bg-white font-mono font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-amber-900 mb-1">
                    Commission Per Block (BHD)
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    value={commissionPerBlock}
                    onChange={(e) => setCommissionPerBlock(e.target.value)}
                    className="w-full px-3 py-2 border border-amber-300 rounded-lg bg-white font-mono font-bold text-slate-900"
                  />
                </div>
              </div>
            )}
          </div>

          {/* 3. Eligible Categories Filter */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800 flex items-center gap-1.5">
                <Tag className="w-4 h-4 text-slate-600" />
                <span>Eligible Categories (Optional)</span>
              </span>
              {eligibleCategories.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setEligibleCategories([])}
                  className="text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer"
                >
                  Clear (Allow All)
                </button>
              ) : (
                <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                  All Categories Eligible
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              Leave unselected to calculate commission on all categories. Select specific categories to restrict eligibility.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {availableCategories.map((cat) => {
                const selected = eligibleCategories.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => toggleCategoryEligibility(cat)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer flex items-center gap-1 ${
                      selected
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {selected && <Check className="w-3 h-3" />}
                    <span>{cat}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Per-Category / Per-Product Overrides */}
          <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-3">
            <div className="font-bold text-slate-800 flex items-center justify-between">
              <span>Per-Product / Per-Category Commission Overrides (Optional)</span>
              <span className="text-[10px] text-slate-400 font-normal">
                Overrides take priority over base model
              </span>
            </div>

            {itemRates.length > 0 && (
              <div className="space-y-1.5">
                {itemRates.map((r) => (
                  <div
                    key={r.targetKey}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-indigo-50/70 border border-indigo-200 text-[11px]"
                  >
                    <div>
                      <span className="font-bold text-indigo-950">{r.targetLabel || r.targetKey}</span>
                      <span className="ml-2 font-mono text-indigo-700 font-semibold">
                        {r.commissionType === 'fixed_per_item'
                          ? `${formatBHD(r.rate)} / item`
                          : r.commissionType === 'sales_percentage'
                          ? `${r.rate}% of sales`
                          : `${r.rate}% of profit`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveOverride(r.targetKey)}
                      className="p-1 text-rose-500 hover:text-rose-700 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end pt-1">
              <div className="sm:col-span-3">
                <label className="block text-[10px] font-bold text-slate-500 mb-1">Target</label>
                <select
                  value={overrideTargetType}
                  onChange={(e) => {
                    setOverrideTargetType(e.target.value as 'category' | 'product');
                    setOverrideTargetValue('');
                  }}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs font-semibold"
                >
                  <option value="category">Category</option>
                  <option value="product">Product</option>
                </select>
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[10px] font-bold text-slate-500 mb-1">
                  {overrideTargetType === 'category' ? 'Select Category' : 'Select Product'}
                </label>
                <select
                  value={overrideTargetValue}
                  onChange={(e) => setOverrideTargetValue(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
                >
                  <option value="">-- Choose --</option>
                  {overrideTargetType === 'category'
                    ? availableCategories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))
                    : shopProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[10px] font-bold text-slate-500 mb-1">Rule &amp; Rate</label>
                <div className="flex gap-1">
                  <select
                    value={overrideRateType}
                    onChange={(e) => setOverrideRateType(e.target.value as any)}
                    className="w-1/2 px-1.5 py-1.5 border border-slate-300 rounded-lg bg-white text-[11px]"
                  >
                    <option value="percentage">% Profit</option>
                    <option value="sales_percentage">% Sales</option>
                    <option value="fixed_per_item">BHD/Item</option>
                  </select>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    value={overrideRateValue}
                    onChange={(e) => setOverrideRateValue(e.target.value)}
                    placeholder="Rate"
                    className="w-1/2 px-2 py-1.5 border border-slate-300 rounded-lg font-mono text-xs"
                  />
                </div>
              </div>
              <div className="sm:col-span-2">
                <button
                  type="button"
                  onClick={handleAddOverride}
                  className="w-full py-1.5 px-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold text-xs flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>
            </div>
          </div>

          {/* 5. Excluded Products */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800">
                Excluded Products ({excludedProductIds.length})
              </span>
              {excludedProductIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setExcludedProductIds([])}
                  className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                >
                  Clear Exclusions
                </button>
              )}
            </div>
            <input
              type="text"
              value={excludedSearch}
              onChange={(e) => setExcludedSearch(e.target.value)}
              placeholder="Search products to exclude from commission..."
              className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
            />
            <div className="max-h-32 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {filteredExcludeProducts.map((p) => {
                const isExcluded = excludedProductIds.includes(p.id);
                return (
                  <label
                    key={p.id}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] cursor-pointer ${
                      isExcluded
                        ? 'bg-rose-50 border-rose-300 text-rose-900 font-semibold'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isExcluded}
                      onChange={() => toggleProductExclusion(p.id)}
                      className="rounded text-rose-600"
                    />
                    <span className="truncate">{p.name}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* 6. Dual-Role Field Agent Opt-In */}
          <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={alsoEnableAsFieldAgent}
                onChange={(e) => setAlsoEnableAsFieldAgent(e.target.checked)}
                className="mt-0.5 rounded text-amber-600 cursor-pointer"
              />
              <div>
                <div className="font-bold text-amber-950 flex items-center gap-1.5">
                  <Briefcase className="w-3.5 h-3.5 text-amber-600" />
                  <span>Also Enable as Field Sales Agent (Hand Cash Mode)</span>
                </div>
                <p className="text-[11px] text-amber-800 mt-0.5">
                  Keep OFF for regular in-shop staff (cash always goes directly to Main Shop Cash Drawer). Turn ON only if this person also conducts outside Field Agent sales with separate Hand Cash handovers.
                </p>
              </div>
            </label>
          </div>
        </form>

        <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-200 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="px-5 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs cursor-pointer"
          >
            Save Settings
          </button>
        </div>
      </div>
    </div>
  );
};
