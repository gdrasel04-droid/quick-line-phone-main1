import React, { useState, useMemo } from 'react';
import {
  Boxes,
  Plus,
  Search,
  AlertTriangle,
  ArrowUpDown,
  Edit2,
  Trash2,
  Sliders,
  DollarSign,
  TrendingUp,
  PackageCheck,
  Smartphone,
  Headphones,
  Wrench,
  Sparkles,
  History,
  Tag,
  Layers,
  ArrowRightLeft,
  Filter,
  CheckCircle2,
  XCircle,
  Clock,
  RotateCcw,
  ShieldAlert,
  ArrowUpRight,
  ArrowDownLeft,
  Barcode,
  Warehouse,
  FileText,
  FileSpreadsheet,
} from 'lucide-react';
import { Product, ProductIMEI, PhoneStatus, PhoneCondition } from '../../types';
import { useStorage } from '../../hooks/useStorage';
import { formatBHD } from '../../services/storage';
import { ProductModal } from './components/ProductModal';
import { PhoneModal } from './components/PhoneModal';
import { StockAdjustmentModal } from './components/StockAdjustmentModal';
import { StockTransferModal } from './components/StockTransferModal';
import { GodownsSection } from './components/GodownsSection';
import { SparePartsView, isSparePartProduct } from './components/SparePartsView';
import { ItemHistoryAdjustmentView } from './components/ItemHistoryAdjustmentView';
import { ItemHistoryModal } from './components/ItemHistoryModal';
import { ConfirmDeleteModal } from '../../components/common/ConfirmDeleteModal';
import { PortalActionMenu } from '../../components/common/PortalActionMenu';
import {
  getAllLocationsAvailabilityForProduct,
  getShopLocationOptions,
} from '../../utils/godownStockHelpers';
import {
  downloadReportPdf,
  exportReportToExcel,
} from '../../utils/universalReportExporter';

export type InventoryTabType =
  | 'all_products'
  | 'mobile_phones'
  | 'accessories'
  | 'spare_parts'
  | 'low_stock'
  | 'out_of_stock'
  | 'godowns'
  | 'item_history_adjustment'
  | 'stock_adjustment'
  | 'stock_transfer'
  | 'movement_history';

interface InventoryViewProps {
  initialTab?: InventoryTabType;
  onNavigate?: (mod: any, tabOrId?: string) => void;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  initialTab,
  onNavigate,
}) => {
  const { state, storage } = useStorage();
  const canAdvancedInventory = storage.hasFeatureAccess('special.advanced_inventory');
  const canBarcodeGen = storage.hasFeatureAccess('module.barcode_generator');
  const canViewCost = storage.hasSpecialPermission('viewProfitAndCost');
  const canEditPricesAndStock = storage.hasSpecialPermission('editProductPricesAndStock');
  const canCreateProduct = storage.hasCrudPermission('create');
  const canDeleteProduct =
    storage.hasCrudPermission('delete') ||
    storage.hasSpecialPermission('deleteInvoicesOrRecords');

  const allowedInventoryTabs = useMemo(() => {
    const baseTabs: InventoryTabType[] = [
      'all_products',
      'mobile_phones',
      'accessories',
      'spare_parts',
      'low_stock',
      'out_of_stock',
    ];
    if (canAdvancedInventory) {
      baseTabs.push('godowns', 'stock_transfer');
    }
    const filtered = baseTabs.filter((t) => storage.isTabAllowed('inventory', t));
    return filtered.length > 0 ? filtered : (['all_products'] as InventoryTabType[]);
  }, [storage, canAdvancedInventory, state.users, state.custom_roles]);

  // Active navigation view
  const [activeTab, setActiveTab] = useState<InventoryTabType>(() => {
    if (initialTab && storage.isTabAllowed('inventory', initialTab)) {
      return initialTab;
    }
    return allowedInventoryTabs[0] || 'all_products';
  });
  const [defaultCategory, setDefaultCategory] = useState<string | undefined>(undefined);

  React.useEffect(() => {
    if (initialTab && storage.isTabAllowed('inventory', initialTab)) {
      setActiveTab(initialTab);
    } else if (!allowedInventoryTabs.includes(activeTab)) {
      setActiveTab(allowedInventoryTabs[0]);
    }
  }, [initialTab, allowedInventoryTabs, activeTab, storage]);

  // Search and filter states for Products
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [supplierFilter, setSupplierFilter] = useState<string>('all');
  const [productSortBy, setProductSortBy] = useState<string>('name_asc');

  // Search and filter states for Mobile Phones (IMEI)
  const [phoneSearch, setPhoneSearch] = useState('');
  const [phoneStatusFilter, setPhoneStatusFilter] = useState<string>('all');
  const [phoneConditionFilter, setPhoneConditionFilter] = useState<string>('all');
  const [phoneBrandFilter, setPhoneBrandFilter] = useState<string>('all');
  const [phoneSortBy, setPhoneSortBy] = useState<string>('date_desc');

  // Movement history search & filters
  const [movementSearch, setMovementSearch] = useState('');
  const [movementTypeFilter, setMovementTypeFilter] = useState<string>('all');

  // Modals state
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  const [phoneModalOpen, setPhoneModalOpen] = useState(false);
  const [editingPhone, setEditingPhone] = useState<ProductIMEI | null>(null);

  const [adjustModalOpen, setAdjustModalOpen] = useState(false);
  const [adjustProduct, setAdjustProduct] = useState<Product | null>(null);

  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferProduct, setTransferProduct] = useState<Product | null>(null);
  const [transferInitialFromLocationId, setTransferInitialFromLocationId] = useState<string | undefined>(undefined);
  const [transferSearch, setTransferSearch] = useState('');
  const [transferLocationFilter, setTransferLocationFilter] = useState<string>('all');

  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [historyProduct, setHistoryProduct] = useState<Product | null>(null);
  const [historySelectedProductId, setHistorySelectedProductId] = useState<string | undefined>(undefined);

  const handleOpenItemHistory = (product: Product) => {
    setHistoryProduct(product);
    setHistoryModalOpen(true);
  };

  // Derive unique suppliers for filters
  const availableSuppliers = useMemo(() => {
    const set = new Set<string>();
    state.products.forEach((p) => {
      const sup = p.supplier || p.supplierName;
      if (sup) set.add(sup);
    });
    return Array.from(set);
  }, [state.products]);

  // Derive unique brands for phones
  const availablePhoneBrands = useMemo(() => {
    const set = new Set<string>();
    (state.product_imei || []).forEach((ph) => {
      if (ph.brand) set.add(ph.brand);
    });
    return Array.from(set);
  }, [state.product_imei]);

  // Filtered and sorted general Products
  const filteredProducts = useMemo(() => {
    return state.products
      .filter((p) => {
        // Tab-level filter
        if (activeTab === 'accessories') {
          if (p.category !== 'accessories') return false;
        } else if (activeTab === 'spare_parts') {
          if (!isSparePartProduct(p)) return false;
        } else if (activeTab === 'low_stock') {
          const min = p.minimumStock ?? p.reorderLevel ?? 5;
          const qty = p.quantity ?? p.stock;
          if (p.category === 'services' || qty <= 0 || qty > min) return false;
        } else if (activeTab === 'out_of_stock') {
          const qty = p.quantity ?? p.stock;
          if (p.category === 'services' || qty > 0) return false;
        }

        // Secondary dropdown category filter (only applicable on all_products, low_stock, out_of_stock)
        if (
          activeTab === 'all_products' ||
          activeTab === 'low_stock' ||
          activeTab === 'out_of_stock'
        ) {
          if (categoryFilter !== 'all') {
            if (categoryFilter === 'spare_parts') {
              if (!isSparePartProduct(p)) return false;
            } else if (p.category !== categoryFilter) {
              return false;
            }
          }
        }

        // Supplier filter
        if (supplierFilter !== 'all') {
          const sup = p.supplier || p.supplierName || '';
          if (sup !== supplierFilter) return false;
        }

        // Search text matching: name, model, sku, barcode, brand, supplier, or linked IMEI/serial
        if (searchTerm.trim()) {
          const q = searchTerm.toLowerCase().trim();
          const nameMatch = p.name.toLowerCase().includes(q);
          const modelMatch = (p.model || '').toLowerCase().includes(q);
          const skuMatch = (p.sku || p.code || '').toLowerCase().includes(q);
          const barcodeMatch = (p.barcode || '').toLowerCase().includes(q);
          const brandMatch = (p.brand || '').toLowerCase().includes(q);
          const supplierMatch = (p.supplier || p.supplierName || '').toLowerCase().includes(q);
          const imeiMatch = (state.product_imei || []).some(
            (ph) =>
              (ph.productId === p.id ||
                (ph.productName && ph.productName.toLowerCase() === p.name.toLowerCase()) ||
                (ph.model && p.name.toLowerCase().includes(ph.model.toLowerCase()))) &&
              (ph.imei1.toLowerCase().includes(q) ||
                (ph.imei2 && ph.imei2.toLowerCase().includes(q)) ||
                (ph.serialNumber && ph.serialNumber.toLowerCase().includes(q)) ||
                (ph.model && ph.model.toLowerCase().includes(q)) ||
                (ph.barcode && ph.barcode.toLowerCase().includes(q)))
          );
          if (!nameMatch && !modelMatch && !skuMatch && !barcodeMatch && !brandMatch && !supplierMatch && !imeiMatch) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        const qtyA = a.quantity ?? a.stock;
        const qtyB = b.quantity ?? b.stock;
        const costA = a.purchasePrice ?? a.costPrice;
        const costB = b.purchasePrice ?? b.costPrice;
        const valA = qtyA * costA;
        const valB = qtyB * costB;

        switch (productSortBy) {
          case 'name_asc':
            return a.name.localeCompare(b.name);
          case 'name_desc':
            return b.name.localeCompare(a.name);
          case 'stock_asc':
            return qtyA - qtyB;
          case 'stock_desc':
            return qtyB - qtyA;
          case 'value_desc':
            return valB - valA;
          case 'price_asc':
            return a.sellingPrice - b.sellingPrice;
          case 'price_desc':
            return b.sellingPrice - a.sellingPrice;
          default:
            return 0;
        }
      });
  }, [state.products, state.product_imei, activeTab, categoryFilter, supplierFilter, searchTerm, productSortBy]);

  // Filtered and sorted Mobile Phones (product_imei)
  const filteredPhones = useMemo(() => {
    return (state.product_imei || [])
      .filter((ph) => {
        // Status filter
        if (phoneStatusFilter !== 'all' && ph.status !== phoneStatusFilter) {
          return false;
        }

        // Condition filter
        if (phoneConditionFilter !== 'all' && ph.condition !== phoneConditionFilter) {
          return false;
        }

        // Brand filter
        if (phoneBrandFilter !== 'all' && ph.brand !== phoneBrandFilter) {
          return false;
        }

        // Search text matching: IMEI 1, IMEI 2, Model, Brand, Serial, Color, Storage
        if (phoneSearch.trim()) {
          const q = phoneSearch.toLowerCase().trim();
          const imei1Match = ph.imei1.toLowerCase().includes(q);
          const imei2Match = (ph.imei2 || '').toLowerCase().includes(q);
          const modelMatch = ph.model.toLowerCase().includes(q);
          const brandMatch = ph.brand.toLowerCase().includes(q);
          const nameMatch = (ph.productName || '').toLowerCase().includes(q);
          const serialMatch = (ph.serialNumber || '').toLowerCase().includes(q);
          const colorMatch = ph.color.toLowerCase().includes(q);
          const storageMatch = ph.storage.toLowerCase().includes(q);
          const ramMatch = (ph.ram || '').toLowerCase().includes(q);

          if (
            !imei1Match &&
            !imei2Match &&
            !modelMatch &&
            !brandMatch &&
            !nameMatch &&
            !serialMatch &&
            !colorMatch &&
            !storageMatch &&
            !ramMatch
          ) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        switch (phoneSortBy) {
          case 'date_desc':
            return (b.createdAt || '').localeCompare(a.createdAt || '');
          case 'date_asc':
            return (a.createdAt || '').localeCompare(b.createdAt || '');
          case 'model_asc':
            return a.model.localeCompare(b.model);
          case 'price_desc':
            return b.sellingPrice - a.sellingPrice;
          case 'price_asc':
            return a.sellingPrice - b.sellingPrice;
          case 'imei_asc':
            return a.imei1.localeCompare(b.imei1);
          default:
            return 0;
        }
      });
  }, [
    state.product_imei,
    phoneStatusFilter,
    phoneConditionFilter,
    phoneBrandFilter,
    phoneSearch,
    phoneSortBy,
  ]);

  // Traceable movements filter
  const filteredMovements = useMemo(() => {
    return (state.stock_movements || [])
      .filter((m) => {
        const matchType = movementTypeFilter === 'all' || m.movementType === movementTypeFilter;
        const q = movementSearch.toLowerCase().trim();
        const matchQuery =
          !q ||
          m.productName.toLowerCase().includes(q) ||
          (m.sku && m.sku.toLowerCase().includes(q)) ||
          (m.referenceNumber && m.referenceNumber.toLowerCase().includes(q)) ||
          (m.performedByName && m.performedByName.toLowerCase().includes(q)) ||
          (m.imeiNumbers && m.imeiNumbers.some((im) => im.toLowerCase().includes(q)));
        return matchType && matchQuery;
      })
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [state.stock_movements, movementTypeFilter, movementSearch]);

  // KPI Metrics Calculation
  const totalCostValuation = useMemo(() => {
    return state.products.reduce((acc, p) => acc + (p.purchasePrice ?? p.costPrice) * (p.quantity ?? p.stock), 0);
  }, [state.products]);

  const totalRetailValuation = useMemo(() => {
    return state.products.reduce((acc, p) => acc + p.sellingPrice * (p.quantity ?? p.stock), 0);
  }, [state.products]);

  const lowStockCount = useMemo(() => {
    return state.products.filter(
      (p) => (p.quantity ?? p.stock) <= (p.minimumStock ?? p.reorderLevel) && (p.quantity ?? p.stock) > 0 && p.category !== 'services'
    ).length;
  }, [state.products]);

  const outOfStockCount = useMemo(() => {
    return state.products.filter(
      (p) => (p.quantity ?? p.stock) <= 0 && p.category !== 'services'
    ).length;
  }, [state.products]);

  const inStockPhonesCount = useMemo(() => {
    return (state.product_imei || []).filter((p) => p.status === 'in_stock').length;
  }, [state.product_imei]);

  // Handlers for product add/edit/delete
  const handleSaveProduct = (productData: Partial<Product>, generateBarcode?: boolean) => {
    let targetId = editingProduct?.id;
    if (editingProduct) {
      storage.updateProduct(editingProduct.id, productData);
    } else {
      const created = storage.addProduct(productData as any);
      targetId = created.id;
    }
    setEditingProduct(null);
    if (generateBarcode && targetId && onNavigate) {
      onNavigate('barcode_generator', targetId);
    }
  };

  const [pendingDelete, setPendingDelete] = useState<
    | { type: 'product'; record: Product }
    | { type: 'phone'; record: ProductIMEI }
    | null
  >(null);
  const [isDeletingRecord, setIsDeletingRecord] = useState(false);
  const deletingRecordRef = React.useRef(false);

  const handleDeleteProduct = (p: Product) => {
    setPendingDelete({ type: 'product', record: p });
  };

  // Handlers for phone add/edit/delete
  const handleSavePhone = (phoneData: Partial<ProductIMEI>, generateBarcode?: boolean) => {
    let targetId = editingPhone?.id;
    if (editingPhone) {
      storage.updateIMEIPhone(editingPhone.id, phoneData);
    } else {
      const created = storage.addIMEIPhone(phoneData as any);
      targetId = created.id;
    }
    setEditingPhone(null);
    if (generateBarcode && targetId && onNavigate) {
      onNavigate('barcode_generator', targetId);
    }
  };

  const handleDeletePhone = (ph: ProductIMEI) => {
    setPendingDelete({ type: 'phone', record: ph });
  };

  const handleConfirmPendingDelete = () => {
    if (!pendingDelete || isDeletingRecord || deletingRecordRef.current) return;
    deletingRecordRef.current = true;
    setIsDeletingRecord(true);
    try {
      if (pendingDelete.type === 'product') {
        storage.deleteProduct(pendingDelete.record.id);
      } else {
        storage.deleteIMEIPhone(pendingDelete.record.id);
      }
      setPendingDelete(null);
    } finally {
      deletingRecordRef.current = false;
      setIsDeletingRecord(false);
    }
  };

  // Stock Adjustment commit
  const handleCommitAdjustment = (
    productId: string,
    newStock: number,
    reasonOrOptions?: any
  ) => {
    storage.adjustProductStock(productId, newStock, reasonOrOptions);
  };

  // Stock Transfer commit
  const handleCommitTransfer = (
    productId: string,
    quantity: number,
    fromLocation: string,
    toLocation: string,
    notes?: string
  ) => {
    storage.transferProductStock(productId, quantity, fromLocation, toLocation, notes);
  };

  // Helper badge for Phone Status
  const getPhoneStatusBadge = (status: PhoneStatus) => {
    switch (status) {
      case 'in_stock':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold text-[10px] bg-emerald-100 text-emerald-800 border border-emerald-200">
            <CheckCircle2 className="w-3 h-3" />
            IN STOCK
          </span>
        );
      case 'sold':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold text-[10px] bg-slate-100 text-slate-700 border border-slate-300">
            <Tag className="w-3 h-3" />
            SOLD
          </span>
        );
      case 'returned':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold text-[10px] bg-amber-100 text-amber-800 border border-amber-200">
            <RotateCcw className="w-3 h-3" />
            RETURNED
          </span>
        );
      case 'in_repair':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold text-[10px] bg-purple-100 text-purple-800 border border-purple-200">
            <Wrench className="w-3 h-3" />
            REPAIR
          </span>
        );
      case 'defective':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold text-[10px] bg-rose-100 text-rose-800 border border-rose-200">
            <ShieldAlert className="w-3 h-3" />
            DEFECTIVE
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold text-[10px] bg-slate-100 text-slate-700">
            {status}
          </span>
        );
    }
  };

  return (
    <div className="space-y-5 pb-16">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-slate-900 tracking-tight">
            Inventory Management
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Full control of serialized mobile phones, accessories, spare parts, stock adjustments and transfers
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => {
              setDefaultCategory('spare_parts');
              setEditingProduct(null);
              setProductModalOpen(true);
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-800 font-bold text-xs border border-purple-200 transition-all"
            title="Register a new spare part in inventory"
          >
            <Wrench className="w-4 h-4 text-purple-600" />
            <span>Add Spare Part</span>
          </button>

          {canAdvancedInventory && (
            <button
              type="button"
              onClick={() => {
                setTransferProduct(null);
                setTransferModalOpen(true);
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 font-bold text-xs border border-teal-200 transition-all cursor-pointer"
              title="Transfer items between showcase and warehouse"
            >
              <ArrowRightLeft className="w-4 h-4 text-teal-600" />
              <span>Stock Transfer</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setEditingPhone(null);
              setPhoneModalOpen(true);
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-bold text-xs border border-indigo-200 transition-all"
            title="Register serialized device with IMEI 1 & 2"
          >
            <Smartphone className="w-4 h-4 text-indigo-600" />
            <span>Add Phone (IMEI)</span>
          </button>

          {onNavigate && canBarcodeGen && (
            <button
              type="button"
              onClick={() => onNavigate('barcode_generator')}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
              title="Open dedicated Barcode Generator and Label Printer"
            >
              <Barcode className="w-4 h-4 text-indigo-200" />
              <span>Barcode Generator</span>
            </button>
          )}

          {canCreateProduct && (
            <button
              type="button"
              onClick={() => {
                setDefaultCategory(undefined);
                setEditingProduct(null);
                setProductModalOpen(true);
              }}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm transition-all"
            >
              <Plus className="w-4 h-4" />
              <span>Add Product</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Overview Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <div className="text-slate-400 text-xs font-semibold flex items-center gap-1.5">
            <Boxes className="w-3.5 h-3.5 text-blue-600" />
            All Products
          </div>
          <div className="text-base lg:text-lg font-bold text-slate-900 font-mono mt-1">
            {state.products.length} <span className="text-xs font-normal text-slate-400">SKUs</span>
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <div className="text-slate-400 text-xs font-semibold flex items-center gap-1.5">
            <Smartphone className="w-3.5 h-3.5 text-indigo-600" />
            In-Stock Phones
          </div>
          <div className="text-base lg:text-lg font-bold text-indigo-900 font-mono mt-1">
            {inStockPhonesCount} <span className="text-xs font-normal text-slate-400">devices</span>
          </div>
        </div>

        {canViewCost && (
          <div className="bg-white p-3.5 rounded-xl border border-slate-200">
            <div className="text-slate-400 text-xs font-semibold flex items-center gap-1.5">
              <DollarSign className="w-3.5 h-3.5 text-slate-500" />
              Stock Value (Cost)
            </div>
            <div className="text-base lg:text-lg font-bold text-slate-900 font-mono mt-1">
              {formatBHD(totalCostValuation)}
            </div>
          </div>
        )}

        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <div className="text-slate-400 text-xs font-semibold flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
            Retail Value
          </div>
          <div className="text-base lg:text-lg font-bold text-emerald-700 font-mono mt-1">
            {formatBHD(totalRetailValuation)}
          </div>
        </div>

        <div
          onClick={() => setActiveTab('low_stock')}
          className="bg-white p-3.5 rounded-xl border border-amber-200 bg-amber-50/40 cursor-pointer hover:bg-amber-50 transition-colors"
        >
          <div className="text-amber-800 text-xs font-semibold flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
            Low Stock
          </div>
          <div className="text-base lg:text-lg font-bold text-amber-900 font-mono mt-1">
            {lowStockCount} <span className="text-xs font-normal text-amber-700">SKUs</span>
          </div>
        </div>

        <div
          onClick={() => setActiveTab('out_of_stock')}
          className="bg-white p-3.5 rounded-xl border border-rose-200 bg-rose-50/40 cursor-pointer hover:bg-rose-50 transition-colors"
        >
          <div className="text-rose-800 text-xs font-semibold flex items-center gap-1.5">
            <XCircle className="w-3.5 h-3.5 text-rose-600" />
            Out of Stock
          </div>
          <div className="text-base lg:text-lg font-bold text-rose-900 font-mono mt-1">
            {outOfStockCount} <span className="text-xs font-normal text-rose-700">SKUs</span>
          </div>
        </div>
      </div>

      {/* Primary Navigation Tabs */}
      <div className="flex items-center gap-1.5 border-b border-slate-200 pb-2 overflow-x-auto">
        {allowedInventoryTabs.includes('all_products') && (
          <button
            type="button"
            onClick={() => setActiveTab('all_products')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
              activeTab === 'all_products'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <Boxes className="w-3.5 h-3.5" />
            <span>All Products</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                activeTab === 'all_products' ? 'bg-blue-700 text-blue-100' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {state.products.length}
            </span>
          </button>
        )}

        {allowedInventoryTabs.includes('mobile_phones') && (
          <button
            type="button"
            onClick={() => setActiveTab('mobile_phones')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
              activeTab === 'mobile_phones'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Mobile Phones</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                activeTab === 'mobile_phones' ? 'bg-indigo-700 text-indigo-100' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {(state.product_imei || []).length}
            </span>
          </button>
        )}

        {allowedInventoryTabs.includes('accessories') && (
          <button
            type="button"
            onClick={() => setActiveTab('accessories')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
              activeTab === 'accessories'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <Headphones className="w-3.5 h-3.5" />
            <span>Accessories</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                activeTab === 'accessories' ? 'bg-blue-700 text-blue-100' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {state.products.filter((p) => p.category === 'accessories').length}
            </span>
          </button>
        )}

        {allowedInventoryTabs.includes('spare_parts') && (
          <button
            type="button"
            onClick={() => setActiveTab('spare_parts')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
              activeTab === 'spare_parts'
                ? 'bg-purple-600 text-white shadow-sm'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>Spare Parts</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                activeTab === 'spare_parts' ? 'bg-purple-700 text-purple-100' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {state.products.filter(isSparePartProduct).length}
            </span>
          </button>
        )}

        {allowedInventoryTabs.includes('low_stock') && (
          <button
            type="button"
            onClick={() => setActiveTab('low_stock')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
              activeTab === 'low_stock'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'bg-white text-amber-800 hover:bg-amber-50 border border-amber-200'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Low Stock</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                activeTab === 'low_stock' ? 'bg-amber-700 text-amber-100' : 'bg-amber-100 text-amber-900'
              }`}
            >
              {lowStockCount}
            </span>
          </button>
        )}

        {allowedInventoryTabs.includes('out_of_stock') && (
          <button
            type="button"
            onClick={() => setActiveTab('out_of_stock')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
              activeTab === 'out_of_stock'
                ? 'bg-rose-600 text-white shadow-sm'
                : 'bg-white text-rose-800 hover:bg-rose-50 border border-rose-200'
            }`}
          >
            <XCircle className="w-3.5 h-3.5" />
            <span>Out of Stock</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                activeTab === 'out_of_stock' ? 'bg-rose-700 text-rose-100' : 'bg-rose-100 text-rose-900'
              }`}
            >
              {outOfStockCount}
            </span>
          </button>
        )}

        {canAdvancedInventory && allowedInventoryTabs.includes('godowns') && (
          <button
            type="button"
            onClick={() => setActiveTab('godowns')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              activeTab === 'godowns'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <Warehouse className="w-3.5 h-3.5" />
            <span>Godowns</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                activeTab === 'godowns' ? 'bg-slate-700 text-slate-100' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {1 + (state.godowns || []).length}
            </span>
          </button>
        )}

        {canAdvancedInventory && allowedInventoryTabs.includes('stock_transfer') && (
          <button
            type="button"
            onClick={() => setActiveTab('stock_transfer')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              activeTab === 'stock_transfer'
                ? 'bg-teal-600 text-white shadow-sm'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            <span>Stock Transfer</span>
          </button>
        )}
      </div>

      {/* =========================================================================
          VIEW 1: GENERAL PRODUCTS TABLE (All Products, Accessories, Low Stock, Out of Stock)
          ========================================================================= */}
      {activeTab !== 'mobile_phones' &&
        activeTab !== 'spare_parts' &&
        activeTab !== 'godowns' &&
        activeTab !== 'item_history_adjustment' &&
        activeTab !== 'stock_adjustment' &&
        activeTab !== 'stock_transfer' &&
        activeTab !== 'movement_history' && (
          <div className="space-y-3">
            {/* Search, Filter and Sorting Bar */}
            <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
              <div className="flex flex-col md:flex-row items-center gap-3">
                <div className="relative flex-1 w-full">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Search by product name, SKU, barcode, brand, or supplier..."
                    className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>

                <div className="flex items-center gap-2 w-full md:w-auto flex-wrap">
                  {/* Category select (if in All Products or Low/Out) */}
                  {(activeTab === 'all_products' ||
                    activeTab === 'low_stock' ||
                    activeTab === 'out_of_stock') && (
                    <select
                      value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value)}
                      className="px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white text-slate-700 font-semibold focus:outline-none"
                    >
                      <option value="all">All Categories</option>
                      <option value="phones">Mobile Phones</option>
                      <option value="accessories">Accessories</option>
                      <option value="spare_parts">Spare Parts</option>
                      <option value="services">Repair Services</option>
                    </select>
                  )}

                  {/* Supplier filter */}
                  <select
                    value={supplierFilter}
                    onChange={(e) => setSupplierFilter(e.target.value)}
                    className="px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white text-slate-700 font-semibold focus:outline-none max-w-[180px]"
                  >
                    <option value="all">All Suppliers</option>
                    {availableSuppliers.map((sup) => (
                      <option key={sup} value={sup}>
                        {sup}
                      </option>
                    ))}
                  </select>

                  {/* Sorting dropdown */}
                  <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-1.5">
                    <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" />
                    <select
                      value={productSortBy}
                      onChange={(e) => setProductSortBy(e.target.value)}
                      className="text-xs bg-transparent font-semibold text-slate-700 focus:outline-none cursor-pointer"
                    >
                      <option value="name_asc">Name (A-Z)</option>
                      <option value="name_desc">Name (Z-A)</option>
                      <option value="stock_desc">Quantity: High to Low</option>
                      <option value="stock_asc">Quantity: Low to High</option>
                      <option value="value_desc">Stock Value: Highest</option>
                      <option value="price_desc">Price: High to Low</option>
                      <option value="price_asc">Price: Low to High</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* Products Table with all required columns */}
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="p-3">Product Name</th>
                    <th className="p-3">SKU / Code</th>
                    <th className="p-3">Barcode</th>
                    <th className="p-3">Category</th>
                    {canViewCost && <th className="p-3 text-right">Purchase Price</th>}
                    <th className="p-3 text-right">Selling Price</th>
                    <th className="p-3 text-center">Quantity</th>
                    {canViewCost && <th className="p-3 text-right">Stock Value</th>}
                    <th className="p-3 text-center">Min Stock</th>
                    <th className="p-3">Supplier</th>
                    <th className="p-3">Warranty</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredProducts.map((p) => {
                    const cost = p.purchasePrice ?? p.costPrice ?? 0;
                    const price = p.sellingPrice ?? 0;
                    const qty = p.quantity ?? p.stock ?? 0;
                    const minStock = p.minimumStock ?? p.reorderLevel ?? 0;
                    const stockValue = qty * cost;
                    const isLow = qty <= minStock && qty > 0 && p.category !== 'services';
                    const isOut = qty <= 0 && p.category !== 'services';

                    return (
                      <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                        {/* Product Name */}
                        <td className="p-3 max-w-xs">
                          <div className="font-bold text-slate-900">{p.name}</div>
                          <div className="text-[11px] text-blue-600 font-medium">
                            {p.brand} {p.model ? `• ${p.model}` : ''}
                          </div>
                          {p.location && (
                            <div className="text-[10px] text-slate-400">
                              Shelf: {p.location}
                            </div>
                          )}
                          {(state.godowns || []).length > 0 && p.category !== 'services' && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {getAllLocationsAvailabilityForProduct(p, state.godowns || [])
                                .filter((loc) => loc.availableQty > 0)
                                .map((loc) => (
                                  <span
                                    key={loc.locationId}
                                    className={`px-1.5 py-0.5 rounded text-[9px] font-semibold ${
                                      loc.isMainShowroom
                                        ? 'bg-blue-50 text-blue-700 border border-blue-100'
                                        : 'bg-teal-50 text-teal-700 border border-teal-100'
                                    }`}
                                  >
                                    {loc.locationName}: {loc.availableQty}
                                  </span>
                                ))}
                            </div>
                          )}
                        </td>

                        {/* SKU */}
                        <td className="p-3 font-mono font-bold text-slate-700 whitespace-nowrap">
                          {p.sku || p.code || 'N/A'}
                          {p.hasImei && (
                            <span className="block text-[9px] text-indigo-700 font-semibold uppercase">
                              IMEI Tracked
                            </span>
                          )}
                        </td>

                        {/* Barcode */}
                        <td className="p-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                          {p.barcode || p.code || '—'}
                        </td>

                        {/* Category */}
                        <td className="p-3 capitalize text-slate-600 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium text-[11px]">
                            {p.category.replace('_', ' ')}
                          </span>
                        </td>

                        {/* Purchase price */}
                        {canViewCost && (
                          <td className="p-3 text-right font-mono text-slate-700 whitespace-nowrap">
                            {formatBHD(cost)}
                          </td>
                        )}

                        {/* Selling price */}
                        <td className="p-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                          {formatBHD(price)}
                        </td>

                        {/* Quantity */}
                        <td className="p-3 text-center whitespace-nowrap">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full font-bold text-xs ${
                              isOut
                                ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                : isLow
                                ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {p.category === 'services' ? 'Unlimited' : `${qty} ${p.unit || 'pcs'}`}
                          </span>
                        </td>

                        {/* Stock Value */}
                        {canViewCost && (
                          <td className="p-3 text-right font-mono font-bold text-slate-800 whitespace-nowrap">
                            {p.category === 'services' ? '—' : formatBHD(stockValue)}
                          </td>
                        )}

                        {/* Minimum Stock */}
                        <td className="p-3 text-center font-mono text-slate-600 whitespace-nowrap">
                          {p.category === 'services' ? '—' : `${minStock} pcs`}
                        </td>

                        {/* Supplier */}
                        <td className="p-3 text-slate-600 text-[11px] max-w-[160px] truncate" title={p.supplier || p.supplierName || '—'}>
                          {p.supplier || p.supplierName || '—'}
                        </td>

                        {/* Warranty */}
                        <td className="p-3 text-slate-600 text-[11px] max-w-[140px] truncate" title={p.warranty || '—'}>
                          {p.warranty || '—'}
                        </td>

                        {/* Actions */}
                        <td className="p-3 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1">
                            <PortalActionMenu
                              buttonTitle="Product Actions (History, Adjust, Transfer, Barcode, Edit, Delete)"
                              header={{
                                title: p.name,
                                badge: `${p.stock} pcs`,
                              }}
                              items={[
                                {
                                  id: 'history',
                                  label: 'Item History & Ledger',
                                  sublabel: 'View movements & adjustment log',
                                  icon: <History className="w-3.5 h-3.5" />,
                                  tone: 'purple',
                                  onClick: () => {
                                    if (onNavigate) {
                                      onNavigate('item_history_adjustment', p.id);
                                    } else {
                                      handleOpenItemHistory(p);
                                    }
                                  },
                                },
                                {
                                  id: 'adjust',
                                  label: 'Adjust Stock',
                                  sublabel: 'Add or reduce quantity',
                                  icon: <Sliders className="w-3.5 h-3.5" />,
                                  tone: 'purple',
                                  hidden: !canEditPricesAndStock,
                                  onClick: () => {
                                    setAdjustProduct(p);
                                    setAdjustModalOpen(true);
                                  },
                                },
                                {
                                  id: 'transfer',
                                  label: 'Transfer Stock',
                                  sublabel: 'Move between godowns/branches',
                                  icon: <ArrowRightLeft className="w-3.5 h-3.5" />,
                                  tone: 'teal',
                                  hidden: !canEditPricesAndStock,
                                  onClick: () => {
                                    setTransferProduct(p);
                                    setTransferModalOpen(true);
                                  },
                                },
                                {
                                  id: 'barcode',
                                  label: 'Generate Barcode Label',
                                  sublabel: 'Print barcode stickers',
                                  icon: <Barcode className="w-3.5 h-3.5" />,
                                  tone: 'indigo',
                                  hidden: !onNavigate,
                                  onClick: () => onNavigate?.('barcode_generator', p.id),
                                },
                                {
                                  id: 'edit',
                                  label: 'Edit Product',
                                  sublabel: 'Price, SKU, warranty & details',
                                  icon: <Edit2 className="w-3.5 h-3.5" />,
                                  tone: 'blue',
                                  dividerBefore: true,
                                  hidden: !canEditPricesAndStock,
                                  onClick: () => {
                                    setEditingProduct(p);
                                    setProductModalOpen(true);
                                  },
                                },
                                {
                                  id: 'delete',
                                  label: 'Delete Product',
                                  sublabel: 'Remove from inventory catalog',
                                  icon: <Trash2 className="w-3.5 h-3.5" />,
                                  tone: 'rose',
                                  dividerBefore: !canEditPricesAndStock,
                                  hidden: !canDeleteProduct,
                                  onClick: () => handleDeleteProduct(p),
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

              {filteredProducts.length === 0 && (
                <div className="text-center py-12 text-slate-400 text-xs">
                  No products match the selected criteria. Click &quot;Add Product&quot; to expand inventory.
                </div>
              )}
            </div>
          </div>
        )}

      {/* =========================================================================
          VIEW: DEDICATED SPARE PARTS VIEW (Synchronized with Repair Tickets)
          ========================================================================= */}
      {activeTab === 'spare_parts' && (
        <SparePartsView
          products={state.products}
          onAddSparePart={() => {
            setDefaultCategory('spare_parts');
            setEditingProduct(null);
            setProductModalOpen(true);
          }}
          onEditProduct={(part) => {
            setDefaultCategory(part.category);
            setEditingProduct(part);
            setProductModalOpen(true);
          }}
          onAdjustStock={(part) => {
            setAdjustProduct(part);
            setAdjustModalOpen(true);
          }}
          onDeleteProduct={handleDeleteProduct}
          onNavigateToRepairs={onNavigate ? () => onNavigate('repairs') : undefined}
        />
      )}

      {/* =========================================================================
          VIEW 2: MOBILE PHONES WITH IMEI (Serialized Inventory)
          ========================================================================= */}
      {activeTab === 'mobile_phones' && (
        <div className="space-y-3">
          {/* Phone Filters Bar */}
          <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
            <div className="flex flex-col md:flex-row items-center gap-3">
              <div className="relative flex-1 w-full">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={phoneSearch}
                  onChange={(e) => setPhoneSearch(e.target.value)}
                  placeholder="Search by IMEI 1, IMEI 2, Model, Brand, Serial Number, Color, Storage..."
                  className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2 w-full md:w-auto flex-wrap">
                {/* Status Filter (IN STOCK, SOLD, RETURNED, REPAIR, DEFECTIVE) */}
                <select
                  value={phoneStatusFilter}
                  onChange={(e) => setPhoneStatusFilter(e.target.value)}
                  className="px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white text-slate-700 font-bold focus:outline-none"
                >
                  <option value="all">All Phone Statuses</option>
                  <option value="in_stock">IN STOCK</option>
                  <option value="sold">SOLD</option>
                  <option value="returned">RETURNED</option>
                  <option value="in_repair">REPAIR</option>
                  <option value="defective">DEFECTIVE</option>
                </select>

                {/* Condition Filter */}
                <select
                  value={phoneConditionFilter}
                  onChange={(e) => setPhoneConditionFilter(e.target.value)}
                  className="px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white text-slate-700 font-semibold focus:outline-none"
                >
                  <option value="all">All Conditions</option>
                  <option value="new">Brand New</option>
                  <option value="used_grade_a">Used Grade A</option>
                  <option value="used_grade_b">Used Grade B</option>
                  <option value="used_grade_c">Used Grade C</option>
                </select>

                {/* Brand Filter */}
                <select
                  value={phoneBrandFilter}
                  onChange={(e) => setPhoneBrandFilter(e.target.value)}
                  className="px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white text-slate-700 font-semibold focus:outline-none"
                >
                  <option value="all">All Brands</option>
                  {availablePhoneBrands.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>

                {/* Sorting */}
                <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-1.5">
                  <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" />
                  <select
                    value={phoneSortBy}
                    onChange={(e) => setPhoneSortBy(e.target.value)}
                    className="text-xs bg-transparent font-semibold text-slate-700 focus:outline-none cursor-pointer"
                  >
                    <option value="date_desc">Latest Registered</option>
                    <option value="date_asc">Oldest Registered</option>
                    <option value="model_asc">Model (A-Z)</option>
                    <option value="price_desc">Selling Price (High)</option>
                    <option value="price_asc">Selling Price (Low)</option>
                    <option value="imei_asc">IMEI (Ascending)</option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* Mobile Phones Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  <th className="p-3">IMEI 1 / Serial</th>
                  <th className="p-3">Model</th>
                  <th className="p-3">Storage</th>
                  <th className="p-3">RAM</th>
                  <th className="p-3">Color</th>
                  <th className="p-3">Condition</th>
                  {canViewCost && <th className="p-3 text-right">Purchase Price</th>}
                  <th className="p-3 text-right">Selling Price</th>
                  <th className="p-3 text-center">Status</th>
                  <th className="p-3">Warranty / Supplier</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredPhones.map((ph) => {
                  const cost = ph.purchasePrice ?? ph.purchaseCost ?? 0;
                  const price = ph.sellingPrice ?? 0;

                  return (
                    <tr key={ph.id} className="hover:bg-slate-50/80 transition-colors">
                      {/* IMEI 1 & Serial */}
                      <td className="p-3 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-900 text-xs tracking-wider">
                          {ph.imei1}
                        </div>
                        {ph.imei2 && (
                          <div className="text-[10px] text-slate-500 font-mono">
                            IMEI 2: {ph.imei2}
                          </div>
                        )}
                        {ph.serialNumber && (
                          <div className="text-[10px] text-slate-400 font-mono">
                            S/N: {ph.serialNumber}
                          </div>
                        )}
                      </td>

                      {/* Model & Brand */}
                      <td className="p-3 max-w-xs">
                        <div className="font-bold text-slate-900">{ph.model}</div>
                        <div className="text-[11px] text-indigo-600 font-medium">{ph.brand}</div>
                      </td>

                      {/* Storage */}
                      <td className="p-3 font-semibold text-slate-800 whitespace-nowrap">
                        {ph.storage}
                      </td>

                      {/* RAM */}
                      <td className="p-3 text-slate-600 whitespace-nowrap font-medium">
                        {ph.ram || '—'}
                      </td>

                      {/* Color */}
                      <td className="p-3 text-slate-700 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-slate-400 border border-slate-300" />
                          {ph.color}
                        </span>
                      </td>

                      {/* Condition */}
                      <td className="p-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-slate-100 text-slate-700">
                          {ph.condition.replace('used_', 'Used ').replace('_', ' ')}
                        </span>
                      </td>

                      {/* Purchase Price */}
                      {canViewCost && (
                        <td className="p-3 text-right font-mono text-slate-700 whitespace-nowrap">
                          {formatBHD(cost)}
                        </td>
                      )}

                      {/* Selling Price */}
                      <td className="p-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                        {formatBHD(price)}
                      </td>

                      {/* Status */}
                      <td className="p-3 text-center whitespace-nowrap">
                        {getPhoneStatusBadge(ph.status)}
                      </td>

                      {/* Warranty & Supplier */}
                      <td className="p-3 text-[11px] text-slate-600 max-w-[160px]">
                        <div className="truncate font-medium text-slate-700">
                          {ph.warranty || ph.warrantyPeriod || '—'}
                        </div>
                        <div className="truncate text-slate-400 text-[10px]">
                          {ph.supplier || ph.supplierName || '—'}
                        </div>
                      </td>

                      {/* Actions */}
                      <td className="p-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Quick Status Toggle */}
                          {canEditPricesAndStock && (
                            <select
                              value={ph.status}
                              onChange={(e) =>
                                storage.updateIMEIPhone(ph.id, {
                                  status: e.target.value as PhoneStatus,
                                })
                              }
                              className="px-2 py-1 text-[11px] font-bold border border-slate-300 rounded-lg bg-white text-slate-700 focus:outline-none"
                              title="Update phone status"
                            >
                              <option value="in_stock">IN STOCK</option>
                              <option value="sold">SOLD</option>
                              <option value="returned">RETURNED</option>
                              <option value="in_repair">REPAIR</option>
                              <option value="defective">DEFECTIVE</option>
                            </select>
                          )}

                          <PortalActionMenu
                            buttonTitle="Phone Actions (Barcode, Edit, Delete)"
                            header={{
                              title: ph.imei1,
                              badge: ph.status.replace('_', ' '),
                            }}
                            items={[
                              {
                                id: 'barcode',
                                label: 'Generate Barcode Label',
                                icon: <Barcode className="w-3.5 h-3.5" />,
                                tone: 'indigo',
                                hidden: !onNavigate,
                                onClick: () => onNavigate?.('barcode_generator', ph.id),
                              },
                              {
                                id: 'edit',
                                label: 'Edit Phone Details',
                                icon: <Edit2 className="w-3.5 h-3.5" />,
                                tone: 'blue',
                                hidden: !canEditPricesAndStock,
                                onClick: () => {
                                  setEditingPhone(ph);
                                  setPhoneModalOpen(true);
                                },
                              },
                              {
                                id: 'delete',
                                label: 'Delete Phone Record',
                                icon: <Trash2 className="w-3.5 h-3.5" />,
                                tone: 'rose',
                                dividerBefore: true,
                                hidden: !canDeleteProduct,
                                onClick: () => handleDeletePhone(ph),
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

            {filteredPhones.length === 0 && (
              <div className="text-center py-12 text-slate-400 text-xs">
                No mobile phones match the filter criteria. Click &quot;Add Phone (IMEI)&quot; to register new serialized devices.
              </div>
            )}
          </div>
        </div>
      )}

      {/* =========================================================================
          VIEW 3: ITEM HISTORY & ADJUSTMENT (Comprehensive audit ledger & reconciliation)
          ========================================================================= */}
      {(activeTab === 'item_history_adjustment' ||
        activeTab === 'stock_adjustment' ||
        activeTab === 'movement_history') && (
        <ItemHistoryAdjustmentView
          products={state.products}
          movements={state.stock_movements || []}
          sales={state.sales || []}
          purchases={state.purchases || []}
          selectedProductId={historySelectedProductId}
          onSelectProduct={(id) => setHistorySelectedProductId(id)}
          onStartAdjustment={(product) => {
            setAdjustProduct(product);
            setAdjustModalOpen(true);
          }}
        />
      )}

      {/* =========================================================================
          VIEW: GODOWNS & WAREHOUSE LOCATIONS
          ========================================================================= */}
      {activeTab === 'godowns' && (
        <GodownsSection
          onOpenTransferForLocation={(locationId) => {
            setTransferProduct(null);
            setTransferInitialFromLocationId(locationId);
            setTransferModalOpen(true);
          }}
          onViewGodownReport={
            onNavigate
              ? (locationId) =>
                  onNavigate(
                    'reports',
                    locationId ? `godown_reports:${locationId}` : 'godown_reports'
                  )
              : undefined
          }
        />
      )}

      {/* =========================================================================
          VIEW 4: STOCK TRANSFER VIEW (Multi-Godown Transfers & Transfer History)
          ========================================================================= */}
      {activeTab === 'stock_transfer' && (() => {
        const allTransfers = storage.getStockTransfers();
        const locationOptions = getShopLocationOptions(state.godowns || [], { activeOnly: false });
        const filteredTransfers = allTransfers.filter((t) => {
          if (
            transferLocationFilter !== 'all' &&
            t.fromLocationId !== transferLocationFilter &&
            t.toLocationId !== transferLocationFilter
          ) {
            return false;
          }
          if (transferSearch.trim()) {
            const q = transferSearch.toLowerCase().trim();
            return (
              t.transferNumber.toLowerCase().includes(q) ||
              t.productName.toLowerCase().includes(q) ||
              (t.sku || '').toLowerCase().includes(q) ||
              t.fromLocationName.toLowerCase().includes(q) ||
              t.toLocationName.toLowerCase().includes(q) ||
              (t.remarks || '').toLowerCase().includes(q)
            );
          }
          return true;
        });

        const handleExportTransferPdf = async () => {
          const shopId = storage.getActiveShopId();
          const shopSettings = storage.getShopSettings(shopId);
          await downloadReportPdf({
            title: 'Multi-Godown Stock Transfer History',
            subtitle: 'Main Showroom & Warehouse Relocation Register',
            periodLabel: `Total Transfers: ${filteredTransfers.length}`,
            settings: shopSettings,
            shopName: shopSettings.shopName || 'QUICK BILL',
            orientation: 'landscape',
            fileName: `stock-transfers-${new Date().toISOString().slice(0, 10)}.pdf`,
            summaryCards: [
              { label: 'Total Transfers', value: String(filteredTransfers.length), tone: 'blue' },
              {
                label: 'Units Moved',
                value: String(filteredTransfers.reduce((s, t) => s + (t.quantity || 0), 0)),
                tone: 'emerald',
              },
            ],
            sections: [
              {
                title: 'Transfer Log',
                columns: [
                  { key: 'transferNumber', label: 'Transfer #', widthRatio: 1.3 },
                  { key: 'date', label: 'Date', widthRatio: 1 },
                  { key: 'productName', label: 'Item Name', widthRatio: 2 },
                  { key: 'fromLocationName', label: 'Source Location', widthRatio: 1.4 },
                  { key: 'toLocationName', label: 'Destination Location', widthRatio: 1.4 },
                  { key: 'quantity', label: 'Qty', align: 'right', widthRatio: 0.7 },
                  { key: 'status', label: 'Status', widthRatio: 0.9 },
                  { key: 'remarks', label: 'Remarks', widthRatio: 1.5 },
                ],
                rows: filteredTransfers.map((t) => ({
                  transferNumber: t.transferNumber,
                  date: t.date,
                  productName: t.productName,
                  fromLocationName: t.fromLocationName,
                  toLocationName: t.toLocationName,
                  quantity: `${t.quantity} ${t.unit || 'pcs'}`,
                  status: t.status.toUpperCase(),
                  remarks: t.remarks || '—',
                })),
                emptyMessage: 'No stock transfers recorded yet.',
              },
            ],
          });
        };

        const handleExportTransferExcel = () => {
          const shopId = storage.getActiveShopId();
          const shopSettings = storage.getShopSettings(shopId);
          exportReportToExcel({
            fileName: `stock-transfers-${new Date().toISOString().slice(0, 10)}.xlsx`,
            reportTitle: 'Multi-Godown Stock Transfer History',
            shopName: shopSettings.shopName || 'QUICK BILL',
            periodLabel: `Total Transfers: ${filteredTransfers.length}`,
            summaryRows: [
              { label: 'Total Transfers', value: filteredTransfers.length },
              {
                label: 'Total Units Transferred',
                value: filteredTransfers.reduce((s, t) => s + (t.quantity || 0), 0),
              },
            ],
            sheets: [
              {
                sheetName: 'Stock Transfers',
                title: 'Multi-Godown Stock Transfer Register',
                headers: [
                  'Transfer #',
                  'Date',
                  'Item Name',
                  'SKU',
                  'Source Location',
                  'Destination Location',
                  'Quantity',
                  'Unit',
                  'Cost Value (BHD)',
                  'Status',
                  'Remarks',
                  'Performed By',
                ],
                rows: filteredTransfers.map((t) => [
                  t.transferNumber,
                  t.date,
                  t.productName,
                  t.sku || '',
                  t.fromLocationName,
                  t.toLocationName,
                  t.quantity,
                  t.unit || 'pcs',
                  Number((t.totalValue || 0).toFixed(3)),
                  t.status.toUpperCase(),
                  t.remarks || '',
                  t.performedByName || '',
                ]),
              },
            ],
          });
        };

        return (
          <div className="space-y-4">
            <div className="bg-teal-50 border border-teal-200 rounded-2xl p-4 text-teal-900 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-sm text-teal-950 flex items-center gap-2">
                  <ArrowRightLeft className="w-4 h-4 text-teal-700" />
                  Godown &amp; Main Showroom Stock Transfers
                </h3>
                <p className="text-xs text-teal-700 mt-0.5">
                  Move inventory between Main Showroom and warehouses with live available quantity checks.
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setActiveTab('godowns')}
                  className="px-3.5 py-2 rounded-xl bg-white hover:bg-teal-100 text-teal-900 border border-teal-300 font-bold text-xs transition-colors cursor-pointer"
                >
                  Manage Godowns ({1 + (state.godowns || []).length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTransferProduct(null);
                    setTransferInitialFromLocationId(undefined);
                    setTransferModalOpen(true);
                  }}
                  className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs shadow-xs transition-colors shrink-0 cursor-pointer"
                >
                  + New Stock Transfer
                </button>
              </div>
            </div>

            {/* Transfer History Table */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="p-3.5 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <span className="font-bold text-xs text-slate-900 block">
                    Stock Transfer History ({filteredTransfers.length})
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Complete audit trail of showroom and godown stock movements
                  </span>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={transferSearch}
                      onChange={(e) => setTransferSearch(e.target.value)}
                      placeholder="Search transfer #, item, remarks..."
                      className="pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-teal-500 focus:outline-none"
                    />
                  </div>
                  <select
                    value={transferLocationFilter}
                    onChange={(e) => setTransferLocationFilter(e.target.value)}
                    className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold bg-white text-slate-700"
                  >
                    <option value="all">All Locations</option>
                    {locationOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleExportTransferPdf}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportTransferExcel}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Excel</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      <th className="p-3">Transfer #</th>
                      <th className="p-3">Date</th>
                      <th className="p-3">Item Name</th>
                      <th className="p-3">Source Location</th>
                      <th className="p-3">Destination Location</th>
                      <th className="p-3 text-center">Quantity</th>
                      <th className="p-3">Remarks</th>
                      <th className="p-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filteredTransfers.map((t) => (
                      <tr key={t.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="p-3 font-mono font-bold text-teal-700 whitespace-nowrap">
                          {t.transferNumber}
                        </td>
                        <td className="p-3 font-mono text-slate-600 whitespace-nowrap">{t.date}</td>
                        <td className="p-3">
                          <div className="font-bold text-slate-900">{t.productName}</div>
                          {t.sku && <div className="text-[10px] font-mono text-slate-400">{t.sku}</div>}
                        </td>
                        <td className="p-3">
                          <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 font-semibold text-[11px]">
                            {t.fromLocationName}
                          </span>
                        </td>
                        <td className="p-3">
                          <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold text-[11px]">
                            {t.toLocationName}
                          </span>
                        </td>
                        <td className="p-3 text-center font-mono font-bold text-slate-900 whitespace-nowrap">
                          {t.quantity} {t.unit || 'pcs'}
                        </td>
                        <td className="p-3 text-slate-600 text-[11px] max-w-xs truncate">
                          {t.remarks || '—'}
                        </td>
                        <td className="p-3 text-center">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              t.status === 'cancelled'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {t.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {filteredTransfers.length === 0 && (
                  <div className="text-center py-8 text-slate-400 text-xs">
                    No stock transfers recorded yet. Click &quot;+ New Stock Transfer&quot; to relocate stock.
                  </div>
                )}
              </div>
            </div>

            {/* Current Location Breakdown per Item */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="p-3.5 border-b border-slate-100 flex items-center justify-between">
                <span className="font-bold text-xs text-slate-800">Current Item Stock by Location</span>
                <span className="text-[11px] text-slate-500">Live units across Main Showroom &amp; Godowns</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      <th className="p-3">Product Name</th>
                      <th className="p-3">Category</th>
                      <th className="p-3 text-center">Total Stock</th>
                      <th className="p-3">Location Breakdown</th>
                      <th className="p-3 text-right">Transfer Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {state.products
                      .filter((p) => p.category !== 'services')
                      .map((p) => {
                        const breakdown = getAllLocationsAvailabilityForProduct(p, state.godowns || []);
                        return (
                          <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                            <td className="p-3 font-bold text-slate-900">{p.name}</td>
                            <td className="p-3 capitalize text-slate-600">{p.category.replace('_', ' ')}</td>
                            <td className="p-3 text-center font-mono font-bold text-slate-900">
                              {p.quantity ?? p.stock} {p.unit || 'pcs'}
                            </td>
                            <td className="p-3">
                              <div className="flex flex-wrap gap-1.5">
                                {breakdown.map((loc) => (
                                  <span
                                    key={loc.locationId}
                                    className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold border ${
                                      loc.availableQty > 0
                                        ? loc.isMainShowroom
                                          ? 'bg-blue-50 text-blue-800 border-blue-200'
                                          : 'bg-teal-50 text-teal-800 border-teal-200'
                                        : 'bg-slate-50 text-slate-400 border-slate-200'
                                    }`}
                                  >
                                    {loc.locationName}: <span className="font-mono font-bold">{loc.availableQty}</span>
                                  </span>
                                ))}
                              </div>
                            </td>
                            <td className="p-3 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setTransferProduct(p);
                                  setTransferInitialFromLocationId(undefined);
                                  setTransferModalOpen(true);
                                }}
                                className="px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer"
                              >
                                Transfer Stock
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {/* =========================================================================
          VIEW 5: STOCK MOVEMENT HISTORY (Table 17 audit trail)
          ========================================================================= */}
      {activeTab === 'movement_history' && (
        <div className="space-y-4">
          <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
            <div className="flex flex-col md:flex-row items-center justify-between gap-3">
              <div className="relative flex-1 w-full">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={movementSearch}
                  onChange={(e) => setMovementSearch(e.target.value)}
                  placeholder="Search movements by product, SKU, reference #, IMEI, or staff name..."
                  className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2 w-full md:w-auto">
                <select
                  value={movementTypeFilter}
                  onChange={(e) => setMovementTypeFilter(e.target.value)}
                  className="px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white text-slate-700 font-semibold focus:outline-none"
                >
                  <option value="all">All Movement Types</option>
                  <option value="purchase_in">Purchase In (Supplier PO)</option>
                  <option value="sale_out">Sale Out (POS Invoice)</option>
                  <option value="transfer">Internal Transfer</option>
                  <option value="adjustment_in">Adjustment In (Audit +)</option>
                  <option value="adjustment_out">Adjustment Out (Damage/Loss -)</option>
                  <option value="repair_out">Repair Out (Work Order)</option>
                  <option value="return_in">Customer Return</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="p-3">Timestamp</th>
                    <th className="p-3">Product / SKU</th>
                    <th className="p-3">Movement Type</th>
                    <th className="p-3 text-center">Change Qty</th>
                    <th className="p-3 text-center">Stock (Before &rarr; After)</th>
                    <th className="p-3">Reference Doc</th>
                    <th className="p-3">IMEI / Serial</th>
                    <th className="p-3 text-right">Valuation (BHD)</th>
                    <th className="p-3">Operator / Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredMovements.map((m) => {
                    const isAddition = m.quantity > 0;
                    const typeColors: Record<string, string> = {
                      purchase_in: 'bg-blue-100 text-blue-800 border-blue-200',
                      sale_out: 'bg-emerald-100 text-emerald-800 border-emerald-200',
                      transfer: 'bg-teal-100 text-teal-800 border-teal-200',
                      repair_out: 'bg-amber-100 text-amber-800 border-amber-200',
                      adjustment_in: 'bg-purple-100 text-purple-800 border-purple-200',
                      adjustment_out: 'bg-rose-100 text-rose-800 border-rose-200',
                      return_in: 'bg-indigo-100 text-indigo-800 border-indigo-200',
                    };

                    return (
                      <tr key={m.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="p-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                          {m.createdAt}
                        </td>
                        <td className="p-3">
                          <div className="font-bold text-slate-900">{m.productName}</div>
                          <div className="text-[11px] text-slate-500 font-mono">{m.sku || 'N/A'}</div>
                        </td>
                        <td className="p-3">
                          <span
                            className={`inline-block px-2.5 py-1 rounded-full font-bold text-[10px] uppercase border ${
                              typeColors[m.movementType] || 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {m.movementType.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="p-3 text-center font-mono font-bold">
                          <span
                            className={
                              m.movementType === 'transfer'
                                ? 'text-teal-700'
                                : isAddition
                                ? 'text-emerald-700'
                                : 'text-rose-700'
                            }
                          >
                            {m.movementType === 'transfer'
                              ? `${m.quantity}`
                              : isAddition
                              ? `+${m.quantity}`
                              : m.quantity}
                          </span>
                        </td>
                        <td className="p-3 text-center font-mono text-xs">
                          <span className="text-slate-500">{m.previousStock}</span>
                          <span className="mx-1 text-slate-400">&rarr;</span>
                          <span className="font-bold text-slate-900">{m.newStock}</span>
                        </td>
                        <td className="p-3 font-mono text-xs font-semibold text-blue-600">
                          <div>{m.referenceNumber || 'N/A'}</div>
                          {(m.fromLocationName || m.toLocationName || m.locationName) && (
                            <div className="text-[10px] font-sans font-semibold text-teal-700 mt-0.5">
                              {m.fromLocationName && m.toLocationName
                                ? `${m.fromLocationName} → ${m.toLocationName}`
                                : m.locationName}
                            </div>
                          )}
                        </td>
                        <td className="p-3">
                          {m.imeiNumbers && m.imeiNumbers.length > 0 ? (
                            <div className="flex flex-wrap gap-1 max-w-xs">
                              {m.imeiNumbers.map((im) => (
                                <span
                                  key={im}
                                  className="px-1.5 py-0.5 bg-slate-100 border border-slate-200 rounded font-mono text-[10px] text-slate-700"
                                >
                                  {im}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-slate-400 text-[11px]">-</span>
                          )}
                        </td>
                        <td className="p-3 text-right font-mono font-bold text-slate-800 whitespace-nowrap">
                          {formatBHD(m.totalValue || m.unitCost * Math.abs(m.quantity))}
                        </td>
                        <td className="p-3 text-[11px] text-slate-600 max-w-xs">
                          <div className="font-semibold text-slate-800">{m.performedByName}</div>
                          {m.notes && <div className="text-slate-500 italic">{m.notes}</div>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {filteredMovements.length === 0 && (
                <div className="text-center py-12 text-slate-400 text-xs">
                  No stock movements match your search criteria.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Product Add/Edit Modal */}
      <ProductModal
        isOpen={productModalOpen}
        product={editingProduct}
        defaultCategory={defaultCategory}
        onClose={() => setProductModalOpen(false)}
        onSave={handleSaveProduct}
      />

      {/* Phone Add/Edit Modal */}
      <PhoneModal
        isOpen={phoneModalOpen}
        phone={editingPhone}
        onClose={() => setPhoneModalOpen(false)}
        onSave={handleSavePhone}
      />

      {/* Stock Adjustment Modal */}
      <StockAdjustmentModal
        isOpen={adjustModalOpen}
        product={adjustProduct}
        onClose={() => setAdjustModalOpen(false)}
        onAdjust={handleCommitAdjustment}
      />

      {/* Stock Transfer Modal */}
      <StockTransferModal
        isOpen={transferModalOpen}
        product={transferProduct}
        allProducts={state.products}
        initialFromLocationId={transferInitialFromLocationId}
        onClose={() => {
          setTransferModalOpen(false);
          setTransferInitialFromLocationId(undefined);
        }}
        onTransfer={handleCommitTransfer}
      />

      {/* Item History & Adjustment Modal */}
      <ItemHistoryModal
        isOpen={historyModalOpen}
        product={historyProduct}
        movements={state.stock_movements || []}
        sales={state.sales || []}
        purchases={state.purchases || []}
        onClose={() => {
          setHistoryModalOpen(false);
          setHistoryProduct(null);
        }}
        onAdjust={(prod) => {
          setHistoryModalOpen(false);
          setAdjustProduct(prod);
          setAdjustModalOpen(true);
        }}
      />

      <ConfirmDeleteModal
        isOpen={Boolean(pendingDelete)}
        title={pendingDelete?.type === 'phone' ? 'Delete Phone Record?' : 'Delete Product?'}
        itemName={
          pendingDelete?.type === 'phone'
            ? `${pendingDelete.record.brand} ${pendingDelete.record.model} (IMEI: ${pendingDelete.record.imei1})`
            : pendingDelete?.record.name
        }
        isDeleting={isDeletingRecord}
        onCancel={() => setPendingDelete(null)}
        onConfirm={handleConfirmPendingDelete}
      />
    </div>
  );
};
