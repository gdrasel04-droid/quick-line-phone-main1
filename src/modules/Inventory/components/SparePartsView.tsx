import React, { useState, useMemo } from 'react';
import {
  Wrench,
  Search,
  Plus,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  SlidersHorizontal,
  Edit2,
  Trash2,
  ArrowUpDown,
  Layers,
  Boxes,
  Package,
  Sparkles,
  MapPin,
  ExternalLink,
  ShieldAlert,
} from 'lucide-react';
import { Product } from '../../../types';
import { formatBHD } from '../../../services/storage';
import { PortalActionMenu } from '../../../components/common/PortalActionMenu';

export interface SparePartsViewProps {
  products: Product[];
  onAddSparePart: () => void;
  onEditProduct: (product: Product) => void;
  onAdjustStock: (product: Product) => void;
  onDeleteProduct: (product: Product) => void;
  onNavigateToRepairs?: () => void;
}

// Subcategory detector for spare parts based on name, model, and category
export const getSparePartSubcategory = (p: Product): { key: string; label: string } => {
  const text = `${p.name} ${p.model || ''} ${p.sku || ''} ${p.category || ''}`.toLowerCase();
  if (text.includes('screen') || text.includes('display') || text.includes('oled') || text.includes('lcd') || text.includes('glass')) {
    return { key: 'screens', label: 'Screens & Displays' };
  }
  if (text.includes('bat') || text.includes('battery') || text.includes('mah')) {
    return { key: 'batteries', label: 'Batteries' };
  }
  if (text.includes('port') || text.includes('charging') || text.includes('dock') || text.includes('sub-board') || text.includes('usb')) {
    return { key: 'charging_ports', label: 'Charging Ports' };
  }
  if (text.includes('cam') || text.includes('lens')) {
    return { key: 'cameras', label: 'Cameras & Lenses' };
  }
  if (text.includes('speaker') || text.includes('buzzer') || text.includes('earpiece') || text.includes('audio') || text.includes('mic')) {
    return { key: 'speakers', label: 'Speakers & Audio' };
  }
  if (text.includes('flex') || text.includes('ribbon') || text.includes('cable')) {
    return { key: 'flex_cables', label: 'Flex Cables' };
  }
  if (text.includes('housing') || text.includes('back cover') || text.includes('chassis') || text.includes('frame')) {
    return { key: 'housing', label: 'Housing & Glass' };
  }
  return { key: 'others', label: 'Other Spare Parts' };
};

export const isSparePartProduct = (p: Product): boolean => {
  return (
    p.category === 'spare_parts' ||
    p.productType === 'spare_part' ||
    p.categoryId === 'cat_parts' ||
    p.category === 'parts' ||
    (p.category !== 'phones' &&
      p.productType !== 'phone' &&
      !p.hasImei &&
      (p.name.toLowerCase().includes('display') ||
        p.name.toLowerCase().includes('screen') ||
        p.name.toLowerCase().includes('battery') ||
        p.name.toLowerCase().includes('charging port') ||
        p.name.toLowerCase().includes('port flex') ||
        p.name.toLowerCase().includes('camera') ||
        p.name.toLowerCase().includes('speaker') ||
        p.name.toLowerCase().includes('flex cable') ||
        p.name.toLowerCase().includes('housing') ||
        p.name.toLowerCase().includes('back glass')))
  );
};

export const SparePartsView: React.FC<SparePartsViewProps> = ({
  products,
  onAddSparePart,
  onEditProduct,
  onAdjustStock,
  onDeleteProduct,
  onNavigateToRepairs,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [stockStatusFilter, setStockStatusFilter] = useState<'all' | 'in_stock' | 'low_stock' | 'out_of_stock'>('all');
  const [brandFilter, setBrandFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<string>('name_asc');

  // Filter only spare parts from the unified inventory dataset
  const allSpareParts = useMemo(() => {
    return products.filter(isSparePartProduct);
  }, [products]);

  // Extract unique brands for brand filter
  const availableBrands = useMemo(() => {
    const brands = new Set<string>();
    allSpareParts.forEach((p) => {
      if (p.brand && p.brand.trim()) {
        brands.add(p.brand.trim());
      }
    });
    return Array.from(brands).sort();
  }, [allSpareParts]);

  // Filtered and sorted spare parts
  const filteredSpareParts = useMemo(() => {
    return allSpareParts
      .filter((p) => {
        const stock = p.quantity ?? p.stock ?? 0;
        const minStock = p.minimumStock ?? p.reorderLevel ?? 2;

        // Stock status filter
        if (stockStatusFilter === 'in_stock' && stock <= minStock) return false;
        if (stockStatusFilter === 'low_stock' && (stock <= 0 || stock > minStock)) return false;
        if (stockStatusFilter === 'out_of_stock' && stock > 0) return false;

        // Category filter
        if (categoryFilter !== 'all') {
          const sub = getSparePartSubcategory(p);
          if (sub.key !== categoryFilter) return false;
        }

        // Brand filter
        if (brandFilter !== 'all' && p.brand !== brandFilter) return false;

        // Search filter
        if (searchTerm.trim()) {
          const q = searchTerm.toLowerCase().trim();
          const nameMatch = p.name.toLowerCase().includes(q);
          const skuMatch = (p.sku || p.code || '').toLowerCase().includes(q);
          const barcodeMatch = (p.barcode || '').toLowerCase().includes(q);
          const brandMatch = (p.brand || '').toLowerCase().includes(q);
          const modelMatch = (p.model || '').toLowerCase().includes(q);
          const locMatch = (p.location || '').toLowerCase().includes(q);
          const supplierMatch = (p.supplier || p.supplierName || '').toLowerCase().includes(q);

          if (!nameMatch && !skuMatch && !barcodeMatch && !brandMatch && !modelMatch && !locMatch && !supplierMatch) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        const stockA = a.quantity ?? a.stock ?? 0;
        const stockB = b.quantity ?? b.stock ?? 0;
        const costA = a.purchasePrice ?? a.costPrice ?? 0;
        const costB = b.purchasePrice ?? b.costPrice ?? 0;
        const priceA = a.sellingPrice ?? 0;
        const priceB = b.sellingPrice ?? 0;

        switch (sortBy) {
          case 'name_asc':
            return a.name.localeCompare(b.name);
          case 'name_desc':
            return b.name.localeCompare(a.name);
          case 'stock_desc':
            return stockB - stockA;
          case 'stock_asc':
            return stockA - stockB;
          case 'price_desc':
            return priceB - priceA;
          case 'price_asc':
            return priceA - priceB;
          case 'cost_desc':
            return costB - costA;
          case 'cost_asc':
            return costA - costB;
          case 'value_desc':
            return costB * stockB - costA * stockA;
          default:
            return 0;
        }
      });
  }, [allSpareParts, searchTerm, categoryFilter, stockStatusFilter, brandFilter, sortBy]);

  // Aggregate Metrics & KPIs
  const totalPartsCount = allSpareParts.length;
  const totalUnitsInStock = useMemo(() => {
    return allSpareParts.reduce((sum, p) => sum + (p.quantity ?? p.stock ?? 0), 0);
  }, [allSpareParts]);

  const lowStockCount = useMemo(() => {
    return allSpareParts.filter((p) => {
      const stock = p.quantity ?? p.stock ?? 0;
      const min = p.minimumStock ?? p.reorderLevel ?? 2;
      return stock > 0 && stock <= min;
    }).length;
  }, [allSpareParts]);

  const outOfStockCount = useMemo(() => {
    return allSpareParts.filter((p) => (p.quantity ?? p.stock ?? 0) <= 0).length;
  }, [allSpareParts]);

  const totalCostValuation = useMemo(() => {
    return allSpareParts.reduce((sum, p) => {
      const stock = p.quantity ?? p.stock ?? 0;
      const cost = p.purchasePrice ?? p.costPrice ?? 0;
      return sum + cost * stock;
    }, 0);
  }, [allSpareParts]);

  const totalRetailValuation = useMemo(() => {
    return allSpareParts.reduce((sum, p) => {
      const stock = p.quantity ?? p.stock ?? 0;
      const price = p.sellingPrice ?? 0;
      return sum + price * stock;
    }, 0);
  }, [allSpareParts]);

  return (
    <div className="space-y-4">
      {/* Top Banner / Actions Header */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white rounded-2xl p-5 border border-slate-800 shadow-md">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-purple-600/30 border border-purple-400/30 flex items-center justify-center text-purple-300 shadow-inner">
              <Wrench className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-black tracking-tight text-white">
                  Spare Parts Management
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-bold bg-purple-500/20 text-purple-200 border border-purple-400/30">
                  {totalPartsCount} SKUs Registered
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                Live inventory items used for mobile device repairs. Stock quantities and costs synchronize automatically across Inventory and Repair tickets.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {onNavigateToRepairs && (
              <button
                type="button"
                onClick={onNavigateToRepairs}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 text-slate-200 text-xs font-bold border border-slate-700 transition-colors"
                title="Go to Repair Management"
              >
                <ExternalLink className="w-3.5 h-3.5 text-purple-400" />
                <span>Go to Repairs</span>
              </button>
            )}

            <button
              type="button"
              onClick={onAddSparePart}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold shadow-md shadow-purple-600/20 transition-all active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>Add Spare Part</span>
            </button>
          </div>
        </div>

        {/* Quick KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 mt-5 pt-4 border-t border-slate-800/80">
          <div className="bg-slate-800/50 p-3 rounded-xl border border-slate-700/60">
            <span className="text-[11px] text-slate-400 block font-medium">Spare Parts SKUs</span>
            <span className="text-base font-bold font-mono text-white mt-0.5 block">{totalPartsCount}</span>
          </div>

          <div className="bg-slate-800/50 p-3 rounded-xl border border-slate-700/60">
            <span className="text-[11px] text-slate-400 block font-medium">Available Units</span>
            <span className="text-base font-bold font-mono text-emerald-400 mt-0.5 block">{totalUnitsInStock} pcs</span>
          </div>

          <button
            type="button"
            onClick={() => setStockStatusFilter(stockStatusFilter === 'low_stock' ? 'all' : 'low_stock')}
            className={`p-3 rounded-xl border text-left transition-all ${
              stockStatusFilter === 'low_stock'
                ? 'bg-amber-950/60 border-amber-500/80 ring-2 ring-amber-400/40'
                : 'bg-slate-800/50 border-slate-700/60 hover:border-amber-500/40'
            }`}
          >
            <span className="text-[11px] text-amber-300 flex items-center justify-between font-medium">
              <span>Low Stock Alerts</span>
              <AlertTriangle className="w-3 h-3 text-amber-400" />
            </span>
            <span className="text-base font-bold font-mono text-amber-300 mt-0.5 block">
              {lowStockCount} <span className="text-[10px] font-normal text-amber-400/80">items</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => setStockStatusFilter(stockStatusFilter === 'out_of_stock' ? 'all' : 'out_of_stock')}
            className={`p-3 rounded-xl border text-left transition-all ${
              stockStatusFilter === 'out_of_stock'
                ? 'bg-rose-950/60 border-rose-500/80 ring-2 ring-rose-400/40'
                : 'bg-slate-800/50 border-slate-700/60 hover:border-rose-500/40'
            }`}
          >
            <span className="text-[11px] text-rose-300 flex items-center justify-between font-medium">
              <span>Out of Stock</span>
              <AlertCircle className="w-3 h-3 text-rose-400" />
            </span>
            <span className="text-base font-bold font-mono text-rose-300 mt-0.5 block">
              {outOfStockCount} <span className="text-[10px] font-normal text-rose-400/80">items</span>
            </span>
          </button>

          <div className="bg-slate-800/50 p-3 rounded-xl border border-slate-700/60">
            <span className="text-[11px] text-slate-400 block font-medium">Total Cost Value</span>
            <span className="text-base font-bold font-mono text-purple-300 mt-0.5 block">{formatBHD(totalCostValuation)}</span>
          </div>

          <div className="bg-slate-800/50 p-3 rounded-xl border border-slate-700/60">
            <span className="text-[11px] text-slate-400 block font-medium">Selling Value</span>
            <span className="text-base font-bold font-mono text-blue-300 mt-0.5 block">{formatBHD(totalRetailValuation)}</span>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row items-center gap-3">
          {/* Search Input */}
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by part name, SKU/code, barcode, brand, model, location..."
              className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-purple-500 focus:outline-none"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            )}
          </div>

          {/* Category Filter */}
          <div className="w-full md:w-auto">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full md:w-auto px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white text-slate-700 font-semibold focus:ring-2 focus:ring-purple-500 focus:outline-none"
            >
              <option value="all">All Categories</option>
              <option value="screens">Screens & Displays</option>
              <option value="batteries">Batteries</option>
              <option value="charging_ports">Charging Ports</option>
              <option value="cameras">Cameras & Lenses</option>
              <option value="speakers">Speakers & Audio</option>
              <option value="flex_cables">Flex Cables</option>
              <option value="housing">Housing & Glass</option>
              <option value="others">Other Spare Parts</option>
            </select>
          </div>

          {/* Stock Status Filter */}
          <div className="w-full md:w-auto">
            <select
              value={stockStatusFilter}
              onChange={(e) => setStockStatusFilter(e.target.value as any)}
              className="w-full md:w-auto px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white text-slate-700 font-semibold focus:ring-2 focus:ring-purple-500 focus:outline-none"
            >
              <option value="all">All Stock Statuses</option>
              <option value="in_stock">In Stock (Healthy)</option>
              <option value="low_stock">Low Stock (≤ Reorder Level)</option>
              <option value="out_of_stock">Out of Stock (0 units)</option>
            </select>
          </div>

          {/* Brand Filter */}
          {availableBrands.length > 0 && (
            <div className="w-full md:w-auto">
              <select
                value={brandFilter}
                onChange={(e) => setBrandFilter(e.target.value)}
                className="w-full md:w-auto px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white text-slate-700 font-semibold focus:ring-2 focus:ring-purple-500 focus:outline-none"
              >
                <option value="all">All Brands</option>
                {availableBrands.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Sort By */}
          <div className="w-full md:w-auto flex items-center gap-1.5 bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-1.5">
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="text-xs bg-transparent font-semibold text-slate-700 focus:outline-none cursor-pointer w-full"
            >
              <option value="name_asc">Name (A-Z)</option>
              <option value="name_desc">Name (Z-A)</option>
              <option value="stock_desc">Stock: High to Low</option>
              <option value="stock_asc">Stock: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="cost_desc">Cost: High to Low</option>
              <option value="value_desc">Stock Value: Highest</option>
            </select>
          </div>
        </div>

        {/* Quick Category Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-1 pb-0.5 text-xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-1 shrink-0">
            Quick Filter:
          </span>
          {[
            { id: 'all', label: 'All Parts' },
            { id: 'screens', label: 'Screens' },
            { id: 'batteries', label: 'Batteries' },
            { id: 'charging_ports', label: 'Charging Ports' },
            { id: 'cameras', label: 'Cameras' },
            { id: 'speakers', label: 'Audio / Speakers' },
            { id: 'flex_cables', label: 'Flex Cables' },
            { id: 'housing', label: 'Housing' },
          ].map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                categoryFilter === cat.id
                  ? 'bg-purple-600 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {cat.label}
            </button>
          ))}

          {(categoryFilter !== 'all' || stockStatusFilter !== 'all' || brandFilter !== 'all' || searchTerm) && (
            <button
              type="button"
              onClick={() => {
                setCategoryFilter('all');
                setStockStatusFilter('all');
                setBrandFilter('all');
                setSearchTerm('');
              }}
              className="text-xs text-rose-600 hover:text-rose-800 font-semibold px-2 py-1 ml-auto shrink-0 hover:underline"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* Spare Parts List Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between flex-wrap gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-800">
              Showing {filteredSpareParts.length} of {allSpareParts.length} spare parts
            </span>
            {stockStatusFilter !== 'all' && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800 uppercase">
                Filter: {stockStatusFilter.replace('_', ' ')}
              </span>
            )}
            {categoryFilter !== 'all' && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 uppercase">
                Category: {categoryFilter.replace('_', ' ')}
              </span>
            )}
          </div>
          <span className="text-[11px] text-slate-500">
            Prices in Bahraini Dinar (BHD) &bull; Synchronized with Repair Tickets
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-600 font-semibold text-[11px]">
                <th className="p-3.5">Spare Part Name</th>
                <th className="p-3.5">SKU / Code</th>
                <th className="p-3.5">Brand</th>
                <th className="p-3.5">Category</th>
                <th className="p-3.5 text-center">Available Stock</th>
                <th className="p-3.5 text-right">Cost Price</th>
                <th className="p-3.5 text-right">Selling Price</th>
                <th className="p-3.5 text-center">Stock Status</th>
                <th className="p-3.5 text-center w-28">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredSpareParts.map((part) => {
                const stock = part.quantity ?? part.stock ?? 0;
                const minStock = part.minimumStock ?? part.reorderLevel ?? 2;
                const costPrice = part.purchasePrice ?? part.costPrice ?? 0;
                const sellingPrice = part.sellingPrice ?? 0;
                const subcategory = getSparePartSubcategory(part);

                const isOutOfStock = stock <= 0;
                const isLowStock = !isOutOfStock && stock <= minStock;

                return (
                  <tr key={part.id} className="hover:bg-slate-50/90 transition-colors">
                    {/* Spare Part Name */}
                    <td className="p-3.5">
                      <div className="font-bold text-slate-900 text-xs">{part.name}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
                        {part.model && (
                          <span className="font-medium text-slate-600">Model: {part.model}</span>
                        )}
                        {part.location && (
                          <span className="inline-flex items-center gap-0.5 text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded text-[10px]">
                            <MapPin className="w-2.5 h-2.5 text-slate-400" />
                            {part.location}
                          </span>
                        )}
                        {part.warranty && (
                          <span className="text-[10px] text-slate-400">
                            Warranty: {part.warranty}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* SKU / Code */}
                    <td className="p-3.5">
                      <span className="font-mono text-xs font-bold text-slate-700 bg-slate-100 px-2 py-1 rounded border border-slate-200 inline-block">
                        {part.sku || part.code || 'N/A'}
                      </span>
                      {part.barcode && (
                        <div className="font-mono text-[10px] text-slate-400 mt-1">
                          Barcode: {part.barcode}
                        </div>
                      )}
                    </td>

                    {/* Brand */}
                    <td className="p-3.5">
                      <span className="font-semibold text-slate-800 bg-slate-100/80 px-2 py-0.5 rounded text-[11px] border border-slate-200">
                        {part.brand || 'Generic'}
                      </span>
                    </td>

                    {/* Category */}
                    <td className="p-3.5">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-purple-50 text-purple-800 border border-purple-200">
                        <Wrench className="w-3 h-3 text-purple-600" />
                        {subcategory.label}
                      </span>
                    </td>

                    {/* Available Stock */}
                    <td className="p-3.5 text-center">
                      <div className="inline-flex flex-col items-center">
                        <span
                          className={`font-mono text-sm font-black px-2 py-0.5 rounded-lg ${
                            isOutOfStock
                              ? 'bg-rose-100 text-rose-800'
                              : isLowStock
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-emerald-100 text-emerald-900'
                          }`}
                        >
                          {stock} pcs
                        </span>
                        <span className="text-[10px] text-slate-400 mt-0.5">
                          Min: {minStock} pcs
                        </span>
                      </div>
                    </td>

                    {/* Cost Price */}
                    <td className="p-3.5 text-right font-mono font-medium text-slate-700">
                      <div>{formatBHD(costPrice)}</div>
                      <span className="text-[10px] text-slate-400">Cost/Unit</span>
                    </td>

                    {/* Selling Price */}
                    <td className="p-3.5 text-right font-mono">
                      <div className="font-bold text-slate-900 text-xs">{formatBHD(sellingPrice)}</div>
                      {sellingPrice > costPrice && costPrice > 0 && (
                        <span className="text-[10px] text-emerald-600 font-semibold">
                          +{Math.round(((sellingPrice - costPrice) / costPrice) * 100)}% margin
                        </span>
                      )}
                    </td>

                    {/* Low Stock status */}
                    <td className="p-3.5 text-center">
                      {isOutOfStock ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                          <AlertCircle className="w-3 h-3 text-rose-600" />
                          <span>Out of Stock</span>
                        </span>
                      ) : isLowStock ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                          <AlertTriangle className="w-3 h-3 text-amber-700" />
                          <span>Low Stock (≤{minStock})</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          <span>In Stock</span>
                        </span>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="p-3.5 text-center">
                      <div className="flex items-center justify-center">
                        <PortalActionMenu
                          buttonTitle="Spare Part Actions (Adjust, Edit, Delete)"
                          header={{
                            title: part.name,
                            badge: `${part.stock} pcs`,
                          }}
                          items={[
                            {
                              id: 'adjust',
                              label: 'Adjust Stock',
                              sublabel: 'Quick stock adjustment',
                              icon: <SlidersHorizontal className="w-3.5 h-3.5" />,
                              tone: 'teal',
                              onClick: () => onAdjustStock(part),
                            },
                            {
                              id: 'edit',
                              label: 'Edit Spare Part',
                              sublabel: 'Details & pricing',
                              icon: <Edit2 className="w-3.5 h-3.5" />,
                              tone: 'blue',
                              onClick: () => onEditProduct(part),
                            },
                            {
                              id: 'delete',
                              label: 'Delete Spare Part',
                              icon: <Trash2 className="w-3.5 h-3.5" />,
                              tone: 'rose',
                              dividerBefore: true,
                              onClick: () => onDeleteProduct(part),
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

          {filteredSpareParts.length === 0 && (
            <div className="py-12 px-4 text-center">
              <Package className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <h4 className="font-bold text-slate-700 text-sm">No spare parts match your filters</h4>
              <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                Try adjusting your search query, clearing category or stock status filters, or add a new spare part to inventory.
              </p>
              <div className="mt-4 flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setCategoryFilter('all');
                    setStockStatusFilter('all');
                    setBrandFilter('all');
                  }}
                  className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl"
                >
                  Clear Filters
                </button>
                <button
                  type="button"
                  onClick={onAddSparePart}
                  className="px-3.5 py-1.5 text-xs font-bold text-white bg-purple-600 hover:bg-purple-700 rounded-xl shadow-xs"
                >
                  Add Spare Part
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
