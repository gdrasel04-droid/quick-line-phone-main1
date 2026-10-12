import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Product, ProductIMEI } from '../../../types';
import { useStorage } from '../../../hooks/useStorage';
import { formatBHD } from '../../../services/storage';
import { Search, Barcode, Smartphone, Headphones, Wrench, Layers, Tag, CheckCircle2, AlertCircle } from 'lucide-react';

interface POSProductGridProps {
  onAddToCart: (product: Product, specificImei?: string) => void;
  onOpenImeiSelector: (product: Product) => void;
}

export const POSProductGrid: React.FC<POSProductGridProps> = ({
  onAddToCart,
  onOpenImeiSelector,
}) => {
  const { state } = useStorage();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedBrand, setSelectedBrand] = useState<string>('all');
  const [scanAlert, setScanAlert] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Global hotkey: F1 to focus search / barcode
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F1') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Clear scan alert after 3.5 seconds
  useEffect(() => {
    if (!scanAlert) return;
    const timer = setTimeout(() => setScanAlert(null), 3500);
    return () => clearTimeout(timer);
  }, [scanAlert]);

  // Unique list of brands in catalog
  const availableBrands = useMemo(() => {
    const brands = new Set<string>();
    state.products.forEach((p) => {
      if (p.brand) brands.add(p.brand);
    });
    return Array.from(brands).sort();
  }, [state.products]);

  // Filtered products list
  const filteredProducts = useMemo(() => {
    return state.products.filter((product) => {
      const matchCategory = selectedCategory === 'all' || product.category === selectedCategory;
      const matchBrand =
        selectedBrand === 'all' ||
        (product.brand && product.brand.toLowerCase() === selectedBrand.toLowerCase());
      const q = searchTerm.toLowerCase().trim();

      const matchQuery =
        !q ||
        (product.name && product.name.toLowerCase().includes(q)) ||
        (product.code && product.code.toLowerCase().includes(q)) ||
        (product.sku && product.sku.toLowerCase().includes(q)) ||
        (product.barcode && product.barcode.includes(q)) ||
        (product.brand && product.brand.toLowerCase().includes(q)) ||
        (product.model && product.model.toLowerCase().includes(q));

      return matchCategory && matchBrand && matchQuery;
    });
  }, [state.products, selectedCategory, selectedBrand, searchTerm]);

  // Fast Barcode Scanner or direct IMEI Enter handler
  const handleBarcodeOrImeiSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const query = searchTerm.trim();
    if (!query) return;

    // 1. Direct IMEI Match Check (15 digits or matches product_imei)
    const matchedImeiRecord = state.product_imei.find(
      (pi) => pi.imei1 === query || pi.imei2 === query
    );

    if (matchedImeiRecord) {
      if (matchedImeiRecord.status === 'sold') {
        setScanAlert({
          type: 'error',
          message: `⚠️ IMEI ${query} has already been SOLD on Invoice ${matchedImeiRecord.soldInvoiceNo || 'N/A'}!`,
        });
        setSearchTerm('');
        return;
      }

      // Find the catalog product corresponding to this IMEI phone
      const matchedProd = state.products.find(
        (p) =>
          p.name.toLowerCase().includes(matchedImeiRecord.model.toLowerCase()) ||
          matchedImeiRecord.model.toLowerCase().includes(p.name.toLowerCase()) ||
          (p.brand.toLowerCase() === matchedImeiRecord.brand.toLowerCase() && p.hasImei)
      );

      if (matchedProd) {
        onAddToCart(matchedProd, matchedImeiRecord.imei1);
        setScanAlert({
          type: 'success',
          message: `Phone added with scanned IMEI: ${matchedImeiRecord.model} (${matchedImeiRecord.imei1})`,
        });
        setSearchTerm('');
        return;
      }
    }

    // 2. Barcode or SKU match in products catalog
    const matchedProduct = state.products.find(
      (p) =>
        (p.barcode && p.barcode === query) ||
        p.code.toLowerCase() === query.toLowerCase() ||
        (p.sku && p.sku.toLowerCase() === query.toLowerCase())
    );

    if (matchedProduct) {
      if (matchedProduct.stock <= 0 && matchedProduct.category !== 'services') {
        setScanAlert({
          type: 'error',
          message: `⚠️ Item "${matchedProduct.name}" is OUT OF STOCK.`,
        });
        return;
      }

      if (matchedProduct.hasImei) {
        // Open IMEI picker
        onOpenImeiSelector(matchedProduct);
        setScanAlert({
          type: 'success',
          message: `Scanned ${matchedProduct.name}. Please confirm IMEI.`,
        });
      } else {
        // Regular item added directly
        onAddToCart(matchedProduct);
        setScanAlert({
          type: 'success',
          message: `Added: ${matchedProduct.name} (+1)`,
        });
      }
      setSearchTerm('');
      return;
    }

    // If single item left in filtered search, add it on enter
    if (filteredProducts.length === 1) {
      const p = filteredProducts[0];
      if (p.hasImei) {
        onOpenImeiSelector(p);
      } else {
        onAddToCart(p);
      }
      setSearchTerm('');
      return;
    }

    setScanAlert({
      type: 'error',
      message: `No product or valid in-stock IMEI found matching "${query}".`,
    });
  };

  const handleProductClick = (product: Product) => {
    if (product.stock <= 0 && product.category !== 'services') {
      setScanAlert({
        type: 'error',
        message: `"${product.name}" is currently out of stock.`,
      });
      return;
    }

    if (product.hasImei) {
      onOpenImeiSelector(product);
    } else {
      onAddToCart(product);
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
      {/* Search, Barcode & Filter Header */}
      <div className="p-4 border-b border-slate-200 bg-slate-50/70 space-y-3">
        {/* Search input with Barcode scan listener */}
        <form onSubmit={handleBarcodeOrImeiSubmit} className="flex items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Scan barcode, enter 15-digit IMEI, SKU, or search item name [Press F1]..."
              className="w-full pl-10 pr-20 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 shadow-2xs"
            />
            {searchTerm ? (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 hover:text-slate-600 bg-slate-100 hover:bg-slate-200 px-1.5 py-0.5 rounded"
              >
                Clear
              </button>
            ) : (
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-mono text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                F1
              </span>
            )}
          </div>

          <button
            type="submit"
            className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shrink-0 flex items-center gap-1.5 shadow-xs transition-colors"
          >
            <Barcode className="w-4 h-4" />
            <span className="hidden sm:inline">Scan / Enter</span>
          </button>
        </form>

        {/* Scan feedback alert banner */}
        {scanAlert && (
          <div
            className={`p-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 animate-in fade-in slide-in-from-top-1 ${
              scanAlert.type === 'error'
                ? 'bg-rose-50 border border-rose-200 text-rose-800'
                : 'bg-emerald-50 border border-emerald-200 text-emerald-800'
            }`}
          >
            {scanAlert.type === 'error' ? (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            )}
            <span>{scanAlert.message}</span>
          </div>
        )}

        {/* Category Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
          {[
            { id: 'all', label: 'All Items', icon: Layers },
            { id: 'phones', label: 'Mobile Phones', icon: Smartphone },
            { id: 'accessories', label: 'Accessories', icon: Headphones },
            { id: 'spare_parts', label: 'Spare Parts', icon: Wrench },
            { id: 'services', label: 'Services', icon: Tag },
          ].map((cat) => {
            const Icon = cat.icon;
            const isSelected = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-all text-xs ${
                  isSelected
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{cat.label}</span>
              </button>
            );
          })}

          {/* Brand select if multiple brands */}
          {availableBrands.length > 0 && (
            <select
              value={selectedBrand}
              onChange={(e) => setSelectedBrand(e.target.value)}
              className="ml-auto px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-700 font-semibold focus:outline-none"
            >
              <option value="all">All Brands</option>
              {availableBrands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Products Grid */}
      <div className="flex-1 overflow-y-auto p-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
          {filteredProducts.map((product) => {
            const isOutOfStock = product.stock <= 0 && product.category !== 'services';
            const isLowStock = product.stock <= product.reorderLevel && product.category !== 'services';

            return (
              <button
                key={product.id}
                type="button"
                onClick={() => handleProductClick(product)}
                disabled={isOutOfStock}
                className={`p-3.5 rounded-xl border text-left flex flex-col justify-between transition-all group relative ${
                  isOutOfStock
                    ? 'border-slate-200 bg-slate-50/70 opacity-60 cursor-not-allowed'
                    : 'border-slate-200 hover:border-blue-500 bg-white hover:shadow-md active:scale-98'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-1 text-[11px]">
                    <span className="font-bold text-blue-700 uppercase tracking-wide">
                      {product.brand}
                    </span>
                    {product.hasImei && (
                      <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 text-[10px] font-bold">
                        IMEI
                      </span>
                    )}
                  </div>
                  <div className="font-bold text-xs text-slate-900 line-clamp-2 leading-snug group-hover:text-blue-600">
                    {product.name}
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono mt-1">
                    {product.code}
                    {product.barcode && ` • ${product.barcode}`}
                  </div>
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between">
                  <div className="font-mono font-black text-sm text-slate-900">
                    {formatBHD(product.sellingPrice)}
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      isOutOfStock
                        ? 'bg-rose-100 text-rose-700'
                        : isLowStock
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {product.category === 'services' ? 'Service' : `${product.stock} in stock`}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {filteredProducts.length === 0 && (
          <div className="h-64 flex flex-col items-center justify-center text-slate-400 text-xs">
            <Search className="w-8 h-8 text-slate-300 mb-2" />
            <span className="font-semibold text-slate-600">No products match your search or filter</span>
            <span className="text-[11px] text-slate-400 mt-1">Try another brand, category, or clear search</span>
          </div>
        )}
      </div>
    </div>
  );
};
