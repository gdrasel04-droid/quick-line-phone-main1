import React, { useState, useMemo } from 'react';
import {
  Smartphone,
  CheckCircle2,
  Clock,
  AlertTriangle,
  RotateCcw,
  Search,
  ShoppingCart,
  Calendar,
  Layers,
  ArrowUpRight,
  ShieldCheck,
  Building2,
  Receipt,
  User,
  Hash,
} from 'lucide-react';
import { ProductIMEI, PhoneStatus } from '../../../types';
import { useStorage } from '../../../hooks/useStorage';

interface IMEIReportSectionProps {
  imeiList: ProductIMEI[];
  periodLabel: string;
  isDateInPeriod: (dateStr: string) => boolean;
  formatBHD: (val: number) => string;
}

export const IMEIReportSection: React.FC<IMEIReportSectionProps> = ({
  imeiList,
  periodLabel,
  isDateInPeriod,
  formatBHD,
}) => {
  const { storage } = useStorage();
  const canViewCostAndProfit = storage.hasSpecialPermission('viewProfitAndCost');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [periodFilterMode, setPeriodFilterMode] = useState<'all_devices' | 'period_active'>('all_devices');

  // Categorization counts across catalog
  const allCounts = useMemo(() => {
    let inStock = 0;
    let sold = 0;
    let inRepair = 0;
    let returned = 0;
    let defective = 0;
    let reserved = 0;

    let inStockCostValuation = 0;
    let inStockRetailValuation = 0;
    let soldRevenue = 0;

    imeiList.forEach((item) => {
      const cost = item.purchasePrice ?? item.purchaseCost ?? item.costPrice ?? 0;
      const retail = item.sellingPrice ?? 0;

      if (item.status === 'in_stock') {
        inStock++;
        inStockCostValuation += cost;
        inStockRetailValuation += retail;
      } else if (item.status === 'sold') {
        sold++;
        soldRevenue += item.soldPrice ?? retail;
      } else if (item.status === 'in_repair') {
        inRepair++;
      } else if (item.status === 'returned') {
        returned++;
      } else if (item.status === 'defective') {
        defective++;
      } else if (item.status === 'reserved') {
        reserved++;
      }
    });

    return {
      total: imeiList.length,
      inStock,
      sold,
      inRepair,
      returned,
      defective,
      reserved,
      inStockCostValuation,
      inStockRetailValuation,
      soldRevenue,
    };
  }, [imeiList]);

  // Devices active in the selected period (purchased or sold in this period)
  const periodFilteredList = useMemo(() => {
    if (periodFilterMode === 'all_devices') {
      return imeiList;
    }

    return imeiList.filter((item) => {
      const isPurchasedInPeriod = item.purchaseDate && isDateInPeriod(item.purchaseDate);
      const isSoldInPeriod = item.soldDate && isDateInPeriod(item.soldDate);
      return isPurchasedInPeriod || isSoldInPeriod;
    });
  }, [imeiList, periodFilterMode, isDateInPeriod]);

  // Table search and status filtering
  const displayItems = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();

    return periodFilteredList.filter((item) => {
      // Status filter
      if (statusFilter !== 'all' && item.status !== statusFilter) {
        return false;
      }

      // Search
      if (q) {
        const matchImei1 = item.imei1 && item.imei1.toLowerCase().includes(q);
        const matchImei2 = item.imei2 && item.imei2.toLowerCase().includes(q);
        const matchSerial = item.serialNumber && item.serialNumber.toLowerCase().includes(q);
        const matchBrand = item.brand && item.brand.toLowerCase().includes(q);
        const matchModel = item.model && item.model.toLowerCase().includes(q);
        const matchProd = item.productName && item.productName.toLowerCase().includes(q);
        const matchSupp = item.supplier && item.supplier.toLowerCase().includes(q);
        const matchCust = item.soldCustomerName && item.soldCustomerName.toLowerCase().includes(q);
        const matchInv = item.soldInvoiceNo && item.soldInvoiceNo.toLowerCase().includes(q);
        const matchPurchInv = item.purchaseInvoiceNo && item.purchaseInvoiceNo.toLowerCase().includes(q);

        return (
          matchImei1 ||
          matchImei2 ||
          matchSerial ||
          matchBrand ||
          matchModel ||
          matchProd ||
          matchSupp ||
          matchCust ||
          matchInv ||
          matchPurchInv
        );
      }

      return true;
    });
  }, [periodFilteredList, statusFilter, searchTerm]);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* 1. Summary Metrics: Total records, In-stock, Sold, and Valuation */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Total IMEI Records */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
            <span>Total IMEI Records</span>
            <Smartphone className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-black text-slate-900 font-mono mt-1">
            {allCounts.total}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Unique serialized devices in store database
          </div>
        </div>

        {/* In-Stock Devices */}
        <div className="bg-white p-4 rounded-2xl border border-emerald-200 bg-emerald-50/20 shadow-xs">
          <div className="text-xs font-bold text-emerald-800 uppercase tracking-wider flex items-center justify-between">
            <span>In-Stock Devices</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-emerald-700 font-mono mt-1">
            {allCounts.inStock} <span className="text-xs font-sans text-emerald-800 font-semibold">Devices</span>
          </div>
          {canViewCostAndProfit && (
            <div className="text-[11px] text-emerald-800 font-mono mt-1">
              Cost value: {formatBHD(allCounts.inStockCostValuation)}
            </div>
          )}
        </div>

        {/* Sold Devices */}
        <div className="bg-white p-4 rounded-2xl border border-blue-200 bg-blue-50/20 shadow-xs">
          <div className="text-xs font-bold text-blue-800 uppercase tracking-wider flex items-center justify-between">
            <span>Sold Devices</span>
            <ShoppingCart className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-black text-blue-700 font-mono mt-1">
            {allCounts.sold} <span className="text-xs font-sans text-blue-800 font-semibold">Sold</span>
          </div>
          <div className="text-[11px] text-blue-800 font-mono mt-1">
            Sales revenue: {formatBHD(allCounts.soldRevenue)}
          </div>
        </div>

        {/* Workshop / Return Status */}
        <div className="bg-white p-4 rounded-2xl border border-amber-200 bg-amber-50/20 shadow-xs">
          <div className="text-xs font-bold text-amber-800 uppercase tracking-wider flex items-center justify-between">
            <span>Other Devices</span>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-black text-amber-700 font-mono mt-1">
            {allCounts.inRepair + allCounts.returned + allCounts.defective} <span className="text-xs font-sans text-amber-800 font-semibold">Special</span>
          </div>
          <div className="text-[11px] text-amber-800 mt-1">
            {allCounts.inRepair} in-repair, {allCounts.returned} returned, {allCounts.defective} RMA
          </div>
        </div>
      </div>

      {/* 2. Device Status Filter Pills */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-blue-600" />
              <span>Status Distribution ({allCounts.total} Total Devices)</span>
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-500">Filter Scope:</span>
            <div className="flex items-center bg-slate-100 p-0.5 rounded-lg text-xs font-semibold">
              <button
                type="button"
                onClick={() => setPeriodFilterMode('all_devices')}
                className={`px-2 py-0.5 rounded-md transition-colors ${
                  periodFilterMode === 'all_devices'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Records
              </button>
              <button
                type="button"
                onClick={() => setPeriodFilterMode('period_active')}
                className={`px-2 py-0.5 rounded-md transition-colors ${
                  periodFilterMode === 'period_active'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title={`Devices transacted in ${periodLabel}`}
              >
                {periodLabel} Active
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {/* All */}
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`p-2.5 rounded-xl border text-left transition-all ${
              statusFilter === 'all'
                ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                : 'bg-slate-50 border-slate-200 hover:border-slate-300 text-slate-800'
            }`}
          >
            <div className="text-[10px] font-bold uppercase opacity-80">All Records</div>
            <div className="text-lg font-black font-mono mt-0.5">{allCounts.total}</div>
          </button>

          {/* In Stock */}
          <button
            type="button"
            onClick={() => setStatusFilter('in_stock')}
            className={`p-2.5 rounded-xl border text-left transition-all ${
              statusFilter === 'in_stock'
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                : 'bg-emerald-50/50 border-emerald-200 hover:border-emerald-300 text-emerald-950'
            }`}
          >
            <div className="text-[10px] font-bold uppercase text-emerald-700 opacity-90">In Stock</div>
            <div className="text-lg font-black font-mono mt-0.5 text-emerald-900">{allCounts.inStock}</div>
          </button>

          {/* Sold */}
          <button
            type="button"
            onClick={() => setStatusFilter('sold')}
            className={`p-2.5 rounded-xl border text-left transition-all ${
              statusFilter === 'sold'
                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                : 'bg-blue-50/50 border-blue-200 hover:border-blue-300 text-blue-950'
            }`}
          >
            <div className="text-[10px] font-bold uppercase text-blue-700 opacity-90">Sold</div>
            <div className="text-lg font-black font-mono mt-0.5 text-blue-900">{allCounts.sold}</div>
          </button>

          {/* In Repair */}
          <button
            type="button"
            onClick={() => setStatusFilter('in_repair')}
            className={`p-2.5 rounded-xl border text-left transition-all ${
              statusFilter === 'in_repair'
                ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                : 'bg-amber-50/50 border-amber-200 hover:border-amber-300 text-amber-950'
            }`}
          >
            <div className="text-[10px] font-bold uppercase text-amber-700 opacity-90">In Repair</div>
            <div className="text-lg font-black font-mono mt-0.5 text-amber-900">{allCounts.inRepair}</div>
          </button>

          {/* Returned */}
          <button
            type="button"
            onClick={() => setStatusFilter('returned')}
            className={`p-2.5 rounded-xl border text-left transition-all ${
              statusFilter === 'returned'
                ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                : 'bg-purple-50/50 border-purple-200 hover:border-purple-300 text-purple-950'
            }`}
          >
            <div className="text-[10px] font-bold uppercase text-purple-700 opacity-90">Returned</div>
            <div className="text-lg font-black font-mono mt-0.5 text-purple-900">{allCounts.returned}</div>
          </button>

          {/* Defective / RMA */}
          <button
            type="button"
            onClick={() => setStatusFilter('defective')}
            className={`p-2.5 rounded-xl border text-left transition-all ${
              statusFilter === 'defective'
                ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                : 'bg-rose-50/50 border-rose-200 hover:border-rose-300 text-rose-950'
            }`}
          >
            <div className="text-[10px] font-bold uppercase text-rose-700 opacity-90">Defective / RMA</div>
            <div className="text-lg font-black font-mono mt-0.5 text-rose-900">{allCounts.defective}</div>
          </button>
        </div>
      </div>

      {/* 3. Itemized IMEI Audit & Serial Number Records Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
          <div>
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-blue-600" />
              <span>Serialized Devices &amp; IMEI Audit Ledger ({displayItems.length} Records)</span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Traceability from purchase supplier reference to retail customer invoice
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search IMEI, Serial, Model, Invoice..."
                className="pl-8 pr-3 py-1.5 border border-slate-300 rounded-xl text-xs bg-white placeholder:text-slate-400 focus:ring-1 focus:ring-blue-500 focus:outline-none w-60"
              />
            </div>
          </div>
        </div>

        {displayItems.length === 0 ? (
          <div className="py-12 text-center text-slate-400 text-xs">
            No IMEI records matched the selected criteria.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
                <tr>
                  <th className="p-3">Device Model &amp; Specs</th>
                  <th className="p-3">IMEI 1 / Serial Number</th>
                  <th className="p-3 text-center">Status</th>
                  <th className="p-3">Purchase Reference</th>
                  {canViewCostAndProfit && <th className="p-3 text-right">Cost Price</th>}
                  <th className="p-3">Sales / Invoice Reference</th>
                  <th className="p-3 text-right">Selling / Sold Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayItems.map((item) => {
                  const cost = item.purchasePrice ?? item.purchaseCost ?? item.costPrice ?? 0;
                  const price = item.soldPrice ?? item.sellingPrice ?? 0;

                  let statusBadge = (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                      {item.status}
                    </span>
                  );

                  if (item.status === 'in_stock') {
                    statusBadge = (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>In Stock</span>
                      </span>
                    );
                  } else if (item.status === 'sold') {
                    statusBadge = (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                        <ShoppingCart className="w-3 h-3" />
                        <span>Sold</span>
                      </span>
                    );
                  } else if (item.status === 'in_repair') {
                    statusBadge = (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                        <Clock className="w-3 h-3" />
                        <span>In Repair</span>
                      </span>
                    );
                  } else if (item.status === 'returned') {
                    statusBadge = (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                        <RotateCcw className="w-3 h-3" />
                        <span>Returned</span>
                      </span>
                    );
                  } else if (item.status === 'defective') {
                    statusBadge = (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                        <AlertTriangle className="w-3 h-3" />
                        <span>Defective / RMA</span>
                      </span>
                    );
                  }

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                      {/* Device Model & Specs */}
                      <td className="p-3">
                        <div className="font-bold text-slate-900">
                          {item.brand} {item.model}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                          {item.storage && (
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-medium bg-slate-100 text-slate-600">
                              {item.storage}
                            </span>
                          )}
                          {item.color && (
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-medium bg-slate-100 text-slate-600">
                              {item.color}
                            </span>
                          )}
                          {item.condition && (
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-medium bg-slate-100 text-slate-600 uppercase">
                              {item.condition.replace(/_/g, ' ')}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* IMEI 1 / Serial */}
                      <td className="p-3 font-mono">
                        <div className="font-bold text-slate-800 flex items-center gap-1">
                          <Hash className="w-3 h-3 text-blue-500" />
                          <span>{item.imei1}</span>
                        </div>
                        {item.imei2 && (
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            IMEI 2: {item.imei2}
                          </div>
                        )}
                        {item.serialNumber && (
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            S/N: {item.serialNumber}
                          </div>
                        )}
                      </td>

                      {/* Status */}
                      <td className="p-3 text-center whitespace-nowrap">
                        {statusBadge}
                      </td>

                      {/* Purchase Reference */}
                      <td className="p-3 text-slate-700">
                        {item.supplier && (
                          <div className="font-medium text-slate-900 flex items-center gap-1">
                            <Building2 className="w-3 h-3 text-slate-400" />
                            <span>{item.supplier}</span>
                          </div>
                        )}
                        <div className="text-[10px] text-slate-500 font-mono mt-0.5 flex items-center gap-1">
                          <Calendar className="w-2.5 h-2.5 text-slate-400" />
                          <span>{item.purchaseDate || '—'}</span>
                          {item.purchaseInvoiceNo && (
                            <span className="font-bold text-slate-700 ml-1">
                              ({item.purchaseInvoiceNo})
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Cost Price */}
                      {canViewCostAndProfit && (
                        <td className="p-3 text-right font-mono text-slate-800 whitespace-nowrap">
                          {formatBHD(cost)}
                        </td>
                      )}

                      {/* Sales Reference */}
                      <td className="p-3">
                        {item.status === 'sold' ? (
                          <div>
                            {item.soldCustomerName && (
                              <div className="font-bold text-slate-900 flex items-center gap-1">
                                <User className="w-3 h-3 text-blue-500" />
                                <span>{item.soldCustomerName}</span>
                              </div>
                            )}
                            <div className="text-[10px] text-slate-500 font-mono mt-0.5 flex items-center gap-1">
                              <Receipt className="w-2.5 h-2.5 text-blue-500" />
                              <span className="font-bold text-blue-700">
                                {item.soldInvoiceNo || 'Invoice N/A'}
                              </span>
                              {item.soldDate && (
                                <span className="text-slate-400 ml-1">
                                  ({item.soldDate.split(' ')[0]})
                                </span>
                              )}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400 italic text-[11px]">
                            {item.status === 'in_stock' ? 'Available in showroom' : item.notes || 'Not sold'}
                          </span>
                        )}
                      </td>

                      {/* Selling / Sold Price */}
                      <td className="p-3 text-right font-mono font-bold whitespace-nowrap">
                        <span className={item.status === 'sold' ? 'text-blue-700' : 'text-slate-900'}>
                          {formatBHD(price)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
