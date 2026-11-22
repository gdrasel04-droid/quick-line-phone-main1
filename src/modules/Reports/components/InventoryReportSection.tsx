import React, { useState, useMemo } from 'react';
import {
  Package,
  Layers,
  AlertTriangle,
  XCircle,
  TrendingUp,
  Search,
  CheckCircle2,
  DollarSign,
  Boxes,
} from 'lucide-react';
import { Product } from '../../../types';
import { useStorage } from '../../../hooks/useStorage';

interface InventoryReportSectionProps {
  products: Product[];
  formatBHD: (val: number) => string;
}

export const InventoryReportSection: React.FC<InventoryReportSectionProps> = ({
  products,
  formatBHD,
}) => {
  const { storage } = useStorage();
  const canViewCostAndProfit = storage.hasSpecialPermission('viewProfitAndCost');
  const [alertFilter, setAlertFilter] = useState<'all' | 'low_stock' | 'out_of_stock'>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // 1. Core Inventory Metrics (Excluding service items from physical stock units)
  const {
    totalCostValue,
    totalRetailValue,
    totalUnits,
    lowStockProducts,
    outOfStockProducts,
    physicalProducts,
    potentialProfit,
  } = useMemo(() => {
    let costVal = 0;
    let retailVal = 0;
    let units = 0;
    const lowStock: Product[] = [];
    const outOfStock: Product[] = [];
    const physical: Product[] = [];

    products.forEach((p) => {
      const stock = p.stock ?? p.quantity ?? 0;
      const cost = p.costPrice ?? p.purchasePrice ?? 0;
      const selling = p.sellingPrice ?? 0;
      const minStock = p.minimumStock ?? p.reorderLevel ?? 5;

      // Valuation
      costVal += cost * stock;
      retailVal += selling * stock;

      if (p.category !== 'services') {
        units += stock;
        physical.push(p);

        if (stock <= 0) {
          outOfStock.push(p);
        } else if (stock <= minStock) {
          lowStock.push(p);
        }
      }
    });

    return {
      totalCostValue: costVal,
      totalRetailValue: retailVal,
      totalUnits: units,
      lowStockProducts: lowStock,
      outOfStockProducts: outOfStock,
      physicalProducts: physical,
      potentialProfit: retailVal - costVal,
    };
  }, [products]);

  // 2. Stock Value by Category
  const categoryBreakdown = useMemo(() => {
    const categoryLabels: Record<string, string> = {
      phones: 'Mobile Phones (Handsets)',
      accessories: 'Accessories & Chargers',
      spare_parts: 'Spare Parts & Screens',
      services: 'Services & Labor',
    };

    const map: Record<
      string,
      { id: string; label: string; count: number; units: number; costValue: number; retailValue: number }
    > = {
      phones: { id: 'phones', label: categoryLabels.phones, count: 0, units: 0, costValue: 0, retailValue: 0 },
      accessories: { id: 'accessories', label: categoryLabels.accessories, count: 0, units: 0, costValue: 0, retailValue: 0 },
      spare_parts: { id: 'spare_parts', label: categoryLabels.spare_parts, count: 0, units: 0, costValue: 0, retailValue: 0 },
      services: { id: 'services', label: categoryLabels.services, count: 0, units: 0, costValue: 0, retailValue: 0 },
    };

    products.forEach((p) => {
      const catKey = (p.category || 'accessories').toLowerCase();
      if (!map[catKey]) {
        map[catKey] = {
          id: catKey,
          label: categoryLabels[catKey] || p.category || catKey.replace(/_/g, ' '),
          count: 0,
          units: 0,
          costValue: 0,
          retailValue: 0,
        };
      }

      const stock = p.stock ?? p.quantity ?? 0;
      const cost = p.costPrice ?? p.purchasePrice ?? 0;
      const selling = p.sellingPrice ?? 0;

      map[catKey].count += 1;
      if (p.category !== 'services') {
        map[catKey].units += stock;
      }
      map[catKey].costValue += cost * stock;
      map[catKey].retailValue += selling * stock;
    });

    return Object.values(map);
  }, [products]);

  // 3. Filtered Stock Alert Items for Table
  const alertItems = useMemo(() => {
    const list = [...outOfStockProducts, ...lowStockProducts];
    const q = searchTerm.toLowerCase().trim();

    return list.filter((p) => {
      const stock = p.stock ?? p.quantity ?? 0;
      const isOut = stock <= 0;
      const isLow = stock > 0 && stock <= (p.minimumStock ?? p.reorderLevel ?? 5);

      if (alertFilter === 'out_of_stock' && !isOut) return false;
      if (alertFilter === 'low_stock' && !isLow) return false;

      if (q) {
        const matchName = p.name.toLowerCase().includes(q);
        const matchSku = p.sku && p.sku.toLowerCase().includes(q);
        const matchBarcode = p.barcode && p.barcode.toLowerCase().includes(q);
        const matchBrand = p.brand && p.brand.toLowerCase().includes(q);
        return matchName || matchSku || matchBarcode || matchBrand;
      }

      return true;
    });
  }, [outOfStockProducts, lowStockProducts, alertFilter, searchTerm]);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* 1. Summary Cards */}
      <div className={`grid grid-cols-1 sm:grid-cols-2 ${canViewCostAndProfit ? 'lg:grid-cols-4' : 'lg:grid-cols-3'} gap-3`}>
        {/* Stock Value at Cost */}
        {canViewCostAndProfit && (
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <div className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
              <span>Stock Value (Cost)</span>
              <Package className="w-4 h-4 text-blue-600" />
            </div>
            <div className="text-2xl font-black text-slate-900 font-mono mt-1">
              {formatBHD(totalCostValue)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Total wholesale purchase valuation
            </div>
          </div>
        )}

        {/* Stock Retail Value */}
        <div className="bg-white p-4 rounded-2xl border border-blue-200 bg-blue-50/20 shadow-xs">
          <div className="text-xs font-bold text-blue-800 uppercase tracking-wider flex items-center justify-between">
            <span>Stock Retail Value</span>
            <DollarSign className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-black text-blue-700 font-mono mt-1">
            {formatBHD(totalRetailValue)}
          </div>
          {canViewCostAndProfit && (
            <div className="text-[11px] text-blue-800 mt-1">
              Potential markup: <strong className="font-mono">{formatBHD(potentialProfit)}</strong> gross profit
            </div>
          )}
        </div>

        {/* Total Stock Quantity */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
            <span>Total Stock Quantity</span>
            <Boxes className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-black text-slate-900 font-mono mt-1">
            {totalUnits.toLocaleString()} <span className="text-sm font-semibold text-slate-500 font-sans">units</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Across {physicalProducts.length} physical catalog products
          </div>
        </div>

        {/* Low Stock & Out of Stock Health */}
        <div className={`p-4 rounded-2xl border shadow-xs ${
          outOfStockProducts.length > 0 || lowStockProducts.length > 0
            ? 'bg-amber-50/30 border-amber-200'
            : 'bg-emerald-50/30 border-emerald-200'
        }`}>
          <div className="text-xs font-bold uppercase tracking-wider flex items-center justify-between text-slate-700">
            <span>Inventory Health</span>
            {outOfStockProducts.length > 0 || lowStockProducts.length > 0 ? (
              <AlertTriangle className="w-4 h-4 text-amber-600" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            )}
          </div>
          <div className="flex items-baseline gap-3 mt-1">
            <div className="text-2xl font-black text-rose-700 font-mono">
              {outOfStockProducts.length} <span className="text-xs font-bold font-sans text-rose-600">Out</span>
            </div>
            <div className="text-2xl font-black text-amber-700 font-mono">
              {lowStockProducts.length} <span className="text-xs font-bold font-sans text-amber-600">Low</span>
            </div>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {outOfStockProducts.length + lowStockProducts.length} items require reordering
          </div>
        </div>
      </div>

      {/* 2. Stock Value by Category Breakdown */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-blue-600" />
              <span>Stock Value by Category</span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {canViewCostAndProfit ? 'Wholesale cost, retail valuation, unit inventory and margin by product category' : 'Retail valuation and unit inventory by product category'}
            </p>
          </div>
          <div className="text-xs font-semibold text-slate-500 font-mono">
            {canViewCostAndProfit ? (
              <>Total Inventory Value: <strong className="text-slate-900">{formatBHD(totalCostValue)}</strong></>
            ) : (
              <>Total Retail Value: <strong className="text-slate-900">{formatBHD(totalRetailValue)}</strong></>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
              <tr>
                <th className="p-3">Category</th>
                <th className="p-3 text-center">SKUs</th>
                <th className="p-3 text-center">In-Stock Units</th>
                {canViewCostAndProfit && <th className="p-3 text-right">Value at Cost</th>}
                <th className="p-3 text-right">Value at Retail</th>
                {canViewCostAndProfit && <th className="p-3 text-right">Potential Profit</th>}
                <th className="p-3 text-right w-44">Share of Inventory</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {categoryBreakdown.map((cat) => {
                const pct = canViewCostAndProfit
                  ? (totalCostValue > 0 ? ((cat.costValue / totalCostValue) * 100).toFixed(1) : '0')
                  : (totalRetailValue > 0 ? ((cat.retailValue / totalRetailValue) * 100).toFixed(1) : '0');
                const profit = cat.retailValue - cat.costValue;

                return (
                  <tr key={cat.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="p-3 font-bold text-slate-900">
                      {cat.label}
                    </td>
                    <td className="p-3 text-center font-mono text-slate-600">
                      {cat.count}
                    </td>
                    <td className="p-3 text-center font-mono font-bold text-slate-800">
                      {cat.id === 'services' ? '—' : `${cat.units.toLocaleString()} pcs`}
                    </td>
                    {canViewCostAndProfit && (
                      <td className="p-3 text-right font-mono font-bold text-slate-900">
                        {formatBHD(cat.costValue)}
                      </td>
                    )}
                    <td className="p-3 text-right font-mono text-blue-700">
                      {formatBHD(cat.retailValue)}
                    </td>
                    {canViewCostAndProfit && (
                      <td className="p-3 text-right font-mono text-emerald-700 font-semibold">
                        +{formatBHD(profit)}
                      </td>
                    )}
                    <td className="p-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <span className="font-mono text-[11px] font-bold text-slate-700 w-10 text-right">{pct}%</span>
                        <div className="w-20 bg-slate-100 rounded-full h-2 overflow-hidden">
                          <div
                            className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Low Stock & Out of Stock Items Alert List */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
          <div>
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>Stock Alerts &amp; Reorder Warning List</span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Items at or below designated reorder threshold requiring purchase replenishment
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Filter Pills */}
            <div className="flex items-center bg-white border border-slate-300 rounded-xl p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setAlertFilter('all')}
                className={`px-2.5 py-1 rounded-lg transition-colors ${
                  alertFilter === 'all'
                    ? 'bg-slate-900 text-white font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Alerts ({outOfStockProducts.length + lowStockProducts.length})
              </button>
              <button
                type="button"
                onClick={() => setAlertFilter('low_stock')}
                className={`px-2.5 py-1 rounded-lg transition-colors ${
                  alertFilter === 'low_stock'
                    ? 'bg-amber-600 text-white font-bold'
                    : 'text-amber-800 hover:text-amber-900'
                }`}
              >
                Low Stock ({lowStockProducts.length})
              </button>
              <button
                type="button"
                onClick={() => setAlertFilter('out_of_stock')}
                className={`px-2.5 py-1 rounded-lg transition-colors ${
                  alertFilter === 'out_of_stock'
                    ? 'bg-rose-600 text-white font-bold'
                    : 'text-rose-800 hover:text-rose-900'
                }`}
              >
                Out of Stock ({outOfStockProducts.length})
              </button>
            </div>

            {/* Local Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search product, SKU..."
                className="pl-8 pr-3 py-1.5 border border-slate-300 rounded-xl text-xs bg-white placeholder:text-slate-400 focus:ring-1 focus:ring-blue-500 focus:outline-none w-48"
              />
            </div>
          </div>
        </div>

        {alertItems.length === 0 ? (
          <div className="py-12 text-center text-slate-400 text-xs">
            {searchTerm
              ? 'No alert products matched your search query.'
              : 'All physical items are adequately stocked above reorder levels.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
                <tr>
                  <th className="p-3">Product Description</th>
                  <th className="p-3">SKU / Barcode</th>
                  <th className="p-3">Category</th>
                  <th className="p-3 text-center">Current Stock</th>
                  <th className="p-3 text-center">Reorder Level</th>
                  {canViewCostAndProfit && <th className="p-3 text-right">Cost Price</th>}
                  <th className="p-3 text-right">Selling Price</th>
                  <th className="p-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {alertItems.map((prod) => {
                  const stock = prod.stock ?? prod.quantity ?? 0;
                  const isOut = stock <= 0;
                  const reorder = prod.minimumStock ?? prod.reorderLevel ?? 5;

                  return (
                    <tr key={prod.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="p-3 font-medium text-slate-900 max-w-[280px]">
                        <div className="font-bold text-slate-900 truncate" title={prod.name}>
                          {prod.name}
                        </div>
                        {prod.brand && (
                          <div className="text-[10px] text-slate-400">{prod.brand}</div>
                        )}
                      </td>
                      <td className="p-3 font-mono text-slate-600 whitespace-nowrap">
                        {prod.sku || prod.barcode || '—'}
                      </td>
                      <td className="p-3 text-slate-600 capitalize whitespace-nowrap">
                        {(prod.category || '').replace(/_/g, ' ')}
                      </td>
                      <td className="p-3 text-center font-mono font-bold whitespace-nowrap">
                        <span className={isOut ? 'text-rose-700 font-black' : 'text-amber-700'}>
                          {stock} pcs
                        </span>
                      </td>
                      <td className="p-3 text-center font-mono text-slate-500 whitespace-nowrap">
                        {reorder} pcs
                      </td>
                      {canViewCostAndProfit && (
                        <td className="p-3 text-right font-mono text-slate-700 whitespace-nowrap">
                          {formatBHD(prod.costPrice ?? prod.purchasePrice ?? 0)}
                        </td>
                      )}
                      <td className="p-3 text-right font-mono text-blue-700 font-semibold whitespace-nowrap">
                        {formatBHD(prod.sellingPrice ?? 0)}
                      </td>
                      <td className="p-3 text-center whitespace-nowrap">
                        {isOut ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                            <XCircle className="w-3 h-3" />
                            <span>Out of Stock</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                            <AlertTriangle className="w-3 h-3" />
                            <span>Low Stock</span>
                          </span>
                        )}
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
