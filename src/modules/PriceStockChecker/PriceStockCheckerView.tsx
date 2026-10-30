import React, { useState, useMemo, useRef } from 'react';
import {
  Search,
  X,
  Tag,
  Smartphone,
  Boxes,
  Truck,
  Building2,
  Calendar,
  Clock,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Copy,
  Check,
  ExternalLink,
  ShieldCheck,
  TrendingUp,
  MapPin,
  FileText,
  DollarSign,
  Layers,
  ChevronRight,
  Info,
  RefreshCw,
  ShoppingCart,
  Receipt,
  User,
} from 'lucide-react';
import { Product, ProductIMEI, PurchaseOrder, PurchaseItem, ModuleId } from '../../types';
import { useStorage } from '../../hooks/useStorage';
import { formatBHD } from '../../services/storage';

interface PriceStockCheckerViewProps {
  onOpenNewSale?: () => void;
  onNavigate?: (module: ModuleId, tabOrId?: string) => void;
}

interface ProductPurchaseRecord {
  poNumber: string;
  supplierInvoiceNo?: string;
  supplierName: string;
  purchaseDate: string;
  costPrice: number;
  quantity: number;
  paymentStatus?: string;
}

interface DetailedItemResult {
  product: Product;
  imeis: ProductIMEI[];
  recentPurchase?: ProductPurchaseRecord;
  historicalPurchases: ProductPurchaseRecord[];
  inStockCount: number;
  soldCount: number;
  matchedBy: 'name' | 'barcode' | 'sku' | 'imei' | 'brand';
  matchedImei?: ProductIMEI;
}

export const PriceStockCheckerView: React.FC<PriceStockCheckerViewProps> = ({
  onOpenNewSale,
  onNavigate,
}) => {
  const { state, storage } = useStorage();
  const [searchTerm, setSearchTerm] = useState('');
  const [activeCategoryFilter, setActiveCategoryFilter] = useState<string>('all');
  const [stockStatusFilter, setStockStatusFilter] = useState<'all' | 'in_stock' | 'low_stock' | 'out_of_stock'>('all');
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [expandedPurchasesProductId, setExpandedPurchasesProductId] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedText(id);
    setTimeout(() => setCopiedText(null), 2500);
  };

  // Build a lookup map of historical purchases per product ID / SKU
  const purchaseLookupByProduct = useMemo(() => {
    const map = new Map<string, ProductPurchaseRecord[]>();
    const purchases = state.purchases || [];

    purchases.forEach((po) => {
      if (!storage.isItemAccessible(po.shopId)) return;

      const items = Array.isArray(po.items) ? po.items : [];
      items.forEach((it) => {
        const prodKey = it.productId || it.sku || it.barcode || '';
        if (!prodKey) return;

        const record: ProductPurchaseRecord = {
          poNumber: po.purchaseNumber || 'PO-N/A',
          supplierInvoiceNo: po.supplierInvoiceNo || undefined,
          supplierName: po.supplierName || it.supplier || po.supplier || 'Supplier',
          purchaseDate: (po.date || po.createdAt || '').slice(0, 10),
          costPrice: it.costPrice || it.purchasePrice || 0,
          quantity: it.quantity || 1,
          paymentStatus: po.paymentStatus,
        };

        const existing = map.get(prodKey) || [];
        existing.push(record);
        map.set(prodKey, existing);

        // Also index by SKU and barcode if present
        if (it.sku && it.sku !== prodKey) {
          const skuList = map.get(it.sku) || [];
          skuList.push(record);
          map.set(it.sku, skuList);
        }
        if (it.barcode && it.barcode !== prodKey) {
          const bcList = map.get(it.barcode) || [];
          bcList.push(record);
          map.set(it.barcode, bcList);
        }
      });
    });

    // Sort purchases by date descending
    map.forEach((list) => {
      list.sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate));
    });

    return map;
  }, [state.purchases, storage]);

  // Group ProductIMEI records by productId or SKU/barcode
  const imeisByProduct = useMemo(() => {
    const map = new Map<string, ProductIMEI[]>();
    const imeisList = state.product_imei || [];

    imeisList.forEach((imei) => {
      if (!storage.isItemAccessible(imei.shopId)) return;

      const key = imei.productId || imei.sku || imei.barcode || '';
      if (!key) return;

      const existing = map.get(key) || [];
      existing.push(imei);
      map.set(key, existing);
    });

    return map;
  }, [state.product_imei, storage]);

  // Search & Filter Processing
  const searchResults = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const products = state.products || [];
    const allImeis = state.product_imei || [];

    const results: DetailedItemResult[] = [];
    const seenProductIds = new Set<string>();

    products.forEach((product) => {
      if (!storage.isItemAccessible(product.shopId)) return;
      if (product.status === 'archived') return;

      // Category filter
      if (activeCategoryFilter !== 'all' && product.category !== activeCategoryFilter) {
        return;
      }

      // Stock status filter
      const stock = product.stock ?? product.quantity ?? 0;
      const reorder = product.reorderLevel ?? product.minStockAlert ?? product.minimumStock ?? 2;
      const isLow = stock > 0 && stock <= reorder;
      const isOut = stock <= 0;
      const isInStock = stock > reorder;

      if (stockStatusFilter === 'in_stock' && isOut) return;
      if (stockStatusFilter === 'low_stock' && !isLow) return;
      if (stockStatusFilter === 'out_of_stock' && !isOut) return;

      // Get IMEIs linked to this product
      const linkedImeis =
        imeisByProduct.get(product.id) ||
        (product.sku ? imeisByProduct.get(product.sku) : []) ||
        [];

      // Count stock status among IMEIs
      const inStockImeis = linkedImeis.filter((im) => im.status === 'in_stock').length;
      const soldImeis = linkedImeis.filter((im) => im.status === 'sold').length;

      // Check purchase records
      const poHistory =
        purchaseLookupByProduct.get(product.id) ||
        (product.sku ? purchaseLookupByProduct.get(product.sku) : []) ||
        (product.barcode ? purchaseLookupByProduct.get(product.barcode) : []) ||
        [];
      const recentPO = poHistory[0] || undefined;

      // Matching query
      let matchedBy: DetailedItemResult['matchedBy'] = 'name';
      let matchedImei: ProductIMEI | undefined = undefined;
      let isMatch = false;

      if (!q) {
        isMatch = true;
      } else {
        // 1. Check exact or partial IMEI
        const imeiFound = linkedImeis.find(
          (im) =>
            (im.imei1 && im.imei1.toLowerCase().includes(q)) ||
            (im.imei2 && im.imei2.toLowerCase().includes(q)) ||
            (im.serialNumber && im.serialNumber.toLowerCase().includes(q))
        );

        if (imeiFound) {
          isMatch = true;
          matchedBy = 'imei';
          matchedImei = imeiFound;
        } else if (product.barcode && product.barcode.toLowerCase().includes(q)) {
          isMatch = true;
          matchedBy = 'barcode';
        } else if (product.sku && product.sku.toLowerCase().includes(q)) {
          isMatch = true;
          matchedBy = 'sku';
        } else if (product.name && product.name.toLowerCase().includes(q)) {
          isMatch = true;
          matchedBy = 'name';
        } else if (product.brand && product.brand.toLowerCase().includes(q)) {
          isMatch = true;
          matchedBy = 'brand';
        } else if (product.model && product.model.toLowerCase().includes(q)) {
          isMatch = true;
          matchedBy = 'name';
        }
      }

      if (isMatch) {
        seenProductIds.add(product.id);
        results.push({
          product,
          imeis: linkedImeis,
          recentPurchase: recentPO,
          historicalPurchases: poHistory,
          inStockCount: linkedImeis.length > 0 ? inStockImeis : Math.max(0, stock),
          soldCount: linkedImeis.length > 0 ? soldImeis : 0,
          matchedBy,
          matchedImei,
        });
      }
    });

    // If query was typed and an IMEI matches an orphan ProductIMEI (not linked to products table yet)
    if (q) {
      allImeis.forEach((im) => {
        if (!storage.isItemAccessible(im.shopId)) return;
        if (im.productId && seenProductIds.has(im.productId)) return;

        const imeiMatch =
          (im.imei1 && im.imei1.toLowerCase().includes(q)) ||
          (im.imei2 && im.imei2.toLowerCase().includes(q)) ||
          (im.serialNumber && im.serialNumber.toLowerCase().includes(q));

        if (imeiMatch) {
          // Construct synthetic product wrapper for this unlinked IMEI
          const pseudoProduct: Product = {
            id: im.productId || `pseudo_${im.id}`,
            name: im.productName || `${im.brand} ${im.model}`,
            brand: im.brand,
            model: im.model,
            color: im.color,
            storage: im.storage,
            ram: im.ram,
            sku: im.sku,
            barcode: im.barcode,
            costPrice: im.purchasePrice || im.purchaseCost || 0,
            sellingPrice: im.sellingPrice || 0,
            stock: im.status === 'in_stock' ? 1 : 0,
            quantity: im.status === 'in_stock' ? 1 : 0,
            reorderLevel: 1,
            supplier: im.supplierName || im.supplier,
            supplierName: im.supplierName || im.supplier,
            warranty: im.warranty,
            category: 'phones',
            hasImei: true,
            createdAt: im.createdAt || im.purchaseDate,
            updatedAt: im.updatedAt || im.purchaseDate,
          };

          results.push({
            product: pseudoProduct,
            imeis: [im],
            recentPurchase: {
              poNumber: im.purchaseInvoiceNo || 'Direct Entry',
              supplierName: im.supplierName || im.supplier || 'Supplier',
              purchaseDate: im.purchaseDate || im.createdAt,
              costPrice: im.purchasePrice || im.purchaseCost || 0,
              quantity: 1,
            },
            historicalPurchases: [],
            inStockCount: im.status === 'in_stock' ? 1 : 0,
            soldCount: im.status === 'sold' ? 1 : 0,
            matchedBy: 'imei',
            matchedImei: im,
          });
        }
      });
    }

    // Sort results: exact IMEI matches first, then in-stock items, then name
    return results.sort((a, b) => {
      if (a.matchedBy === 'imei' && b.matchedBy !== 'imei') return -1;
      if (b.matchedBy === 'imei' && a.matchedBy !== 'imei') return 1;
      const stockA = a.product.stock || 0;
      const stockB = b.product.stock || 0;
      if (stockA > 0 && stockB <= 0) return -1;
      if (stockB > 0 && stockA <= 0) return 1;
      return (a.product.name || '').localeCompare(b.product.name || '');
    });
  }, [searchTerm, state.products, state.product_imei, activeCategoryFilter, stockStatusFilter, imeisByProduct, purchaseLookupByProduct, storage]);

  // Overall statistics for top summary cards
  const stats = useMemo(() => {
    const products = state.products || [];
    const imeis = state.product_imei || [];

    let totalProducts = 0;
    let totalStockUnits = 0;
    let inStockImeis = 0;
    let soldImeis = 0;

    products.forEach((p) => {
      if (!storage.isItemAccessible(p.shopId)) return;
      if (p.status === 'archived') return;
      totalProducts++;
      totalStockUnits += p.stock || 0;
    });

    imeis.forEach((im) => {
      if (!storage.isItemAccessible(im.shopId)) return;
      if (im.status === 'in_stock') inStockImeis++;
      if (im.status === 'sold') soldImeis++;
    });

    return {
      totalProducts,
      totalStockUnits,
      inStockImeis,
      soldImeis,
    };
  }, [state.products, state.product_imei, storage]);

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-600 flex items-center justify-center text-white shadow-lg shadow-emerald-500/20">
              <Tag className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                Quick Price & IMEI Stock Checker
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 font-medium">
                Instant price lookup, live stock verification, supplier purchase history, and serialized IMEI tracking.
              </p>
            </div>
          </div>
        </div>

        {/* Quick action buttons */}
        <div className="flex items-center gap-2 self-start md:self-auto">
          {onOpenNewSale && (
            <button
              type="button"
              onClick={onOpenNewSale}
              className="px-3.5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-colors shadow-xs flex items-center gap-1.5"
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              <span>New POS Sale</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setSearchTerm('');
              setActiveCategoryFilter('all');
              setStockStatusFilter('all');
              searchInputRef.current?.focus();
            }}
            className="px-3 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors shadow-xs flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5 text-slate-400" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-bold uppercase tracking-wider">Catalog Items</span>
            <Boxes className="w-4 h-4 text-blue-500" />
          </div>
          <div className="mt-2 text-2xl font-black text-slate-900">{stats.totalProducts}</div>
          <div className="text-[11px] text-slate-400 font-medium mt-0.5">
            {stats.totalStockUnits} total stock pcs on hand
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-bold uppercase tracking-wider">In-Stock IMEIs</span>
            <Smartphone className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-black text-emerald-600">{stats.inStockImeis}</div>
          <div className="text-[11px] text-slate-400 font-medium mt-0.5">
            Serialized phones ready for sale
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-bold uppercase tracking-wider">Sold IMEIs</span>
            <CheckCircle2 className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="mt-2 text-2xl font-black text-indigo-600">{stats.soldImeis}</div>
          <div className="text-[11px] text-slate-400 font-medium mt-0.5">
            Tracked historical phone sales
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-bold uppercase tracking-wider">Active Search</span>
            <Search className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-black text-slate-900">{searchResults.length}</div>
          <div className="text-[11px] text-slate-400 font-medium mt-0.5">
            Matching items displayed
          </div>
        </div>
      </div>

      {/* Universal Search Box */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-4">
        <div>
          <label htmlFor="price-stock-universal-search" className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
            One Search Box: Item Name, Barcode, or IMEI
          </label>
          <div className="relative">
            <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="price-stock-universal-search"
              ref={searchInputRef}
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Type an item name, scan/type barcode, SKU, or enter 15-digit IMEI number..."
              className="w-full pl-11 pr-11 py-3.5 bg-slate-50 hover:bg-white focus:bg-white border border-slate-200 focus:border-emerald-500 rounded-xl text-sm font-medium text-slate-900 placeholder:text-slate-400 transition-all outline-none focus:ring-4 focus:ring-emerald-500/10 font-mono"
              autoFocus
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  searchInputRef.current?.focus();
                }}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
                title="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Filter Chips & Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-slate-400 mr-1">Category:</span>
            {[
              { id: 'all', label: 'All Categories' },
              { id: 'phones', label: 'Phones' },
              { id: 'accessories', label: 'Accessories' },
              { id: 'spare_parts', label: 'Spare Parts' },
              { id: 'services', label: 'Services' },
            ].map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategoryFilter(cat.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  activeCategoryFilter === cat.id
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-slate-400 mr-1">Stock Status:</span>
            {[
              { id: 'all', label: 'All' },
              { id: 'in_stock', label: 'In Stock' },
              { id: 'low_stock', label: 'Low Stock' },
              { id: 'out_of_stock', label: 'Out of Stock' },
            ].map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setStockStatusFilter(st.id as any)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                  stockStatusFilter === st.id
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Results Listing: Clear separate results for each item */}
      <div className="space-y-4">
        {searchResults.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-xs">
            <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 mx-auto mb-3">
              <Search className="w-7 h-7" />
            </div>
            <h3 className="text-base font-bold text-slate-800">No matching items or IMEIs found</h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto mt-1 font-medium">
              {searchTerm
                ? `No inventory items, barcodes, or IMEIs matched "${searchTerm}". Double-check the spelling, barcode, or serial number.`
                : 'No items match the selected category and stock filters.'}
            </p>
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="mt-4 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors"
              >
                Clear Search
              </button>
            )}
          </div>
        ) : (
          searchResults.map((res) => {
            const { product, imeis, recentPurchase, historicalPurchases, inStockCount, soldCount, matchedBy, matchedImei } = res;
            const stock = product.stock ?? product.quantity ?? 0;
            const reorder = product.reorderLevel ?? product.minStockAlert ?? product.minimumStock ?? 2;
            const isOutOfStock = inStockCount <= 0;
            const isLowStock = inStockCount > 0 && inStockCount <= reorder;

            const cost = Number(product.costPrice ?? product.purchasePrice ?? 0);
            const price = Number(product.sellingPrice ?? 0);
            const marginBhd = Number((price - cost).toFixed(3));
            const marginPct = price > 0 ? ((marginBhd / price) * 100).toFixed(1) : '0';

            const supplierName =
              recentPurchase?.supplierName ||
              product.supplierName ||
              product.supplier ||
              '—';

            const isExpandedPurchases = expandedPurchasesProductId === product.id;

            return (
              <div
                key={product.id}
                className={`bg-white rounded-2xl border transition-all shadow-xs overflow-hidden ${
                  matchedBy === 'imei'
                    ? 'border-emerald-400 ring-2 ring-emerald-500/20'
                    : isOutOfStock
                    ? 'border-slate-200 opacity-90'
                    : isLowStock
                    ? 'border-amber-300'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                {/* Specific IMEI match highlight badge */}
                {matchedBy === 'imei' && matchedImei && (
                  <div className="bg-emerald-600 text-white text-xs font-bold px-4 py-1.5 flex items-center justify-between">
                    <div className="flex items-center gap-2 font-mono">
                      <Smartphone className="w-4 h-4 shrink-0" />
                      <span>
                        EXACT IMEI MATCH: {matchedImei.imei1}
                        {matchedImei.imei2 ? ` / ${matchedImei.imei2}` : ''}
                      </span>
                    </div>
                    <span className="uppercase text-[11px] px-2 py-0.5 rounded-full bg-emerald-700 font-sans">
                      Status: {matchedImei.status.replace('_', ' ')}
                    </span>
                  </div>
                )}

                <div className="p-4 sm:p-6 space-y-4">
                  {/* Top Header: Title, SKU/Barcode, Stock Badge */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {product.category && (
                          <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs font-bold uppercase tracking-wider">
                            {product.category}
                          </span>
                        )}
                        {product.brand && (
                          <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold">
                            {product.brand}
                          </span>
                        )}
                        {product.model && (
                          <span className="text-xs text-slate-500 font-medium">
                            Model: {product.model}
                          </span>
                        )}
                        {product.color && (
                          <span className="text-xs text-slate-500 font-medium">
                            • {product.color}
                          </span>
                        )}
                        {product.storage && (
                          <span className="text-xs text-slate-500 font-medium">
                            • {product.storage}
                          </span>
                        )}
                      </div>

                      <h2 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">
                        {product.name}
                      </h2>
                    </div>

                    {/* Stock Status Badge */}
                    <div className="flex items-center gap-2 self-start lg:self-auto">
                      {isOutOfStock ? (
                        <div className="px-3.5 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2 text-xs font-bold">
                          <XCircle className="w-4 h-4" />
                          <span>Out of Stock (0 pcs)</span>
                        </div>
                      ) : isLowStock ? (
                        <div className="px-3.5 py-1.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-800 flex items-center gap-2 text-xs font-bold">
                          <AlertTriangle className="w-4 h-4 text-amber-600" />
                          <span>Low Stock: {inStockCount} pcs left</span>
                        </div>
                      ) : (
                        <div className="px-3.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center gap-2 text-xs font-bold">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          <span>In Stock: {inStockCount} pcs</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Primary Financial & Operational Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3 p-3.5 sm:p-4 bg-slate-50 rounded-2xl border border-slate-200 text-xs">
                    {/* Selling Price */}
                    <div>
                      <span className="text-slate-400 block font-medium">Selling Price (Retail)</span>
                      <div className="text-base sm:text-lg font-black text-slate-900 font-mono mt-0.5">
                        {formatBHD(price)}
                      </div>
                      {Boolean(product.wholesalePrice) && (
                        <span className="text-[11px] text-slate-500 block font-mono">
                          Wholesale: {formatBHD(product.wholesalePrice)}
                        </span>
                      )}
                    </div>

                    {/* Purchase Cost */}
                    <div>
                      <span className="text-slate-400 block font-medium">Purchase Cost</span>
                      <div className="text-base sm:text-lg font-black text-slate-700 font-mono mt-0.5">
                        {formatBHD(cost)}
                      </div>
                      <span className="text-[11px] text-slate-400 block">
                        Direct unit cost
                      </span>
                    </div>

                    {/* Profit Margin */}
                    <div>
                      <span className="text-slate-400 block font-medium">Gross Margin</span>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-base sm:text-lg font-black text-emerald-600 font-mono">
                          {formatBHD(marginBhd)}
                        </span>
                        <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                          {marginPct}%
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-400 block">
                        Estimated markup
                      </span>
                    </div>

                    {/* Supplier / Purchased From */}
                    <div>
                      <span className="text-slate-400 block font-medium">Supplier / Party</span>
                      <strong className="text-slate-900 font-bold block truncate mt-0.5" title={supplierName}>
                        {supplierName}
                      </strong>
                      <span className="text-[11px] text-slate-400 block truncate">
                        {recentPurchase ? `PO: ${recentPurchase.poNumber}` : 'Catalog entry'}
                      </span>
                    </div>

                    {/* Purchase Reference & Date */}
                    <div className="col-span-2 sm:col-span-1">
                      <span className="text-slate-400 block font-medium">Purchase Ref & Date</span>
                      <div className="text-slate-900 font-mono font-bold mt-0.5 truncate">
                        {recentPurchase ? recentPurchase.purchaseDate : (product.createdAt ? product.createdAt.slice(0, 10) : '—')}
                      </div>
                      {recentPurchase?.supplierInvoiceNo ? (
                        <span className="text-[11px] text-slate-500 block truncate font-mono">
                          Inv: {recentPurchase.supplierInvoiceNo}
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-400 block">
                          {product.location ? `Loc: ${product.location}` : 'Store Inventory'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Identifiers Row: Barcode, SKU, Warranty, Location */}
                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 pt-1">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 font-medium">
                      {product.barcode && (
                        <div className="flex items-center gap-1">
                          <span className="text-slate-400 font-sans">Barcode:</span>
                          <button
                            type="button"
                            onClick={() => handleCopy(product.barcode!, `bc_${product.id}`)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 font-mono font-bold text-slate-800 transition-colors"
                            title="Copy Barcode"
                          >
                            <span>{product.barcode}</span>
                            {copiedText === `bc_${product.id}` ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3 text-slate-400" />
                            )}
                          </button>
                        </div>
                      )}

                      {product.sku && (
                        <div className="flex items-center gap-1">
                          <span className="text-slate-400 font-sans">SKU:</span>
                          <button
                            type="button"
                            onClick={() => handleCopy(product.sku!, `sku_${product.id}`)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 font-mono font-bold text-slate-800 transition-colors"
                            title="Copy SKU"
                          >
                            <span>{product.sku}</span>
                            {copiedText === `sku_${product.id}` ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3 text-slate-400" />
                            )}
                          </button>
                        </div>
                      )}

                      {product.warranty && (
                        <div className="flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5 text-blue-500" />
                          <span className="text-slate-400">Warranty:</span>
                          <strong className="text-slate-800 font-bold">{product.warranty}</strong>
                        </div>
                      )}

                      {product.location && (
                        <div className="flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" />
                          <span className="text-slate-400">Location:</span>
                          <span className="text-slate-800 font-medium">{product.location}</span>
                        </div>
                      )}
                    </div>

                    {/* Historical Purchase Toggle */}
                    {historicalPurchases.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setExpandedPurchasesProductId(isExpandedPurchases ? null : product.id)}
                        className="text-xs text-blue-600 hover:text-blue-700 font-bold flex items-center gap-1 transition-colors"
                      >
                        <Receipt className="w-3.5 h-3.5" />
                        <span>{isExpandedPurchases ? 'Hide PO History' : `View All POs (${historicalPurchases.length})`}</span>
                      </button>
                    )}
                  </div>

                  {/* Expandable Historical POs */}
                  {isExpandedPurchases && historicalPurchases.length > 0 && (
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2 animate-in fade-in">
                      <div className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                        <Truck className="w-3.5 h-3.5 text-blue-600" />
                        <span>Purchase Order Ledger ({historicalPurchases.length} purchases)</span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left">
                          <thead className="bg-slate-200 text-slate-700 font-bold">
                            <tr>
                              <th className="p-2">PO #</th>
                              <th className="p-2">Date</th>
                              <th className="p-2">Supplier</th>
                              <th className="p-2 text-right">Unit Cost</th>
                              <th className="p-2 text-center">Qty Received</th>
                              <th className="p-2 text-right">Total Cost</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 font-mono">
                            {historicalPurchases.map((po, poIdx) => (
                              <tr key={poIdx} className="hover:bg-slate-100">
                                <td className="p-2 font-bold text-slate-800">{po.poNumber}</td>
                                <td className="p-2 text-slate-600">{po.purchaseDate}</td>
                                <td className="p-2 font-sans font-medium text-slate-800">{po.supplierName}</td>
                                <td className="p-2 text-right">{formatBHD(po.costPrice)}</td>
                                <td className="p-2 text-center font-bold text-slate-900">{po.quantity} pcs</td>
                                <td className="p-2 text-right font-bold text-slate-900">
                                  {formatBHD(po.costPrice * po.quantity)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Individual IMEI Details Section (When Applicable) */}
                  {imeis.length > 0 && (
                    <div className="pt-3 border-t border-slate-100 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Smartphone className="w-4 h-4 text-slate-500" />
                          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                            Serialized IMEI Stock Units ({imeis.length} registered • {inStockCount} in stock)
                          </h3>
                        </div>
                        <span className="text-[11px] text-slate-400 font-medium">
                          Click any IMEI to copy
                        </span>
                      </div>

                      <div className="border border-slate-200 rounded-xl overflow-hidden">
                        <div className="overflow-x-auto max-h-60 overflow-y-auto">
                          <table className="w-full text-xs text-left">
                            <thead className="bg-slate-100 text-slate-700 font-bold sticky top-0 z-10">
                              <tr>
                                <th className="p-2.5">Status</th>
                                <th className="p-2.5">IMEI 1 & Serial</th>
                                <th className="p-2.5">Specs / Condition</th>
                                <th className="p-2.5 text-right">Cost Price</th>
                                <th className="p-2.5 text-right">Selling Price</th>
                                <th className="p-2.5">Supplier / Purchase Ref</th>
                                <th className="p-2.5">Sale Details (If Sold)</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {imeis.map((im) => {
                                const isThisImeiMatched =
                                  matchedImei?.id === im.id ||
                                  (searchTerm &&
                                    ((im.imei1 && im.imei1.toLowerCase().includes(searchTerm.trim().toLowerCase())) ||
                                      (im.imei2 && im.imei2.toLowerCase().includes(searchTerm.trim().toLowerCase()))));

                                return (
                                  <tr
                                    key={im.id}
                                    className={`transition-colors ${
                                      isThisImeiMatched
                                        ? 'bg-emerald-50/80 font-semibold'
                                        : im.status === 'in_stock'
                                        ? 'hover:bg-slate-50'
                                        : 'bg-slate-50/60 opacity-80'
                                    }`}
                                  >
                                    {/* Status */}
                                    <td className="p-2.5 whitespace-nowrap">
                                      {im.status === 'in_stock' ? (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                          IN STOCK
                                        </span>
                                      ) : im.status === 'sold' ? (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[10px] font-bold">
                                          <Receipt className="w-3 h-3 text-blue-600" />
                                          SOLD
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-bold uppercase">
                                          {im.status.replace('_', ' ')}
                                        </span>
                                      )}
                                    </td>

                                    {/* IMEI & Serial */}
                                    <td className="p-2.5 font-mono">
                                      <button
                                        type="button"
                                        onClick={() => handleCopy(im.imei1, `im_${im.id}`)}
                                        className="inline-flex items-center gap-1 text-slate-900 font-bold hover:text-blue-600 transition-colors"
                                        title="Click to copy IMEI"
                                      >
                                        <span>{im.imei1}</span>
                                        {copiedText === `im_${im.id}` ? (
                                          <Check className="w-3 h-3 text-emerald-600" />
                                        ) : (
                                          <Copy className="w-3 h-3 text-slate-400" />
                                        )}
                                      </button>
                                      {im.imei2 && (
                                        <div className="text-[11px] text-slate-400">
                                          SIM2: {im.imei2}
                                        </div>
                                      )}
                                      {im.serialNumber && (
                                        <div className="text-[11px] text-slate-500 font-sans">
                                          SN: {im.serialNumber}
                                        </div>
                                      )}
                                    </td>

                                    {/* Specs / Condition */}
                                    <td className="p-2.5">
                                      <div className="text-slate-800 font-medium">
                                        {[im.color, im.storage, im.ram].filter(Boolean).join(' • ') || 'Standard'}
                                      </div>
                                      <div className="text-[11px] text-slate-400 uppercase">
                                        {(im.condition || 'new').replace(/_/g, ' ')}
                                      </div>
                                    </td>

                                    {/* Cost Price */}
                                    <td className="p-2.5 text-right font-mono text-slate-700 font-medium whitespace-nowrap">
                                      {formatBHD(im.purchasePrice || im.purchaseCost || cost)}
                                    </td>

                                    {/* Selling Price */}
                                    <td className="p-2.5 text-right font-mono text-slate-900 font-bold whitespace-nowrap">
                                      {formatBHD(im.sellingPrice || price)}
                                    </td>

                                    {/* Supplier / Purchase Date */}
                                    <td className="p-2.5 text-xs">
                                      <div className="font-semibold text-slate-800 truncate max-w-[140px]">
                                        {im.supplierName || im.supplier || supplierName}
                                      </div>
                                      <div className="text-[11px] text-slate-400 font-mono">
                                        {im.purchaseDate || im.purchaseInvoiceNo || '—'}
                                      </div>
                                    </td>

                                    {/* Sale Details (If Sold) */}
                                    <td className="p-2.5 text-xs">
                                      {im.status === 'sold' ? (
                                        <div>
                                          <div className="font-bold text-blue-700 font-mono">
                                            {im.soldInvoiceNo || 'Invoice'}
                                          </div>
                                          <div className="text-[11px] text-slate-500">
                                            {im.soldCustomerName || 'Customer'}
                                            {im.soldDate ? ` • ${im.soldDate}` : ''}
                                          </div>
                                        </div>
                                      ) : (
                                        <span className="text-slate-400">—</span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
