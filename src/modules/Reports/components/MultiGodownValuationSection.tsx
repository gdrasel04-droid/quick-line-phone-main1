import React, { useMemo, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  Search,
  Warehouse,
} from 'lucide-react';
import { StoreSettings } from '../../../types';
import { DatabaseState } from '../../../services/storage';
import {
  computeMultiGodownValuationReport,
  downloadMultiGodownValuationPdf,
  exportMultiGodownValuationExcel,
  MovementVelocityStatus,
} from '../../../utils/multiGodownValuationEngine';

interface MultiGodownValuationSectionProps {
  state: Readonly<DatabaseState>;
  shopId: string;
  startDate: string;
  endDate: string;
  periodLabel: string;
  searchFilter?: string;
  canViewProfitAndCost: boolean;
  settings: Partial<StoreSettings>;
  shopName: string;
  formatBHD: (v?: number) => string;
}

export const MultiGodownValuationSection: React.FC<MultiGodownValuationSectionProps> = ({
  state,
  shopId,
  startDate,
  endDate,
  periodLabel,
  searchFilter = '',
  canViewProfitAndCost,
  settings,
  shopName,
  formatBHD,
}) => {
  const [selectedGodown, setSelectedGodown] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | MovementVelocityStatus>('all');
  const [deadStockDays, setDeadStockDays] = useState<number>(90);
  const [itemSearch, setItemSearch] = useState<string>('');
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);

  const report = useMemo(() => {
    return computeMultiGodownValuationReport({
      products: state.products || [],
      sales: state.sales || [],
      purchases: state.purchases || [],
      stockMovements: state.stock_movements || [],
      branches: state.branches || [],
      consignmentBatches: state.consignment_batches || [],
      consignmentSales: state.consignment_sales || [],
      shopId,
      startDate,
      endDate,
      periodLabel,
      deadStockThresholdDays: deadStockDays,
    });
  }, [
    state.products,
    state.sales,
    state.purchases,
    state.stock_movements,
    state.branches,
    state.consignment_batches,
    state.consignment_sales,
    shopId,
    startDate,
    endDate,
    periodLabel,
    deadStockDays,
  ]);

  const effectiveQuery = (itemSearch || searchFilter).trim().toLowerCase();

  const itemsAfterGodownAndSearch = useMemo(() => {
    return report.items.filter((row) => {
      if (selectedGodown !== 'all' && row.godownKey !== selectedGodown) return false;
      if (effectiveQuery) {
        const hay = `${row.productName} ${row.sku} ${row.barcode} ${row.brand} ${row.category} ${row.godownName}`.toLowerCase();
        if (!hay.includes(effectiveQuery)) return false;
      }
      return true;
    });
  }, [report.items, selectedGodown, effectiveQuery]);

  const filteredItems = useMemo(() => {
    if (statusFilter === 'all') return itemsAfterGodownAndSearch;
    return itemsAfterGodownAndSearch.filter((row) => row.status === statusFilter);
  }, [itemsAfterGodownAndSearch, statusFilter]);

  const activeMetrics = useMemo(() => {
    const fast = itemsAfterGodownAndSearch.filter((r) => r.status === 'fast_moving');
    const slow = itemsAfterGodownAndSearch.filter((r) => r.status === 'slow_moving');
    const dead = itemsAfterGodownAndSearch.filter((r) => r.status === 'dead_stock');
    return {
      totalSkus: itemsAfterGodownAndSearch.length,
      totalUnits: itemsAfterGodownAndSearch.reduce((s, r) => s + r.currentStock, 0),
      totalStockValue: itemsAfterGodownAndSearch.reduce((s, r) => s + r.stockValue, 0),
      totalRetailValue: itemsAfterGodownAndSearch.reduce((s, r) => s + r.retailValue, 0),
      fastCount: fast.length,
      fastUnits: fast.reduce((s, r) => s + r.currentStock, 0),
      fastValue: fast.reduce((s, r) => s + r.stockValue, 0),
      slowCount: slow.length,
      slowUnits: slow.reduce((s, r) => s + r.currentStock, 0),
      slowValue: slow.reduce((s, r) => s + r.stockValue, 0),
      deadCount: dead.length,
      deadUnits: dead.reduce((s, r) => s + r.currentStock, 0),
      deadValue: dead.reduce((s, r) => s + r.stockValue, 0),
    };
  }, [itemsAfterGodownAndSearch]);

  const selectedGodownLabel =
    selectedGodown === 'all'
      ? 'All Godowns'
      : report.godowns.find((g) => g.key === selectedGodown)?.name || selectedGodown;

  const selectedStatusLabel =
    statusFilter === 'all'
      ? 'All Statuses'
      : statusFilter === 'fast_moving'
      ? 'Fast Moving (Green)'
      : statusFilter === 'slow_moving'
      ? 'Slow Moving (Yellow)'
      : 'Dead Stock (Red)';

  const handleDownloadPdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await downloadMultiGodownValuationPdf({
        report,
        filteredItems,
        selectedGodownLabel,
        selectedStatusLabel,
        canViewProfitAndCost,
        settings,
        shopName,
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleDownloadExcel = () => {
    exportMultiGodownValuationExcel({
      report,
      filteredItems,
      selectedGodownLabel,
      selectedStatusLabel,
      canViewProfitAndCost,
      settings,
      shopName,
    });
  };

  return (
    <div className="space-y-4">
      {/* Header & Exports */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Multi-Godown Inventory Valuation &amp; Dead Stock Report
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {periodLabel} · Valuation as of {report.referenceDate} · Derived from actual sales,
              purchases &amp; stock movement records
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isExportingPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExportingPdf ? 'Generating...' : 'Download PDF (A4)'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadExcel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Download Excel (.xlsx)</span>
            </button>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="pt-3 border-t border-slate-200 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={itemSearch}
                onChange={(e) => setItemSearch(e.target.value)}
                placeholder="Search item, SKU, category, godown..."
                className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <Warehouse className="w-3.5 h-3.5 text-slate-500" />
              <select
                value={selectedGodown}
                onChange={(e) => setSelectedGodown(e.target.value)}
                aria-label="Filter by Godown"
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">All Godowns ({report.godowns.length})</option>
                {report.godowns.map((g) => (
                  <option key={g.key} value={g.key}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-600">Dead Stock Rule:</span>
              <select
                value={deadStockDays}
                onChange={(e) => setDeadStockDays(Number(e.target.value))}
                aria-label="Dead Stock Cutoff"
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value={30}>30+ Days Without Sale</option>
                <option value={60}>60+ Days Without Sale</option>
                <option value={90}>90+ Days Without Sale</option>
                <option value={180}>180+ Days Without Sale</option>
                <option value={0}>Zero Sales in Selected Period</option>
              </select>
            </div>
          </div>

          {/* Movement Status Filter Buttons */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                statusFilter === 'all'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              All ({activeMetrics.totalSkus})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('fast_moving')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                statusFilter === 'fast_moving'
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  statusFilter === 'fast_moving' ? 'bg-white' : 'bg-emerald-600'
                }`}
              />
              <span>Fast Moving ({activeMetrics.fastCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('slow_moving')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                statusFilter === 'slow_moving'
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  statusFilter === 'slow_moving' ? 'bg-white' : 'bg-amber-500'
                }`}
              />
              <span>Slow Moving ({activeMetrics.slowCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('dead_stock')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                statusFilter === 'dead_stock'
                  ? 'bg-rose-700 text-white border-rose-700'
                  : 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  statusFilter === 'dead_stock' ? 'bg-white' : 'bg-rose-600'
                }`}
              />
              <span>Dead Stock ({activeMetrics.deadCount})</span>
            </button>
          </div>
        </div>
      </div>

      {/* 5 KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Filtered SKUs &amp; Stock
          </div>
          <div className="text-lg font-bold text-slate-900 font-mono tabular-nums mt-1">
            {activeMetrics.totalUnits} pcs
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {activeMetrics.totalSkus} SKUs · {report.godowns.length} Godown(s)
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {canViewProfitAndCost ? 'Total Stock Cost Value' : 'Total Retail Value'}
          </div>
          <div className="text-lg font-bold text-slate-900 font-mono tabular-nums mt-1">
            {formatBHD(
              canViewProfitAndCost ? activeMetrics.totalStockValue : activeMetrics.totalRetailValue
            )}
          </div>
          {canViewProfitAndCost && (
            <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
              Retail: {formatBHD(activeMetrics.totalRetailValue)}
            </div>
          )}
        </div>

        <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-emerald-800">
            <span className="w-2 h-2 rounded-full bg-emerald-600" />
            <span>Fast Moving (Green)</span>
          </div>
          <div className="text-lg font-bold text-emerald-900 font-mono tabular-nums mt-1">
            {activeMetrics.fastCount} SKUs
          </div>
          <div className="text-[11px] text-emerald-800 mt-0.5 font-mono tabular-nums">
            {activeMetrics.fastUnits} pcs
            {canViewProfitAndCost ? ` · ${formatBHD(activeMetrics.fastValue)}` : ''}
          </div>
        </div>

        <div className="bg-amber-50/70 border border-amber-300 rounded-xl p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-amber-800">
            <span className="w-2 h-2 rounded-full bg-amber-500" />
            <span>Slow Moving (Yellow)</span>
          </div>
          <div className="text-lg font-bold text-amber-900 font-mono tabular-nums mt-1">
            {activeMetrics.slowCount} SKUs
          </div>
          <div className="text-[11px] text-amber-800 mt-0.5 font-mono tabular-nums">
            {activeMetrics.slowUnits} pcs
            {canViewProfitAndCost ? ` · ${formatBHD(activeMetrics.slowValue)}` : ''}
          </div>
        </div>

        <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-rose-800">
            <span className="w-2 h-2 rounded-full bg-rose-600" />
            <span>Dead Stock (Red)</span>
          </div>
          <div className="text-lg font-bold text-rose-900 font-mono tabular-nums mt-1">
            {activeMetrics.deadCount} SKUs
          </div>
          <div className="text-[11px] text-rose-800 mt-0.5 font-mono tabular-nums">
            {activeMetrics.deadUnits} pcs
            {canViewProfitAndCost ? ` · ${formatBHD(activeMetrics.deadValue)}` : ''}
          </div>
        </div>
      </div>

      {/* Multi-Godown Valuation Summary Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
            Godown-Wise Stock Valuation Breakdown ({report.godownSummaries.length})
          </h4>
          {selectedGodown !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedGodown('all')}
              className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
            >
              Show All Godowns
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500 bg-white">
                <th className="py-2.5 px-3">Godown / Location</th>
                <th className="py-2.5 px-3 text-right">SKUs</th>
                <th className="py-2.5 px-3 text-right">Current Stock</th>
                {canViewProfitAndCost && (
                  <th className="py-2.5 px-3 text-right">Stock Cost Value</th>
                )}
                <th className="py-2.5 px-3 text-right">Retail Value</th>
                <th className="py-2.5 px-3 text-right text-emerald-700">Fast Moving</th>
                <th className="py-2.5 px-3 text-right text-amber-700">Slow Moving</th>
                <th className="py-2.5 px-3 text-right text-rose-700">Dead Stock</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {report.godownSummaries.length === 0 ? (
                <tr>
                  <td colSpan={canViewProfitAndCost ? 8 : 7} className="py-6 text-center text-slate-400">
                    No godown stock records found.
                  </td>
                </tr>
              ) : (
                report.godownSummaries.map((g) => {
                  const isActive = selectedGodown === g.godownKey;
                  return (
                    <tr
                      key={g.godownKey}
                      onClick={() =>
                        setSelectedGodown((prev) => (prev === g.godownKey ? 'all' : g.godownKey))
                      }
                      className={`cursor-pointer transition-colors ${
                        isActive ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2.5 px-3 font-semibold text-slate-900">
                        {g.godownName}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {g.totalSkus}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {g.totalStockUnits} pcs
                      </td>
                      {canViewProfitAndCost && (
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                          {formatBHD(g.totalStockValue)}
                        </td>
                      )}
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {formatBHD(g.totalRetailValue)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700">
                        {g.fastCount} ({g.fastUnits})
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-700">
                        {g.slowCount} ({g.slowUnits})
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-rose-700">
                        {g.deadCount} (
                        {canViewProfitAndCost ? formatBHD(g.deadValue) : `${g.deadUnits} pcs`})
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Item-Wise Valuation & Movement Classification Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
            Item-Wise Valuation, Last Purchase/Sale &amp; Stock Movement ({filteredItems.length} Items)
          </h4>
          <div className="flex flex-wrap items-center gap-4 text-[11px] font-semibold">
            <span className="inline-flex items-center gap-1.5 text-emerald-800">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
              Green = Fast Moving
            </span>
            <span className="inline-flex items-center gap-1.5 text-amber-800">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
              Yellow = Slow Moving
            </span>
            <span className="inline-flex items-center gap-1.5 text-rose-800">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-600" />
              Red = Dead Stock
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500 bg-white">
                <th className="py-2.5 px-3">Item / SKU</th>
                <th className="py-2.5 px-3">Godown / Location</th>
                <th className="py-2.5 px-3 text-right">Current Stock</th>
                <th className="py-2.5 px-3 text-right">
                  {canViewProfitAndCost ? 'Stock Value (Cost)' : 'Retail Value'}
                </th>
                <th className="py-2.5 px-3">Last Purchase Date</th>
                <th className="py-2.5 px-3">Last Sale Date</th>
                <th className="py-2.5 px-3">Stock Movement (Period)</th>
                <th className="py-2.5 px-3">Movement Classification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    No inventory items match the selected godown, date period, or search filters.
                  </td>
                </tr>
              ) : (
                filteredItems.map((row) => {
                  const statusStyle =
                    row.status === 'fast_moving'
                      ? {
                          box: 'bg-emerald-50 border-emerald-200 text-emerald-900',
                          dot: 'bg-emerald-600',
                        }
                      : row.status === 'slow_moving'
                      ? {
                          box: 'bg-amber-50 border-amber-300 text-amber-900',
                          dot: 'bg-amber-500',
                        }
                      : {
                          box: 'bg-rose-50 border-rose-200 text-rose-900',
                          dot: 'bg-rose-600',
                        };

                  return (
                    <tr key={row.productId} className="hover:bg-slate-50/70 align-top">
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">{row.productName}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {row.sku !== '-' ? row.sku : 'No SKU'} · {row.category}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 font-medium">
                        {row.godownName}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                        {row.currentStock} {row.unit}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-bold text-slate-900">
                          {formatBHD(canViewProfitAndCost ? row.stockValue : row.retailValue)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {canViewProfitAndCost
                            ? `@ ${formatBHD(row.unitCost)}`
                            : `Sell: ${formatBHD(row.sellingPrice)}`}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                        {row.lastPurchaseDate || (
                          <span className="text-slate-400 font-sans">No Purchase</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                        {row.lastSaleDate ? (
                          <div>
                            <div className="text-slate-800">{row.lastSaleDate}</div>
                            {row.daysSinceLastSale !== null && (
                              <div className="text-[11px] text-slate-500 font-sans">
                                {row.daysSinceLastSale}d ago
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 font-sans">Never Sold</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-[11px] text-slate-700">
                        <div>
                          In: <strong>{row.purchasesInQty}</strong> · Out:{' '}
                          <strong>{row.salesOutQty}</strong>
                        </div>
                        <div className="text-slate-500">
                          Adj: {row.adjustmentsNetQty} · Trf: {row.transfersCount} · Turnover:{' '}
                          {row.turnoverRatioPct}%
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] font-bold ${statusStyle.box}`}
                        >
                          <span className={`w-2 h-2 rounded-full ${statusStyle.dot}`} />
                          <span>{row.statusLabel}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1 max-w-xs">
                          {row.statusReason}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
