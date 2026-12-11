import React, { useState, useRef, useEffect } from 'react';
import {
  Truck,
  Plus,
  Search,
  Building2,
  Calendar,
  Receipt,
  Eye,
  CheckCircle2,
  AlertCircle,
  PlusCircle,
  Trash2,
  Printer,
  DollarSign,
  Filter,
  X,
  ShieldAlert,
  Smartphone,
  Layers,
  ArrowRight,
  Package,
  Barcode,
  Download,
  FileSpreadsheet,
  MessageCircle,
  Mail,
} from 'lucide-react';
import { PurchaseOrder, PurchaseItem, ProductCategory, Product } from '../../types';
import { useStorage } from '../../hooks/useStorage';
import { formatBHD } from '../../services/storage';
import { formatDateTime12h, splitDateTime12h } from '../../utils/dateUtils';
import { downloadReportPdf, exportReportToExcel } from '../../utils/universalReportExporter';
import { generatePurchasePdfBlob } from '../../utils/invoicePdfGenerator';
import {
  executeOneClickWhatsAppSend,
  normalizeWhatsAppNumber,
  resolveSupplierWhatsAppPhone,
} from '../../utils/whatsappInvoiceService';
import { executeThermal80mmPrint } from '../../utils/thermalPrintService';
import { emitWhatsAppToast } from '../../utils/whatsappToast';
import { isDesktopApp } from '../../services/desktopBridgeService';
import { SendEmailModal } from '../../components/common/SendEmailModal';
import { NewPurchaseModal } from './components/NewPurchaseModal';
import { BarcodePrintModal, BarcodePrintItem } from './components/BarcodePrintModal';
import { PortalActionMenu } from '../../components/common/PortalActionMenu';

interface PurchasesViewProps {
  onOpenNewPurchase?: () => void;
}

export const PurchasesView: React.FC<PurchasesViewProps> = ({ onOpenNewPurchase }) => {
  const { state, storage, activeUser } = useStorage();
  const canDeletePO = storage.getUserPermissions(activeUser).canDeleteRecords;

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [supplierFilter, setSupplierFilter] = useState<string>('all');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addModalMinimized, setAddModalMinimized] = useState(false);
  const [selectedPO, setSelectedPO] = useState<PurchaseOrder | null>(null);
  const [printPO, setPrintPO] = useState<PurchaseOrder | null>(null);
  const [printFormat, setPrintFormat] = useState<'thermal' | 'a4'>('a4');
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [poShareNotice, setPoShareNotice] = useState<string | null>(null);
  const [emailTargetPO, setEmailTargetPO] = useState<PurchaseOrder | null>(null);
  const [poEmailOpen, setPoEmailOpen] = useState(false);
  const [poManualPhonePrompt, setPoManualPhonePrompt] = useState(false);
  const [poManualPhoneInput, setPoManualPhoneInput] = useState('');
  const [isSendingPoWa, setIsSendingPoWa] = useState(false);
  const [quickSendingPoId, setQuickSendingPoId] = useState<string | null>(null);

  const getPoSupplierObj = (po: PurchaseOrder | null) => {
    if (!po) return null;
    const lowerName = (po.supplierName || po.supplier || '').trim().toLowerCase();
    return (
      state.suppliers.find(
        (s) =>
          (po.supplierId && s.id === po.supplierId) ||
          (lowerName &&
            ((s.companyName || '').trim().toLowerCase() === lowerName ||
              (s.name || '').trim().toLowerCase() === lowerName))
      ) || null
    );
  };

  const handleQuickSentPurchase = async (po: PurchaseOrder) => {
    if (quickSendingPoId || isSendingPoWa) return;
    const resolvedShopId = po.shopId || state.activeShopId || 'branch_1';
    if (!storage.hasFeatureAccess('special.auto_backend_whatsapp', resolvedShopId)) {
      emitWhatsAppToast('error', 'Auto Backend WhatsApp Message is disabled on this shop plan.');
      return;
    }
    setQuickSendingPoId(po.id);
    try {
      const settings = storage.getShopSettings(resolvedShopId);
      const supObj = getPoSupplierObj(po);
      const splitDt = splitDateTime12h(po.date || po.createdAt || '');
      const payLabel = (po.paymentMethod || 'bank transfer').replace(/_/g, ' ').toUpperCase();
      const res = await executeOneClickWhatsAppSend({
        purchase: po,
        settings,
        supplierInfo: supObj,
        suppliersList: state.suppliers,
        format: 'a4',
        invoiceDateTime: {
          date: splitDt.date || '',
          time: splitDt.time || '',
          full: formatDateTime12h(po.date || po.createdAt),
        },
        paymentInfo: { label: payLabel, short: payLabel, arabic: '' },
        shopId: resolvedShopId,
        silentBackgroundOnly: false,
        requireBackendSend: true,
      });
      if (res.status === 'sent') {
        emitWhatsAppToast('success', 'WhatsApp Sent Successfully');
      } else {
        emitWhatsAppToast('error', res.errorMessage || 'WhatsApp Send Failed');
      }
    } catch {
      emitWhatsAppToast('error', 'WhatsApp Send Failed');
    } finally {
      setQuickSendingPoId(null);
    }
  };

  const triggerPurchaseWhatsApp = async (
    po: PurchaseOrder,
    opts?: { overridePhone?: string; silentBackgroundOnly?: boolean }
  ) => {
    if (isSendingPoWa) return;
    setIsSendingPoWa(true);
    try {
      const resolvedShopId = po.shopId || state.activeShopId || 'branch_1';
      const settings = storage.getShopSettings(resolvedShopId);
      const supObj = getPoSupplierObj(po);
      const splitDt = splitDateTime12h(po.date || po.createdAt || '');
      const payLabel = (po.paymentMethod || 'bank transfer').replace(/_/g, ' ').toUpperCase();
      const res = await executeOneClickWhatsAppSend({
        purchase: po,
        settings,
        supplierInfo: supObj,
        suppliersList: state.suppliers,
        format: printFormat,
        invoiceDateTime: {
          date: splitDt.date || '',
          time: splitDt.time || '',
          full: formatDateTime12h(po.date || po.createdAt),
        },
        paymentInfo: { label: payLabel, short: payLabel, arabic: '' },
        overridePhone: opts?.overridePhone,
        shopId: resolvedShopId,
        silentBackgroundOnly: opts?.silentBackgroundOnly,
      });

      if (res.status === 'missing_phone') {
        if (opts?.silentBackgroundOnly) {
          emitWhatsAppToast('error', 'WhatsApp Send Failed');
        } else {
          setPoManualPhoneInput('');
          setPoManualPhonePrompt(true);
        }
        return;
      }

      if (res.status === 'skipped_offline_qr' || res.status === 'error') {
        if (opts?.silentBackgroundOnly) {
          emitWhatsAppToast('error', 'WhatsApp Send Failed');
        }
        return;
      }

      if (res.status === 'sent' && res.record) {
        setPoManualPhonePrompt(false);
        if (
          opts?.silentBackgroundOnly ||
          res.record.deliveryMode === 'desktop_qr_silent' ||
          res.record.deliveryMode === 'cloud_api_direct'
        ) {
          emitWhatsAppToast('success', 'WhatsApp Sent Successfully');
        }
        setPoShareNotice(
          res.record.deliveryMode === 'desktop_qr_silent'
            ? `WhatsApp PNG sent silently to ${res.record.recipientDisplay}!`
            : `WhatsApp opened for ${res.record.recipientDisplay} (PNG ready)!`
        );
        setTimeout(() => setPoShareNotice(null), 5000);
      }
    } catch {
      if (opts?.silentBackgroundOnly) {
        emitWhatsAppToast('error', 'WhatsApp Send Failed');
      }
    } finally {
      setIsSendingPoWa(false);
    }
  };

  const handlePrintPurchaseOrder = async (triggerSource: 'button' | 'ctrl+p' = 'button') => {
    if (!printPO) return;
    if (printFormat === 'thermal') {
      const res = await executeThermal80mmPrint({
        docNumber: printPO.purchaseNumber,
        shopName: state.settings.shopName || state.settings.storeName || 'QUICK BILL',
        settings: state.settings,
        trigger: triggerSource,
      });
      setPoShareNotice(`Thermal receipt printed to "${res.printerName}"`);
      setTimeout(() => setPoShareNotice(null), 4000);
    } else {
      window.focus();
      window.print();
    }

    if (
      triggerSource === 'ctrl+p' &&
      state.settings.whatsappAutoSendOnCtrlP &&
      storage.hasFeatureAccess('special.auto_backend_whatsapp', printPO.shopId || state.activeShopId || 'branch_1')
    ) {
      const supObj = getPoSupplierObj(printPO);
      const rawPhone = resolveSupplierWhatsAppPhone(printPO, supObj, state.suppliers);
      const normalized = normalizeWhatsAppNumber(rawPhone);
      if (normalized.isValid) {
        triggerPurchaseWhatsApp(printPO, { silentBackgroundOnly: true });
      }
    }
  };

  useEffect(() => {
    if (!printPO || poEmailOpen || poManualPhonePrompt) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'p' || e.key === 'P' || e.code === 'KeyP')) {
        e.preventDefault();
        e.stopPropagation();
        handlePrintPurchaseOrder('ctrl+p');
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setPrintPO(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [printPO, printFormat, poEmailOpen, poManualPhonePrompt, state.settings.whatsappAutoSendOnCtrlP]);

  // Pay Due Modal State
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [poToPay, setPoToPay] = useState<PurchaseOrder | null>(null);
  const [payAmountInput, setPayAmountInput] = useState('');
  const [payMethod, setPayMethod] = useState('bank_transfer');
  const [payNotes, setPayNotes] = useState('');
  const [paySuccessMsg, setPaySuccessMsg] = useState<string | null>(null);

  // Barcode Print Modal State
  const [barcodeModalOpen, setBarcodeModalOpen] = useState(false);
  const [barcodeModalData, setBarcodeModalData] = useState<{
    purchaseNumber: string;
    supplierName: string;
    items: BarcodePrintItem[];
  } | null>(null);

  const handleOpenBarcodePrintModal = (po: PurchaseOrder) => {
    const items: BarcodePrintItem[] = po.items.map((it) => {
      const prod = it.productId ? state.products.find((p) => p.id === it.productId) : undefined;
      return {
        productId: it.productId,
        name: it.productName || it.name || prod?.name || '',
        sku: (it as any).sku || prod?.sku || prod?.code || '',
        barcode: it.barcode || prod?.barcode || prod?.code || '',
        sellingPrice:
          it.sellingPrice || prod?.sellingPrice || Number(((it.costPrice || 0) * 1.25).toFixed(3)),
        purchaseQuantity: it.quantity,
        labelQuantity: it.quantity,
      };
    });

    setBarcodeModalData({
      purchaseNumber: po.purchaseNumber,
      supplierName: po.supplierName,
      items,
    });
    setBarcodeModalOpen(true);
  };

  // Delete / Cancel PO Modal State (Admin Only)
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [poToDelete, setPoToDelete] = useState<PurchaseOrder | null>(null);
  const [deleteError, setDeleteError] = useState<string>('');
  const deletingPORef = useRef(false);

  // Filtered Purchases list
  const filteredPurchases = state.purchases.filter((po) => {
    const matchStatus = statusFilter === 'all' || po.paymentStatus === statusFilter;
    const matchSupplier = supplierFilter === 'all' || po.supplierId === supplierFilter;
    const query = searchTerm.toLowerCase().trim();

    let matchSearch = !query;
    if (query) {
      const matchPO = po.purchaseNumber.toLowerCase().includes(query);
      const matchInv = (po.supplierInvoiceNo || '').toLowerCase().includes(query);
      const matchSup = (po.supplierName || '').toLowerCase().includes(query);
      const matchItems = po.items.some(
        (it) =>
          (it.name || '').toLowerCase().includes(query) ||
          (it.productName || '').toLowerCase().includes(query) ||
          (it.imeis && it.imeis.some((im) => im.toLowerCase().includes(query)))
      );
      matchSearch = matchPO || matchInv || matchSup || matchItems;
    }

    return matchStatus && matchSupplier && matchSearch;
  });

  // KPI calculations
  const totalPurchasesAmount = state.purchases.reduce((sum, p) => sum + p.grandTotal, 0);
  const totalPaidAmount = state.purchases.reduce((sum, p) => sum + p.paidAmount, 0);
  const totalOutstandingDue = state.purchases.reduce((sum, p) => sum + p.dueAmount, 0);
  const pendingPOCount = state.purchases.filter((p) => p.paymentStatus !== 'paid').length;
  const totalReceivedItemsCount = state.purchases.reduce(
    (sum, p) => sum + p.items.reduce((iSum, it) => iSum + (it.quantity || 1), 0),
    0
  );

  const handleOpenAddModal = () => {
    if (onOpenNewPurchase) {
      onOpenNewPurchase();
    } else {
      setAddModalMinimized(false);
      setAddModalOpen(true);
    }
  };

  const handleOpenPayModal = (po: PurchaseOrder) => {
    setPoToPay(po);
    setPayAmountInput(po.dueAmount.toFixed(3));
    setPayMethod('bank_transfer');
    setPayNotes(`Payment towards PO ${po.purchaseNumber} (Inv #${po.supplierInvoiceNo})`);
    setPaySuccessMsg(null);
    setPayModalOpen(true);
  };

  const handleConfirmPayPurchase = (e: React.FormEvent) => {
    e.preventDefault();
    if (!poToPay) return;

    const amount = parseFloat(payAmountInput) || 0;
    if (amount <= 0) {
      alert('Please enter a valid payment amount.');
      return;
    }

    storage.payPurchaseOrder(poToPay.id, amount, payMethod, payNotes);
    setPaySuccessMsg(`Successfully recorded payment of ${formatBHD(amount)} for ${poToPay.purchaseNumber}!`);
    setTimeout(() => {
      setPayModalOpen(false);
      setPoToPay(null);
      setPaySuccessMsg(null);
    }, 1200);
  };

  const handleOpenDeleteModal = (po: PurchaseOrder) => {
    setPoToDelete(po);
    setDeleteError('');
    setDeleteModalOpen(true);
  };

  const handleConfirmDeletePurchase = () => {
    if (!poToDelete || deletingPORef.current) return;
    if (!canDeletePO) {
      setDeleteError('Permission Denied: Your role does not allow deleting purchase records and rolling back stock.');
      return;
    }

    deletingPORef.current = true;
    try {
      const res = storage.deletePurchaseOrder(poToDelete.id);
      if (!res.success) {
        setDeleteError(res.message);
        return;
      }

      setDeleteModalOpen(false);
      setPoToDelete(null);
    } finally {
      deletingPORef.current = false;
    }
  };

  const handleOpenPrintModal = (po: PurchaseOrder) => {
    setPrintPO(po);
    setPrintFormat('a4');
  };

  const shopSettings = storage.getShopSettings();
  const shopName = shopSettings?.storeName || shopSettings?.shopName || 'Phone POS & Repair';

  const handleDownloadPurchasesPdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const fTotal = filteredPurchases.reduce((s, p) => s + (p.grandTotal || 0), 0);
      const fPaid = filteredPurchases.reduce((s, p) => s + (p.paidAmount || 0), 0);
      const fDue = filteredPurchases.reduce((s, p) => s + (p.dueAmount || 0), 0);
      await downloadReportPdf({
        fileName: `Purchase_Orders_${new Date().toISOString().slice(0, 10)}.pdf`,
        title: 'PURCHASE ORDERS REGISTER',
        subtitle: `${filteredPurchases.length} Matching Purchase Order(s)`,
        periodLabel: statusFilter === 'all' ? 'All Statuses' : `Status: ${statusFilter.toUpperCase()}`,
        settings: shopSettings,
        shopName,
        orientation: 'landscape',
        summaryCards: [
          { label: 'Total Purchased', value: formatBHD(fTotal), tone: 'blue' },
          { label: 'Paid to Suppliers', value: formatBHD(fPaid), tone: 'emerald' },
          { label: 'Outstanding Due', value: formatBHD(fDue), tone: fDue > 0 ? 'rose' : 'slate' },
        ],
        sections: [
          {
            title: `Purchase Orders (${filteredPurchases.length})`,
            columns: [
              { key: 'po', label: 'PO Number', widthRatio: 1.0, bold: true },
              { key: 'inv', label: 'Supplier Inv #', widthRatio: 1.0 },
              { key: 'date', label: 'Date', widthRatio: 0.9 },
              { key: 'supp', label: 'Supplier', widthRatio: 1.6 },
              { key: 'status', label: 'Status', widthRatio: 0.8 },
              { key: 'total', label: 'Grand Total', align: 'right', widthRatio: 0.9, bold: true },
              { key: 'paid', label: 'Paid', align: 'right', widthRatio: 0.85 },
              { key: 'due', label: 'Due', align: 'right', widthRatio: 0.85, bold: true },
            ],
            rows: filteredPurchases.map((po) => ({
              po: po.purchaseNumber,
              inv: po.supplierInvoiceNo || '-',
              date: (po.date || po.createdAt || '').slice(0, 10),
              supp: po.supplierName || '-',
              status: po.paymentStatus.toUpperCase(),
              total: (po.grandTotal || 0).toFixed(3),
              paid: (po.paidAmount || 0).toFixed(3),
              due: (po.dueAmount || 0).toFixed(3),
            })),
          },
        ],
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleDownloadPurchasesExcel = () => {
    exportReportToExcel({
      fileName: `Purchase_Orders_${new Date().toISOString().slice(0, 10)}.xlsx`,
      reportTitle: 'PURCHASE ORDERS REGISTER',
      shopName,
      shopAddress: shopSettings?.address || shopSettings?.location,
      shopPhone: shopSettings?.phone,
      shopCr: shopSettings?.crNumber,
      shopVat: shopSettings?.vatNumber,
      periodLabel: `Filtered (${filteredPurchases.length} Orders)`,
      summaryRows: [
        { label: 'Filtered Purchase Value (BHD)', value: filteredPurchases.reduce((s, p) => s + (p.grandTotal || 0), 0) },
        { label: 'Filtered Outstanding Due (BHD)', value: filteredPurchases.reduce((s, p) => s + (p.dueAmount || 0), 0) },
      ],
      sheets: [
        {
          sheetName: 'Purchase Orders',
          headers: ['PO Number', 'Supplier Invoice', 'Date', 'Supplier', 'Items Count', 'Subtotal', 'VAT', 'Grand Total', 'Paid', 'Due', 'Status', 'Method'],
          rows: filteredPurchases.map((po) => [
            po.purchaseNumber,
            po.supplierInvoiceNo || '',
            po.date || po.createdAt || '',
            po.supplierName || '',
            (po.items || []).reduce((s, it) => s + (it.quantity || 1), 0),
            po.subtotal || 0,
            po.vatAmount || 0,
            po.grandTotal || 0,
            po.paidAmount || 0,
            po.dueAmount || 0,
            po.paymentStatus,
            po.paymentMethod || '',
          ]),
        },
      ],
    });
  };

  return (
    <div className="space-y-5 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-slate-900 tracking-tight">
            Purchase Orders &amp; Stock Receiving
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Log supplier shipments, inventory intake, Bahrain 10% VAT, and supplier dues
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadPurchasesPdf}
            disabled={isExportingPdf}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white font-bold text-xs shadow-xs transition-all cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{isExportingPdf ? 'Exporting...' : 'Download PDF (A4)'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadPurchasesExcel}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shadow-xs transition-all cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Download Excel (.xlsx)</span>
          </button>
          <button
            type="button"
            id="btn-main-purchase"
            onClick={handleOpenAddModal}
            className="flex items-center gap-2 px-4.5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-extrabold text-xs shadow-sm hover:shadow-blue-500/20 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Purchase</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <div className="text-slate-400 text-xs font-semibold">Total Purchases</div>
          <div className="text-lg font-bold text-slate-900 font-mono mt-1">
            {formatBHD(totalPurchasesAmount)}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">{state.purchases.length} Purchase Invoices</div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/20">
          <div className="text-emerald-800 text-xs font-semibold">Total Paid to Suppliers</div>
          <div className="text-lg font-bold text-emerald-900 font-mono mt-1">
            {formatBHD(totalPaidAmount)}
          </div>
          <div className="text-[10px] text-emerald-700 mt-0.5">Settled Transactions</div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-amber-200 bg-amber-50/20">
          <div className="text-amber-800 text-xs font-semibold">Outstanding Supplier Due</div>
          <div className="text-lg font-bold text-amber-900 font-mono mt-1">
            {formatBHD(totalOutstandingDue)}
          </div>
          <div className="text-[10px] text-amber-700 mt-0.5">{pendingPOCount} Pending Invoices</div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <div className="text-slate-400 text-xs font-semibold">Received Stock Items</div>
          <div className="text-lg font-bold text-blue-700 font-mono mt-1">
            {totalReceivedItemsCount} Units
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Across All Shipments</div>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="relative sm:col-span-6">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search PO #, supplier invoice #, supplier name, item or IMEI..."
              className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white text-slate-700 font-semibold focus:outline-none"
            >
              <option value="all">All Payment Statuses</option>
              <option value="paid">Fully Paid</option>
              <option value="partial">Partial Payment</option>
              <option value="due">Unpaid / Full Due</option>
            </select>
          </div>

          <div className="sm:col-span-3">
            <select
              value={supplierFilter}
              onChange={(e) => setSupplierFilter(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white text-slate-700 font-semibold focus:outline-none"
            >
              <option value="all">All Suppliers ({state.suppliers.length})</option>
              {state.suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.companyName}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* PO Table */}
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="p-3">PO Number</th>
                <th className="p-3">Supplier Invoice #</th>
                <th className="p-3">Supplier Name</th>
                <th className="p-3">Date</th>
                <th className="p-3">Items Received</th>
                <th className="p-3 text-right">Grand Total</th>
                <th className="p-3 text-right">Paid</th>
                <th className="p-3 text-right">Balance Due</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredPurchases.map((po) => {
                const totalItemQty = po.items.reduce((s, it) => s + (it.quantity || 1), 0);
                const firstItemTitle = po.items[0]?.name || po.items[0]?.productName || 'Stock Items';

                return (
                  <tr key={po.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="p-3 font-mono font-bold text-blue-700">
                      <div>{po.purchaseNumber}</div>
                      <div className="text-[10px] text-slate-400 font-sans">
                        {po.paymentMethod ? po.paymentMethod.replace('_', ' ') : 'bank transfer'}
                      </div>
                    </td>

                    <td className="p-3 font-mono text-slate-700 font-medium">
                      {po.supplierInvoiceNo}
                    </td>

                    <td className="p-3">
                      <div className="font-bold text-slate-900">{po.supplierName}</div>
                      {po.notes && (
                        <div className="text-[10px] text-slate-500 line-clamp-1 italic">
                          {po.notes}
                        </div>
                      )}
                    </td>

                    <td className="p-3 text-slate-500 font-mono text-[11px] whitespace-nowrap">
                      {formatDateTime12h(po.date || po.createdAt)}
                    </td>

                    <td className="p-3">
                      <div className="font-semibold text-slate-800 line-clamp-1">
                        {firstItemTitle}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {po.items.length} line(s) • {totalItemQty} unit(s)
                      </div>
                    </td>

                    <td className="p-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                      {formatBHD(po.grandTotal)}
                    </td>

                    <td className="p-3 text-right font-mono text-emerald-700 font-medium whitespace-nowrap">
                      {formatBHD(po.paidAmount)}
                    </td>

                    <td className="p-3 text-right font-mono font-bold whitespace-nowrap">
                      {po.dueAmount > 0 ? (
                        <span className="text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full text-[11px]">
                          Due: {formatBHD(po.dueAmount)}
                        </span>
                      ) : (
                        <span className="text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full text-[11px]">
                          Paid
                        </span>
                      )}
                    </td>

                    <td className="p-3 text-center">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                          po.paymentStatus === 'paid'
                            ? 'bg-emerald-100 text-emerald-800'
                            : po.paymentStatus === 'partial'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {po.paymentStatus}
                      </span>
                    </td>

                    <td className="p-3 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        {/* Print Receiving Note */}
                        <button
                          type="button"
                          onClick={() => handleOpenPrintModal(po)}
                          className="p-1.5 rounded-lg text-slate-600 hover:text-blue-700 hover:bg-blue-50 border border-slate-200 bg-white transition-colors cursor-pointer"
                          title="Print Goods Receiving Voucher / PO"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>

                        {/* 1-Click Backend Quick Sent (PNG + Message) */}
                        {storage.hasFeatureAccess('special.auto_backend_whatsapp', po.shopId || state.activeShopId || 'branch_1') && (
                          <button
                            type="button"
                            onClick={() => void handleQuickSentPurchase(po)}
                            disabled={quickSendingPoId === po.id}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:opacity-60 text-white font-semibold rounded-lg text-[11px] shadow-xs cursor-pointer inline-flex items-center gap-1.5 transition-all active:scale-95 shrink-0"
                            title={`Send Purchase ${po.purchaseNumber} PNG via WhatsApp in background`}
                          >
                            <MessageCircle className="w-3.5 h-3.5 fill-current shrink-0" />
                            <span>{quickSendingPoId === po.id ? 'Sending...' : 'Quick Sent'}</span>
                          </button>
                        )}

                        {/* Three-Dot Portal Menu */}
                        <PortalActionMenu
                          buttonTitle="Purchase Actions (Pay Due, Barcodes, View, Delete)"
                          header={{
                            title: po.purchaseNumber,
                            badge: po.paymentStatus,
                          }}
                          items={[
                            {
                              id: 'view',
                              label: 'View Purchase Details',
                              sublabel: 'Inspect received items & totals',
                              icon: <Eye className="w-3.5 h-3.5" />,
                              tone: 'blue',
                              onClick: () => setSelectedPO(po),
                            },
                            {
                              id: 'pay_due',
                              label: 'Pay Remaining Due',
                              sublabel: `Due: ${formatBHD(po.dueAmount)}`,
                              icon: <DollarSign className="w-3.5 h-3.5" />,
                              tone: 'amber',
                              hidden: !(po.dueAmount > 0),
                              onClick: () => handleOpenPayModal(po),
                            },
                            {
                              id: 'send_email',
                              label: 'Send Email (PDF)',
                              sublabel: 'Send Purchase PDF via Shop Email',
                              icon: <Mail className="w-3.5 h-3.5" />,
                              tone: 'blue',
                              hidden: !storage.hasFeatureAccess('special.email_message_pdf', po.shopId || state.activeShopId || 'branch_1'),
                              onClick: () => setEmailTargetPO(po),
                            },
                            {
                              id: 'barcodes',
                              label: 'Generate Barcode Labels',
                              sublabel: 'Print labels for received items',
                              icon: <Barcode className="w-3.5 h-3.5" />,
                              tone: 'indigo',
                              onClick: () => handleOpenBarcodePrintModal(po),
                            },
                            {
                              id: 'delete_po',
                              label: 'Delete Purchase Order',
                              sublabel: 'Roll back stock & ledger entries',
                              icon: <Trash2 className="w-3.5 h-3.5" />,
                              tone: 'rose',
                              dividerBefore: true,
                              hidden: !canDeletePO,
                              onClick: () => handleOpenDeleteModal(po),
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

          {filteredPurchases.length === 0 && (
            <div className="text-center py-12 text-slate-400 text-xs">
              No purchase orders found matching your filters.
            </div>
          )}
        </div>
      </div>

      {/* Modal 1: Add Purchase Invoice (Large Desktop Transaction Window) */}
      <NewPurchaseModal
        isOpen={addModalOpen}
        isMinimized={addModalMinimized}
        onMinimize={() => {
          setAddModalOpen(false);
          setAddModalMinimized(true);
        }}
        onRestore={() => {
          setAddModalMinimized(false);
          setAddModalOpen(true);
        }}
        onClose={() => {
          setAddModalOpen(false);
          setAddModalMinimized(false);
        }}
        onPurchaseCreated={(po, andPrint) => {
          setAddModalMinimized(false);
          if (andPrint && po) {
            handleOpenPrintModal(po);
          }
        }}
      />

      {/* Modal 2: View PO details */}
      {selectedPO && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-xl w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 my-8">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div>
                <h3 className="font-bold text-base text-slate-900 font-mono">
                  {selectedPO.purchaseNumber}
                </h3>
                <div className="text-xs text-slate-500">
                  Supplier: <span className="font-semibold text-slate-800">{selectedPO.supplierName}</span>{' '}
                  • Inv #{selectedPO.supplierInvoiceNo} • {formatDateTime12h(selectedPO.date || selectedPO.createdAt)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPO(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200 text-[11px]">
                    <tr>
                      <th className="p-2.5">Item Description</th>
                      <th className="p-2.5 text-center">Qty</th>
                      <th className="p-2.5 text-right">Cost (BHD)</th>
                      <th className="p-2.5 text-right">Total (BHD)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedPO.items.map((item, i) => (
                      <tr key={i}>
                        <td className="p-2.5">
                          <div className="font-bold text-slate-900">
                            {item.name || item.productName}
                          </div>
                          <div className="text-[10px] text-slate-500 capitalize">
                            Category: {item.category}
                          </div>
                          {item.imeis && item.imeis.length > 0 && (
                            <div className="text-[10px] font-mono text-purple-700 mt-0.5 bg-purple-50 p-1 rounded">
                              IMEIs: {item.imeis.join(', ')}
                            </div>
                          )}
                        </td>
                        <td className="p-2.5 text-center font-mono font-bold">{item.quantity}</td>
                        <td className="p-2.5 text-right font-mono">{formatBHD(item.costPrice)}</td>
                        <td className="p-2.5 text-right font-mono font-bold text-slate-900">
                          {formatBHD(item.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="p-3 bg-slate-50 rounded-xl space-y-1.5">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal:</span>
                  <span className="font-mono">{formatBHD(selectedPO.subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Bahrain VAT (10%):</span>
                  <span className="font-mono">{formatBHD(selectedPO.taxAmount)}</span>
                </div>
                <div className="flex justify-between font-bold text-sm text-slate-900 pt-1 border-t border-slate-200">
                  <span>Grand Total:</span>
                  <span className="font-mono text-blue-700">{formatBHD(selectedPO.grandTotal)}</span>
                </div>
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>Amount Paid:</span>
                  <span className="font-mono">{formatBHD(selectedPO.paidAmount)}</span>
                </div>
                <div className="flex justify-between text-amber-700 font-bold">
                  <span>Balance Due:</span>
                  <span className="font-mono">{formatBHD(selectedPO.dueAmount)}</span>
                </div>
              </div>

              {selectedPO.notes && (
                <div className="p-2.5 bg-slate-50 rounded-xl text-slate-600 text-[11px]">
                  <span className="font-bold">Notes:</span> {selectedPO.notes}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-4 mt-3 border-t border-slate-200">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    handleOpenPrintModal(selectedPO);
                    setSelectedPO(null);
                  }}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Note</span>
                </button>

                {storage.hasFeatureAccess('special.auto_backend_whatsapp', selectedPO.shopId || state.activeShopId || 'branch_1') && (
                  <button
                    type="button"
                    onClick={() => void handleQuickSentPurchase(selectedPO)}
                    disabled={quickSendingPoId === selectedPO.id}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
                    title="Send Purchase Invoice PNG via WhatsApp"
                  >
                    <MessageCircle className="w-3.5 h-3.5 fill-current" />
                    <span>{quickSendingPoId === selectedPO.id ? 'Sending...' : 'Quick Sent'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    handleOpenBarcodePrintModal(selectedPO);
                    setSelectedPO(null);
                  }}
                  className="px-3 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  title="Generate & Print Barcode Labels for this Purchase"
                >
                  <Barcode className="w-3.5 h-3.5" />
                  <span>Generate Barcodes</span>
                </button>

                {selectedPO.dueAmount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      handleOpenPayModal(selectedPO);
                      setSelectedPO(null);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <DollarSign className="w-3.5 h-3.5" />
                    <span>Pay Due ({formatBHD(selectedPO.dueAmount)})</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSelectedPO(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 3: Record Payment against PO */}
      {payModalOpen && poToPay && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div>
                <h3 className="font-bold text-base text-slate-900">
                  Settle Supplier Due Balance
                </h3>
                <p className="text-xs text-slate-500">
                  Record payment for PO <span className="font-mono font-bold text-blue-700">{poToPay.purchaseNumber}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {paySuccessMsg && (
              <div className="p-3 mb-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{paySuccessMsg}</span>
              </div>
            )}

            <form onSubmit={handleConfirmPayPurchase} className="space-y-4 text-xs">
              <div className="p-3 bg-amber-50/60 border border-amber-200 rounded-xl space-y-1">
                <div className="flex justify-between text-slate-600">
                  <span>Supplier:</span>
                  <span className="font-bold text-slate-900">{poToPay.supplierName}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Invoice Total:</span>
                  <span className="font-mono">{formatBHD(poToPay.grandTotal)}</span>
                </div>
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>Already Paid:</span>
                  <span className="font-mono">{formatBHD(poToPay.paidAmount)}</span>
                </div>
                <div className="flex justify-between text-amber-800 font-bold pt-1 border-t border-amber-200">
                  <span>Outstanding Balance:</span>
                  <span className="font-mono text-sm">{formatBHD(poToPay.dueAmount)}</span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-slate-700">Payment Amount (BHD) *</label>
                  <button
                    type="button"
                    onClick={() => setPayAmountInput(poToPay.dueAmount.toFixed(3))}
                    className="text-[10px] text-blue-600 font-bold hover:underline"
                  >
                    Full Balance ({formatBHD(poToPay.dueAmount)})
                  </button>
                </div>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  max={poToPay.dueAmount}
                  required
                  value={payAmountInput}
                  onChange={(e) => setPayAmountInput(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono font-bold text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Payment Method *</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold bg-white"
                >
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="benefit_pay">BenefitPay</option>
                  <option value="cash">Cash</option>
                  <option value="cheque">Cheque</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Transaction Reference / Notes
                </label>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="e.g. BenefitPay Ref #987654"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPayModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold shadow-xs"
                >
                  Confirm Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 4: Print Goods Receiving Note (GRN) / PO */}
      {printPO && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full overflow-hidden border border-slate-200 animate-in fade-in zoom-in-95 my-8">
            {/* Toolbar (hidden during print) */}
            <div className="bg-slate-900 text-white p-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
              <div className="flex items-center gap-2">
                <Printer className="w-5 h-5 text-blue-400" />
                <span className="font-bold text-sm">Goods Receiving Note &amp; Purchase Voucher</span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="bg-slate-800 p-1 rounded-lg flex items-center text-xs">
                  <button
                    type="button"
                    onClick={() => setPrintFormat('thermal')}
                    className={`px-3 py-1 rounded-md font-medium transition-all cursor-pointer ${
                      printFormat === 'thermal' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Thermal (80mm)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintFormat('a4')}
                    className={`px-3 py-1 rounded-md font-medium transition-all cursor-pointer ${
                      printFormat === 'a4' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Standard A4 Sheet
                  </button>
                </div>

                {storage.hasFeatureAccess('special.auto_backend_whatsapp', printPO.shopId || state.activeShopId || 'branch_1') && (
                  <button
                    type="button"
                    onClick={() => triggerPurchaseWhatsApp(printPO)}
                    disabled={isSendingPoWa}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold text-xs shadow-xs cursor-pointer"
                    title="Send Purchase Order PNG on WhatsApp"
                  >
                    <MessageCircle className="w-3.5 h-3.5 fill-current" />
                    <span>{isSendingPoWa ? 'Sending...' : 'Quick Sent (PNG)'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handlePrintPurchaseOrder('button')}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-xs cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print (Ctrl+P)</span>
                </button>

                {storage.hasFeatureAccess('special.email_message_pdf', printPO.shopId || state.activeShopId || 'branch_1') && (
                  <PortalActionMenu
                    dark
                    buttonTitle="More Purchase Order Actions"
                    header={{ title: printPO.purchaseNumber }}
                    items={[
                      {
                        id: 'send_email',
                        label: 'Send Email (PDF)',
                        sublabel: 'Send Purchase PDF via Shop Email',
                        icon: <Mail className="w-3.5 h-3.5" />,
                        tone: 'blue',
                        onClick: () => setEmailTargetPO(printPO),
                      },
                    ]}
                  />
                )}

                <button
                  type="button"
                  onClick={() => {
                    setPrintPO(null);
                    setPoShareNotice(null);
                    setPoManualPhonePrompt(false);
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {poShareNotice && (
              <div className="bg-emerald-50 border-b border-emerald-200 px-4 py-2 text-xs font-bold text-emerald-800 flex items-center gap-2 print:hidden">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{poShareNotice}</span>
              </div>
            )}

            {poManualPhonePrompt && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!poManualPhoneInput.trim()) return;
                  triggerPurchaseWhatsApp(printPO, { overridePhone: poManualPhoneInput.trim() });
                }}
                className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 flex flex-wrap items-center gap-2 text-xs print:hidden"
              >
                <span className="font-bold text-amber-900">Enter Supplier WhatsApp Number:</span>
                <input
                  type="text"
                  value={poManualPhoneInput}
                  onChange={(e) => setPoManualPhoneInput(e.target.value)}
                  placeholder="e.g. 34586629 or +973..."
                  className="px-2.5 py-1 border border-amber-300 rounded-lg bg-white text-slate-900 font-mono text-xs"
                  autoFocus
                />
                <button
                  type="submit"
                  className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                >
                  Send PNG
                </button>
                <button
                  type="button"
                  onClick={() => setPoManualPhonePrompt(false)}
                  className="px-2 py-1 text-slate-600 hover:text-slate-900 font-semibold"
                >
                  Cancel
                </button>
              </form>
            )}

            {/* Printable Content */}
            <div
              id="printable-receipt"
              className={
                printFormat === 'thermal'
                  ? 'thermal-format roll-80mm p-3 bg-white text-slate-900 text-xs mx-auto w-[67mm] max-w-[67mm] box-border overflow-x-hidden print:px-[2mm] print:py-[1mm] print:m-0'
                  : 'a4-format p-8 bg-white text-slate-900 text-xs print:p-0 print:m-0'
              }
            >
              {/* Header */}
              <div className="border-b-2 border-slate-900 pb-4 mb-4 flex justify-between items-start">
                <div>
                  <h1 className="text-xl font-black text-slate-900 tracking-tight uppercase">
                    {state.settings.shopName || state.settings.storeName || ''}
                  </h1>
                  {state.settings.tagline && (
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      {state.settings.tagline}
                    </p>
                  )}
                  {(state.settings.address || state.settings.location) && (
                    <p className="text-[10px] text-slate-500 font-mono">
                      {state.settings.address || state.settings.location}
                    </p>
                  )}
                  {(state.settings.crNumber || state.settings.vatNumber) && (
                    <div className="text-[10px] font-mono text-slate-600 flex gap-3 mt-1">
                      {state.settings.crNumber && <span>CR: {state.settings.crNumber}</span>}
                      {state.settings.crNumber && state.settings.vatNumber && <span>•</span>}
                      {state.settings.vatNumber && <span>VAT TRN: {state.settings.vatNumber}</span>}
                    </div>
                  )}
                </div>

                <div className="text-right">
                  <div className="inline-block px-3 py-1 bg-slate-900 text-white font-bold text-xs uppercase tracking-wider rounded mb-1">
                    GOODS RECEIPT NOTE
                  </div>
                  <div className="font-mono font-bold text-blue-700 text-sm">
                    {printPO.purchaseNumber}
                  </div>
                  <div className="text-[10px] text-slate-500">Date: {formatDateTime12h(printPO.date || printPO.createdAt)}</div>
                </div>
              </div>

              {/* Metadata Grid */}
              <div className="grid grid-cols-2 gap-4 p-3 bg-slate-50 rounded-xl border border-slate-200 mb-4">
                <div>
                  <div className="text-[10px] font-bold text-slate-400 uppercase">Supplier Details</div>
                  <div className="font-bold text-slate-900 text-sm mt-0.5">{printPO.supplierName}</div>
                  <div className="text-[11px] text-slate-600">
                    Supplier Inv #: <span className="font-mono font-bold">{printPO.supplierInvoiceNo}</span>
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-[10px] font-bold text-slate-400 uppercase">Payment Details</div>
                  <div className="font-mono font-bold text-slate-800 uppercase mt-0.5">
                    Method: {printPO.paymentMethod ? printPO.paymentMethod.replace('_', ' ') : 'bank transfer'}
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Status:{' '}
                    <span
                      className={`font-bold uppercase ${
                        printPO.paymentStatus === 'paid' ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {printPO.paymentStatus}
                    </span>
                  </div>
                </div>
              </div>

              {/* Items Table */}
              <div className="border border-slate-300 rounded-xl overflow-hidden mb-4">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-300 text-[11px]">
                    <tr>
                      <th className="p-2.5">#</th>
                      <th className="p-2.5">Item Description &amp; Details</th>
                      <th className="p-2.5">Category</th>
                      <th className="p-2.5 text-center">Qty</th>
                      <th className="p-2.5 text-right">Unit Cost (BHD)</th>
                      <th className="p-2.5 text-right">Total (BHD)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {printPO.items.map((item, idx) => (
                      <tr key={idx}>
                        <td className="p-2.5 font-mono text-slate-400 text-[10px]">{idx + 1}</td>
                        <td className="p-2.5">
                          <div className="font-bold text-slate-900">
                            {item.name || item.productName}
                          </div>
                          {item.imeis && item.imeis.length > 0 && (
                            <div className="text-[9px] font-mono text-purple-800 mt-1">
                              IMEIs: {item.imeis.join(', ')}
                            </div>
                          )}
                        </td>
                        <td className="p-2.5 text-[11px] capitalize text-slate-600">{item.category}</td>
                        <td className="p-2.5 text-center font-mono font-bold">{item.quantity}</td>
                        <td className="p-2.5 text-right font-mono">{formatBHD(item.costPrice)}</td>
                        <td className="p-2.5 text-right font-mono font-bold text-slate-900">
                          {formatBHD(item.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Financial Totals */}
              <div className="flex justify-end mb-8">
                <div className="w-64 space-y-1.5 p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal Excl. Tax:</span>
                    <span className="font-mono">{formatBHD(printPO.subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Bahrain VAT (10%):</span>
                    <span className="font-mono">{formatBHD(printPO.taxAmount)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-sm text-slate-900 pt-1 border-t border-slate-300">
                    <span>Grand Total:</span>
                    <span className="font-mono text-blue-700">{formatBHD(printPO.grandTotal)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>Paid Amount:</span>
                    <span className="font-mono">{formatBHD(printPO.paidAmount)}</span>
                  </div>
                  <div className="flex justify-between text-amber-700 font-bold pt-1 border-t border-slate-200">
                    <span>Balance Due:</span>
                    <span className="font-mono">{formatBHD(printPO.dueAmount)}</span>
                  </div>
                </div>
              </div>

              {/* Signatures */}
              <div className="grid grid-cols-2 gap-8 pt-8 border-t border-slate-200 text-center text-xs">
                <div>
                  <div className="h-14 border-b border-slate-400 border-dashed" />
                  <div className="font-bold text-slate-900 mt-1">Received By / Storekeeper</div>
                  {Boolean(state.settings.shopName || state.settings.storeName) && (
                    <div className="text-[10px] text-slate-500">{state.settings.shopName || state.settings.storeName}</div>
                  )}
                </div>

                <div>
                  <div className="h-14 border-b border-slate-400 border-dashed" />
                  <div className="font-bold text-slate-900 mt-1">Supplier Representative / Driver</div>
                  <div className="text-[10px] text-slate-500">Stamp &amp; Signature</div>
                </div>
              </div>
              {printFormat === 'thermal' &&
                (() => {
                  const extraEndLines = Math.max(
                    0,
                    Math.min(25, Math.round(Number(state.settings.thermalExtraEndLines ?? 1) || 0))
                  );
                  if (extraEndLines <= 0) return null;
                  return (
                    <div
                      data-thermal-extra-lines={extraEndLines}
                      aria-hidden="true"
                      style={{
                        paddingTop: `${extraEndLines * 4.2}mm`,
                        lineHeight: '1px',
                        fontSize: '1px',
                        color: '#000000',
                      }}
                    >
                      .
                    </div>
                  );
                })()}
            </div>
          </div>
        </div>
      )}

      {/* Modal 5: Delete PO Confirmation (Admin Only) */}
      {deleteModalOpen && poToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            {canDeletePO ? (
              <div className="space-y-4 text-xs">
                <div className="flex items-start gap-3">
                  <div className="p-2.5 bg-rose-100 text-rose-700 rounded-xl">
                    <Trash2 className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="font-bold text-base text-slate-900">
                      Permanently Delete Purchase Order?
                    </h3>
                    <p className="text-slate-500 mt-1">
                      Are you sure you want to permanently delete{' '}
                      <span className="font-mono font-bold text-rose-700">
                        {poToDelete.purchaseNumber}
                      </span>{' '}
                      from <span className="font-bold">{poToDelete.supplierName}</span>?
                    </p>
                  </div>
                </div>

                {deleteError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-[11px] font-semibold flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{deleteError}</span>
                  </div>
                )}

                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 space-y-1 text-[11px]">
                  <div className="font-bold flex items-center gap-1 text-amber-800">
                    <AlertCircle className="w-4 h-4 text-amber-600" />
                    <span>Automatic Rollback Actions:</span>
                  </div>
                  <ul className="list-disc list-inside space-y-0.5 text-amber-800">
                    <li>Deducts item quantities from inventory stock</li>
                    <li>Records traceable "purchase_return" movement in stock history</li>
                    <li>Deletes created unsold IMEIs from inventory</li>
                    <li>Reverts supplier outstanding ledger balance ({formatBHD(poToDelete.dueAmount)})</li>
                  </ul>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setDeleteModalOpen(false)}
                    className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmDeletePurchase}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold shadow-xs"
                  >
                    Confirm Delete &amp; Rollback
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4 text-xs text-center py-2">
                <div className="w-12 h-12 bg-amber-100 text-amber-700 rounded-full flex items-center justify-center mx-auto">
                  <ShieldAlert className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900">
                    Delete Permission Required
                  </h3>
                  <p className="text-slate-500 mt-1">
                    Your assigned role does not have permission to delete purchase orders and reverse inventory stock.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDeleteModalOpen(false)}
                  className="px-5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs"
                >
                  Close
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Barcode Print Modal */}
      {barcodeModalOpen && barcodeModalData && (
        <BarcodePrintModal
          isOpen={barcodeModalOpen}
          onClose={() => {
            setBarcodeModalOpen(false);
            setBarcodeModalData(null);
          }}
          purchaseNumber={barcodeModalData.purchaseNumber}
          supplierName={barcodeModalData.supplierName}
          items={barcodeModalData.items}
          onUpdateItemBarcode={(idx, newBarcode, newPrice) => {
            setBarcodeModalData((prev) => {
              if (!prev) return prev;
              const updated = [...prev.items];
              if (updated[idx]) {
                updated[idx] = {
                  ...updated[idx],
                  barcode: newBarcode,
                  ...(newPrice !== undefined ? { sellingPrice: newPrice } : {}),
                };
              }
              return { ...prev, items: updated };
            });

            const targetItem = barcodeModalData.items[idx];
            if (targetItem?.productId) {
              storage.updateProduct(targetItem.productId, {
                barcode: newBarcode,
                ...(newPrice !== undefined ? { sellingPrice: newPrice } : {}),
              });
            }
          }}
        />
      )}

      {/* Send Email (PDF Attachment) Modal opened from 3-Dot Action Menu */}
      {(() => {
        const activeEmailPO = emailTargetPO || (poEmailOpen ? printPO : null);
        if (!activeEmailPO) return null;
        const emailShopId = activeEmailPO.shopId || state.activeShopId || 'branch_1';
        const emailSettings = storage.getShopSettings(emailShopId);
        const emailShopName = emailSettings.shopName || emailSettings.storeName || 'QUICK BILL';
        return (
          <SendEmailModal
            isOpen={true}
            onClose={() => {
              setEmailTargetPO(null);
              setPoEmailOpen(false);
            }}
            shopId={emailShopId}
            shopName={emailShopName}
            shopEmail={emailSettings.email || ''}
            defaultToEmail={getPoSupplierObj(activeEmailPO)?.email || ''}
            recipientLabel="Supplier"
            subject={`Purchase Order ${activeEmailPO.purchaseNumber} — ${emailShopName}`}
            bodyText={`Dear ${activeEmailPO.supplierName},\n\nPlease find attached Purchase Order / Goods Receipt Note ${activeEmailPO.purchaseNumber} (Total: ${formatBHD(activeEmailPO.grandTotal)}).\n\nRegards,\n${emailShopName}`}
            pdfFilename={`Purchase_${activeEmailPO.purchaseNumber}_A4.pdf`.replace(/[\s/\\:]+/g, '_')}
            generatePdf={() =>
              generatePurchasePdfBlob({
                purchase: activeEmailPO,
                settings: emailSettings,
                supplier: getPoSupplierObj(activeEmailPO),
                format: 'a4',
              })
            }
            onSentSuccess={(toEmail) => {
              setPoShareNotice(`Purchase PDF sent silently to ${toEmail}!`);
              emitWhatsAppToast('success', `Purchase PDF sent to ${toEmail}`);
              setTimeout(() => setPoShareNotice(null), 5000);
            }}
          />
        );
      })()}
    </div>
  );
};
