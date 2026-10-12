import React, { useState, useMemo } from 'react';
import {
  Wrench,
  Search,
  X,
  Plus,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Check,
  ExternalLink,
  MapPin,
  Package,
} from 'lucide-react';
import { Product } from '../../../types';
import { formatBHD } from '../../../services/storage';
import {
  isSparePartProduct,
  getSparePartSubcategory,
} from '../../Inventory/components/SparePartsView';

interface SparePartsCatalogModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  onSelectPart?: (product: Product) => void;
  onNavigateToInventorySpareParts?: () => void;
}

export const SparePartsCatalogModal: React.FC<SparePartsCatalogModalProps> = ({
  isOpen,
  onClose,
  products,
  onSelectPart,
  onNavigateToInventorySpareParts,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [stockStatusFilter, setStockStatusFilter] = useState<'all' | 'in_stock' | 'low_stock' | 'out_of_stock'>('all');

  const allSpareParts = useMemo(() => {
    return products.filter(isSparePartProduct);
  }, [products]);

  const filteredSpareParts = useMemo(() => {
    return allSpareParts.filter((p) => {
      const stock = p.quantity ?? p.stock ?? 0;
      const minStock = p.minimumStock ?? p.reorderLevel ?? 2;

      if (stockStatusFilter === 'in_stock' && stock <= minStock) return false;
      if (stockStatusFilter === 'low_stock' && (stock <= 0 || stock > minStock)) return false;
      if (stockStatusFilter === 'out_of_stock' && stock > 0) return false;

      if (categoryFilter !== 'all') {
        const sub = getSparePartSubcategory(p);
        if (sub.key !== categoryFilter) return false;
      }

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        const nameMatch = p.name.toLowerCase().includes(q);
        const skuMatch = (p.sku || p.code || '').toLowerCase().includes(q);
        const barcodeMatch = (p.barcode || '').toLowerCase().includes(q);
        const brandMatch = (p.brand || '').toLowerCase().includes(q);
        const modelMatch = (p.model || '').toLowerCase().includes(q);
        if (!nameMatch && !skuMatch && !barcodeMatch && !brandMatch && !modelMatch) {
          return false;
        }
      }

      return true;
    });
  }, [allSpareParts, searchTerm, categoryFilter, stockStatusFilter]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto animate-in fade-in">
      <div className="bg-white rounded-2xl max-w-4xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="p-4 sm:p-5 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-500/20 border border-purple-400/30 flex items-center justify-center text-purple-300">
              <Wrench className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-base text-white">Spare Parts Inventory &amp; Stock</h3>
                <span className="bg-purple-500/30 text-purple-200 text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border border-purple-400/30">
                  {allSpareParts.length} SKUs Live
                </span>
              </div>
              <p className="text-xs text-slate-300">
                Connected directly to shop inventory. Stock decrements when assigned to repair tickets.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onNavigateToInventorySpareParts && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigateToInventorySpareParts();
                }}
                className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 transition-colors"
                title="Open full Inventory module"
              >
                <ExternalLink className="w-3.5 h-3.5 text-purple-400" />
                <span>Open in Inventory</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800/80 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="p-4 bg-slate-50 border-b border-slate-200 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="relative sm:col-span-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search part name, SKU, brand..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-purple-500 focus:outline-none"
              />
            </div>

            <div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-purple-500 focus:outline-none"
              >
                <option value="all">All Spare Categories</option>
                <option value="screens">Screens &amp; Displays</option>
                <option value="batteries">Batteries</option>
                <option value="charging_ports">Charging Ports</option>
                <option value="cameras">Cameras</option>
                <option value="speakers">Speakers &amp; Audio</option>
                <option value="flex_cables">Flex Cables</option>
                <option value="housing">Housing &amp; Glass</option>
                <option value="others">Other Parts</option>
              </select>
            </div>

            <div>
              <select
                value={stockStatusFilter}
                onChange={(e) => setStockStatusFilter(e.target.value as any)}
                className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-purple-500 focus:outline-none"
              >
                <option value="all">All Stock Statuses</option>
                <option value="in_stock">In Stock (Ready)</option>
                <option value="low_stock">Low Stock (≤ Reorder Level)</option>
                <option value="out_of_stock">Out of Stock</option>
              </select>
            </div>
          </div>
        </div>

        {/* Spare Parts Table */}
        <div className="flex-1 overflow-y-auto p-4">
          <div className="border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold text-[11px]">
                  <th className="p-3">Spare Part Name</th>
                  <th className="p-3">SKU / Code</th>
                  <th className="p-3">Brand</th>
                  <th className="p-3">Category</th>
                  <th className="p-3 text-center">Available Stock</th>
                  <th className="p-3 text-right">Cost Price</th>
                  <th className="p-3 text-right">Selling Price</th>
                  <th className="p-3 text-center">Status</th>
                  {onSelectPart && <th className="p-3 text-center w-24">Select</th>}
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
                    <tr key={part.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="p-3">
                        <div className="font-bold text-slate-800">{part.name}</div>
                        {part.model && (
                          <div className="text-[10px] text-slate-500 font-medium">{part.model}</div>
                        )}
                        {part.location && (
                          <div className="inline-flex items-center gap-1 text-[10px] text-slate-400 mt-0.5">
                            <MapPin className="w-2.5 h-2.5" />
                            {part.location}
                          </div>
                        )}
                      </td>
                      <td className="p-3 font-mono text-xs font-semibold text-slate-700">
                        {part.sku || part.code || 'N/A'}
                      </td>
                      <td className="p-3">
                        <span className="font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded text-[11px]">
                          {part.brand || 'Generic'}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className="font-medium text-purple-800 bg-purple-50 px-2 py-0.5 rounded-full text-[11px] border border-purple-200">
                          {subcategory.label}
                        </span>
                      </td>
                      <td className="p-3 text-center">
                        <span
                          className={`font-mono font-bold text-xs px-2 py-0.5 rounded-md ${
                            isOutOfStock
                              ? 'bg-rose-100 text-rose-800'
                              : isLowStock
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-emerald-100 text-emerald-900'
                          }`}
                        >
                          {stock} pcs
                        </span>
                      </td>
                      <td className="p-3 text-right font-mono text-slate-700">
                        {formatBHD(costPrice)}
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-slate-900">
                        {formatBHD(sellingPrice)}
                      </td>
                      <td className="p-3 text-center">
                        {isOutOfStock ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                            <AlertCircle className="w-3 h-3 text-rose-600" />
                            Out of Stock
                          </span>
                        ) : isLowStock ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900">
                            <AlertTriangle className="w-3 h-3 text-amber-700" />
                            Low Stock
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            In Stock
                          </span>
                        )}
                      </td>
                      {onSelectPart && (
                        <td className="p-3 text-center">
                          <button
                            type="button"
                            disabled={isOutOfStock}
                            onClick={() => {
                              onSelectPart(part);
                              onClose();
                            }}
                            className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-700 disabled:opacity-40 disabled:hover:bg-purple-600 text-white font-bold text-[11px] transition-colors"
                          >
                            Select
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {filteredSpareParts.length === 0 && (
              <div className="py-10 text-center text-slate-400">
                <Package className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-xs font-semibold text-slate-600">No spare parts found</p>
                <p className="text-[11px] text-slate-400">Try adjusting your search criteria</p>
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs">
          <span className="text-slate-500 text-[11px]">
            Showing {filteredSpareParts.length} of {allSpareParts.length} inventory spare parts
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded-xl transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
