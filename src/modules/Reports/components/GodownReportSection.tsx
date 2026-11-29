import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  FileSpreadsheet,
  MapPin,
  Search,
  Warehouse,
} from 'lucide-react';
import { StoreSettings } from '../../../types';
import { DatabaseState } from '../../../services/storage';
import { MAIN_SHOWROOM_ID } from '../../../utils/godownStockHelpers';
import { computeGodownReports } from '../../../utils/godownReportsEngine';
import {
  exportAllGodownsExcel,
  exportAllGodownsPdf,
  exportIndividualGodownExcel,
  exportIndividualGodownPdf,
} from '../../../utils/godownReportsExporter';
import { formatDateTime12h } from '../../../utils/dateUtils';

interface GodownReportSectionProps {
  state: Readonly<DatabaseState>;
  shopId: string;
  startDate: string;
  endDate: string;
  periodLabel: string;
  searchFilter?: string;
  initialLocationId?: string;
  canViewProfitAndCost: boolean;
  settings: Partial<StoreSettings>;
  shopName: string;
  formatBHD: (v?: number) => string;
}

export const GodownReportSection: React.FC<GodownReportSectionProps> = ({
  state,
  shopId,
  startDate,
  endDate,
  periodLabel,
  searchFilter = '',
  initialLocationId,
  canViewProfitAndCost,
  settings,
  shopName,
  formatBHD,
}) => {
  const [selectedLocationId, setSelectedLocationId] = useState<string>(initialLocationId || 'all');
  const [viewTab, setViewTab] = useState<'summary' | 'items' | 'transactions'>('summary');
  const [localSearch, setLocalSearch] = useState<string>('');
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);

  React.useEffect(() => {
    if (initialLocationId) {
      setSelectedLocationId(initialLocationId);
    }
  }, [initialLocationId]);

  const dataset = useMemo(() => {
    return computeGodownReports({
      products: state.products || [],
      godowns: state.godowns || [],
      stockTransfers: state.stock_transfers || [],
      stockMovements: state.stock_movements || [],
      sales: state.sales || [],
      purchases: state.purchases || [],
      shopId,
      startDate,
      endDate,
      periodLabel,
    });
  }, [
    state.products,
    state.godowns,
    state.stock_transfers,
    state.stock_movements,
    state.sales,
    state.purchases,
    shopId,
    startDate,
    endDate,
    periodLabel,
  ]);

  const selectedLocation = useMemo(
    () =>
      selectedLocationId === 'all'
        ? null
        : dataset.locations.find((l) => l.locationId === selectedLocationId) || null,
    [dataset.locations, selectedLocationId]
  );

  const query = (localSearch || searchFilter).trim().toLowerCase();

  const displayedItems = useMemo(() => {
    const base = selectedLocation
      ? selectedLocation.items
      : dataset.locations.flatMap((l) => l.items);
    if (!query) return base;
    return base.filter((it) =>
      `${it.productName} ${it.sku} ${it.category} ${it.locationName}`.toLowerCase().includes(query)
    );
  }, [selectedLocation, dataset.locations, query]);

  const displayedTransactions = useMemo(() => {
    const base = selectedLocation ? selectedLocation.transactions : dataset.allTransactions;
    if (!query) return base;
    return base.filter((tx) =>
      `${tx.referenceNumber} ${tx.productName} ${tx.sku} ${tx.locationName} ${tx.counterpartyOrRoute} ${tx.kindLabel} ${tx.remarks}`
        .toLowerCase()
        .includes(query)
    );
  }, [selectedLocation, dataset.allTransactions, query]);

  const handleExportIndividualPdf = async () => {
    if (!selectedLocation || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await exportIndividualGodownPdf({
        location: selectedLocation,
        dataset,
        canViewProfitAndCost,
        settings,
        shopName,
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportIndividualExcel = () => {
    if (!selectedLocation) return;
    exportIndividualGodownExcel({
      location: selectedLocation,
      dataset,
      canViewProfitAndCost,
      shopName,
    });
  };

  const handleExportAllPdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await exportAllGodownsPdf({
        dataset,
        canViewProfitAndCost,
        settings,
        shopName,
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportAllExcel = () => {
    exportAllGodownsExcel({
      dataset,
      canViewProfitAndCost,
      shopName,
    });
  };

  const activeKpis = selectedLocation
    ? {
        units: selectedLocation.totalUnitsOnHand,
        costVal: selectedLocation.totalCostValue,
        retailVal: selectedLocation.totalRetailValue,
        trfIn: selectedLocation.transfersInQty,
        trfOut: selectedLocation.transfersOutQty,
        soldQty: selectedLocation.salesOutQty,
        salesRev: selectedLocation.salesRevenue,
        purIn: selectedLocation.purchasesInQty,
      }
    : {
        units: dataset.summary.totalUnitsOnHand,
        costVal: dataset.summary.totalCostValue,
        retailVal: dataset.summary.totalRetailValue,
        trfIn: dataset.summary.totalTransferUnits,
        trfOut: dataset.summary.totalTransferUnits,
        soldQty: dataset.summary.totalSalesOutQty,
        salesRev: dataset.summary.totalSalesRevenue,
        purIn: dataset.summary.totalPurchasesInQty,
      };

  return (
    <div className="space-y-4">
      {/* Header + Filter Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Warehouse className="w-4 h-4 text-blue-600" />
              <span>Godown-Wise Stock, Transfers &amp; Sales Report</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {periodLabel} · {selectedLocation ? selectedLocation.locationName : `All ${dataset.summary.totalLocations} Stock Locations`} · Complete warehouse balances &amp; audit trail
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedLocation && (
              <>
                <button
                  type="button"
                  onClick={handleExportIndividualPdf}
                  disabled={isExportingPdf}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{selectedLocation.locationName} PDF</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportIndividualExcel}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>{selectedLocation.locationName} Excel</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleExportAllPdf}
              disabled={isExportingPdf}
              className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>All Godowns PDF</span>
            </button>
            <button
              type="button"
              onClick={handleExportAllExcel}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
              <span>All Godowns Excel</span>
            </button>
          </div>
        </div>

        {/* Location Picker & Sub-View Switcher */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs font-semibold text-slate-600 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-slate-400" />
              <span>Location:</span>
            </label>
            <select
              value={selectedLocationId}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedLocationId(val);
                if (val !== 'all' && viewTab === 'summary') {
                  setViewTab('items');
                }
              }}
              className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 focus:outline-hidden focus:border-blue-500"
            >
              <option value="all">
                All Locations Combined ({dataset.locations.length})
              </option>
              {dataset.locations.map((loc) => (
                <option key={loc.locationId} value={loc.locationId}>
                  {loc.locationName} ({loc.totalUnitsOnHand} units)
                </option>
              ))}
            </select>

            <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setViewTab('summary')}
                className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                  viewTab === 'summary'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Godown Summary
              </button>
              <button
                type="button"
                onClick={() => setViewTab('items')}
                className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                  viewTab === 'items'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Item-Wise Stock ({displayedItems.length})
              </button>
              <button
                type="button"
                onClick={() => setViewTab('transactions')}
                className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                  viewTab === 'transactions'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Transaction History ({displayedTransactions.length})
              </button>
            </div>
          </div>

          <div className="relative w-full md:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Filter items, transfer #, invoice..."
              className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs focus:bg-white focus:outline-hidden focus:border-blue-500"
            />
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3">
          <div className="text-[11px] font-semibold text-slate-500">Units On Hand</div>
          <div className="text-lg font-extrabold font-mono tabular-nums text-slate-900 mt-1">
            {activeKpis.units}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {selectedLocation ? `${selectedLocation.skuCount} SKUs` : `${dataset.summary.totalLocations} Locations`}
          </div>
        </div>

        {canViewProfitAndCost && (
          <div className="bg-white border border-slate-200 rounded-xl p-3">
            <div className="text-[11px] font-semibold text-slate-500">Cost Valuation</div>
            <div className="text-lg font-extrabold font-mono tabular-nums text-slate-900 mt-1">
              {formatBHD(activeKpis.costVal)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Live stock value</div>
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-xl p-3">
          <div className="text-[11px] font-semibold text-slate-500">Retail Valuation</div>
          <div className="text-lg font-extrabold font-mono tabular-nums text-blue-700 mt-1">
            {formatBHD(activeKpis.retailVal)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Selling potential</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3">
          <div className="text-[11px] font-semibold text-slate-500">Transfers In / Out</div>
          <div className="text-lg font-extrabold font-mono tabular-nums text-amber-700 mt-1">
            +{activeKpis.trfIn} / -{activeKpis.trfOut}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Period transfers</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3">
          <div className="text-[11px] font-semibold text-slate-500">Purchases Received</div>
          <div className="text-lg font-extrabold font-mono tabular-nums text-emerald-700 mt-1">
            +{activeKpis.purIn} pcs
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Supplier intake</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3">
          <div className="text-[11px] font-semibold text-slate-500">Sales Dispatched</div>
          <div className="text-lg font-extrabold font-mono tabular-nums text-indigo-700 mt-1">
            {formatBHD(activeKpis.salesRev)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">{activeKpis.soldQty} pcs sold</div>
        </div>
      </div>

      {/* View 1: Godown Summary Table */}
      {viewTab === 'summary' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700">
              Godown-Wise Stock Balance &amp; Movement Summary
            </h4>
            <span className="text-[11px] text-slate-500">
              Click any row to inspect individual godown items &amp; ledger
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-600">
                <tr>
                  <th className="py-2.5 px-3">Location / Godown</th>
                  <th className="py-2.5 px-2.5 text-center">Status</th>
                  <th className="py-2.5 px-2.5 text-right">SKUs</th>
                  <th className="py-2.5 px-3 text-right">Units On Hand</th>
                  {canViewProfitAndCost && <th className="py-2.5 px-3 text-right">Cost Value</th>}
                  <th className="py-2.5 px-3 text-right">Retail Value</th>
                  <th className="py-2.5 px-2.5 text-right">Trf In</th>
                  <th className="py-2.5 px-2.5 text-right">Trf Out</th>
                  <th className="py-2.5 px-2.5 text-right">Pur In</th>
                  <th className="py-2.5 px-2.5 text-right">Sold Qty</th>
                  <th className="py-2.5 px-3 text-right">Sales Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dataset.locations.map((loc) => (
                  <tr
                    key={loc.locationId}
                    onClick={() => {
                      setSelectedLocationId(loc.locationId);
                      setViewTab('items');
                    }}
                    className={`cursor-pointer transition-colors ${
                      selectedLocationId === loc.locationId
                        ? 'bg-blue-50/70'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-slate-900">
                        {loc.locationName}
                        {loc.locationId === MAIN_SHOWROOM_ID && (
                          <span className="ml-1.5 text-[10px] font-medium text-slate-500">
                            · Default
                          </span>
                        )}
                      </div>
                      {(loc.code || loc.address) && (
                        <div className="text-[10.5px] text-slate-500 truncate max-w-[240px]">
                          {[loc.code, loc.address].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-2.5 text-center">
                      <span
                        className={`text-[10.5px] font-semibold ${
                          loc.status === 'active' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {loc.status === 'active' ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-700">
                      {loc.skuCount}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                      {loc.totalUnitsOnHand}
                    </td>
                    {canViewProfitAndCost && (
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {formatBHD(loc.totalCostValue)}
                      </td>
                    )}
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-blue-700 font-semibold">
                      {formatBHD(loc.totalRetailValue)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-emerald-700">
                      {loc.transfersInQty > 0 ? `+${loc.transfersInQty}` : '0'}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-amber-700">
                      {loc.transfersOutQty > 0 ? `-${loc.transfersOutQty}` : '0'}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-emerald-700">
                      {loc.purchasesInQty > 0 ? `+${loc.purchasesInQty}` : '0'}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-700">
                      {loc.salesOutQty}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                      {formatBHD(loc.salesRevenue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* View 2: Item-Wise Stock Breakdown */}
      {viewTab === 'items' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700">
              Item-Wise Quantities &amp; Valuation ({displayedItems.length})
            </h4>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-600">
                <tr>
                  <th className="py-2.5 px-3">Godown / Location</th>
                  <th className="py-2.5 px-3">Item Name</th>
                  <th className="py-2.5 px-2.5">SKU / Code</th>
                  <th className="py-2.5 px-2.5 text-right">In Location</th>
                  {canViewProfitAndCost && <th className="py-2.5 px-2.5 text-right">Unit Cost</th>}
                  {canViewProfitAndCost && <th className="py-2.5 px-3 text-right">Cost Value</th>}
                  <th className="py-2.5 px-3 text-right">Retail Value</th>
                  <th className="py-2.5 px-2.5 text-right">Trf In</th>
                  <th className="py-2.5 px-2.5 text-right">Trf Out</th>
                  <th className="py-2.5 px-2.5 text-right">Sold</th>
                  <th className="py-2.5 px-3 text-right">Sales Rev</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedItems.length === 0 ? (
                  <tr>
                    <td colSpan={canViewProfitAndCost ? 11 : 9} className="py-8 text-center text-slate-500">
                      No matching items found for the selected location and filter.
                    </td>
                  </tr>
                ) : (
                  displayedItems.map((it) => (
                    <tr key={`${it.locationId}-${it.productId}`} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-semibold text-slate-700">{it.locationName}</td>
                      <td className="py-2 px-3 font-bold text-slate-900">
                        <div>{it.productName}</div>
                        <div className="text-[10px] font-normal text-slate-500 capitalize">
                          {it.category}
                        </div>
                      </td>
                      <td className="py-2 px-2.5 font-mono text-[11px] text-slate-500">{it.sku}</td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums font-bold text-slate-900">
                        {it.currentQty} {it.unit}
                      </td>
                      {canViewProfitAndCost && (
                        <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-600">
                          {formatBHD(it.unitCost)}
                        </td>
                      )}
                      {canViewProfitAndCost && (
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-slate-800">
                          {formatBHD(it.stockCostValue)}
                        </td>
                      )}
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-blue-700 font-semibold">
                        {formatBHD(it.stockRetailValue)}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums text-emerald-700">
                        {it.transfersInQty > 0 ? `+${it.transfersInQty}` : '0'}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums text-amber-700">
                        {it.transfersOutQty > 0 ? `-${it.transfersOutQty}` : '0'}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-700">
                        {it.salesOutQty}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                        {formatBHD(it.salesRevenue)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* View 3: Complete Godown Transaction History */}
      {viewTab === 'transactions' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700">
              Complete Warehouse Transaction Ledger ({displayedTransactions.length})
            </h4>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-600">
                <tr>
                  <th className="py-2.5 px-3">Date / Time</th>
                  <th className="py-2.5 px-3">Location</th>
                  <th className="py-2.5 px-2.5">Reference</th>
                  <th className="py-2.5 px-2.5">Type</th>
                  <th className="py-2.5 px-3">Item Name</th>
                  <th className="py-2.5 px-3">Route / Counterparty</th>
                  <th className="py-2.5 px-2.5 text-right">Qty Change</th>
                  <th className="py-2.5 px-3 text-right">Value (BHD)</th>
                  <th className="py-2.5 px-3">By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedTransactions.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-500">
                      No transactions recorded for the selected location and date range.
                    </td>
                  </tr>
                ) : (
                  displayedTransactions.map((tx) => {
                    const isPositive = tx.qtyDelta >= 0;
                    return (
                      <tr key={tx.id} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                          {formatDateTime12h(tx.date)}
                        </td>
                        <td className="py-2 px-3 font-semibold text-slate-800">{tx.locationName}</td>
                        <td className="py-2 px-2.5 font-mono text-[11px] font-bold text-slate-900">
                          {tx.referenceNumber}
                        </td>
                        <td className="py-2 px-2.5">
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                              isPositive ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {isPositive ? (
                              <ArrowDownLeft className="w-3 h-3" />
                            ) : (
                              <ArrowUpRight className="w-3 h-3" />
                            )}
                            <span>{tx.kindLabel}</span>
                          </span>
                        </td>
                        <td className="py-2 px-3 font-semibold text-slate-900">{tx.productName}</td>
                        <td className="py-2 px-3 text-slate-600 max-w-[220px] truncate" title={tx.remarks || tx.counterpartyOrRoute}>
                          {tx.counterpartyOrRoute}
                        </td>
                        <td
                          className={`py-2 px-2.5 text-right font-mono tabular-nums font-bold ${
                            isPositive ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {isPositive ? `+${tx.absQty}` : `-${tx.absQty}`} {tx.unit}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-800">
                          {formatBHD(tx.totalValue)}
                        </td>
                        <td className="py-2 px-3 text-slate-600">{tx.performedBy}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
