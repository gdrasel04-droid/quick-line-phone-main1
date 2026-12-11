import React, { useState, useMemo } from 'react';
import {
  TrendingUp,
  DollarSign,
  ShoppingBag,
  Wrench,
  AlertTriangle,
  Users,
  Building2,
  Boxes,
  Clock,
  ArrowUpRight,
  Eye,
  Receipt,
  Truck,
  Plus,
  X,
  Phone,
  CheckCircle2,
  AlertCircle,
  Tag,
  ArrowRight,
  Calendar,
  CreditCard,
  Banknote,
  MapPin,
  FileText,
  Search,
  Smartphone,
  UserCheck,
  Briefcase,
  ExternalLink,
  ChevronRight,
  Hash,
  ShieldCheck,
  Layers,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  ModuleId,
  Sale,
  RepairTicket,
  Customer,
  Supplier,
  ExpenseCategory,
  PaymentMethod,
  Product,
  PurchaseOrder,
  ProductIMEI,
  Salesman,
} from '../../types';
import { useStorage } from '../../hooks/useStorage';
import { formatBHD, getRepairFinancials, isRepairRevenueRecognized } from '../../services/storage';
import { formatDateTime12h, splitDateTime12h } from '../../utils/dateUtils';
import { executeOneClickWhatsAppSend } from '../../utils/whatsappInvoiceService';
import { emitWhatsAppToast } from '../../utils/whatsappToast';

interface DashboardViewProps {
  onNavigate: (module: ModuleId) => void;
  onViewSaleReceipt: (sale: Sale) => void;
  onViewRepairTicket: (ticket: RepairTicket) => void;
  onOpenNewSale?: () => void;
  onOpenQuickSale?: () => void;
  onOpenNewPurchase?: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  onNavigate,
  onViewSaleReceipt,
  onViewRepairTicket,
  onOpenNewSale,
  onOpenQuickSale,
  onOpenNewPurchase,
}) => {
  const { state, storage, activeUser } = useStorage();
  const permissions = storage.getUserPermissions(activeUser);
  const canViewProfitAndCost = permissions.canViewProfitAndCost;

  // Dashboard Date Filter State (Today, Yesterday, This Week, This Month, This Year, All Time, Custom Date Range)
  const [datePreset, setDatePreset] = useState<
    'today' | 'yesterday' | 'this_week' | 'this_month' | 'this_year' | 'all' | 'custom'
  >('today');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');

  const metrics = useMemo(
    () =>
      storage.getDashboardMetrics({
        preset: datePreset,
        startDate: customStartDate || undefined,
        endDate: customEndDate || undefined,
      }),
    [state, storage, datePreset, customStartDate, customEndDate]
  );

  // Global Dashboard Search State
  const [globalSearchTerm, setGlobalSearchTerm] = useState('');
  const [globalSearchCategory, setGlobalSearchCategory] = useState<
    'all' | 'products' | 'sales' | 'purchases' | 'customers' | 'suppliers' | 'repairs' | 'imei' | 'salesmen'
  >('all');

  // Detail Modal States for Search Results
  const [selectedCustomerDetail, setSelectedCustomerDetail] = useState<Customer | null>(null);
  const [selectedSupplierDetail, setSelectedSupplierDetail] = useState<Supplier | null>(null);
  const [selectedSalesmanDetail, setSelectedSalesmanDetail] = useState<Salesman | null>(null);
  const [selectedPurchaseDetail, setSelectedPurchaseDetail] = useState<PurchaseOrder | null>(null);
  const [selectedImeiDetail, setSelectedImeiDetail] = useState<ProductIMEI | null>(null);
  const [selectedProductDetail, setSelectedProductDetail] = useState<Product | null>(null);

  // Quick Action Modal States
  const [quickRepairOpen, setQuickRepairOpen] = useState(false);
  const [quickCustomerOpen, setQuickCustomerOpen] = useState(false);
  const [quickExpenseOpen, setQuickExpenseOpen] = useState(false);
  const [dashboardToast, setDashboardToast] = useState<string | null>(null);

  // Quick Repair Form State
  const [repairCustomerName, setRepairCustomerName] = useState('');
  const [repairCustomerPhone, setRepairCustomerPhone] = useState('');
  const [repairDeviceBrand, setRepairDeviceBrand] = useState('');
  const [repairDeviceModel, setRepairDeviceModel] = useState('');
  const [repairIssue, setRepairIssue] = useState('');
  const [repairPartsCost, setRepairPartsCost] = useState('');
  const [repairLaborCost, setRepairLaborCost] = useState('');
  const [repairAdvance, setRepairAdvance] = useState('');
  const [repairQuickSendSending, setRepairQuickSendSending] = useState(false);

  // Quick Customer Form State
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custCPR, setCustCPR] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [custAddress, setCustAddress] = useState('');
  const [custNotes, setCustNotes] = useState('');

  // Quick Expense Form State
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('shop_supplies');
  const [expTitle, setExpTitle] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expDate, setExpDate] = useState(new Date().toISOString().split('T')[0]);
  const [expPaymentMethod, setExpPaymentMethod] = useState<PaymentMethod>('benefit_pay');
  const [expPaidTo, setExpPaidTo] = useState('');
  const [expNotes, setExpNotes] = useState('');

  const triggerToast = (msg: string) => {
    setDashboardToast(msg);
    setTimeout(() => {
      setDashboardToast(null);
    }, 3500);
  };

  // Helper Stats
  const totalUnitsInStock = state.products.reduce((sum, p) => sum + (p.stock || 0), 0);
  const readyRepairsCount = state.repairs.filter((r) => r.status === 'ready').length;
  const inProgressRepairsCount = state.repairs.filter(
    (r) => r.status === 'in_progress' || r.status === 'diagnosing'
  ).length;

  const profitMarginPercent =
    metrics.todaySalesAmount > 0
      ? ((metrics.grossProfit / metrics.todaySalesAmount) * 100).toFixed(1)
      : null;

  // Requirement 2 & 3: Global Search across 8 core entities:
  // - Items/Inventory (Name, SKU/Code, Barcode, Brand, Model)
  // - Customers (Name, Phone, CPR)
  // - Suppliers (Company Name, Contact Person, Phone, CR)
  // - Sales Invoices (Invoice Number, Customer Name, Phone, Items)
  // - Purchase Invoices (PO Number, Supplier Invoice No, Supplier Name)
  // - Repairs (Repair ID/Ticket Number, Customer Name, Phone, Device, IMEI)
  // - IMEI (IMEI 1, IMEI 2, Serial, Model, Brand)
  // - Salesmen (Name, Phone, National ID/CPR)
  const searchResults = useMemo(() => {
    const q = globalSearchTerm.toLowerCase().trim();
    if (!q) {
      return {
        products: [] as Product[],
        sales: [] as Sale[],
        purchases: [] as PurchaseOrder[],
        customers: [] as Customer[],
        suppliers: [] as Supplier[],
        repairs: [] as RepairTicket[],
        imei: [] as ProductIMEI[],
        salesmen: [] as Salesman[],
        totalCount: 0,
      };
    }

    // 1. Items / Inventory
    const matchedProducts = state.products.filter((p) => {
      const name = (p.name || '').toLowerCase();
      const sku = (p.sku || p.code || '').toLowerCase();
      const barcode = (p.barcode || '').toLowerCase();
      const brand = (p.brand || '').toLowerCase();
      const model = (p.model || '').toLowerCase();
      return (
        name.includes(q) ||
        sku.includes(q) ||
        barcode.includes(q) ||
        brand.includes(q) ||
        model.includes(q)
      );
    });

    // 2. Customers
    const matchedCustomers = state.customers.filter((c) => {
      const name = (c.name || '').toLowerCase();
      const phone = (c.phone || '').toLowerCase();
      const cpr = (c.cprNumber || '').toLowerCase();
      return name.includes(q) || phone.includes(q) || cpr.includes(q);
    });

    // 3. Suppliers
    const matchedSuppliers = state.suppliers.filter((s) => {
      const company = (s.companyName || '').toLowerCase();
      const contact = (s.contactPerson || '').toLowerCase();
      const phone = (s.phone || '').toLowerCase();
      const cr = (s.crNumber || '').toLowerCase();
      return company.includes(q) || contact.includes(q) || phone.includes(q) || cr.includes(q);
    });

    // 4. Sales Invoices
    const matchedSales = state.sales.filter((sale) => {
      const inv = (sale.invoiceNumber || '').toLowerCase();
      const cust = (sale.customerName || '').toLowerCase();
      const phone = (sale.customerPhone || '').toLowerCase();
      const itemMatch = sale.items?.some(
        (it) =>
          (it.productName || '').toLowerCase().includes(q) ||
          (it.sku || '').toLowerCase().includes(q)
      );
      return inv.includes(q) || cust.includes(q) || phone.includes(q) || itemMatch;
    });

    // 5. Purchase Invoices
    const matchedPurchases = state.purchases.filter((po) => {
      const poNum = (po.purchaseNumber || '').toLowerCase();
      const supInv = (po.supplierInvoiceNo || '').toLowerCase();
      const supName = (po.supplierName || po.supplier || '').toLowerCase();
      return poNum.includes(q) || supInv.includes(q) || supName.includes(q);
    });

    // 6. Repairs
    const matchedRepairs = state.repairs.filter((r) => {
      const ticket = (r.ticketNumber || r.id || '').toLowerCase();
      const cust = (r.customerName || '').toLowerCase();
      const phone = (r.customerPhone || '').toLowerCase();
      const brand = (r.deviceBrand || '').toLowerCase();
      const model = (r.deviceModel || '').toLowerCase();
      const imei = (r.imeiOrSerial || r.deviceImei || '').toLowerCase();
      return (
        ticket.includes(q) ||
        cust.includes(q) ||
        phone.includes(q) ||
        brand.includes(q) ||
        model.includes(q) ||
        imei.includes(q)
      );
    });

    // 7. IMEI Records
    const imeiSource = state.product_imei || state.imeiPhones || [];
    const matchedImei = imeiSource.filter((item) => {
      const imei1 = (item.imei1 || '').toLowerCase();
      const imei2 = (item.imei2 || '').toLowerCase();
      const serial = (item.serialNumber || '').toLowerCase();
      const model = (item.model || item.productName || '').toLowerCase();
      const brand = (item.brand || '').toLowerCase();
      return (
        imei1.includes(q) ||
        imei2.includes(q) ||
        serial.includes(q) ||
        model.includes(q) ||
        brand.includes(q)
      );
    });

    // 8. Salesmen
    const salesmenSource = (state.salesmen || []).filter((sm) =>
      storage.isVisibleFieldAgentDirectoryRecord(sm)
    );
    const matchedSalesmen = salesmenSource.filter((sm) => {
      const name = (sm.name || '').toLowerCase();
      const phone = (sm.phone || '').toLowerCase();
      const cpr = (sm.nationalId || '').toLowerCase();
      return name.includes(q) || phone.includes(q) || cpr.includes(q);
    });

    const totalCount =
      matchedProducts.length +
      matchedSales.length +
      matchedPurchases.length +
      matchedCustomers.length +
      matchedSuppliers.length +
      matchedRepairs.length +
      matchedImei.length +
      matchedSalesmen.length;

    return {
      products: matchedProducts,
      sales: matchedSales,
      purchases: matchedPurchases,
      customers: matchedCustomers,
      suppliers: matchedSuppliers,
      repairs: matchedRepairs,
      imei: matchedImei,
      salesmen: matchedSalesmen,
      totalCount,
    };
  }, [globalSearchTerm, state]);

  // Handlers for Quick Action Modals
  const submitQuickRepair = async (andQuickSend: boolean) => {
    if (!repairCustomerName.trim() || !repairDeviceModel.trim() || !repairIssue.trim()) {
      triggerToast('Please fill in customer name, device model, and issue description.');
      return;
    }

    const partsVal = Number((parseFloat(repairPartsCost) || 0).toFixed(3));
    const laborVal = Number((parseFloat(repairLaborCost) || 0).toFixed(3));
    const totalCost = Number((partsVal + laborVal).toFixed(3));
    const advance = Number((parseFloat(repairAdvance) || 0).toFixed(3));

    const newTicket = storage.addRepairTicket({
      customerName: repairCustomerName.trim(),
      customerPhone: repairCustomerPhone.trim(),
      deviceBrand: repairDeviceBrand || 'Other',
      deviceModel: repairDeviceModel.trim(),
      issueDescription: repairIssue.trim(),
      estimatedCost: totalCost,
      laborCost: laborVal,
      partsCost: partsVal,
      finalCost: totalCost,
      advancePaid: advance,
      balanceDue: Math.max(0, Number((totalCost - advance).toFixed(3))),
      status: 'received',
      technicianName: activeUser?.name || 'Lead Technician',
      spareParts: [],
    });

    // Reset form & close
    setRepairCustomerName('');
    setRepairCustomerPhone('');
    setRepairDeviceBrand('');
    setRepairDeviceModel('');
    setRepairIssue('');
    setRepairPartsCost('');
    setRepairLaborCost('');
    setRepairAdvance('');
    setQuickRepairOpen(false);

    if (andQuickSend) {
      const resolvedShopId = newTicket.shopId || state.activeShopId || 'branch_1';
      if (!storage.hasFeatureAccess('special.auto_backend_whatsapp', resolvedShopId)) {
        emitWhatsAppToast('error', 'Auto Backend WhatsApp Message is disabled on this shop plan.');
        triggerToast(`Repair Ticket ${newTicket.ticketNumber} created.`);
        onViewRepairTicket(newTicket);
        return;
      }
      setRepairQuickSendSending(true);
      try {
        const settings = storage.getShopSettings(resolvedShopId);
        const customerInfo =
          state.customers.find(
            (c) =>
              (newTicket.customerId && c.id === newTicket.customerId) ||
              (newTicket.customerPhone && c.phone === newTicket.customerPhone)
          ) || null;
        const rawDate = newTicket.receivedDate || newTicket.createdAt || new Date().toISOString();
        const splitDt = splitDateTime12h(rawDate);
        const res = await executeOneClickWhatsAppSend({
          repairTicket: newTicket,
          settings,
          customerInfo,
          customersList: state.customers,
          format: 'a4',
          invoiceDateTime: {
            date: splitDt.date || '',
            time: splitDt.time || '',
            full: formatDateTime12h(rawDate),
          },
          paymentInfo: { label: 'CASH', short: 'CASH', arabic: '' },
          shopId: resolvedShopId,
          silentBackgroundOnly: false,
          requireBackendSend: true,
        });
        if (res.status === 'sent') {
          emitWhatsAppToast('success', 'WhatsApp Sent Successfully');
          triggerToast(`Repair Ticket ${newTicket.ticketNumber} created & sent on WhatsApp!`);
        } else {
          emitWhatsAppToast('error', res.errorMessage || 'WhatsApp Send Failed');
          triggerToast(res.errorMessage || `Ticket ${newTicket.ticketNumber} created, but WhatsApp could not be sent.`);
        }
      } catch {
        emitWhatsAppToast('error', 'WhatsApp Send Failed');
      } finally {
        setRepairQuickSendSending(false);
      }
      return;
    }

    triggerToast(`Repair Ticket ${newTicket.ticketNumber} created successfully!`);
    onViewRepairTicket(newTicket);
  };

  const handleCreateQuickRepair = (e: React.FormEvent) => {
    e.preventDefault();
    void submitQuickRepair(false);
  };

  const handleCreateQuickCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!custName.trim() || !custPhone.trim()) {
      triggerToast('Please provide both Customer Name and Phone Number.');
      return;
    }

    const newCustomer = storage.addCustomer({
      name: custName.trim(),
      phone: custPhone.trim(),
      cprNumber: custCPR.trim() || undefined,
      email: custEmail.trim() || undefined,
      address: custAddress.trim() || undefined,
      notes: custNotes.trim() || undefined,
    });

    setCustName('');
    setCustPhone('');
    setCustCPR('');
    setCustEmail('');
    setCustAddress('');
    setCustNotes('');
    setQuickCustomerOpen(false);

    triggerToast(`Customer ${newCustomer.name} created successfully!`);
  };

  const handleCreateQuickExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const amountVal = parseFloat(expAmount);
    if (!expTitle.trim() || isNaN(amountVal) || amountVal <= 0) {
      triggerToast('Please provide a valid Expense Title and Amount.');
      return;
    }

    const newExp = storage.addExpense({
      category: expCategory,
      title: expTitle.trim(),
      amount: amountVal,
      date: expDate || new Date().toISOString().split('T')[0],
      paymentMethod: expPaymentMethod,
      paidTo: expPaidTo.trim() || undefined,
      notes: expNotes.trim() || undefined,
    });

    setExpTitle('');
    setExpAmount('');
    setExpPaidTo('');
    setExpNotes('');
    setQuickExpenseOpen(false);

    triggerToast(`Expense of ${formatBHD(newExp.amount)} recorded!`);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Toast Notification */}
      {dashboardToast && (
        <div className="fixed top-20 right-4 z-50 bg-slate-900 text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-xl flex items-center gap-2 border border-slate-700 animate-in fade-in slide-in-from-top-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{dashboardToast}</span>
        </div>
      )}

      {/* Top Welcome Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 rounded-2xl p-5 lg:p-6 text-white shadow-md relative overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-300 uppercase tracking-wider mb-1">
              <span>{state.settings.address || state.settings.location || 'Kingdom of Bahrain'}</span>
              {Boolean(state.settings.crNumber) && (
                <>
                  <span>•</span>
                  <span className="text-emerald-400 font-mono">CR: {state.settings.crNumber}</span>
                </>
              )}
            </div>
            <h1 className="text-2xl lg:text-3xl font-black tracking-tight text-white">
              {state.settings.storeName}
            </h1>
            <p className="text-slate-300 text-xs mt-1">
              Mobile Phone Sales, Accessories, IMEI Inventory & Hardware Repair Management Console
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="bg-slate-800/80 backdrop-blur-xs border border-slate-700/80 rounded-xl px-3.5 py-2 text-right">
              <div className="text-[10px] text-slate-400 font-medium uppercase">Active Staff</div>
              <div className="text-xs font-bold text-slate-100 flex items-center justify-end gap-1.5 mt-0.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                <span>{activeUser?.name || 'Administrator'}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Decorative background glow */}
        <div className="absolute right-0 top-0 -mt-8 -mr-8 w-64 h-64 bg-blue-500/10 rounded-full blur-3xl pointer-events-none"></div>
      </div>

      {/* =========================================================================
          GLOBAL DASHBOARD SEARCH BAR (Requirements 1, 2, 3, 4 & 5)
          - Clearly visible on Dashboard
          - Searches existing real data across all 8 entities:
            Items, Customers, Suppliers, Sales Invoices, Purchase Invoices,
            Repairs, IMEI, Salesmen
          - Search by Item Name, SKU/Code, Barcode, Customer Name, Phone,
            Invoice #, Supplier Name, Repair ID, IMEI, Salesman Name
          - Grouped by type with category filters
          - Clicking result opens existing relevant page / details
          ========================================================================= */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-100">
              <Search className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <span>Global System Search</span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                  Universal Index
                </span>
              </h2>
              <p className="text-[11px] text-slate-500">
                Search live items, invoices, customers, suppliers, repairs, IMEI phones &amp; salesmen in real-time
              </p>
            </div>
          </div>

          {globalSearchTerm.trim() && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-600 font-mono">
                {searchResults.totalCount} match{searchResults.totalCount !== 1 ? 'es' : ''} found
              </span>
              <button
                type="button"
                onClick={() => setGlobalSearchTerm('')}
                className="text-xs text-rose-600 hover:text-rose-800 font-bold underline cursor-pointer"
              >
                Clear Search
              </button>
            </div>
          )}
        </div>

        {/* Global Search Input Box */}
        <div className="relative">
          <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
            <Search className="w-5 h-5 text-blue-600" />
          </div>
          <input
            type="text"
            value={globalSearchTerm}
            onChange={(e) => setGlobalSearchTerm(e.target.value)}
            placeholder="Search by Item Name, SKU, Barcode, Customer Name, Phone, Invoice #, Supplier, Repair ID, IMEI, Salesman..."
            className="w-full pl-11 pr-24 py-3 bg-slate-50 focus:bg-white border-2 border-slate-200 focus:border-blue-500 rounded-xl text-xs sm:text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-hidden transition-all shadow-inner"
          />
          {globalSearchTerm ? (
            <button
              type="button"
              onClick={() => setGlobalSearchTerm('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 px-2.5 py-1 text-xs font-bold text-slate-400 hover:text-slate-700 bg-slate-200 hover:bg-slate-300 rounded-lg transition-colors cursor-pointer"
            >
              ✕ Clear
            </button>
          ) : (
            <div className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-slate-400 font-mono hidden sm:block bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
              Live Real-Time
            </div>
          )}
        </div>

        {/* Search Results Display Area */}
        {globalSearchTerm.trim() !== '' && (
          <div className="space-y-4 pt-1 animate-in fade-in">
            {/* Category Filter Pills (Group selector) */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0 mr-1">
                Filter Type:
              </span>
              {[
                { id: 'all', label: 'All Results', count: searchResults.totalCount },
                { id: 'products', label: 'Items', count: searchResults.products.length, icon: Boxes },
                { id: 'sales', label: 'Invoices', count: searchResults.sales.length, icon: Receipt },
                { id: 'purchases', label: 'Purchases', count: searchResults.purchases.length, icon: Truck },
                { id: 'customers', label: 'Customers', count: searchResults.customers.length, icon: Users },
                { id: 'suppliers', label: 'Suppliers', count: searchResults.suppliers.length, icon: Building2 },
                { id: 'repairs', label: 'Repairs', count: searchResults.repairs.length, icon: Wrench },
                { id: 'imei', label: 'IMEI', count: searchResults.imei.length, icon: Smartphone },
                { id: 'salesmen', label: 'Salesmen', count: searchResults.salesmen.length, icon: UserCheck },
              ].map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setGlobalSearchCategory(cat.id as any)}
                  className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 text-xs ${
                    globalSearchCategory === cat.id
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  {cat.icon && <cat.icon className="w-3.5 h-3.5" />}
                  <span>{cat.label}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                      globalSearchCategory === cat.id
                        ? 'bg-blue-700 text-blue-100'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {cat.count}
                  </span>
                </button>
              ))}
            </div>

            {/* Zero Results Notice */}
            {searchResults.totalCount === 0 && (
              <div className="py-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-slate-500 space-y-2">
                <Search className="w-8 h-8 mx-auto text-slate-300" />
                <p className="font-bold text-slate-700 text-xs">
                  No matching records found for &ldquo;<span className="text-slate-900">{globalSearchTerm}</span>&rdquo;
                </p>
                <p className="text-[11px] text-slate-400 max-w-md mx-auto">
                  Try searching by Item Name, SKU/Code, Barcode, Customer Phone, CPR, Invoice #, Supplier, Repair Ticket #, or IMEI.
                </p>
              </div>
            )}

            {/* GROUPED RESULTS SECTIONS */}
            <div className="space-y-5">
              {/* 1. Items / Inventory Results */}
              {(globalSearchCategory === 'all' || globalSearchCategory === 'products') &&
                searchResults.products.length > 0 && (
                  <div className="bg-slate-50/70 rounded-2xl p-4 border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Boxes className="w-4 h-4 text-blue-600" />
                        <h3 className="font-extrabold text-xs uppercase tracking-wider text-slate-900">
                          Items / Inventory ({searchResults.products.length})
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate('inventory')}
                        className="text-xs font-bold text-blue-600 hover:text-blue-800 flex items-center gap-1 cursor-pointer"
                      >
                        <span>Go to Inventory</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {searchResults.products.slice(0, 6).map((item) => (
                        <div
                          key={item.id}
                          className="bg-white rounded-xl p-3.5 border border-slate-200 shadow-2xs hover:border-blue-300 hover:shadow-xs transition-all space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h4 className="font-extrabold text-xs text-slate-900 truncate" title={item.name}>
                                {item.name}
                              </h4>
                              <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-slate-500">
                                <span className="capitalize">{item.category}</span>
                                {item.brand && <span>• {item.brand}</span>}
                              </div>
                            </div>
                            <span className="font-mono font-black text-xs text-emerald-700 shrink-0">
                              {formatBHD(item.sellingPrice)}
                            </span>
                          </div>

                          <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 pt-1 border-t border-slate-100">
                            <span>SKU: {item.sku || item.code || '—'}</span>
                            <span>Stock: <strong className="text-slate-800">{item.stock ?? item.quantity ?? 0} {item.unit || 'pcs'}</strong></span>
                          </div>

                          {item.barcode && (
                            <div className="text-[10px] font-mono text-slate-400">
                              Barcode: <span className="text-slate-700">{item.barcode}</span>
                            </div>
                          )}

                          <div className="flex items-center justify-between pt-1 gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedProductDetail(item)}
                              className="text-[11px] font-bold text-slate-600 hover:text-slate-900 px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 cursor-pointer"
                            >
                              Quick View
                            </button>
                            <button
                              type="button"
                              onClick={() => onNavigate('inventory')}
                              className="text-[11px] font-bold text-blue-600 hover:text-blue-800 flex items-center gap-1 cursor-pointer"
                            >
                              <span>Open in Inventory</span>
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* 2. Sales Invoices Results */}
              {(globalSearchCategory === 'all' || globalSearchCategory === 'sales') &&
                searchResults.sales.length > 0 && (
                  <div className="bg-slate-50/70 rounded-2xl p-4 border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Receipt className="w-4 h-4 text-emerald-600" />
                        <h3 className="font-extrabold text-xs uppercase tracking-wider text-slate-900">
                          Sales Invoices ({searchResults.sales.length})
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate('invoices')}
                        className="text-xs font-bold text-emerald-600 hover:text-emerald-800 flex items-center gap-1 cursor-pointer"
                      >
                        <span>Go to Invoices</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {searchResults.sales.slice(0, 6).map((sale) => (
                        <div
                          key={sale.id}
                          className="bg-white rounded-xl p-3.5 border border-slate-200 shadow-2xs hover:border-emerald-300 hover:shadow-xs transition-all space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-mono font-bold text-xs text-blue-700 block truncate">
                                {sale.invoiceNumber}
                              </span>
                              <div className="text-xs font-bold text-slate-800 truncate mt-0.5">
                                {sale.customerName || 'Walk-in Customer'}
                              </div>
                            </div>
                            <span className="font-mono font-black text-xs text-slate-900 shrink-0">
                              {formatBHD(sale.grandTotal)}
                            </span>
                          </div>

                          <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1 border-t border-slate-100">
                            <span>{formatDateTime12h(sale.date || sale.createdAt)}</span>
                            <span className="capitalize">{sale.paymentMethod?.replace('_', ' ')}</span>
                          </div>

                          {sale.dueAmount > 0 && (
                            <div className="text-[10px] font-mono text-amber-700 font-bold bg-amber-50 px-1.5 py-0.5 rounded">
                              Due: {formatBHD(sale.dueAmount)}
                            </div>
                          )}

                          <div className="flex items-center justify-end pt-1">
                            <button
                              type="button"
                              onClick={() => onViewSaleReceipt(sale)}
                              className="w-full text-center text-xs font-bold text-emerald-700 hover:text-emerald-900 bg-emerald-50 hover:bg-emerald-100 py-1.5 rounded-lg border border-emerald-200 transition-colors flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Open Invoice Details</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* 3. Purchase Invoices Results */}
              {(globalSearchCategory === 'all' || globalSearchCategory === 'purchases') &&
                searchResults.purchases.length > 0 && (
                  <div className="bg-slate-50/70 rounded-2xl p-4 border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Truck className="w-4 h-4 text-indigo-600" />
                        <h3 className="font-extrabold text-xs uppercase tracking-wider text-slate-900">
                          Purchase Invoices ({searchResults.purchases.length})
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate('purchases')}
                        className="text-xs font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 cursor-pointer"
                      >
                        <span>Go to Purchases</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {searchResults.purchases.slice(0, 6).map((po) => (
                        <div
                          key={po.id}
                          className="bg-white rounded-xl p-3.5 border border-slate-200 shadow-2xs hover:border-indigo-300 hover:shadow-xs transition-all space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-mono font-bold text-xs text-indigo-700 block truncate">
                                {po.purchaseNumber}
                              </span>
                              <div className="text-xs font-bold text-slate-800 truncate mt-0.5">
                                {po.supplierName || po.supplier || 'Wholesale Supplier'}
                              </div>
                            </div>
                            <span className="font-mono font-black text-xs text-slate-900 shrink-0">
                              {formatBHD(po.grandTotal)}
                            </span>
                          </div>

                          <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1 border-t border-slate-100">
                            <span>Supplier Inv: {po.supplierInvoiceNo || '—'}</span>
                            <span>{formatDateTime12h(po.date || po.createdAt)}</span>
                          </div>

                          <div className="flex items-center justify-end pt-1">
                            <button
                              type="button"
                              onClick={() => setSelectedPurchaseDetail(po)}
                              className="w-full text-center text-xs font-bold text-indigo-700 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100 py-1.5 rounded-lg border border-indigo-200 transition-colors flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>View Purchase Details</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* 4. Customers Results */}
              {(globalSearchCategory === 'all' || globalSearchCategory === 'customers') &&
                searchResults.customers.length > 0 && (
                  <div className="bg-slate-50/70 rounded-2xl p-4 border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Users className="w-4 h-4 text-teal-600" />
                        <h3 className="font-extrabold text-xs uppercase tracking-wider text-slate-900">
                          Customers ({searchResults.customers.length})
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate('customers')}
                        className="text-xs font-bold text-teal-600 hover:text-teal-800 flex items-center gap-1 cursor-pointer"
                      >
                        <span>Go to Customers</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {searchResults.customers.slice(0, 6).map((c) => (
                        <div
                          key={c.id}
                          className="bg-white rounded-xl p-3.5 border border-slate-200 shadow-2xs hover:border-teal-300 hover:shadow-xs transition-all space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h4 className="font-extrabold text-xs text-slate-900 truncate">
                                {c.name}
                              </h4>
                              <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                                {c.phone}
                              </div>
                            </div>
                            {c.dueBalance > 0 ? (
                              <span className="font-mono font-bold text-xs text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                Due: {formatBHD(c.dueBalance)}
                              </span>
                            ) : (
                              <span className="text-[10px] text-emerald-700 font-bold bg-emerald-50 px-1.5 py-0.5 rounded">
                                Settled
                              </span>
                            )}
                          </div>

                          {c.cprNumber && (
                            <div className="text-[10px] font-mono text-slate-400">
                              CPR: {c.cprNumber}
                            </div>
                          )}

                          <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                            <button
                              type="button"
                              onClick={() => setSelectedCustomerDetail(c)}
                              className="w-full text-center text-xs font-bold text-teal-700 hover:text-teal-900 bg-teal-50 hover:bg-teal-100 py-1.5 rounded-lg border border-teal-200 transition-colors flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Users className="w-3.5 h-3.5" />
                              <span>View Customer Details</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* 5. Suppliers Results */}
              {(globalSearchCategory === 'all' || globalSearchCategory === 'suppliers') &&
                searchResults.suppliers.length > 0 && (
                  <div className="bg-slate-50/70 rounded-2xl p-4 border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-purple-600" />
                        <h3 className="font-extrabold text-xs uppercase tracking-wider text-slate-900">
                          Suppliers ({searchResults.suppliers.length})
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate('suppliers')}
                        className="text-xs font-bold text-purple-600 hover:text-purple-800 flex items-center gap-1 cursor-pointer"
                      >
                        <span>Go to Suppliers</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {searchResults.suppliers.slice(0, 6).map((sup) => (
                        <div
                          key={sup.id}
                          className="bg-white rounded-xl p-3.5 border border-slate-200 shadow-2xs hover:border-purple-300 hover:shadow-xs transition-all space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h4 className="font-extrabold text-xs text-slate-900 truncate">
                                {sup.companyName}
                              </h4>
                              <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                                Contact: {sup.contactPerson}
                              </div>
                            </div>
                            {sup.dueBalance > 0 ? (
                              <span className="font-mono font-bold text-xs text-purple-700 bg-purple-50 px-1.5 py-0.5 rounded border border-purple-200">
                                Due: {formatBHD(sup.dueBalance)}
                              </span>
                            ) : (
                              <span className="text-[10px] text-emerald-700 font-bold bg-emerald-50 px-1.5 py-0.5 rounded">
                                Settled
                              </span>
                            )}
                          </div>

                          <div className="text-[10px] font-mono text-slate-400">
                            Phone: {sup.phone}
                          </div>

                          <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                            <button
                              type="button"
                              onClick={() => setSelectedSupplierDetail(sup)}
                              className="w-full text-center text-xs font-bold text-purple-700 hover:text-purple-900 bg-purple-50 hover:bg-purple-100 py-1.5 rounded-lg border border-purple-200 transition-colors flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Building2 className="w-3.5 h-3.5" />
                              <span>View Supplier Details</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* 6. Hardware Repairs Results */}
              {(globalSearchCategory === 'all' || globalSearchCategory === 'repairs') &&
                searchResults.repairs.length > 0 && (
                  <div className="bg-slate-50/70 rounded-2xl p-4 border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Wrench className="w-4 h-4 text-amber-600" />
                        <h3 className="font-extrabold text-xs uppercase tracking-wider text-slate-900">
                          Hardware Repairs ({searchResults.repairs.length})
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate('repairs')}
                        className="text-xs font-bold text-amber-600 hover:text-amber-800 flex items-center gap-1 cursor-pointer"
                      >
                        <span>Go to Repairs</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {searchResults.repairs.slice(0, 6).map((ticket) => (
                        <div
                          key={ticket.id}
                          className="bg-white rounded-xl p-3.5 border border-slate-200 shadow-2xs hover:border-amber-300 hover:shadow-xs transition-all space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-mono font-bold text-xs text-amber-700 block truncate">
                                {ticket.ticketNumber}
                              </span>
                              <div className="text-xs font-bold text-slate-900 truncate mt-0.5">
                                {ticket.deviceBrand} {ticket.deviceModel}
                              </div>
                            </div>
                            <span className="text-[10px] font-bold capitalize px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                              {ticket.status?.replace('_', ' ')}
                            </span>
                          </div>

                          <div className="text-[11px] text-slate-500 truncate">
                            Customer: {ticket.customerName} ({ticket.customerPhone})
                          </div>

                          {ticket.imeiOrSerial && (
                            <div className="text-[10px] font-mono text-slate-400">
                              IMEI: {ticket.imeiOrSerial}
                            </div>
                          )}

                          <div className="flex items-center justify-between text-[11px] font-mono pt-1 border-t border-slate-100">
                            <span>Cost: <strong className="text-slate-800">{formatBHD(ticket.finalCost || ticket.estimatedCost)}</strong></span>
                            {ticket.balanceDue > 0 && (
                              <span className="text-amber-700 font-bold">Due: {formatBHD(ticket.balanceDue)}</span>
                            )}
                          </div>

                          <div className="flex items-center justify-end pt-1">
                            <button
                              type="button"
                              onClick={() => onViewRepairTicket(ticket)}
                              className="w-full text-center text-xs font-bold text-amber-700 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 py-1.5 rounded-lg border border-amber-200 transition-colors flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Wrench className="w-3.5 h-3.5" />
                              <span>Open Repair Ticket</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* 7. IMEI Devices Results */}
              {(globalSearchCategory === 'all' || globalSearchCategory === 'imei') &&
                searchResults.imei.length > 0 && (
                  <div className="bg-slate-50/70 rounded-2xl p-4 border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Smartphone className="w-4 h-4 text-cyan-600" />
                        <h3 className="font-extrabold text-xs uppercase tracking-wider text-slate-900">
                          IMEI Phone Registry ({searchResults.imei.length})
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate('imei')}
                        className="text-xs font-bold text-cyan-600 hover:text-cyan-800 flex items-center gap-1 cursor-pointer"
                      >
                        <span>Go to IMEI Module</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {searchResults.imei.slice(0, 6).map((item) => (
                        <div
                          key={item.id}
                          className="bg-white rounded-xl p-3.5 border border-slate-200 shadow-2xs hover:border-cyan-300 hover:shadow-xs transition-all space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h4 className="font-extrabold text-xs text-slate-900 truncate">
                                {item.brand} {item.model}
                              </h4>
                              <div className="text-[10px] text-slate-500 mt-0.5">
                                {item.storage} • {item.color} • <span className="capitalize">{item.condition?.replace('_', ' ')}</span>
                              </div>
                            </div>
                            <span className="font-mono font-black text-xs text-emerald-700 shrink-0">
                              {formatBHD(item.sellingPrice)}
                            </span>
                          </div>

                          <div className="text-[11px] font-mono text-cyan-800 bg-cyan-50/80 px-2 py-1 rounded border border-cyan-200 break-all">
                            IMEI 1: {item.imei1}
                          </div>

                          <div className="flex items-center justify-between text-[10px] pt-1 border-t border-slate-100">
                            <span className="capitalize px-1.5 py-0.5 rounded bg-slate-100 font-bold text-slate-700">
                              Status: {item.status?.replace('_', ' ')}
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedImeiDetail(item)}
                              className="text-cyan-700 hover:text-cyan-900 font-bold cursor-pointer underline"
                            >
                              Details
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* 8. Salesmen Results */}
              {(globalSearchCategory === 'all' || globalSearchCategory === 'salesmen') &&
                searchResults.salesmen.length > 0 && (
                  <div className="bg-slate-50/70 rounded-2xl p-4 border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <UserCheck className="w-4 h-4 text-violet-600" />
                        <h3 className="font-extrabold text-xs uppercase tracking-wider text-slate-900">
                          Salesmen &amp; Field Staff ({searchResults.salesmen.length})
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate('salesmen')}
                        className="text-xs font-bold text-violet-600 hover:text-violet-800 flex items-center gap-1 cursor-pointer"
                      >
                        <span>Go to Salesmen</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {searchResults.salesmen.slice(0, 6).map((sm) => (
                        <div
                          key={sm.id}
                          className="bg-white rounded-xl p-3.5 border border-slate-200 shadow-2xs hover:border-violet-300 hover:shadow-xs transition-all space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h4 className="font-extrabold text-xs text-slate-900 truncate">
                                {sm.name}
                              </h4>
                              <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                                {sm.phone}
                              </div>
                            </div>
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              sm.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'
                            }`}>
                              {sm.active ? 'Active' : 'Inactive'}
                            </span>
                          </div>

                          {sm.nationalId && (
                            <div className="text-[10px] font-mono text-slate-400">
                              CPR: {sm.nationalId}
                            </div>
                          )}

                          <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                            <span className="text-[11px] text-slate-500">
                              Commission:{' '}
                              <strong className="text-slate-800">
                                {sm.commissionType === 'fixed_block'
                                  ? `${sm.commissionPerBlock || 0.5} BD / ${sm.profitBlockSize || 5} BD profit`
                                  : sm.commissionType === 'percentage' || sm.commissionRate
                                  ? `${sm.commissionRate || 0}% of profit`
                                  : 'None'}
                              </strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedSalesmanDetail(sm)}
                              className="text-xs font-bold text-violet-700 hover:text-violet-900 bg-violet-50 hover:bg-violet-100 px-2.5 py-1 rounded-lg border border-violet-200 cursor-pointer"
                            >
                              Salesman Details
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
            </div>
          </div>
        )}
      </div>

      {/* Quick Action Buttons (User Requested: New Sale, New Purchase, New Repair, Add Customer, Add Expense) */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xs font-bold text-slate-600 uppercase tracking-wider">
            Quick Actions
          </h2>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-400 hidden sm:inline">Instant workflow shortcuts</span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {/* 1. New Sale & Quick Sale */}
          {permissions.canProcessPOS && (
            <>
              <button
                type="button"
                onClick={() => {
                  if (onOpenNewSale) {
                    onOpenNewSale();
                  } else {
                    onNavigate('pos');
                  }
                }}
                className="flex items-center gap-2.5 p-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-xs transition-all active:scale-95 text-left group cursor-pointer"
              >
                <div className="p-2 rounded-lg bg-blue-700/60 group-hover:bg-blue-700 transition-colors shrink-0">
                  <ShoppingBag className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-extrabold text-sm">New Sale</div>
                  <div className="text-[10px] text-blue-200 truncate">POS Checkout</div>
                </div>
              </button>

              {onOpenQuickSale && (
                <button
                  type="button"
                  onClick={() => onOpenQuickSale()}
                  className="flex items-center gap-2.5 p-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-xs transition-all active:scale-95 text-left group cursor-pointer"
                >
                  <div className="p-2 rounded-lg bg-emerald-700/60 group-hover:bg-emerald-700 transition-colors shrink-0">
                    <Zap className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-extrabold text-sm">Quick Sale</div>
                    <div className="text-[10px] text-emerald-100 truncate">Express Bill</div>
                  </div>
                </button>
              )}
            </>
          )}

          {/* 2. New Purchase */}
          {permissions.canManageStockAndPurchases && (
            <button
              type="button"
              onClick={() => {
                if (onOpenNewPurchase) {
                  onOpenNewPurchase();
                } else {
                  onNavigate('purchases');
                }
              }}
              className="flex items-center gap-2.5 p-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-xs transition-all active:scale-95 text-left group"
            >
              <div className="p-2 rounded-lg bg-indigo-700/60 group-hover:bg-indigo-700 transition-colors shrink-0">
                <Truck className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="font-extrabold text-sm">New Purchase</div>
                <div className="text-[10px] text-indigo-200 truncate">Receive Stock PO</div>
              </div>
            </button>
          )}

          {/* 3. New Repair */}
          {permissions.canManageRepairs && (
            <button
              type="button"
              onClick={() => setQuickRepairOpen(true)}
              className="flex items-center gap-2.5 p-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs shadow-xs transition-all active:scale-95 text-left group"
            >
              <div className="p-2 rounded-lg bg-amber-700/60 group-hover:bg-amber-700 transition-colors shrink-0">
                <Wrench className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="font-extrabold text-sm">New Repair</div>
                <div className="text-[10px] text-amber-200 truncate">Book Job Ticket</div>
              </div>
            </button>
          )}

          {/* 4. Add Customer */}
          <button
            type="button"
            onClick={() => setQuickCustomerOpen(true)}
            className="flex items-center gap-2.5 p-3 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-bold text-xs shadow-xs transition-all active:scale-95 text-left group"
          >
            <div className="p-2 rounded-lg bg-teal-700/60 group-hover:bg-teal-700 transition-colors shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="font-extrabold text-sm">Add Customer</div>
              <div className="text-[10px] text-teal-200 truncate">Register Account</div>
            </div>
          </button>

          {/* 5. Add Expense */}
          {(permissions.isAdmin || permissions.roleLabel === 'Manager') && (
            <button
              type="button"
              onClick={() => setQuickExpenseOpen(true)}
              className="flex items-center gap-2.5 p-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shadow-xs transition-all active:scale-95 text-left group"
            >
              <div className="p-2 rounded-lg bg-rose-700/60 group-hover:bg-rose-700 transition-colors shrink-0">
                <Receipt className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="font-extrabold text-sm">Add Expense</div>
                <div className="text-[10px] text-rose-200 truncate">Record Shop Cost</div>
              </div>
            </button>
          )}
        </div>
      </div>

      {/* Dashboard Date Filter Bar */}
      <div className="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
            <Calendar className="w-4 h-4 text-blue-600" />
            <span>Dashboard Financial Period:</span>
            <span className="font-mono text-[11px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100">
              {metrics.periodLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {[
              { id: 'today', label: 'Today' },
              { id: 'yesterday', label: 'Yesterday' },
              { id: 'this_week', label: 'This Week' },
              { id: 'this_month', label: 'This Month' },
              { id: 'this_year', label: 'This Year' },
              { id: 'all', label: 'All Time' },
              { id: 'custom', label: 'Custom Date Range' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDatePreset(opt.id as any)}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                  datePreset === opt.id
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                {opt.label}
              </button>
            ))}

            {datePreset === 'custom' && (
              <div className="flex flex-wrap items-center gap-1.5 ml-1">
                <input
                  type="date"
                  value={customStartDate}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  aria-label="Custom Start Date"
                  className="px-2.5 py-1 border border-slate-300 rounded-lg text-xs font-mono"
                />
                <span className="text-slate-400">to</span>
                <input
                  type="date"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  aria-label="Custom End Date"
                  className="px-2.5 py-1 border border-slate-300 rounded-lg text-xs font-mono"
                />
                {(customStartDate || customEndDate) && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomStartDate('');
                      setCustomEndDate('');
                    }}
                    className="px-2 py-1 text-[11px] font-bold text-rose-600 hover:text-rose-800 bg-rose-50 hover:bg-rose-100 rounded-lg border border-rose-200 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Period Financial Summary Strip (Sales, COGS/Cost, Gross Profit, Expenses, Net Profit, Paid/Cash Collection) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-2.5 border-t border-slate-100 text-xs">
          <div className="bg-slate-50/80 rounded-xl px-3 py-2 border border-slate-200/80">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Total Sales</div>
            <div className="font-mono font-black text-sm text-slate-900 mt-0.5">
              {formatBHD(metrics.todaySalesAmount)}
            </div>
            <div className="text-[10px] text-slate-500 font-mono truncate">
              {metrics.todayProductSalesCount} inv • {metrics.todayRepairCompletedCount} rep
              {(metrics as any).todayCreditNotesAmount > 0 && (
                <span className="text-rose-600 font-bold ml-1" title="Credit notes deducted">
                  (-{formatBHD((metrics as any).todayCreditNotesAmount)})
                </span>
              )}
            </div>
          </div>

          {canViewProfitAndCost && (
            <>
              <div className="bg-slate-50/80 rounded-xl px-3 py-2 border border-slate-200/80">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Total COGS / Cost</div>
                <div className="font-mono font-black text-sm text-slate-800 mt-0.5">
                  {formatBHD(metrics.todayCostAmount)}
                </div>
                <div className="text-[10px] text-slate-500 font-mono truncate">
                  Items: {formatBHD(metrics.todayProductCostAmount)} • Parts: {formatBHD(metrics.todayRepairCost)}
                </div>
              </div>

              <div className="bg-emerald-50/60 rounded-xl px-3 py-2 border border-emerald-200/80">
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">Gross Profit</div>
                <div className="font-mono font-black text-sm text-emerald-700 mt-0.5">
                  {formatBHD(metrics.grossProfit)}
                </div>
                <div className="text-[10px] text-emerald-700 font-mono truncate">
                  Sales - COGS ({profitMarginPercent || '0.0'}%)
                </div>
              </div>
            </>
          )}

          <div className="bg-rose-50/60 rounded-xl px-3 py-2 border border-rose-200/80">
            <div className="text-[10px] font-bold uppercase tracking-wider text-rose-800">Expenses</div>
            <div className="font-mono font-black text-sm text-rose-700 mt-0.5">
              {formatBHD(metrics.todayExpensesAmount)}
            </div>
            <div className="text-[10px] text-rose-700 font-mono truncate">
              {metrics.todayExpensesCount || 0} record(s) in period
            </div>
          </div>

          {canViewProfitAndCost && (
            <div
              className={`rounded-xl px-3 py-2 border ${
                metrics.netProfit >= 0
                  ? 'bg-blue-50/60 border-blue-200/80'
                  : 'bg-rose-50/70 border-rose-200/80'
              }`}
            >
              <div
                className={`text-[10px] font-bold uppercase tracking-wider ${
                  metrics.netProfit >= 0 ? 'text-blue-800' : 'text-rose-800'
                }`}
              >
                Net Profit
              </div>
              <div
                className={`font-mono font-black text-sm mt-0.5 ${
                  metrics.netProfit >= 0 ? 'text-blue-700' : 'text-rose-700'
                }`}
              >
                {formatBHD(metrics.netProfit)}
              </div>
              <div className="text-[10px] text-slate-500 font-mono truncate">
                Gross Profit - Expenses
              </div>
            </div>
          )}

          <div className="bg-teal-50/60 rounded-xl px-3 py-2 border border-teal-200/80">
            <div className="text-[10px] font-bold uppercase tracking-wider text-teal-800">
              Paid / Collection
            </div>
            <div className="font-mono font-black text-sm text-teal-800 mt-0.5">
              {formatBHD(metrics.todayPaidAmount)}
            </div>
            <div className="text-[10px] text-teal-700 font-mono truncate">
              Cash: {formatBHD(metrics.todayCashCollected)} • Bank: {formatBHD(metrics.todayBankCollected)}
            </div>
          </div>
        </div>
      </div>

      {/* Primary KPI Grid (10 Required Professional KPI Cards) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5 sm:gap-4">
        {/* 1. Total Sales & Repair Revenue */}
        <div
          onClick={() => onNavigate('invoices')}
          className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs hover:border-blue-300 hover:shadow-md transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span className="group-hover:text-blue-600 transition-colors">
              {datePreset === 'today' ? "Today's Sales" : 'Total Sales'}
            </span>
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center group-hover:bg-blue-600 group-hover:text-white transition-colors">
              <ShoppingBag className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg sm:text-xl font-extrabold text-slate-900 font-mono">
            {formatBHD(metrics.todaySalesAmount)}
          </div>
          <div className="flex items-center justify-between gap-1 text-[10px] text-emerald-700 font-medium mt-1 font-mono">
            <span className="truncate">POS: {formatBHD(metrics.todayProductSalesAmount || 0)}</span>
            <span className="text-purple-700 font-bold truncate">
              Repairs: {formatBHD(metrics.todayRepairRevenue || 0)}
            </span>
          </div>
          <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 mt-1 pt-1 border-t border-slate-100">
            <span>Paid: <strong className="text-teal-700">{formatBHD(metrics.todayPaidAmount || 0)}</strong></span>
            <span>{metrics.todaySalesCount} txns</span>
          </div>
        </div>

        {/* 2. Period Purchases */}
        <div
          onClick={() => onNavigate('purchases')}
          className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs hover:border-indigo-300 hover:shadow-md transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span className="group-hover:text-indigo-600 transition-colors">
              {datePreset === 'today' ? "Today's Purchases" : 'Purchases'}
            </span>
            <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center group-hover:bg-indigo-600 group-hover:text-white transition-colors">
              <Truck className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg sm:text-xl font-extrabold text-slate-900 font-mono">
            {formatBHD(metrics.todayPurchasesAmount || 0)}
          </div>
          <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 mt-1">
            <span>Paid: {formatBHD(metrics.todayPurchasesPaidAmount || 0)}</span>
            <span>Due: {formatBHD(metrics.todayPurchasesDueAmount || 0)}</span>
          </div>
          <div className="text-[10px] text-slate-500 mt-1 pt-1 border-t border-slate-100 truncate">
            {metrics.todayPurchasesCount || 0} orders in selected period
          </div>
        </div>

        {/* 3. Gross Profit & Net Profit */}
        {canViewProfitAndCost && (
          <div
            onClick={() => onNavigate('reports')}
            className="bg-white rounded-2xl p-4 border border-emerald-200 shadow-xs bg-emerald-50/20 hover:border-emerald-300 hover:shadow-md transition-all cursor-pointer group"
          >
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
              <span className="group-hover:text-emerald-700 transition-colors">Gross Profit</span>
              <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                <TrendingUp className="w-4 h-4" />
              </div>
            </div>
            <div className="text-lg sm:text-xl font-extrabold text-emerald-700 font-mono">
              {formatBHD(metrics.grossProfit)}
            </div>
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 mt-1">
              <span>COGS: {formatBHD(metrics.todayCostAmount || 0)}</span>
              <span className="text-purple-700 font-semibold">
                Repair Profit: {formatBHD(metrics.todayRepairProfit || 0)}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] font-semibold mt-1 pt-1 border-t border-emerald-100/80">
              <span className="text-emerald-700 truncate">
                {profitMarginPercent ? `Margin: ${profitMarginPercent}%` : 'Revenue - Cost'}
              </span>
              <span
                className={`px-1.5 py-0.2 text-[10px] font-bold font-mono rounded ${
                  metrics.netProfit >= 0
                    ? 'bg-blue-100 text-blue-800'
                    : 'bg-rose-100 text-rose-800'
                }`}
              >
                Net: {formatBHD(metrics.netProfit)}
              </span>
            </div>
          </div>
        )}

        {/* 4. Period Expenses */}
        <div
          onClick={() => onNavigate('expenses')}
          className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs hover:border-rose-300 hover:shadow-md transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span className="group-hover:text-rose-600 transition-colors">Expenses</span>
            <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center group-hover:bg-rose-600 group-hover:text-white transition-colors">
              <Receipt className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg sm:text-xl font-extrabold text-rose-700 font-mono">
            {formatBHD(metrics.todayExpensesAmount)}
          </div>
          <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 mt-1">
            <span>{metrics.todayExpensesCount || 0} record(s)</span>
            <span>Net: {formatBHD(metrics.netProfit)}</span>
          </div>
          <div className="text-[10px] text-slate-500 mt-1 pt-1 border-t border-slate-100 truncate">
            This Month Total: <span className="font-mono font-medium text-slate-700">{formatBHD(metrics.monthExpensesAmount)}</span>
          </div>
        </div>

        {/* 5. Customer Due */}
        <div
          onClick={() => onNavigate('payments')}
          className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs hover:border-amber-300 hover:shadow-md transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span className="group-hover:text-amber-700 transition-colors">Customer Due</span>
            <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center group-hover:bg-amber-600 group-hover:text-white transition-colors">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg sm:text-xl font-extrabold text-amber-800 font-mono">
            {formatBHD(metrics.totalCustomerDue)}
          </div>
          <div className="flex items-center justify-between text-[10px] font-mono text-amber-700 mt-1">
            <span>Period Due: {formatBHD(metrics.periodCustomerDue || 0)}</span>
            <span>{metrics.pendingCustomerDues?.length || 0} accts</span>
          </div>
          <div className="text-[10px] text-slate-500 mt-1 pt-1 border-t border-slate-100 truncate">
            Due Collected in Period: <span className="font-mono font-semibold text-emerald-700">{formatBHD(metrics.todayDueCollectionsAmount || 0)}</span>
          </div>
        </div>

        {/* 6. Supplier Due */}
        <div
          onClick={() => onNavigate('suppliers')}
          className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs hover:border-purple-300 hover:shadow-md transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span className="group-hover:text-purple-700 transition-colors">Supplier Due</span>
            <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center group-hover:bg-purple-600 group-hover:text-white transition-colors">
              <Building2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg sm:text-xl font-extrabold text-purple-800 font-mono">
            {formatBHD(metrics.totalSupplierDue)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 truncate">
            {metrics.pendingSupplierDues?.length || 0} supplier payables due
          </div>
        </div>

        {/* 7. Stock Cost Value */}
        <div
          onClick={() => onNavigate('inventory')}
          className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs hover:border-blue-300 hover:shadow-md transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span className="group-hover:text-blue-700 transition-colors">Stock Cost Value</span>
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center group-hover:bg-blue-600 group-hover:text-white transition-colors">
              <Boxes className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg sm:text-xl font-extrabold text-slate-900 font-mono">
            {formatBHD(metrics.totalStockValue)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 truncate">
            {totalUnitsInStock} units ({metrics.numberOfProducts} SKUs)
          </div>
        </div>

        {/* 8. Stock Retail Value */}
        <div
          onClick={() => onNavigate('inventory')}
          className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs hover:border-teal-300 hover:shadow-md transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span className="group-hover:text-teal-700 transition-colors">Stock Retail Value</span>
            <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center group-hover:bg-teal-600 group-hover:text-white transition-colors">
              <Tag className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg sm:text-xl font-extrabold text-teal-900 font-mono">
            {formatBHD(metrics.totalStockRetailValue)}
          </div>
          <div className="text-[11px] text-teal-700 font-medium mt-1 truncate">
            Potential: {formatBHD(metrics.totalStockRetailValue - metrics.totalStockValue)}
          </div>
        </div>

        {/* 9. Repair Jobs & Repair Revenue */}
        <div
          onClick={() => onNavigate('repairs')}
          className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs hover:border-amber-300 hover:shadow-md transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span className="group-hover:text-amber-700 transition-colors">Repair Revenue &amp; Jobs</span>
            <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center group-hover:bg-amber-600 group-hover:text-white transition-colors">
              <Wrench className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg sm:text-xl font-extrabold text-amber-900 font-mono">
            {formatBHD(metrics.todayRepairRevenue || 0)}
          </div>
          <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 mt-1">
            <span>Cost: {formatBHD(metrics.todayRepairCost || 0)}</span>
            <span className="text-emerald-700 font-bold">
              Profit: {formatBHD(metrics.todayRepairProfit || 0)}
            </span>
          </div>
          <div className="text-[10px] text-slate-500 mt-1 pt-1 border-t border-slate-100 truncate">
            {metrics.activeRepairsCount} active • {metrics.todayRepairCompletedCount || 0} received ({readyRepairsCount} ready)
          </div>
        </div>

        {/* 10. Low Stock Items */}
        <div
          onClick={() => onNavigate('inventory')}
          className={`bg-white rounded-2xl p-4 border shadow-xs hover:shadow-md transition-all cursor-pointer group ${
            metrics.lowStockProducts.length > 0 ? 'border-rose-200 bg-rose-50/20' : 'border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span className={metrics.lowStockProducts.length > 0 ? 'text-rose-700' : 'group-hover:text-slate-800'}>
              Low Stock Items
            </span>
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors ${
                metrics.lowStockProducts.length > 0
                  ? 'bg-rose-100 text-rose-700 group-hover:bg-rose-600 group-hover:text-white'
                  : 'bg-slate-100 text-slate-600 group-hover:bg-slate-700 group-hover:text-white'
              }`}
            >
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div
            className={`text-lg sm:text-xl font-extrabold font-mono ${
              metrics.lowStockProducts.length > 0 ? 'text-rose-700' : 'text-slate-800'
            }`}
          >
            {metrics.lowStockProducts.length} Items
          </div>
          <div
            className={`text-[11px] font-medium mt-1 truncate ${
              metrics.lowStockProducts.length > 0 ? 'text-rose-600 font-semibold' : 'text-emerald-600'
            }`}
          >
            {metrics.lowStockProducts.length > 0 ? 'Urgent reorder required' : 'Stock levels healthy'}
          </div>
        </div>
      </div>

      {/* Useful Section 4: Low Stock Alerts (User Requested) */}
      {metrics.lowStockProducts.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
              <div>
                <h2 className="font-bold text-sm text-amber-900">
                  Low Stock Alerts ({metrics.lowStockProducts.length} Items Require Reordering)
                </h2>
                <p className="text-[11px] text-amber-700">Inventory quantity is at or below minimum reorder threshold</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {permissions.canManageStockAndPurchases && (
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenNewPurchase) {
                      onOpenNewPurchase();
                    } else {
                      onNavigate('purchases');
                    }
                  }}
                  className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors shadow-xs"
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>Create Purchase Order</span>
                </button>
              )}
              {permissions.canManageStockAndPurchases && (
                <button
                  type="button"
                  onClick={() => onNavigate('inventory')}
                  className="text-xs font-bold text-amber-800 hover:text-amber-900 underline px-2 py-1"
                >
                  View Inventory
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {metrics.lowStockProducts.slice(0, 6).map((p) => (
              <div
                key={p.id}
                className="bg-white p-3 rounded-xl border border-amber-200 flex items-center justify-between gap-3 shadow-xs"
              >
                <div className="min-w-0">
                  <div className="font-bold text-xs text-slate-800 truncate">{p.name}</div>
                  <div className="text-[11px] text-slate-500 font-mono mt-0.5 truncate">
                    Code: {p.code || p.sku} • {p.brand}
                  </div>
                  {p.supplier && (
                    <div className="text-[10px] text-slate-400 truncate mt-0.5">
                      Supplier: {p.supplier}
                    </div>
                  )}
                </div>
                <div className="text-right shrink-0">
                  <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-700">
                    {p.stock} left
                  </span>
                  <div className="text-[10px] text-slate-400 mt-0.5 font-medium">Min: {p.minimumStock ?? p.reorderLevel}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Period Charts & Salesman Statistics Section (Requirements 12 & 13) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* 1. Period Revenue & Category Breakdown Chart */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <Layers className="w-4 h-4 text-blue-600" />
                <span>Category Sales Breakdown</span>
              </h2>
              <p className="text-[11px] text-slate-400">{metrics.periodLabel}</p>
            </div>
            <span className="font-mono font-bold text-xs text-slate-700">
              {formatBHD(metrics.todaySalesAmount)}
            </span>
          </div>

          <div className="space-y-3">
            {[
              { id: 'phones', label: 'Mobile Phones', color: 'bg-purple-600' },
              { id: 'accessories', label: 'Accessories', color: 'bg-blue-600' },
              { id: 'spare_parts', label: 'Spare Parts', color: 'bg-amber-600' },
              { id: 'services', label: 'Repairs & Services', color: 'bg-emerald-600' },
            ].map((cat) => {
              const rev = metrics.categoryBreakdown?.[cat.id]?.revenue || 0;
              const count = metrics.categoryBreakdown?.[cat.id]?.count || 0;
              const pct =
                metrics.todaySalesAmount > 0
                  ? Math.min(100, Math.round((rev / metrics.todaySalesAmount) * 100))
                  : 0;
              return (
                <div key={cat.id} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between font-semibold">
                    <span className="text-slate-700">
                      {cat.label} <span className="text-slate-400 font-normal">({count})</span>
                    </span>
                    <span className="font-mono font-bold text-slate-900">
                      {formatBHD(rev)} ({pct}%)
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                    <div
                      className={`${cat.color} h-2 rounded-full transition-all duration-300`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 2. Period Payment Collection & Cash Flow Breakdown Chart */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-emerald-600" />
                <span>Payment &amp; Collection Breakdown</span>
              </h2>
              <p className="text-[11px] text-slate-400">{metrics.periodLabel}</p>
            </div>
            <span className="font-mono font-bold text-xs text-emerald-700">
              Paid: {formatBHD(metrics.todayPaidAmount)}
            </span>
          </div>

          <div className="space-y-2.5 text-xs">
            {[
              {
                label: 'BenefitPay (QR / IBAN)',
                val: metrics.paymentBreakdown?.benefit_pay || 0,
                color: 'bg-rose-600',
              },
              {
                label: 'Cash Sales Collected',
                val: metrics.paymentBreakdown?.cash || 0,
                color: 'bg-emerald-600',
              },
              {
                label: 'Card POS Terminal',
                val: metrics.paymentBreakdown?.card || 0,
                color: 'bg-blue-600',
              },
              {
                label: 'Repair Payments Received',
                val: metrics.paymentBreakdown?.repairs_paid || 0,
                color: 'bg-purple-600',
              },
              {
                label: 'Customer Credit / Unpaid Due',
                val: metrics.paymentBreakdown?.customer_credit || 0,
                color: 'bg-amber-600',
              },
            ].map((item, idx) => {
              const pct =
                metrics.todaySalesAmount > 0
                  ? Math.min(100, Math.round((item.val / metrics.todaySalesAmount) * 100))
                  : 0;
              return (
                <div key={idx} className="space-y-1">
                  <div className="flex items-center justify-between font-semibold">
                    <span className="text-slate-700">{item.label}</span>
                    <span className="font-mono font-bold text-slate-900">{formatBHD(item.val)}</span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                    <div
                      className={`${item.color} h-1.5 rounded-full transition-all duration-300`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 3. Salesman Sales / Profit / Collection Statistics in Selected Period (Requirement 12) */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-violet-600" />
                  <span>Salesman Period Performance</span>
                </h2>
                <p className="text-[11px] text-slate-400">{metrics.periodLabel}</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('salesmen')}
                className="text-xs font-bold text-violet-600 hover:text-violet-800 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <span>Salesmen</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-slate-50 rounded-xl p-2 border border-slate-200/80">
                <div className="text-[10px] font-bold text-slate-400 uppercase">Sales</div>
                <div className="font-mono font-black text-xs text-slate-900 mt-0.5">
                  {formatBHD(metrics.periodSalesmanSales || 0)}
                </div>
              </div>
              <div className="bg-emerald-50/60 rounded-xl p-2 border border-emerald-200/80">
                <div className="text-[10px] font-bold text-emerald-700 uppercase">Profit</div>
                <div className="font-mono font-black text-xs text-emerald-700 mt-0.5">
                  {formatBHD(metrics.periodSalesmanProfit || 0)}
                </div>
              </div>
              <div className="bg-violet-50/60 rounded-xl p-2 border border-violet-200/80">
                <div className="text-[10px] font-bold text-violet-700 uppercase">Collected</div>
                <div className="font-mono font-black text-xs text-violet-700 mt-0.5">
                  {formatBHD(metrics.periodSalesmanPaidCollected || 0)}
                </div>
              </div>
            </div>

            {metrics.salesmenStats && metrics.salesmenStats.length > 0 ? (
              <div className="divide-y divide-slate-100 max-h-36 overflow-y-auto">
                {metrics.salesmenStats.slice(0, 4).map((st: any) => (
                  <div
                    key={st.salesman?.id}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-800 truncate">{st.salesman?.name}</div>
                      <div className="text-[10px] text-slate-500 font-mono">
                        {st.totalInvoices} inv{canViewProfitAndCost ? ` • Profit: ${formatBHD(st.grossProfit)}` : ''}
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-mono">
                      <div className="font-bold text-slate-900">{formatBHD(st.totalSales)}</div>
                      <div className="text-[10px] text-violet-700">
                        Paid: {formatBHD(st.paidCollected)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-4 text-center text-slate-400 text-xs bg-slate-50 rounded-xl border border-dashed border-slate-200">
                {metrics.periodSalesmanInvoicesCount || 0} salesman invoices in selected period
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 font-mono">
            <span>Cash Collected: {formatBHD(metrics.periodSalesmanCashCollected || 0)}</span>
            <span>Handovers: {formatBHD(metrics.periodSalesmanHandovers || 0)}</span>
          </div>
        </div>
      </div>

      {/* Row: Useful Section 1 (Recent Sales) & Useful Section 2 (Recent Purchases) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Useful Section 1: Recent Sales */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-bold text-slate-900 text-base flex items-center gap-2">
                  <span>Recent Sales</span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-medium">
                    POS
                  </span>
                </h2>
                <p className="text-xs text-slate-400">
                  Completed sales in {metrics.periodLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('invoices')}
                className="text-xs font-bold text-blue-600 hover:text-blue-700 hover:underline flex items-center gap-1"
              >
                <span>View All</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="divide-y divide-slate-100">
              {metrics.recentSales.length === 0 ? (
                <div className="py-8 text-center text-slate-400 text-xs">
                  No sales recorded in {metrics.periodLabel}.
                </div>
              ) : (
                metrics.recentSales.slice(0, 5).map((sale) => (
                  <div
                    key={sale.id}
                    className="py-3 flex items-center justify-between gap-3 hover:bg-slate-50/80 px-2 rounded-xl transition-colors"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-xs text-slate-800">
                          {sale.invoiceNumber}
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 capitalize font-medium">
                          {sale.paymentMethod.replace('_', ' ')}
                        </span>
                      </div>
                      <div className="text-xs text-slate-700 truncate">
                        {sale.customerName} • <span className="text-slate-400">{sale.items.length} item(s)</span>
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">{formatDateTime12h(sale.date || sale.createdAt)}</div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <div className="font-mono font-black text-xs text-slate-900">
                          {formatBHD(sale.grandTotal)}
                        </div>
                        {sale.dueAmount > 0 ? (
                          <span className="text-[10px] text-amber-600 font-semibold font-mono">
                            Due: {formatBHD(sale.dueAmount)}
                          </span>
                        ) : (
                          <span className="text-[10px] text-emerald-600 font-semibold">Paid</span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => onViewSaleReceipt(sale)}
                        className="p-2 rounded-lg bg-slate-100 text-slate-600 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                        title="View & Print Tax Invoice"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
            <span className="text-xs text-slate-500">
              Period Invoices:{' '}
              <strong className="text-slate-800 font-mono">{metrics.todayProductSalesCount}</strong>{' '}
              <span className="text-slate-400">({formatBHD(metrics.todayProductSalesAmount)})</span>
            </span>
            {permissions.canProcessPOS && (
              <button
                type="button"
                onClick={() => {
                  if (onOpenNewSale) {
                    onOpenNewSale();
                  } else {
                    onNavigate('pos');
                  }
                }}
                className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Record Sale</span>
              </button>
            )}
          </div>
        </div>

        {/* Useful Section 2: Recent Purchases */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-bold text-slate-900 text-base flex items-center gap-2">
                  <span>Recent Purchases</span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 font-medium">
                    Stock In
                  </span>
                </h2>
                <p className="text-xs text-slate-400">
                  Supplier purchase orders in {metrics.periodLabel}
                </p>
              </div>
              {permissions.canManageStockAndPurchases && (
                <button
                  type="button"
                  onClick={() => onNavigate('purchases')}
                  className="text-xs font-bold text-indigo-600 hover:text-indigo-700 hover:underline flex items-center gap-1"
                >
                  <span>View All</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="divide-y divide-slate-100">
              {metrics.recentPurchases.length === 0 ? (
                <div className="py-8 text-center text-slate-400 text-xs">
                  No purchases recorded in {metrics.periodLabel}.
                </div>
              ) : (
                metrics.recentPurchases.slice(0, 5).map((po) => {
                  const getStatusBadge = (status: string) => {
                    switch (status) {
                      case 'paid':
                        return 'bg-emerald-100 text-emerald-800';
                      case 'partial':
                        return 'bg-amber-100 text-amber-800';
                      default:
                        return 'bg-rose-100 text-rose-800';
                    }
                  };

                  return (
                    <div
                      key={po.id}
                      className="py-3 flex items-center justify-between gap-3 hover:bg-slate-50/80 px-2 rounded-xl transition-colors"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-bold text-xs text-slate-800">
                            {po.purchaseNumber}
                          </span>
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-full uppercase font-semibold ${getStatusBadge(
                              po.paymentStatus
                            )}`}
                          >
                            {po.paymentStatus}
                          </span>
                        </div>
                        <div className="text-xs text-slate-700 truncate">
                          {po.supplierName || 'Wholesale Supplier'}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {formatDateTime12h(po.date || po.createdAt)} • Inv #{po.supplierInvoiceNo || 'N/A'}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="font-mono font-bold text-xs text-slate-900">
                          {formatBHD(po.grandTotal)}
                        </div>
                        {po.dueAmount > 0 ? (
                          <div className="text-[10px] text-rose-600 font-mono font-medium">
                            Due: {formatBHD(po.dueAmount)}
                          </div>
                        ) : (
                          <div className="text-[10px] text-emerald-600 font-medium">Fully Paid</div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
            <span className="text-xs text-slate-500">
              Period Purchase Orders:{' '}
              <strong className="text-slate-800 font-mono">{metrics.todayPurchasesCount}</strong>{' '}
              <span className="text-slate-400">({formatBHD(metrics.todayPurchasesAmount)})</span>
            </span>
            {permissions.canManageStockAndPurchases && (
              <button
                type="button"
                onClick={() => {
                  if (onOpenNewPurchase) {
                    onOpenNewPurchase();
                  } else {
                    onNavigate('purchases');
                  }
                }}
                className="text-xs font-bold text-indigo-600 hover:text-indigo-700 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New PO</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Row: Useful Section 3 (Recent Repairs) & Useful Section 5 (Pending Customer Dues) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Useful Section 3: Recent Repairs */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-bold text-slate-900 text-base flex items-center gap-2">
                  <span>Recent Repairs</span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-medium">
                    Workshop
                  </span>
                </h2>
                <p className="text-xs text-slate-400">Workshop devices & repair claim ticket tracking</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('repairs')}
                className="text-xs font-bold text-amber-700 hover:text-amber-800 hover:underline flex items-center gap-1"
              >
                <span>Workshop Hub</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="divide-y divide-slate-100">
              {metrics.recentRepairs.length === 0 ? (
                <div className="py-8 text-center text-slate-400 text-xs">
                  No repair jobs logged. Click &quot;New Repair&quot; to book one.
                </div>
              ) : (
                metrics.recentRepairs.slice(0, 5).map((ticket) => {
                  const getStatusBadge = (status: string) => {
                    switch (status) {
                      case 'ready':
                        return 'bg-emerald-100 text-emerald-800';
                      case 'in_progress':
                        return 'bg-blue-100 text-blue-800';
                      case 'waiting_parts':
                        return 'bg-amber-100 text-amber-800';
                      case 'delivered':
                        return 'bg-slate-100 text-slate-700';
                      default:
                        return 'bg-purple-100 text-purple-800';
                    }
                  };

                  return (
                    <div
                      key={ticket.id}
                      className="py-3 flex items-center justify-between gap-3 hover:bg-slate-50/80 px-2 rounded-xl transition-colors"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-bold text-xs text-slate-800">
                            {ticket.ticketNumber}
                          </span>
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-full font-semibold uppercase ${getStatusBadge(
                              ticket.status
                            )}`}
                          >
                            {ticket.status.replace('_', ' ')}
                          </span>
                        </div>
                        <div className="text-xs font-medium text-slate-800 truncate">
                          {ticket.deviceBrand} {ticket.deviceModel}
                        </div>
                        <div className="text-[11px] text-slate-500 line-clamp-1">
                          {ticket.issueDescription}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          Customer: {ticket.customerName}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        {(() => {
                          const fin = getRepairFinancials(ticket);
                          return (
                            <div className="text-right">
                              <div className="font-mono font-bold text-xs text-slate-900">
                                {formatBHD(fin.repairTotal)}
                              </div>
                              <div className="text-[10px] text-slate-500 font-mono">
                                {fin.isReceived ? (
                                  <span className="text-emerald-700 font-bold">Received</span>
                                ) : (
                                  `Bal: ${formatBHD(fin.balanceDue)}`
                                )}
                              </div>
                            </div>
                          );
                        })()}

                        <button
                          type="button"
                          onClick={() => onViewRepairTicket(ticket)}
                          className="p-2 rounded-lg bg-slate-100 text-slate-600 hover:text-amber-600 hover:bg-amber-50 transition-colors"
                          title="View Repair Claim Ticket"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
            <span className="text-xs text-slate-500">
              Active Jobs: <strong className="text-amber-800 font-mono">{metrics.activeRepairsCount}</strong>
            </span>
            <button
              type="button"
              onClick={() => setQuickRepairOpen(true)}
              className="text-xs font-bold text-amber-700 hover:text-amber-800 flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Book Repair</span>
            </button>
          </div>
        </div>

        {/* Useful Section 5: Pending Customer Dues */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-bold text-slate-900 text-base flex items-center gap-2">
                  <span>Pending Customer Dues</span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-medium">
                    Receivables
                  </span>
                </h2>
                <p className="text-xs text-slate-400">Uncollected customer credit & unpaid balances</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('payments')}
                className="text-xs font-bold text-amber-700 hover:text-amber-800 hover:underline flex items-center gap-1"
              >
                <span>Settle Dues</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="divide-y divide-slate-100">
              {metrics.pendingCustomerDues?.length === 0 ? (
                <div className="py-8 text-center text-emerald-600 text-xs font-medium">
                  ✓ All customer balances are settled! Zero outstanding dues.
                </div>
              ) : (
                metrics.pendingCustomerDues?.slice(0, 5).map((c: Customer) => (
                  <div
                    key={c.id}
                    className="py-3 flex items-center justify-between gap-3 hover:bg-slate-50/80 px-2 rounded-xl transition-colors"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-bold text-xs text-slate-800 truncate">{c.name}</div>
                      <div className="text-[11px] text-slate-500 font-mono truncate">
                        {c.phone} {c.cprNumber ? `• CPR: ${c.cprNumber}` : ''}
                      </div>
                      {c.lastVisit && (
                        <div className="text-[10px] text-slate-400">Last Visit: {c.lastVisit}</div>
                      )}
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-mono font-black text-xs text-amber-700">
                        {formatBHD(c.dueBalance || c.balanceDue || 0)}
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate('payments')}
                        className="text-[10px] font-bold text-blue-600 hover:underline mt-0.5 block"
                      >
                        Collect Payment
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
            <span className="text-xs text-slate-500">
              Total Receivable:{' '}
              <strong className="text-amber-700 font-mono">{formatBHD(metrics.totalCustomerDue)}</strong>
            </span>
            <button
              type="button"
              onClick={() => onNavigate('customers')}
              className="text-xs font-bold text-amber-700 hover:text-amber-800"
            >
              Manage Customers
            </button>
          </div>
        </div>
      </div>

      {/* Useful Section 6: Pending Supplier Dues */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-bold text-slate-900 text-base flex items-center gap-2">
              <span>Pending Supplier Dues</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 font-medium">
                Payables
              </span>
            </h2>
            <p className="text-xs text-slate-400">Wholesale suppliers & distributors awaiting settlement</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('suppliers')}
            className="text-xs font-bold text-purple-700 hover:text-purple-800 hover:underline flex items-center gap-1"
          >
            <span>Supplier Ledger</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {metrics.pendingSupplierDues?.length === 0 ? (
          <div className="py-6 text-center text-emerald-600 text-xs font-medium">
            ✓ All supplier balances are fully settled! Zero outstanding payables.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {metrics.pendingSupplierDues?.slice(0, 6).map((sup: Supplier) => (
              <div
                key={sup.id}
                className="bg-purple-50/40 border border-purple-200 rounded-xl p-3.5 flex items-center justify-between gap-3 shadow-xs"
              >
                <div className="min-w-0">
                  <div className="font-bold text-xs text-slate-900 truncate">{sup.companyName}</div>
                  <div className="text-[11px] text-slate-500 truncate mt-0.5">
                    Contact: {sup.contactPerson} • {sup.phone}
                  </div>
                  {sup.address && (
                    <div className="text-[10px] text-slate-400 truncate mt-0.5">{sup.address}</div>
                  )}
                </div>

                <div className="text-right shrink-0">
                  <div className="font-mono font-black text-xs text-purple-900">
                    {formatBHD(sup.dueBalance || sup.balanceDue || 0)}
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('suppliers')}
                    className="text-[10px] font-bold text-purple-700 hover:underline mt-0.5 block"
                  >
                    Pay Supplier
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* QUICK ACTION MODAL: 1. Quick Repair Ticket */}
      {quickRepairOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full p-5 sm:p-6 text-slate-800 animate-in zoom-in-95 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 mb-4 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-amber-100 text-amber-700">
                  <Wrench className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900">Book New Repair Ticket</h3>
                  <p className="text-[11px] text-slate-500">Quick device intake for hardware workshop</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQuickRepairOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateQuickRepair} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Customer Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={repairCustomerName}
                    onChange={(e) => setRepairCustomerName(e.target.value)}
                    placeholder="e.g. Ali Mansoor"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Customer Phone <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    value={repairCustomerPhone}
                    onChange={(e) => setRepairCustomerPhone(e.target.value)}
                    placeholder="+973 39123456"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Device Brand</label>
                  <select
                    required
                    value={repairDeviceBrand}
                    onChange={(e) => setRepairDeviceBrand(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500 bg-white"
                  >
                    <option value="">Select Brand...</option>
                    <option value="Apple">Apple iPhone</option>
                    <option value="Samsung">Samsung Galaxy</option>
                    <option value="Xiaomi">Xiaomi / Redmi</option>
                    <option value="Huawei">Huawei</option>
                    <option value="Honor">Honor</option>
                    <option value="Google">Google Pixel</option>
                    <option value="OnePlus">OnePlus</option>
                    <option value="Other">Other Brand</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Device Model <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={repairDeviceModel}
                    onChange={(e) => setRepairDeviceModel(e.target.value)}
                    placeholder="e.g. iPhone 15 Pro Max"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Issue Description <span className="text-rose-500">*</span>
                </label>
                <textarea
                  required
                  rows={2}
                  value={repairIssue}
                  onChange={(e) => setRepairIssue(e.target.value)}
                  placeholder="e.g. Cracked OLED screen replacement and broken charging port."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500"
                ></textarea>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Spare Part Price (BD)
                  </label>
                  <input
                    type="number"
                    step="0.100"
                    min="0"
                    value={repairPartsCost}
                    onChange={(e) => setRepairPartsCost(e.target.value)}
                    placeholder="0.000"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Labor Charge (BD)
                  </label>
                  <input
                    type="number"
                    step="0.100"
                    min="0"
                    value={repairLaborCost}
                    onChange={(e) => setRepairLaborCost(e.target.value)}
                    placeholder="0.000"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Advance Paid (BD)
                  </label>
                  <input
                    type="number"
                    step="0.100"
                    min="0"
                    value={repairAdvance}
                    onChange={(e) => setRepairAdvance(e.target.value)}
                    placeholder="0.000"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono"
                  />
                </div>
              </div>

              {(() => {
                const pVal = parseFloat(repairPartsCost) || 0;
                const lVal = parseFloat(repairLaborCost) || 0;
                const totVal = Number((pVal + lVal).toFixed(3));
                const advVal = parseFloat(repairAdvance) || 0;
                const balVal = Math.max(0, Number((totVal - advVal).toFixed(3)));
                return (
                  <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono">
                    <div>
                      <span className="block text-[10px] font-sans text-slate-500">Auto Total</span>
                      <strong className="text-slate-900">{formatBHD(totVal)}</strong>
                    </div>
                    <div>
                      <span className="block text-[10px] font-sans text-slate-500">Advance</span>
                      <strong className="text-emerald-700">{formatBHD(advVal)}</strong>
                    </div>
                    <div>
                      <span className="block text-[10px] font-sans text-slate-500">Balance Due</span>
                      <strong className="text-amber-700">{formatBHD(balVal)}</strong>
                    </div>
                  </div>
                );
              })()}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 flex-wrap">
                <button
                  type="button"
                  onClick={() => setQuickRepairOpen(false)}
                  className="px-3 py-2 text-xs font-medium text-slate-500 hover:text-slate-700 rounded-xl whitespace-nowrap shrink-0"
                >
                  Cancel
                </button>
                {storage.hasFeatureAccess('special.auto_backend_whatsapp', state.activeShopId || 'branch_1') && (
                  <button
                    type="button"
                    disabled={repairQuickSendSending}
                    onClick={() => void submitQuickRepair(true)}
                    className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 rounded-xl shadow-xs transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>{repairQuickSendSending ? 'Sending...' : 'Save & Quick Send'}</span>
                  </button>
                )}
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-500 rounded-xl shadow-xs transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>Book &amp; Print Claim Ticket</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QUICK ACTION MODAL: 2. Quick Add Customer */}
      {quickCustomerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-5 sm:p-6 text-slate-800 animate-in zoom-in-95">
            <div className="flex items-start justify-between gap-3 mb-4 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-teal-100 text-teal-700">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900">Add New Customer</h3>
                  <p className="text-[11px] text-slate-500">Register customer account for credit & invoices</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQuickCustomerOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateQuickCustomer} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Customer Full Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={custName}
                  onChange={(e) => setCustName(e.target.value)}
                  placeholder="e.g. Sayed Hasan Al-Alawi"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Phone Number <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    value={custPhone}
                    onChange={(e) => setCustPhone(e.target.value)}
                    placeholder="+973 39123456"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">CPR Number (Optional)</label>
                  <input
                    type="text"
                    value={custCPR}
                    onChange={(e) => setCustCPR(e.target.value)}
                    placeholder="e.g. 981234567"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-500 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email Address</label>
                <input
                  type="email"
                  value={custEmail}
                  onChange={(e) => setCustEmail(e.target.value)}
                  placeholder="e.g. customer@example.com"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Address / Area</label>
                <input
                  type="text"
                  value={custAddress}
                  onChange={(e) => setCustAddress(e.target.value)}
                  placeholder="e.g. Sitra Industrial Avenue, Road 601"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setQuickCustomerOpen(false)}
                  className="px-3 py-2 text-xs font-medium text-slate-500 hover:text-slate-700 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-bold text-white bg-teal-600 hover:bg-teal-500 rounded-xl shadow-xs transition-colors flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Save Customer</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QUICK ACTION MODAL: 3. Quick Record Expense */}
      {quickExpenseOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-5 sm:p-6 text-slate-800 animate-in zoom-in-95">
            <div className="flex items-start justify-between gap-3 mb-4 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-rose-100 text-rose-700">
                  <Receipt className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900">Record Shop Expense</h3>
                  <p className="text-[11px] text-slate-500">Track operating costs & utility disbursements</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQuickExpenseOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateQuickExpense} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Expense Category</label>
                <select
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-rose-500 bg-white capitalize"
                >
                  <option value="shop_supplies">Shop Supplies & Packaging</option>
                  <option value="electricity_water">EWA Electricity & Water</option>
                  <option value="rent">Shop Commercial Rent</option>
                  <option value="salaries">Staff Salaries & Advances</option>
                  <option value="hospitality">Customer Tea & Hospitality</option>
                  <option value="maintenance">Tools & Workshop Maintenance</option>
                  <option value="marketing">Advertising & Marketing</option>
                  <option value="government_cr">Government Fees & CR</option>
                  <option value="other">Other Expense</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Expense Title / Purpose <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={expTitle}
                  onChange={(e) => setExpTitle(e.target.value)}
                  placeholder="e.g. POS Thermal Paper Rolls 80mm"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Amount (BD) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.050"
                    required
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    placeholder="0.000"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-rose-500 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Method</label>
                  <select
                    value={expPaymentMethod}
                    onChange={(e) => setExpPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-rose-500 bg-white"
                  >
                    <option value="benefit_pay">BenefitPay</option>
                    <option value="cash">Cash in Drawer</option>
                    <option value="card">Debit / Credit Card</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Paid To / Vendor</label>
                  <input
                    type="text"
                    value={expPaidTo}
                    onChange={(e) => setExpPaidTo(e.target.value)}
                    placeholder="e.g. Bahrain Stationery"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-rose-500 font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setQuickExpenseOpen(false)}
                  className="px-3 py-2 text-xs font-medium text-slate-500 hover:text-slate-700 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-500 rounded-xl shadow-xs transition-colors flex items-center gap-1.5"
                >
                  <Receipt className="w-3.5 h-3.5" />
                  <span>Record Expense</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
          GLOBAL SEARCH DETAIL MODALS (Requirement 5: Open existing details/page)
          ========================================================================= */}

      {/* 1. Customer Details Modal */}
      {selectedCustomerDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full p-5 sm:p-6 text-slate-800 animate-in zoom-in-95 space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-teal-100 text-teal-700">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-slate-900">
                    {selectedCustomerDetail.name}
                  </h3>
                  <p className="text-[11px] text-slate-500">Customer Account Details</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCustomerDetail(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  Phone Number
                </span>
                <span className="font-mono font-bold text-slate-900">{selectedCustomerDetail.phone}</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  Bahrain CPR
                </span>
                <span className="font-mono font-bold text-slate-900">
                  {selectedCustomerDetail.cprNumber || 'Not provided'}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  Total Purchases
                </span>
                <span className="font-mono font-black text-emerald-700">
                  {formatBHD(selectedCustomerDetail.totalPurchases || 0)}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  Outstanding Due
                </span>
                <span className={`font-mono font-black ${
                  (selectedCustomerDetail.dueBalance || selectedCustomerDetail.balanceDue || 0) > 0
                    ? 'text-amber-700'
                    : 'text-slate-700'
                }`}>
                  {formatBHD(selectedCustomerDetail.dueBalance || selectedCustomerDetail.balanceDue || 0)}
                </span>
              </div>
            </div>

            {selectedCustomerDetail.address && (
              <div className="text-xs p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  Address
                </span>
                <span className="text-slate-700">{selectedCustomerDetail.address}</span>
              </div>
            )}

            {selectedCustomerDetail.notes && (
              <div className="text-xs p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  Notes / Preferences
                </span>
                <span className="text-slate-700">{selectedCustomerDetail.notes}</span>
              </div>
            )}

            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSelectedCustomerDetail(null)}
                className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 rounded-xl cursor-pointer"
              >
                Close
              </button>

              <div className="flex items-center gap-2">
                {(selectedCustomerDetail.dueBalance || selectedCustomerDetail.balanceDue || 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCustomerDetail(null);
                      onNavigate('payments');
                    }}
                    className="px-3 py-2 text-xs font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-xl border border-amber-200 transition-colors cursor-pointer"
                  >
                    Collect Due
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setSelectedCustomerDetail(null);
                    onNavigate('customers');
                  }}
                  className="px-4 py-2 text-xs font-bold bg-teal-600 hover:bg-teal-700 text-white rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Open in Customers Module</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. Supplier Details Modal */}
      {selectedSupplierDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full p-5 sm:p-6 text-slate-800 animate-in zoom-in-95 space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-purple-100 text-purple-700">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-slate-900">
                    {selectedSupplierDetail.companyName}
                  </h3>
                  <p className="text-[11px] text-slate-500">Supplier Ledger &amp; Profile</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSupplierDetail(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  Contact Person
                </span>
                <span className="font-bold text-slate-900">{selectedSupplierDetail.contactPerson}</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  Phone
                </span>
                <span className="font-mono font-bold text-slate-900">{selectedSupplierDetail.phone}</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  Total Purchases
                </span>
                <span className="font-mono font-black text-slate-900">
                  {formatBHD(selectedSupplierDetail.totalPurchases || selectedSupplierDetail.totalPurchased || 0)}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  Payable Due
                </span>
                <span className="font-mono font-black text-purple-700">
                  {formatBHD(selectedSupplierDetail.dueBalance || selectedSupplierDetail.balanceDue || 0)}
                </span>
              </div>
            </div>

            {selectedSupplierDetail.address && (
              <div className="text-xs p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  Commercial Address
                </span>
                <span className="text-slate-700">{selectedSupplierDetail.address}</span>
              </div>
            )}

            {selectedSupplierDetail.crNumber && (
              <div className="text-xs p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between">
                <span className="text-slate-500">Commercial Registration (CR):</span>
                <span className="font-mono font-bold text-slate-800">{selectedSupplierDetail.crNumber}</span>
              </div>
            )}

            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSelectedSupplierDetail(null)}
                className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 rounded-xl cursor-pointer"
              >
                Close
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedSupplierDetail(null);
                  onNavigate('suppliers');
                }}
                className="px-4 py-2 text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>Open in Suppliers Module</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Salesman Details Modal */}
      {selectedSalesmanDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full p-5 sm:p-6 text-slate-800 animate-in zoom-in-95 space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-violet-100 text-violet-700">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-slate-900">
                    {selectedSalesmanDetail.name}
                  </h3>
                  <p className="text-[11px] text-slate-500">Salesman Profile &amp; Commission</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSalesmanDetail(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  Phone Number
                </span>
                <span className="font-mono font-bold text-slate-900">{selectedSalesmanDetail.phone}</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  Status
                </span>
                <span className={`font-bold ${selectedSalesmanDetail.active ? 'text-emerald-700' : 'text-slate-500'}`}>
                  {selectedSalesmanDetail.active ? 'Active Field Salesman' : 'Inactive'}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  Compensation & Commission
                </span>
                <span className="font-mono font-black text-violet-700 text-xs block">
                  {selectedSalesmanDetail.commissionType === 'fixed_block'
                    ? `Every ${selectedSalesmanDetail.profitBlockSize || 5} BD Profit = ${selectedSalesmanDetail.commissionPerBlock || 0.5} BD`
                    : selectedSalesmanDetail.commissionType === 'percentage' || selectedSalesmanDetail.commissionRate
                    ? `${selectedSalesmanDetail.commissionRate || 0}% of Profit`
                    : 'No Commission'}
                </span>
                {selectedSalesmanDetail.monthlySalary && selectedSalesmanDetail.monthlySalary > 0 && (
                  <span className="text-[10px] text-slate-500 font-mono block mt-0.5">
                    Salary: {selectedSalesmanDetail.monthlySalary.toFixed(3)} BHD/mo
                  </span>
                )}
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  National ID (CPR)
                </span>
                <span className="font-mono font-bold text-slate-800">
                  {selectedSalesmanDetail.nationalId || 'Not provided'}
                </span>
              </div>
            </div>

            {/* Salesman Period Statistics (Requirement 12) */}
            {(() => {
              const smPeriodStats = storage.getSalesmanStats(selectedSalesmanDetail.id, {
                preset: datePreset,
                startDate: customStartDate || undefined,
                endDate: customEndDate || undefined,
              });
              return (
                <div className="grid grid-cols-3 gap-2.5 text-xs pt-1">
                  <div className="p-2.5 rounded-xl bg-violet-50 border border-violet-200">
                    <span className="text-[10px] font-bold text-violet-700 uppercase block">
                      Period Sales
                    </span>
                    <span className="font-mono font-black text-violet-900">
                      {formatBHD(smPeriodStats.totalSales)}
                    </span>
                  </div>
                  {canViewProfitAndCost && (
                    <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                      <span className="text-[10px] font-bold text-emerald-700 uppercase block">
                        Period Profit
                      </span>
                      <span className="font-mono font-black text-emerald-800">
                        {formatBHD(smPeriodStats.grossProfit)}
                      </span>
                    </div>
                  )}
                  <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200">
                    <span className="text-[10px] font-bold text-blue-700 uppercase block">
                      Period Collected
                    </span>
                    <span className="font-mono font-black text-blue-800">
                      {formatBHD(smPeriodStats.paidCollected)}
                    </span>
                  </div>
                </div>
              );
            })()}

            {selectedSalesmanDetail.notes && (
              <div className="text-xs p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  Remarks / Notes
                </span>
                <span className="text-slate-700">{selectedSalesmanDetail.notes}</span>
              </div>
            )}

            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSelectedSalesmanDetail(null)}
                className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 rounded-xl cursor-pointer"
              >
                Close
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedSalesmanDetail(null);
                  onNavigate('salesmen');
                }}
                className="px-4 py-2 text-xs font-bold bg-violet-600 hover:bg-violet-700 text-white rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>Open in Salesmen Module</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. Purchase Details Modal */}
      {selectedPurchaseDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full p-5 sm:p-6 text-slate-800 animate-in zoom-in-95 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-indigo-100 text-indigo-700">
                  <Truck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-slate-900">
                    {selectedPurchaseDetail.purchaseNumber}
                  </h3>
                  <p className="text-[11px] text-slate-500">Purchase Order Details</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPurchaseDetail(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  Supplier
                </span>
                <span className="font-bold text-slate-900">{selectedPurchaseDetail.supplierName || selectedPurchaseDetail.supplier}</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  Supplier Invoice #
                </span>
                <span className="font-mono font-bold text-slate-900">
                  {selectedPurchaseDetail.supplierInvoiceNo || '—'}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  Date
                </span>
                <span className="font-mono text-slate-800">{formatDateTime12h(selectedPurchaseDetail.date || selectedPurchaseDetail.createdAt)}</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  Grand Total
                </span>
                <span className="font-mono font-black text-indigo-700 text-sm">
                  {formatBHD(selectedPurchaseDetail.grandTotal)}
                </span>
              </div>
            </div>

            {/* Line Items List */}
            {selectedPurchaseDetail.items && selectedPurchaseDetail.items.length > 0 && (
              <div className="space-y-1.5">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Purchased Items ({selectedPurchaseDetail.items.length})
                </span>
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-40 overflow-y-auto">
                  {selectedPurchaseDetail.items.map((it, idx) => (
                    <div key={idx} className="p-2.5 flex items-center justify-between text-xs">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-800 truncate">{it.name || it.productName || 'Item'}</div>
                        <div className="text-[10px] text-slate-500 font-mono">
                          Qty: {it.quantity}{canViewProfitAndCost ? ` • Cost: ${formatBHD(it.costPrice || it.purchasePrice || 0)}` : ''}
                        </div>
                      </div>
                      <span className="font-mono font-bold text-slate-900 shrink-0">
                        {formatBHD(it.total)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSelectedPurchaseDetail(null)}
                className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 rounded-xl cursor-pointer"
              >
                Close
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedPurchaseDetail(null);
                  onNavigate('purchases');
                }}
                className="px-4 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Truck className="w-3.5 h-3.5" />
                <span>Open in Purchases Module</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. IMEI Details Modal */}
      {selectedImeiDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full p-5 sm:p-6 text-slate-800 animate-in zoom-in-95 space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-cyan-100 text-cyan-700">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-slate-900">
                    {selectedImeiDetail.brand} {selectedImeiDetail.model}
                  </h3>
                  <p className="text-[11px] text-slate-500">IMEI Device Registry Record</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedImeiDetail(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 bg-cyan-50/70 border border-cyan-200 rounded-xl space-y-1">
              <div className="text-[10px] font-bold text-cyan-700 uppercase tracking-wider">
                Primary IMEI 1 (15 Digits)
              </div>
              <div className="font-mono font-black text-sm text-cyan-950 tracking-wider">
                {selectedImeiDetail.imei1}
              </div>
              {selectedImeiDetail.imei2 && (
                <div className="text-xs font-mono text-cyan-800 pt-1">
                  IMEI 2: {selectedImeiDetail.imei2}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  Specs &amp; Color
                </span>
                <span className="font-bold text-slate-900">
                  {selectedImeiDetail.storage} • {selectedImeiDetail.color}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  Condition / Status
                </span>
                <span className="capitalize font-bold text-slate-800">
                  {selectedImeiDetail.condition?.replace('_', ' ')} • {selectedImeiDetail.status?.replace('_', ' ')}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  Selling Price
                </span>
                <span className="font-mono font-black text-emerald-700 text-sm">
                  {formatBHD(selectedImeiDetail.sellingPrice)}
                </span>
              </div>

              {canViewProfitAndCost && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                    Purchase Cost
                  </span>
                  <span className="font-mono font-bold text-slate-700">
                    {formatBHD(selectedImeiDetail.costPrice || selectedImeiDetail.purchasePrice || 0)}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSelectedImeiDetail(null)}
                className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 rounded-xl cursor-pointer"
              >
                Close
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedImeiDetail(null);
                  onNavigate('imei');
                }}
                className="px-4 py-2 text-xs font-bold bg-cyan-600 hover:bg-cyan-700 text-white rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Open in IMEI Module</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. Product Quick Details Modal */}
      {selectedProductDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full p-5 sm:p-6 text-slate-800 animate-in zoom-in-95 space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-blue-100 text-blue-700">
                  <Boxes className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-slate-900">
                    {selectedProductDetail.name}
                  </h3>
                  <p className="text-[11px] text-slate-500 capitalize">{selectedProductDetail.category}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProductDetail(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  Item Code / SKU
                </span>
                <span className="font-mono font-bold text-slate-900">{selectedProductDetail.sku || selectedProductDetail.code || '—'}</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  Barcode
                </span>
                <span className="font-mono font-bold text-indigo-700 truncate block">
                  {selectedProductDetail.barcode || 'None'}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  Available Stock
                </span>
                <span className="font-mono font-black text-slate-900">
                  {selectedProductDetail.stock ?? selectedProductDetail.quantity ?? 0} {selectedProductDetail.unit || 'pcs'}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  Selling Price
                </span>
                <span className="font-mono font-black text-emerald-700">
                  {formatBHD(selectedProductDetail.sellingPrice)}
                </span>
              </div>

              {canViewProfitAndCost && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                    Cost Price
                  </span>
                  <span className="font-mono font-bold text-slate-700">
                    {formatBHD(selectedProductDetail.costPrice || selectedProductDetail.purchasePrice || 0)}
                  </span>
                </div>
              )}

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                  Brand / Model
                </span>
                <span className="text-slate-800 font-bold truncate block">
                  {selectedProductDetail.brand || '—'}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSelectedProductDetail(null)}
                className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 rounded-xl cursor-pointer"
              >
                Close
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedProductDetail(null);
                  onNavigate('inventory');
                }}
                className="px-4 py-2 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Boxes className="w-3.5 h-3.5" />
                <span>Open in Inventory Module</span>
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
