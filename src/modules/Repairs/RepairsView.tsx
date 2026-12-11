import React, { useState, useEffect } from 'react';
import { createPortal, flushSync } from 'react-dom';
import {
  Wrench,
  Search,
  Plus,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Smartphone,
  User,
  Phone,
  DollarSign,
  Printer,
  ChevronRight,
  ShieldCheck,
  KeyRound,
  FileSpreadsheet,
  Package,
  Trash2,
  X,
  Layers,
  Cpu,
  Battery,
  Zap,
  Camera,
  Volume2,
  Radio,
  Check,
  ArrowRight,
  Edit2,
  Ban,
  ShieldAlert,
  Lock,
  AlertCircle,
  Barcode,
  Download,
  MessageCircle,
  Mail,
} from 'lucide-react';
import { RepairJob, RepairStatus, RepairPaymentStatus, PaymentMethod, Product } from '../../types';
import { useStorage } from '../../hooks/useStorage';
import { formatBHD, getRepairFinancials, isRepairRevenueRecognized } from '../../services/storage';
import { downloadReportPdf, exportReportToExcel } from '../../utils/universalReportExporter';
import { formatDateTime12h, getCurrentTime12h, splitDateTime12h } from '../../utils/dateUtils';
import { SparePartsCatalogModal } from './components/SparePartsCatalogModal';
import { isSparePartProduct } from '../Inventory/components/SparePartsView';
import { ConfirmDeleteModal } from '../../components/common/ConfirmDeleteModal';
import { SendEmailModal } from '../../components/common/SendEmailModal';
import {
  executeThermal80mmPrint,
  getThermalDarknessConfig,
} from '../../utils/thermalPrintService';
import { getThermalLogoDimensions, generateInvoicePdfBlob } from '../../utils/invoicePdfGenerator';
import { executeOneClickWhatsAppSend } from '../../utils/whatsappInvoiceService';
import { emitWhatsAppToast } from '../../utils/whatsappToast';
import { isDesktopApp } from '../../services/desktopBridgeService';
import { PortalActionMenu } from '../../components/common/PortalActionMenu';

interface RepairsViewProps {
  onNavigate?: (module: string, tab?: string) => void;
}

export const RepairsView: React.FC<RepairsViewProps> = ({ onNavigate }) => {
  const { state, storage, activeUser } = useStorage();
  const permissions = storage.getUserPermissions(activeUser);
  const canDeleteTicket =
    permissions.isSuperAdmin || permissions.isAdmin || permissions.canDeleteRecords;
  const newTicketFormRef = React.useRef<HTMLFormElement>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sparePartsCatalogOpen, setSparePartsCatalogOpen] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  // Modals
  const [newTicketModalOpen, setNewTicketModalOpen] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState<RepairJob | null>(null);
  const [statusUpdateModalOpen, setStatusUpdateModalOpen] = useState(false);
  const [printClaimModal, setPrintClaimModal] = useState<RepairJob | null>(null);
  const [partsModalOpen, setPartsModalOpen] = useState(false);
  const [partToRemove, setPartToRemove] = useState<{ id: string; name?: string } | null>(null);
  const [isRemovingPart, setIsRemovingPart] = useState(false);
  const [isDeletingTicket, setIsDeletingTicket] = useState(false);
  const deletingTicketRef = React.useRef(false);

  // Standard repair brands
  const standardRepairBrands = ['Apple', 'Samsung', 'Xiaomi', 'Huawei', 'Honor', 'Google', 'OnePlus'];

  // Form: New Ticket
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deviceBrand, setDeviceBrand] = useState('');
  const [newBrandOption, setNewBrandOption] = useState('');
  const [newCustomBrand, setNewCustomBrand] = useState('');
  const [deviceModel, setDeviceModel] = useState('');
  const [deviceImei, setDeviceImei] = useState('');
  const [devicePasscode, setDevicePasscode] = useState('');
  const [deviceColor, setDeviceColor] = useState('');
  const [issueDescription, setIssueDescription] = useState('');
  const [newTicketPartsCost, setNewTicketPartsCost] = useState('');
  const [estimatedCost, setEstimatedCost] = useState('');
  const [advancePaid, setAdvancePaid] = useState('');
  const [technicianName, setTechnicianName] = useState('');
  const [warranty, setWarranty] = useState('');
  const [newTicketNotes, setNewTicketNotes] = useState('');
  const [printSlipFormat, setPrintSlipFormat] = useState<'a4' | 'thermal'>('a4');
  const [repairThermalRoll, setRepairThermalRoll] = useState<'80mm' | '58mm'>('80mm');
  const [repairLogoError, setRepairLogoError] = useState(false);
  const [quickSendingRepairId, setQuickSendingRepairId] = useState<string | null>(null);
  const [emailRepairJob, setEmailRepairJob] = useState<RepairJob | null>(null);

  const handleQuickSentRepair = async (job: RepairJob) => {
    if (quickSendingRepairId) return;
    const resolvedShopId = job.shopId || state.activeShopId || 'branch_1';
    if (!storage.hasFeatureAccess('special.auto_backend_whatsapp', resolvedShopId)) {
      emitWhatsAppToast('error', 'Auto Backend WhatsApp Message is disabled on this shop plan.');
      return;
    }
    setQuickSendingRepairId(job.id);
    try {
      const settings = storage.getShopSettings(resolvedShopId);
      const customerInfo =
        state.customers.find(
          (c) =>
            (job.customerId && c.id === job.customerId) ||
            (job.customerPhone && c.phone === job.customerPhone)
        ) || null;
      const rawDate = job.completedDate || job.receivedDate || job.createdAt || new Date().toISOString();
      const splitDt = splitDateTime12h(rawDate);
      const payLabel = (job.paymentMethod || 'cash').replace(/_/g, ' ').toUpperCase();
      const res = await executeOneClickWhatsAppSend({
        repairTicket: job,
        settings,
        customerInfo,
        customersList: state.customers,
        format: 'a4',
        invoiceDateTime: {
          date: splitDt.date || '',
          time: splitDt.time || '',
          full: formatDateTime12h(rawDate),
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
      setQuickSendingRepairId(null);
    }
  };

  // Active fresh print ticket reference
  const activePrintTicket = printClaimModal
    ? state.repairs.find((r) => r.id === printClaimModal.id) || printClaimModal
    : null;

  // Reset logo error and sync preferred thermal roll width when opening a repair print slip
  useEffect(() => {
    setRepairLogoError(false);
    if (!activePrintTicket) return;
    const ticketShopId = activePrintTicket.shopId || state.activeShopId;
    const ticketSettings = storage.getShopSettings(ticketShopId);
    if (ticketSettings.thermalWidth === '58mm') {
      setRepairThermalRoll('58mm');
    } else if (ticketSettings.thermalWidth === '80mm') {
      setRepairThermalRoll('80mm');
    }
  }, [activePrintTicket?.id]);

  // Mark body with has-active-print-modal while Repair Ticket print modal is open so @media print isolates the portal
  useEffect(() => {
    if (!activePrintTicket) return;
    document.body.classList.add('has-active-print-modal');
    return () => {
      const remainingPortals = document.querySelectorAll('.print-portal-root');
      if (remainingPortals.length <= 1) {
        document.body.classList.remove('has-active-print-modal');
      }
    };
  }, [activePrintTicket]);

  const formatRepairStatusText = (status?: RepairStatus): string => {
    switch (status) {
      case 'received':
        return 'Received';
      case 'diagnosing':
        return 'Diagnosing';
      case 'in_progress':
        return 'In Progress';
      case 'waiting_parts':
        return 'Waiting Parts';
      case 'ready':
        return 'Completed / Ready';
      case 'delivered':
        return 'Delivered / Handed Over';
      case 'cancelled':
        return 'Cancelled';
      default:
        return status ? String(status).replace(/_/g, ' ').toUpperCase() : 'Received';
    }
  };

  const formatRepairDateTime = (receivedDate?: string, createdAt?: string): string => {
    const raw = (receivedDate || createdAt || '').trim();
    if (!raw) {
      const now = new Date();
      return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${getCurrentTime12h()}`;
    }
    if (raw.includes('T')) {
      const d = new Date(raw);
      if (!isNaN(d.getTime())) {
        const raw24 = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        return formatDateTime12h(raw24);
      }
      return formatDateTime12h(raw.replace('T', ' ').slice(0, 16));
    }
    if (!raw.includes(' ') && createdAt && createdAt.includes(' ')) {
      return formatDateTime12h(`${raw} ${createdAt.split(' ').slice(1).join(' ')}`);
    }
    return formatDateTime12h(raw);
  };

  // Edit Ticket Modal
  const [editTicketModalOpen, setEditTicketModalOpen] = useState(false);
  const [editingTicket, setEditingTicket] = useState<RepairJob | null>(null);
  const [editCustomerName, setEditCustomerName] = useState('');
  const [editCustomerPhone, setEditCustomerPhone] = useState('');
  const [editBrandOption, setEditBrandOption] = useState('');
  const [editCustomBrand, setEditCustomBrand] = useState('');
  const [editDeviceModel, setEditDeviceModel] = useState('');
  const [editDeviceColor, setEditDeviceColor] = useState('');
  const [editDevicePasscode, setEditDevicePasscode] = useState('');
  const [editDeviceImei, setEditDeviceImei] = useState('');
  const [editIssueDescription, setEditIssueDescription] = useState('');
  const [editTechnicianName, setEditTechnicianName] = useState('');
  const [editEstimatedCost, setEditEstimatedCost] = useState('');
  const [editPartsCost, setEditPartsCost] = useState('');
  const [editLaborCostField, setEditLaborCostField] = useState('');
  const [editFinalCost, setEditFinalCost] = useState('');
  const [editAdvancePaid, setEditAdvancePaid] = useState('');
  const [editStatus, setEditStatus] = useState<RepairStatus>('received');
  const [editNotes, setEditNotes] = useState('');

  // Cancel Ticket Modal
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [ticketToCancel, setTicketToCancel] = useState<RepairJob | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Delete Ticket Modal (Admin only)
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [ticketToDelete, setTicketToDelete] = useState<RepairJob | null>(null);

  // Status update form
  const [newStatus, setNewStatus] = useState<RepairStatus>('ready');
  const [newPaymentStatus, setNewPaymentStatus] = useState<RepairPaymentStatus>('pending');
  const [newPaymentMethod, setNewPaymentMethod] = useState<PaymentMethod>('cash');
  const [newCostParts, setNewCostParts] = useState('');
  const [newLaborCost, setNewLaborCost] = useState('');
  const [newAdvancePaid, setNewAdvancePaid] = useState('');
  const [technicianNotes, setTechnicianNotes] = useState('');

  // Handover & Payment Received Modal
  const [handoverModalOpen, setHandoverModalOpen] = useState(false);
  const [handoverTicket, setHandoverTicket] = useState<RepairJob | null>(null);
  const [handoverPaymentStatus, setHandoverPaymentStatus] = useState<RepairPaymentStatus>('received');
  const [handoverPaymentMethod, setHandoverPaymentMethod] = useState<PaymentMethod>('cash');
  const [handoverNotes, setHandoverNotes] = useState('');
  const [repairToast, setRepairToast] = useState<string | null>(null);

  const showRepairToast = (msg: string) => {
    setRepairToast(msg);
    setTimeout(() => setRepairToast(null), 3500);
  };

  // Parts modal form & state
  const [selectedPartProductId, setSelectedPartProductId] = useState('');
  const [partQuantity, setPartQuantity] = useState(1);
  const [partCategoryFilter, setPartCategoryFilter] = useState<string>('all');
  const [partSearchQuery, setPartSearchQuery] = useState('');
  const [editLaborCharge, setEditLaborCharge] = useState('');
  const [editAdvancePayment, setEditAdvancePayment] = useState('');
  const [partAddSuccess, setPartAddSuccess] = useState<string | null>(null);
  const [partRemoveSuccess, setPartRemoveSuccess] = useState<string | null>(null);
  const [financialUpdateSuccess, setFinancialUpdateSuccess] = useState<string | null>(null);

  // Active fresh ticket reference
  const currentSelectedTicket = selectedTicket
    ? state.repairs.find((r) => r.id === selectedTicket.id) || selectedTicket
    : null;

  const handleAddPartToRepair = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentSelectedTicket || !selectedPartProductId) return;

    const prod = state.products.find((p) => p.id === selectedPartProductId);
    if (!prod) return;

    const qty = Math.max(1, partQuantity);
    if (prod.stock < qty) {
      alert(`Insufficient stock! Only ${prod.stock} unit(s) available in inventory.`);
      return;
    }

    const costPrice = prod.costPrice || prod.purchasePrice || 0;
    const chargedPrice = prod.sellingPrice || costPrice;

    // storage.addRepairPart automatically:
    // 1. Deducts inventory stock
    // 2. Records stock movement (repair_out)
    // 3. Adds part to repair ticket
    // 4. Recalculates:
    //    Final Cost = Total Spare Parts Cost + Labor Charge
    //    Balance Due = Final Cost - Advance Payment
    storage.addRepairPart({
      repairId: currentSelectedTicket.id,
      ticketNumber: currentSelectedTicket.ticketNumber,
      partName: prod.name,
      sku: prod.sku || prod.code,
      productId: prod.id,
      partProductId: prod.id,
      costPrice,
      chargedPrice,
      quantity: qty,
      totalCost: costPrice * qty,
      totalCharged: chargedPrice * qty,
      profit: (chargedPrice - costPrice) * qty,
    });

    setPartAddSuccess(`Added ${qty}x ${prod.name} to repair. Stock deducted and costs recalculated.`);
    setTimeout(() => setPartAddSuccess(null), 3000);

    // Reset part selection so technician can add multiple different parts
    setSelectedPartProductId('');
    setPartQuantity(1);
  };

  const handleRemovePartFromRepair = (partId: string, partName?: string) => {
    if (!currentSelectedTicket) return;
    setPartToRemove({ id: partId, name: partName });
  };

  const handleConfirmRemovePart = () => {
    if (!currentSelectedTicket || !partToRemove || isRemovingPart) return;
    setIsRemovingPart(true);
    try {
      const ok = storage.removeRepairPart(currentSelectedTicket.id, partToRemove.id);
      if (ok) {
        setPartRemoveSuccess(
          `Restored stock for "${partToRemove.name || 'part'}" back to inventory. Costs recalculated.`
        );
        setTimeout(() => setPartRemoveSuccess(null), 3000);
      }
      setPartToRemove(null);
    } finally {
      setIsRemovingPart(false);
    }
  };

  const handleUpdatePartQuantity = (partId: string, newQty: number, partName?: string) => {
    if (!currentSelectedTicket) return;

    if (newQty <= 0) {
      handleRemovePartFromRepair(partId, partName);
      return;
    }

    // storage.updateRepairPartQuantity automatically:
    // 1. Adjusts inventory stock (repair_out or repair_in)
    // 2. Records stock movement
    // 3. Updates part quantity and total cost
    // 4. Recalculates:
    //    Final Cost = Total Spare Parts Cost + Labor Charge
    //    Balance Due = Final Cost - Advance Payment
    const ok = storage.updateRepairPartQuantity(currentSelectedTicket.id, partId, newQty);
    if (!ok) {
      alert('Unable to increase quantity. Insufficient stock available in inventory.');
    } else {
      setPartAddSuccess(`Updated quantity for "${partName || 'part'}" to ${newQty}. Costs recalculated.`);
      setTimeout(() => setPartAddSuccess(null), 3000);
    }
  };

  const handleUpdateLaborCharge = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!currentSelectedTicket) return;

    const labor = !isNaN(parseFloat(editLaborCharge)) ? parseFloat(editLaborCharge) : 0;
    // storage.updateRepairTicket automatically recalculates:
    // Final Cost = Total Spare Parts Cost + Labor Charge
    // Balance Due = Final Cost - Advance Payment
    storage.updateRepairTicket(currentSelectedTicket.id, {
      laborCost: labor,
    });
    setFinancialUpdateSuccess('Labor Charge updated and totals recalculated.');
    setTimeout(() => setFinancialUpdateSuccess(null), 3000);
  };

  const handleUpdateAdvancePayment = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!currentSelectedTicket) return;

    const advance = !isNaN(parseFloat(editAdvancePayment)) ? parseFloat(editAdvancePayment) : 0;
    // storage.updateRepairTicket automatically recalculates:
    // Balance Due = Final Cost - Advance Payment
    storage.updateRepairTicket(currentSelectedTicket.id, {
      advancePaid: advance,
    });
    setFinancialUpdateSuccess('Advance Payment updated and Balance Due recalculated.');
    setTimeout(() => setFinancialUpdateSuccess(null), 3000);
  };

  const availableSpareParts = state.products.filter((p) => {
    // Check if item is a spare part or repair component using unified definition
    const isSparePart = isSparePartProduct(p);
    if (!isSparePart) return false;

    // Filter by category tag
    if (partCategoryFilter === 'display' && !p.name.toLowerCase().match(/display|screen|oled|lcd/i)) return false;
    if (partCategoryFilter === 'battery' && !p.name.toLowerCase().match(/battery|batt/i)) return false;
    if (partCategoryFilter === 'port' && !p.name.toLowerCase().match(/port|charging|dock|sub-board/i)) return false;
    if (partCategoryFilter === 'camera' && !p.name.toLowerCase().match(/camera|cam/i)) return false;
    if (partCategoryFilter === 'speaker' && !p.name.toLowerCase().match(/speaker|buzzer|ringer|earpiece/i)) return false;
    if (partCategoryFilter === 'flex' && !p.name.toLowerCase().match(/flex|ribbon/i)) return false;

    // Live search query
    if (partSearchQuery.trim()) {
      const q = partSearchQuery.toLowerCase().trim();
      const match =
        p.name.toLowerCase().includes(q) ||
        (p.sku && p.sku.toLowerCase().includes(q)) ||
        (p.model && p.model.toLowerCase().includes(q)) ||
        (p.brand && p.brand.toLowerCase().includes(q)) ||
        (p.barcode && p.barcode.includes(q));
      if (!match) return false;
    }

    return true;
  });

  const filteredRepairs = state.repairs.filter((r) => {
    const matchStatus = statusFilter === 'all' || r.status === statusFilter;
    const query = searchTerm.toLowerCase().trim();
    const matchSearch =
      !query ||
      (r.ticketNumber && r.ticketNumber.toLowerCase().includes(query)) ||
      (r.barcode && r.barcode.toLowerCase().includes(query)) ||
      (r.customerName && r.customerName.toLowerCase().includes(query)) ||
      (r.customerPhone && r.customerPhone.toLowerCase().includes(query)) ||
      (r.deviceBrand && r.deviceBrand.toLowerCase().includes(query)) ||
      (r.deviceModel && r.deviceModel.toLowerCase().includes(query)) ||
      (r.deviceImei && r.deviceImei.toLowerCase().includes(query));
    return matchStatus && matchSearch;
  });

  const submitNewTicket = (options: boolean | { generateBarcode?: boolean; quickSend?: boolean } = false) => {
    if (newTicketFormRef.current && !newTicketFormRef.current.reportValidity()) {
      return;
    }
    if (!customerName.trim() || !deviceModel.trim()) return;

    const generateBarcodeAfterSave =
      typeof options === 'boolean' ? options : Boolean(options.generateBarcode);
    const quickSendAfterSave = typeof options === 'object' && Boolean(options.quickSend);

    const chosenBrand = (newBrandOption === 'Others' ? (newCustomBrand.trim() || 'Others') : newBrandOption).trim();
    const partsVal = Math.max(0, parseFloat(newTicketPartsCost) || 0);
    const laborVal = Math.max(0, parseFloat(estimatedCost) || 0);
    const estTotal = partsVal + laborVal;
    const deposit = Math.max(0, parseFloat(advancePaid) || 0);

    const created = storage.addRepairJob({
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      deviceBrand: chosenBrand,
      deviceModel: deviceModel.trim(),
      deviceColor,
      deviceImei: deviceImei.trim() || undefined,
      imeiOrSerial: deviceImei.trim() || undefined,
      devicePasscode: devicePasscode.trim() || undefined,
      passcode: devicePasscode.trim() || undefined,
      issueDescription: issueDescription.trim(),
      notes: newTicketNotes.trim() || undefined,
      technicianNotes: newTicketNotes.trim() || undefined,
      status: 'received',
      estimatedCost: estTotal,
      partsCost: partsVal,
      laborCost: laborVal,
      finalCost: estTotal,
      advancePaid: deposit,
      balanceDue: Math.max(0, estTotal - deposit),
      technicianName,
      receivedDate: new Date().toISOString().split('T')[0],
      warrantyPeriod: warranty,
    });

    setNewTicketModalOpen(false);
    // Reset
    setCustomerName('');
    setCustomerPhone('');
    setDeviceModel('');
    setDeviceColor('');
    setDeviceImei('');
    setDevicePasscode('');
    setIssueDescription('');
    setNewTicketNotes('');
    setNewBrandOption('');
    setNewCustomBrand('');
    setNewTicketPartsCost('');
    setEstimatedCost('');
    setAdvancePaid('');
    setTechnicianName('');
    setWarranty('');

    if (generateBarcodeAfterSave && onNavigate) {
      onNavigate('barcode_generator', created.id);
    } else if (quickSendAfterSave) {
      showRepairToast(`Ticket ${created.ticketNumber} created.`);
      void handleQuickSentRepair(created);
    } else {
      // Prompt print
      setPrintClaimModal(created);
    }
  };

  const handleCreateTicket = (e: React.FormEvent) => {
    e.preventDefault();
    submitNewTicket(false);
  };

  const openEditTicketModal = (job: RepairJob) => {
    setEditingTicket(job);
    setEditCustomerName(job.customerName || '');
    setEditCustomerPhone(job.customerPhone || '');

    if (standardRepairBrands.includes(job.deviceBrand)) {
      setEditBrandOption(job.deviceBrand);
      setEditCustomBrand('');
    } else {
      setEditBrandOption('Others');
      setEditCustomBrand(job.deviceBrand || '');
    }

    setEditDeviceModel(job.deviceModel || '');
    setEditDeviceColor(job.deviceColor || '');
    setEditDevicePasscode(job.devicePasscode || job.passcode || '');
    setEditDeviceImei(job.deviceImei || job.imeiOrSerial || '');
    setEditIssueDescription(job.issueDescription || '');
    setEditTechnicianName(job.technicianName || '');
    const currentParts = job.partsCost ?? 0;
    const currentLabor =
      job.laborCost ?? Math.max(0, (job.finalCost ?? job.estimatedCost ?? 0) - currentParts);
    const currentFinal = job.finalCost ?? (currentParts + currentLabor);
    setEditPartsCost(currentParts.toString());
    setEditLaborCostField(currentLabor.toString());
    setEditEstimatedCost((job.estimatedCost ?? currentFinal).toString());
    setEditFinalCost(currentFinal.toString());
    setEditAdvancePaid((job.advancePaid ?? 0).toString());
    setEditStatus(job.status || 'received');
    setEditNotes(job.technicianNotes || job.notes || '');
    setEditTicketModalOpen(true);
  };

  const handleSaveEditTicket = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTicket) return;

    const brand = (editBrandOption === 'Others' ? (editCustomBrand.trim() || 'Others') : editBrandOption).trim();
    const partsVal = Math.max(0, parseFloat(editPartsCost) || 0);
    const laborFieldVal = Math.max(0, parseFloat(editLaborCostField) || 0);
    const parsedFinal = parseFloat(editFinalCost);
    const finalVal = !isNaN(parsedFinal) ? Math.max(0, parsedFinal) : partsVal + laborFieldVal;
    const est = parseFloat(editEstimatedCost) || finalVal;
    const adv = Math.max(0, parseFloat(editAdvancePaid) || 0);
    const bal = Math.max(0, finalVal - adv);

    const labor = Math.abs(finalVal - (partsVal + laborFieldVal)) < 0.001
      ? laborFieldVal
      : Math.max(0, finalVal - partsVal);

    const wasCompletedOrHandedOver =
      editingTicket.status === 'ready' ||
      editingTicket.status === 'delivered' ||
      Boolean(editingTicket.completedDate) ||
      Boolean(editingTicket.deliveredDate) ||
      isRepairRevenueRecognized(editingTicket);

    const isMarkingReceived =
      editStatus === 'delivered' ||
      (editStatus === 'received' && wasCompletedOrHandedOver);

    storage.updateRepairTicket(editingTicket.id, {
      customerName: editCustomerName.trim(),
      customerPhone: editCustomerPhone.trim(),
      deviceBrand: brand,
      deviceModel: editDeviceModel.trim(),
      deviceColor: editDeviceColor.trim(),
      devicePasscode: editDevicePasscode.trim() || undefined,
      passcode: editDevicePasscode.trim() || undefined,
      deviceImei: editDeviceImei.trim() || undefined,
      imeiOrSerial: editDeviceImei.trim() || undefined,
      issueDescription: editIssueDescription.trim(),
      technicianName: editTechnicianName.trim() || editingTicket.technicianName,
      estimatedCost: est,
      partsCost: partsVal,
      finalCost: finalVal,
      laborCost: labor,
      advancePaid: adv,
      balanceDue: isMarkingReceived ? 0 : bal,
      status: isMarkingReceived ? 'delivered' : editStatus,
      paymentStatus: isMarkingReceived ? 'received' : editingTicket.paymentStatus,
      revenueRecorded: isMarkingReceived ? true : editingTicket.revenueRecorded,
      technicianNotes: editNotes.trim() || undefined,
    });

    setEditTicketModalOpen(false);
    setEditingTicket(null);
    showRepairToast(`Repair ticket ${editingTicket.ticketNumber} saved.`);
  };

  const openCancelModal = (job: RepairJob) => {
    setTicketToCancel(job);
    setCancelReason('');
    setCancelModalOpen(true);
  };

  const handleConfirmCancelRepair = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketToCancel) return;
    storage.cancelRepairTicket(ticketToCancel.id, cancelReason);
    setCancelModalOpen(false);
    setTicketToCancel(null);
  };

  const openDeleteModal = (job: RepairJob) => {
    if (!canDeleteTicket) return;
    setTicketToDelete(job);
    setDeleteModalOpen(true);
  };

  const handleConfirmDeleteTicket = () => {
    if (!ticketToDelete || isDeletingTicket || deletingTicketRef.current) return;
    if (!canDeleteTicket) {
      return;
    }
    deletingTicketRef.current = true;
    setIsDeletingTicket(true);
    try {
      storage.deleteRepairTicket(ticketToDelete.id);
      setDeleteModalOpen(false);
      setTicketToDelete(null);
    } finally {
      deletingTicketRef.current = false;
      setIsDeletingTicket(false);
    }
  };

  const handleApplyStatusUpdate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket) return;

    const parts = !isNaN(parseFloat(newCostParts)) ? parseFloat(newCostParts) : (selectedTicket.partsCost || 0);
    const labor = !isNaN(parseFloat(newLaborCost)) ? parseFloat(newLaborCost) : (selectedTicket.laborCost ?? selectedTicket.estimatedCost ?? 0);
    const advance = !isNaN(parseFloat(newAdvancePaid)) ? parseFloat(newAdvancePaid) : (selectedTicket.advancePaid || 0);
    // Final Cost = Total Spare Parts Cost + Labor Charge
    const final = parts + labor;
    // Balance Due = Final Cost - Advance Payment
    const balance = Math.max(0, final - advance);

    const wasCompletedOrHandedOver =
      selectedTicket.status === 'ready' ||
      selectedTicket.status === 'delivered' ||
      Boolean(selectedTicket.completedDate) ||
      Boolean(selectedTicket.deliveredDate) ||
      isRepairRevenueRecognized(selectedTicket);

    const isMarkingReceived =
      newPaymentStatus === 'received' ||
      newStatus === 'delivered' ||
      (newStatus === 'received' && wasCompletedOrHandedOver);

    storage.updateRepairStatus(
      selectedTicket.id,
      isMarkingReceived ? 'delivered' : newStatus,
      {
        partsCost: parts,
        laborCost: labor,
        finalCost: final,
        advancePaid: advance,
        balanceDue: isMarkingReceived ? 0 : balance,
        paymentStatus: isMarkingReceived ? 'received' : newPaymentStatus,
        paymentMethod: newPaymentMethod,
        revenueRecorded: isMarkingReceived ? true : selectedTicket.revenueRecorded,
        technicianNotes: technicianNotes || selectedTicket.technicianNotes,
      }
    );

    setStatusUpdateModalOpen(false);
    setSelectedTicket(null);
    if (isMarkingReceived) {
      showRepairToast(
        `Repair ${selectedTicket.ticketNumber} handed over & marked Received (${formatBHD(final)} synced to Dashboard).`
      );
    } else {
      showRepairToast(`Repair ${selectedTicket.ticketNumber} updated to ${newStatus.replace('_', ' ')}.`);
    }
  };

  const handleMarkComplete = (job: RepairJob) => {
    const now = new Date();
    const nowStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    storage.updateRepairTicket(job.id, {
      status: 'ready',
      completedDate: job.completedDate || nowStr,
    });
    showRepairToast(`Repair ${job.ticketNumber} marked Complete (Ready for Handover).`);
  };

  const openHandoverModal = (job: RepairJob) => {
    setHandoverTicket(job);
    setHandoverPaymentStatus('received');
    setHandoverPaymentMethod(job.paymentMethod || 'cash');
    setHandoverNotes(job.technicianNotes || '');
    setHandoverModalOpen(true);
  };

  const handleConfirmHandover = (e: React.FormEvent) => {
    e.preventDefault();
    if (!handoverTicket) return;

    const fin = getRepairFinancials(handoverTicket);
    storage.completeRepairHandover(handoverTicket.id, {
      paymentStatus: handoverPaymentStatus,
      paymentMethod: handoverPaymentMethod,
      notes: handoverNotes || handoverTicket.technicianNotes,
    });

    setHandoverModalOpen(false);
    setHandoverTicket(null);
    if (handoverPaymentStatus === 'received') {
      showRepairToast(
        `Handover complete for ${handoverTicket.ticketNumber}: Payment Received (${formatBHD(fin.repairTotal)}). Dashboard & Reports updated.`
      );
    } else {
      showRepairToast(`Repair ${handoverTicket.ticketNumber} handed over (Payment Pending).`);
    }
  };

  const getStatusBadge = (status: RepairStatus, job?: RepairJob) => {
    const isPaidAndReceived = job ? isRepairRevenueRecognized(job) : false;
    switch (status) {
      case 'received':
        return <span className="bg-slate-100 text-slate-800 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase">Received</span>;
      case 'diagnosing':
        return <span className="bg-blue-100 text-blue-800 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase">Diagnosing</span>;
      case 'in_progress':
        return <span className="bg-indigo-100 text-indigo-800 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase">In Repair</span>;
      case 'waiting_parts':
        return <span className="bg-amber-100 text-amber-800 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase">Waiting Parts</span>;
      case 'ready':
        return <span className="bg-emerald-100 text-emerald-800 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase">Completed / Ready</span>;
      case 'delivered':
        return (
          <div className="flex flex-col items-center gap-0.5">
            <span className="bg-emerald-100 text-emerald-900 border border-emerald-200 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase">
              Handed Over
            </span>
            {isPaidAndReceived && (
              <span className="text-[9px] font-bold text-emerald-700">Payment Received</span>
            )}
          </div>
        );
      case 'cancelled':
        return <span className="bg-rose-100 text-rose-800 border border-rose-200 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase">Cancelled</span>;
      default:
        return <span className="bg-rose-100 text-rose-800 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase">{status}</span>;
    }
  };

  return (
    <div className="space-y-5 pb-12">
      {repairToast && (
        <div className="fixed top-20 right-4 z-50 bg-slate-900 text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-xl flex items-center gap-2 border border-slate-700 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{repairToast}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-slate-900 tracking-tight">
            Repair Management &amp; Service Tickets
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Track phone screen replacements, batteries, board IC repairs, passcodes and claim slips
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={isExportingPdf}
            onClick={async () => {
              if (isExportingPdf) return;
              setIsExportingPdf(true);
              try {
                const shopSettings = storage.getShopSettings();
                const shopName = shopSettings?.storeName || shopSettings?.shopName || 'Phone POS & Repair';
                const totalBilled = filteredRepairs.reduce((s, r) => s + (r.finalCost || r.estimatedCost || 0), 0);
                const totalDue = filteredRepairs.reduce((s, r) => s + (r.balanceDue || 0), 0);
                await downloadReportPdf({
                  fileName: `Repair_Tickets_${new Date().toISOString().slice(0, 10)}.pdf`,
                  title: 'REPAIR MANAGEMENT & SERVICE TICKETS REGISTER',
                  subtitle: `${filteredRepairs.length} Matching Repair Ticket(s)`,
                  periodLabel: statusFilter === 'all' ? 'All Statuses' : `Status: ${statusFilter.toUpperCase()}`,
                  settings: shopSettings,
                  shopName,
                  orientation: 'landscape',
                  summaryCards: [
                    { label: 'Tickets Listed', value: String(filteredRepairs.length), tone: 'blue' },
                    { label: 'Total Estimated / Final', value: formatBHD(totalBilled), tone: 'emerald' },
                    { label: 'Outstanding Balance', value: formatBHD(totalDue), tone: totalDue > 0 ? 'rose' : 'slate' },
                  ],
                  sections: [
                    {
                      title: `Service Tickets (${filteredRepairs.length})`,
                      columns: [
                        { key: 'ticket', label: 'Ticket #', widthRatio: 0.95, bold: true },
                        { key: 'date', label: 'Received', widthRatio: 0.9 },
                        { key: 'cust', label: 'Customer', widthRatio: 1.3 },
                        { key: 'dev', label: 'Device', widthRatio: 1.4 },
                        { key: 'tech', label: 'Technician', widthRatio: 0.95 },
                        { key: 'status', label: 'Status', widthRatio: 0.9 },
                        { key: 'billed', label: 'Billed', align: 'right', widthRatio: 0.8, bold: true },
                        { key: 'due', label: 'Due', align: 'right', widthRatio: 0.8 },
                      ],
                      rows: filteredRepairs.map((r) => ({
                        ticket: r.ticketNumber,
                        date: (r.receivedDate || r.createdAt || '').slice(0, 10),
                        cust: r.customerName,
                        dev: `${r.deviceBrand || ''} ${r.deviceModel || ''}`.trim(),
                        tech: r.technicianName || '-',
                        status: formatRepairStatusText(r.status),
                        billed: (r.finalCost || r.estimatedCost || 0).toFixed(3),
                        due: (r.balanceDue || 0).toFixed(3),
                      })),
                    },
                  ],
                });
              } finally {
                setIsExportingPdf(false);
              }
            }}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white font-bold text-xs transition-all shadow-xs cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{isExportingPdf ? 'Exporting...' : 'Download PDF (A4)'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const shopSettings = storage.getShopSettings();
              const shopName = shopSettings?.storeName || shopSettings?.shopName || 'Phone POS & Repair';
              exportReportToExcel({
                fileName: `Repair_Tickets_${new Date().toISOString().slice(0, 10)}.xlsx`,
                reportTitle: 'REPAIR MANAGEMENT & SERVICE TICKETS REGISTER',
                shopName,
                shopAddress: shopSettings?.address || shopSettings?.location,
                shopPhone: shopSettings?.phone,
                shopCr: shopSettings?.crNumber,
                shopVat: shopSettings?.vatNumber,
                periodLabel: `Filtered (${filteredRepairs.length} Tickets)`,
                sheets: [
                  {
                    sheetName: 'Repair Tickets',
                    headers: ['Ticket No', 'Received Date', 'Customer Name', 'Phone', 'Brand', 'Model', 'IMEI', 'Issue', 'Technician', 'Status', 'Est./Final Cost', 'Advance Paid', 'Balance Due'],
                    rows: filteredRepairs.map((r) => [
                      r.ticketNumber,
                      r.receivedDate || r.createdAt || '',
                      r.customerName,
                      r.customerPhone || '',
                      r.deviceBrand || '',
                      r.deviceModel || '',
                      r.deviceImei || '',
                      r.issueDescription || '',
                      r.technicianName || '',
                      formatRepairStatusText(r.status),
                      r.finalCost || r.estimatedCost || 0,
                      r.advancePaid || 0,
                      r.balanceDue || 0,
                    ]),
                  },
                ],
              });
            }}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs transition-all shadow-xs cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Download Excel (.xlsx)</span>
          </button>

          <button
            type="button"
            onClick={() => setSparePartsCatalogOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-800 font-bold text-xs border border-purple-200 transition-all shadow-xs cursor-pointer"
            title="Browse all shop spare parts stock and pricing"
          >
            <Wrench className="w-4 h-4 text-purple-600" />
            <span>Spare Parts Catalog ({state.products.filter(isSparePartProduct).length})</span>
          </button>

          <button
            type="button"
            onClick={() => setNewTicketModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Repair Ticket</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <div className="text-slate-400 text-xs font-semibold">Active Jobs in Shop</div>
          <div className="text-lg font-bold text-slate-900 font-mono mt-1">
            {state.repairs.filter((r) => r.status !== 'delivered' && r.status !== 'cancelled').length} Devices
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/30">
          <div className="text-emerald-800 text-xs font-semibold">Ready for Collection</div>
          <div className="text-lg font-bold text-emerald-900 font-mono mt-1">
            {state.repairs.filter((r) => r.status === 'ready').length} Ready
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-amber-200 bg-amber-50/30">
          <div className="text-amber-800 text-xs font-semibold">Waiting for Parts</div>
          <div className="text-lg font-bold text-amber-900 font-mono mt-1">
            {state.repairs.filter((r) => r.status === 'waiting_parts').length} Tickets
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <div className="text-slate-400 text-xs font-semibold">Completed Delivered</div>
          <div className="text-lg font-bold text-blue-700 font-mono mt-1">
            {state.repairs.filter((r) => r.status === 'delivered').length} Fixed
          </div>
        </div>
      </div>

      {/* Search & Status Filters */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row items-center gap-3">
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search Ticket # (REP-...), customer name, phone, device model or IMEI..."
              className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-purple-500 focus:outline-none"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white text-slate-700 font-semibold focus:outline-none w-full sm:w-auto"
          >
            <option value="all">All Repair Statuses</option>
            <option value="received">Received</option>
            <option value="diagnosing">Diagnosing</option>
            <option value="in_progress">In Progress</option>
            <option value="waiting_parts">Waiting Parts</option>
            <option value="ready">Ready for Pickup</option>
            <option value="delivered">Delivered</option>
            <option value="cancelled">Cancelled (History)</option>
          </select>
        </div>

        {/* Repairs Table */}
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="p-3">Ticket #</th>
                <th className="p-3">Device &amp; Issue</th>
                <th className="p-3">Customer</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3">Technician</th>
                <th className="p-3 text-right">Cost Breakdown / Final</th>
                <th className="p-3 text-right">Advance &amp; Balance Due</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredRepairs.map((job) => (
                <tr key={job.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="p-3">
                    <div className="font-mono font-bold text-purple-700">{job.ticketNumber}</div>
                    <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                      {formatRepairDateTime(job.receivedDate, job.createdAt)}
                    </div>
                  </td>

                  <td className="p-3">
                    <div className="font-bold text-slate-900">{job.deviceBrand} {job.deviceModel}</div>
                    <div className="text-[11px] text-slate-500 line-clamp-1">{job.issueDescription}</div>
                    {job.devicePasscode && (
                      <span className="text-[10px] font-mono text-purple-600 bg-purple-50 px-1 rounded inline-block mt-0.5">
                        Pin: {job.devicePasscode}
                      </span>
                    )}
                  </td>

                  <td className="p-3">
                    <div className="font-semibold text-slate-800">{job.customerName}</div>
                    <div className="font-mono text-slate-500 text-[11px]">{job.customerPhone}</div>
                  </td>

                  <td className="p-3 text-center">{getStatusBadge(job.status, job)}</td>

                  <td className="p-3 text-slate-600 text-[11px]">{job.technicianName}</td>

                  <td className="p-3 text-right font-mono">
                    {(() => {
                      const fin = getRepairFinancials(job);
                      return (
                        <>
                          <div className="font-bold text-slate-900 text-xs">
                            {formatBHD(fin.repairTotal)}
                          </div>
                          <div className="text-[10px] text-slate-500 flex items-center justify-end gap-1 font-sans">
                            <span className="text-purple-700 font-mono">Parts: {formatBHD(fin.partsCost)}</span>
                            <span>+</span>
                            <span className="text-slate-700 font-mono">Labor: {formatBHD(fin.laborCost)}</span>
                          </div>
                        </>
                      );
                    })()}
                  </td>

                  <td className="p-3 text-right font-mono">
                    {(() => {
                      const fin = getRepairFinancials(job);
                      return (
                        <>
                          <div className="font-bold">
                            {fin.balanceDue > 0 ? (
                              <span className="text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full text-[11px]">
                                Due: {formatBHD(fin.balanceDue)}
                              </span>
                            ) : (
                              <span className="text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full text-[11px]">
                                {fin.isReceived ? 'Received (Paid)' : 'Paid in Full'}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5 font-sans">
                            Advance: <span className="font-mono text-emerald-700 font-medium">{formatBHD(fin.advancePaid)}</span>
                          </div>
                        </>
                      );
                    })()}
                  </td>

                  <td className="p-3 text-right">
                    <div className="flex items-center justify-end gap-1 flex-wrap">
                      {job.status !== 'ready' && job.status !== 'delivered' && job.status !== 'cancelled' && !isRepairRevenueRecognized(job) && (
                        <button
                          type="button"
                          onClick={() => handleMarkComplete(job)}
                          className="flex items-center gap-1 px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-semibold rounded-lg text-[11px] transition-colors border border-emerald-200"
                          title="Mark Repair as Completed / Ready for Handover"
                        >
                          <Check className="w-3 h-3 text-emerald-600" />
                          <span>Complete</span>
                        </button>
                      )}

                      {job.status !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() => openHandoverModal(job)}
                          className={`flex items-center gap-1 px-2.5 py-1 font-semibold rounded-lg text-[11px] transition-colors border ${
                            isRepairRevenueRecognized(job)
                              ? 'bg-emerald-100/80 text-emerald-900 border-emerald-300'
                              : 'bg-teal-600 hover:bg-teal-700 text-white border-teal-600 shadow-2xs'
                          }`}
                          title="Handover Device to Customer & Select Payment Received"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{isRepairRevenueRecognized(job) ? 'Handed Over' : 'Handover'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => openEditTicketModal(job)}
                        className="flex items-center gap-1 px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold rounded-lg text-[11px] transition-colors border border-blue-200"
                        title="Edit Repair Ticket Details"
                      >
                        <Edit2 className="w-3 h-3 text-blue-600" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTicket(job);
                          setEditLaborCharge((job.laborCost ?? job.estimatedCost ?? 0).toString());
                          setEditAdvancePayment((job.advancePaid ?? 0).toString());
                          setPartsModalOpen(true);
                        }}
                        className="flex items-center gap-1 px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold rounded-lg text-[11px] transition-colors border border-amber-200 shadow-2xs"
                        title="Manage Spare Parts used from Inventory"
                      >
                        <Wrench className="w-3 h-3 text-amber-700" />
                        <span>Spare Parts ({job.spareParts?.length || 0})</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPrintClaimModal(job)}
                        className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 border border-slate-200 bg-white rounded-lg cursor-pointer transition-colors"
                        title="Print Claim Slip"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>

                      {storage.hasFeatureAccess('special.auto_backend_whatsapp', job.shopId || state.activeShopId || 'branch_1') && (
                        <button
                          type="button"
                          onClick={() => void handleQuickSentRepair(job)}
                          disabled={quickSendingRepairId === job.id}
                          className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:opacity-60 text-white font-semibold rounded-lg text-[11px] shadow-xs cursor-pointer inline-flex items-center gap-1.5 transition-all active:scale-95 shrink-0"
                          title={
                            job.customerPhone
                              ? `Send Repair Invoice ${job.ticketNumber} PNG via WhatsApp to ${job.customerPhone}`
                              : `Send Repair Invoice ${job.ticketNumber} PNG via WhatsApp`
                          }
                        >
                          <MessageCircle className="w-3.5 h-3.5 fill-current shrink-0" />
                          <span>{quickSendingRepairId === job.id ? 'Sending...' : 'Quick Sent'}</span>
                        </button>
                      )}

                      <PortalActionMenu
                        buttonTitle="Repair Actions (Status/Cost, Barcode, Cancel, Delete)"
                        header={{
                          title: job.ticketNumber,
                          badge: job.status.replace(/_/g, ' '),
                        }}
                        items={[
                          {
                            id: 'status_cost',
                            label: 'Status / Cost Update',
                            sublabel: 'Update progress, charges & payment',
                            icon: <Wrench className="w-3.5 h-3.5" />,
                            tone: 'purple',
                            onClick: () => {
                              const fin = getRepairFinancials(job);
                              setSelectedTicket(job);
                              setNewStatus(job.status);
                              setNewPaymentStatus(fin.isReceived ? 'received' : fin.paymentStatus);
                              setNewPaymentMethod(job.paymentMethod || 'cash');
                              setNewCostParts(fin.partsCost.toString());
                              setNewLaborCost(fin.laborCost.toString());
                              setNewAdvancePaid(fin.advancePaid.toString());
                              setTechnicianNotes(job.technicianNotes || '');
                              setStatusUpdateModalOpen(true);
                            },
                          },
                          {
                            id: 'send_email',
                            label: 'Send Email (PDF)',
                            sublabel: 'Send Repair PDF via Shop Email',
                            icon: <Mail className="w-3.5 h-3.5" />,
                            tone: 'blue',
                            hidden: !storage.hasFeatureAccess('special.email_message_pdf', job.shopId || state.activeShopId || 'branch_1'),
                            onClick: () => setEmailRepairJob(job),
                          },
                          {
                            id: 'barcode',
                            label: 'Generate Barcode Label',
                            sublabel: 'Print repair tag label',
                            icon: <Barcode className="w-3.5 h-3.5" />,
                            tone: 'indigo',
                            hidden: !onNavigate,
                            onClick: () => onNavigate?.('barcode_generator', job.id),
                          },
                          {
                            id: 'cancel_repair',
                            label: job.status === 'cancelled' ? 'Already Cancelled' : 'Cancel Repair',
                            sublabel: job.status === 'cancelled' ? 'Ticket is cancelled' : 'Keep in history as cancelled',
                            icon: <Ban className="w-3.5 h-3.5" />,
                            tone: 'amber',
                            dividerBefore: true,
                            disabled: job.status === 'cancelled',
                            onClick: () => openCancelModal(job),
                          },
                          {
                            id: 'delete_repair',
                            label: 'Delete Ticket Permanently',
                            sublabel: canDeleteTicket ? 'Remove ticket & restore parts' : 'Delete permission required',
                            icon: <Trash2 className="w-3.5 h-3.5" />,
                            tone: 'rose',
                            disabled: !canDeleteTicket,
                            onClick: () => openDeleteModal(job),
                          },
                        ]}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {filteredRepairs.length === 0 && (
            <div className="text-center py-12 text-slate-400 text-xs">
              No repair tickets found.
            </div>
          )}
        </div>
      </div>

      {/* Modal 1: New Ticket */}
      {newTicketModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl p-6 max-w-xl w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 my-8">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Wrench className="w-5 h-5 text-purple-600" />
                <h3 className="font-bold text-base text-slate-900">Create New Repair Ticket</h3>
              </div>
              <button
                type="button"
                onClick={() => setNewTicketModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <form ref={newTicketFormRef} onSubmit={handleCreateTicket} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Customer Name *</label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Jasim Mohamed"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Bahrain Phone (+973) *
                  </label>
                  <input
                    type="text"
                    required
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="+973 36XX XXXX"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Brand *</label>
                  <select
                    required
                    value={newBrandOption}
                    onChange={(e) => {
                      setNewBrandOption(e.target.value);
                      if (e.target.value !== 'Others') {
                        setNewCustomBrand('');
                      }
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold"
                  >
                    <option value="">Select Brand...</option>
                    <option value="Apple">Apple</option>
                    <option value="Samsung">Samsung</option>
                    <option value="Xiaomi">Xiaomi</option>
                    <option value="Huawei">Huawei</option>
                    <option value="Honor">Honor</option>
                    <option value="Google">Google</option>
                    <option value="OnePlus">OnePlus</option>
                    <option value="Others">Others</option>
                  </select>
                </div>
                {newBrandOption === 'Others' && (
                  <div>
                    <label className="block font-semibold text-blue-700 mb-1">Custom Brand Name *</label>
                    <input
                      type="text"
                      required
                      value={newCustomBrand}
                      onChange={(e) => setNewCustomBrand(e.target.value)}
                      placeholder="e.g. Motorola, Sony, Nothing"
                      className="w-full px-3 py-2 border border-blue-300 bg-blue-50/50 rounded-xl font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                )}
                <div className={newBrandOption === 'Others' ? 'col-span-1' : 'col-span-2'}>
                  <label className="block font-semibold text-slate-700 mb-1">Device Model *</label>
                  <input
                    type="text"
                    required
                    value={deviceModel}
                    onChange={(e) => setDeviceModel(e.target.value)}
                    placeholder="e.g. iPhone 13 Pro Max"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Device Color</label>
                  <input
                    type="text"
                    value={deviceColor}
                    onChange={(e) => setDeviceColor(e.target.value)}
                    placeholder="Sierra Blue"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Passcode / PIN</label>
                  <input
                    type="text"
                    value={devicePasscode}
                    onChange={(e) => setDevicePasscode(e.target.value)}
                    placeholder="e.g. 1982 / None"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono text-purple-700"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Device IMEI</label>
                  <input
                    type="text"
                    value={deviceImei}
                    onChange={(e) => setDeviceImei(e.target.value)}
                    placeholder="15-digit IMEI"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Reported Issue / Fault Description *
                </label>
                <textarea
                  rows={2}
                  required
                  value={issueDescription}
                  onChange={(e) => setIssueDescription(e.target.value)}
                  placeholder="e.g. Broken OLED screen, lines on display, touch unresponsive after drop."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Notes / Remarks (Optional)
                </label>
                <textarea
                  rows={2}
                  value={newTicketNotes}
                  onChange={(e) => setNewTicketNotes(e.target.value)}
                  placeholder="e.g. Device has minor back cover scratches, SIM tray removed by customer..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-purple-800 mb-1">
                    Spare Part Price (BHD)
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    placeholder="0.000"
                    value={newTicketPartsCost}
                    onChange={(e) => setNewTicketPartsCost(e.target.value)}
                    className="w-full px-3 py-2 border border-purple-200 bg-purple-50/30 rounded-xl font-mono font-bold tabular-nums"
                  />
                  <span className="text-[10px] text-slate-400">Replacement parts</span>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Labor Charge (BHD)
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    placeholder="0.000"
                    value={estimatedCost}
                    onChange={(e) => setEstimatedCost(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono font-bold tabular-nums"
                  />
                  <span className="text-[10px] text-slate-400">Service fee (hidden on slip)</span>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Advance Payment (BHD)
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    placeholder="0.000"
                    value={advancePaid}
                    onChange={(e) => setAdvancePaid(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono font-bold tabular-nums"
                  />
                  <span className="text-[10px] text-emerald-600">Advance deposit paid</span>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Assigned Tech</label>
                  <input
                    type="text"
                    value={technicianName}
                    onChange={(e) => setTechnicianName(e.target.value)}
                    placeholder="Technician name"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              {/* Automatic Calculation Preview */}
              {(() => {
                const partsVal = Math.max(0, parseFloat(newTicketPartsCost) || 0);
                const laborVal = Math.max(0, parseFloat(estimatedCost) || 0);
                const finalVal = partsVal + laborVal;
                const advanceVal = Math.max(0, parseFloat(advancePaid) || 0);
                const balanceVal = Math.max(0, finalVal - advanceVal);
                return (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 border-b border-slate-200 pb-1">
                      <span>Automatic Cost Calculation Preview</span>
                      <span className="text-[10px] text-purple-700 font-mono">
                        Auto Total = Spare Part + Labor
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 font-mono text-[11px] tabular-nums">
                      <div>
                        <span className="text-slate-400 block text-[10px] font-sans">Spare Part Price</span>
                        <span className="font-bold text-purple-700">{formatBHD(partsVal)}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] font-sans">Labor Charge</span>
                        <span className="font-bold text-slate-800">{formatBHD(laborVal)}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] font-sans">Auto Total</span>
                        <span className="font-black text-slate-900">{formatBHD(finalVal)}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] font-sans">Advance Payment</span>
                        <span className="font-bold text-emerald-700">{formatBHD(advanceVal)}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] font-sans">Balance Due</span>
                        <span className="font-black text-amber-800">{formatBHD(balanceVal)}</span>
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 flex-wrap">
                <button
                  type="button"
                  onClick={() => setNewTicketModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Cancel
                </button>
                {storage.hasFeatureAccess('special.auto_backend_whatsapp', state.activeShopId || 'branch_1') && (
                  <button
                    type="button"
                    onClick={() => submitNewTicket({ quickSend: true })}
                    disabled={Boolean(quickSendingRepairId)}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold shadow-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    title="Save ticket & send customer slip to WhatsApp (shows total only, hides labor)"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Save &amp; Quick Send</span>
                  </button>
                )}
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold shadow-xs whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Generate Ticket &amp; Slip
                </button>
                <button
                  type="button"
                  onClick={() => submitNewTicket({ generateBarcode: true })}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Barcode className="w-3.5 h-3.5" />
                  <span>Save &amp; Generate Barcode</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Update Status & Cost */}
      {statusUpdateModalOpen && selectedTicket && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <h3 className="font-bold text-base text-slate-900 mb-1 font-mono">
              {selectedTicket.ticketNumber}
            </h3>
            <p className="text-xs text-slate-500 mb-3">
              Device: <strong>{selectedTicket.deviceBrand} {selectedTicket.deviceModel}</strong> ({selectedTicket.customerName})
            </p>

            <form onSubmit={handleApplyStatusUpdate} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Update Status *</label>
                  <select
                    value={newStatus}
                    onChange={(e) => {
                      const val = e.target.value as RepairStatus;
                      setNewStatus(val);
                      if (val === 'delivered') {
                        setNewPaymentStatus('received');
                      }
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-bold"
                  >
                    <option value="received">Received</option>
                    <option value="diagnosing">Diagnosing</option>
                    <option value="in_progress">In Progress</option>
                    <option value="waiting_parts">Waiting for Spare Parts</option>
                    <option value="ready">Ready for Pickup (Fixed)</option>
                    <option value="delivered">Delivered to Customer</option>
                    <option value="cancelled">Cancelled / Unrepairable</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-emerald-800 mb-1">
                    Handover Payment Status
                  </label>
                  <select
                    value={newPaymentStatus}
                    onChange={(e) => {
                      const pVal = e.target.value as RepairPaymentStatus;
                      setNewPaymentStatus(pVal);
                      if (pVal === 'received' && newStatus !== 'cancelled') {
                        setNewStatus('delivered');
                      }
                    }}
                    className="w-full px-3 py-2 border border-emerald-300 bg-emerald-50/40 text-emerald-900 rounded-xl font-bold"
                  >
                    <option value="pending">Pending</option>
                    <option value="partial">Advance Paid (Partial)</option>
                    <option value="received">Received</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-semibold text-slate-700 text-[11px]">
                      Spare Parts Cost
                    </label>
                  </div>
                  <input
                    type="number"
                    step="0.5"
                    value={newCostParts}
                    onChange={(e) => setNewCostParts(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-xl font-mono text-xs"
                  />
                  <div className="mt-1 flex items-center justify-between text-[10px]">
                    <button
                      type="button"
                      onClick={() => {
                        setStatusUpdateModalOpen(false);
                        setEditLaborCharge((selectedTicket.laborCost ?? selectedTicket.estimatedCost ?? 0).toString());
                        setEditAdvancePayment((selectedTicket.advancePaid ?? 0).toString());
                        setPartsModalOpen(true);
                      }}
                      className="text-purple-600 hover:text-purple-800 font-semibold underline text-[10px]"
                    >
                      Manage Parts →
                    </button>
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-semibold text-slate-700 text-[11px]">
                      Labor Charge
                    </label>
                  </div>
                  <input
                    type="number"
                    step="0.5"
                    value={newLaborCost}
                    onChange={(e) => setNewLaborCost(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-xl font-mono font-bold text-xs"
                  />
                  <div className="mt-1 text-[10px] text-slate-400">
                    Service charge
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-semibold text-slate-700 text-[11px]">
                      Advance Payment
                    </label>
                  </div>
                  <input
                    type="number"
                    step="0.5"
                    value={newAdvancePaid}
                    onChange={(e) => setNewAdvancePaid(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-xl font-mono font-bold text-xs"
                  />
                  <div className="mt-1 text-[10px] text-emerald-600 font-medium">
                    Deposit collected
                  </div>
                </div>
              </div>

              {/* Automatic Real-Time Cost & Balance Calculation */}
              {(() => {
                const partsVal = !isNaN(parseFloat(newCostParts)) ? parseFloat(newCostParts) : (selectedTicket.partsCost || 0);
                const laborVal = !isNaN(parseFloat(newLaborCost)) ? parseFloat(newLaborCost) : (selectedTicket.laborCost ?? selectedTicket.estimatedCost ?? 0);
                const advanceVal = !isNaN(parseFloat(newAdvancePaid)) ? parseFloat(newAdvancePaid) : (selectedTicket.advancePaid || 0);
                const finalVal = partsVal + laborVal;
                const balanceVal = Math.max(0, finalVal - advanceVal);

                return (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 border-b border-slate-200 pb-1.5">
                      <span>Automatic Cost Calculation</span>
                      <span className="text-emerald-700 text-[10px] bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 font-semibold">
                        Real-time Auto Updated
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="flex justify-between text-slate-600">
                        <span>Spare Parts Cost:</span>
                        <span className="font-mono font-semibold text-purple-700">{formatBHD(partsVal)}</span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>Labor Charge:</span>
                        <span className="font-mono font-semibold text-slate-800">{formatBHD(laborVal)}</span>
                      </div>
                      <div className="flex justify-between font-bold text-slate-900 border-t border-slate-200 pt-1">
                        <span>Final Cost:</span>
                        <span className="font-mono font-black">{formatBHD(finalVal)}</span>
                      </div>
                      <div className="flex justify-between text-emerald-700 border-t border-slate-200 pt-1 font-semibold">
                        <span>Advance Payment:</span>
                        <span className="font-mono">{formatBHD(advanceVal)}</span>
                      </div>
                    </div>
                    <div className="flex justify-between items-center bg-amber-50/80 border border-amber-200 px-3 py-1.5 rounded-lg text-amber-900 font-bold">
                      <span className="text-xs">Balance Due:</span>
                      <span className="font-mono text-sm font-black">{formatBHD(balanceVal)}</span>
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono text-center">
                      Final Cost ({formatBHD(finalVal)}) = Parts ({formatBHD(partsVal)}) + Labor ({formatBHD(laborVal)})
                      <br />
                      Balance Due ({formatBHD(balanceVal)}) = Final Cost ({formatBHD(finalVal)}) - Advance ({formatBHD(advanceVal)})
                    </div>
                  </div>
                );
              })()}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Technician Notes</label>
                <textarea
                  rows={2}
                  value={technicianNotes}
                  onChange={(e) => setTechnicianNotes(e.target.value)}
                  placeholder="e.g. Installed OEM OLED screen. Touch, FaceID and cameras tested OK."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setStatusUpdateModalOpen(false)}
                  className="px-3 py-2 rounded-xl text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold"
                >
                  Save Status
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Handover & Payment Received */}
      {handoverModalOpen && handoverTicket && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-emerald-100 text-emerald-700 rounded-xl">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900">
                    Customer Handover &amp; Payment: <span className="font-mono text-purple-700">{handoverTicket.ticketNumber}</span>
                  </h3>
                  <p className="text-xs text-slate-500">
                    Hand over completed device and record payment status
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setHandoverModalOpen(false);
                  setHandoverTicket(null);
                }}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {(() => {
              const fin = getRepairFinancials(handoverTicket);
              return (
                <form onSubmit={handleConfirmHandover} className="space-y-4 text-xs">
                  {/* Linked Repair & Customer Details (Req 7) */}
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 grid grid-cols-2 gap-2.5">
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">Customer</span>
                      <span className="font-bold text-slate-900">{handoverTicket.customerName}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">Phone</span>
                      <span className="font-mono text-slate-700">{handoverTicket.customerPhone}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">Device</span>
                      <span className="font-bold text-slate-900">{handoverTicket.deviceBrand} {handoverTicket.deviceModel}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">IMEI / Serial</span>
                      <span className="font-mono text-slate-700">{handoverTicket.deviceImei || handoverTicket.imeiOrSerial || '—'}</span>
                    </div>
                  </div>

                  {/* Financial Breakdown (Req 4, 7, 8) */}
                  <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2 font-mono">
                    <div className="flex justify-between text-slate-600">
                      <span className="font-sans">Spare Parts Cost (Repair Cost):</span>
                      <span className="font-semibold text-purple-700">{formatBHD(fin.partsCost)}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span className="font-sans">Labor Charge:</span>
                      <span className="font-semibold text-slate-800">{formatBHD(fin.laborCost)}</span>
                    </div>
                    <div className="flex justify-between font-bold text-slate-900 border-t border-slate-100 pt-1.5">
                      <span className="font-sans">Final Amount (Spare Parts + Labor):</span>
                      <span className="font-black text-purple-800">{formatBHD(fin.repairTotal)}</span>
                    </div>
                    <div className="flex justify-between text-emerald-700 font-semibold">
                      <span className="font-sans">Advance Already Paid:</span>
                      <span>{formatBHD(fin.advancePaid)}</span>
                    </div>
                    <div className="flex justify-between items-center bg-amber-50 border border-amber-200 px-3 py-2 rounded-lg text-amber-900 font-bold">
                      <span className="font-sans">
                        {fin.isReceived ? 'Remaining Balance (Already Received):' : 'Remaining Balance to Collect:'}
                      </span>
                      <span className="text-sm font-black">
                        {formatBHD(fin.isReceived ? 0 : fin.remainingBalance)}
                      </span>
                    </div>
                    <div className="flex justify-between text-[11px] text-emerald-700 pt-1 border-t border-slate-100">
                      <span className="font-sans font-semibold">Repair Profit (Revenue - Cost):</span>
                      <span className="font-bold">{formatBHD(fin.repairProfit)}</span>
                    </div>
                  </div>

                  {/* Payment Status ("Received") & Payment Method */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Payment Status *
                      </label>
                      <select
                        value={handoverPaymentStatus}
                        onChange={(e) => setHandoverPaymentStatus(e.target.value as RepairPaymentStatus)}
                        className="w-full px-3 py-2 border-2 border-emerald-500 bg-emerald-50/50 text-emerald-950 rounded-xl font-bold focus:outline-none"
                      >
                        <option value="received">Received</option>
                        <option value="pending">Pending</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Payment Method
                      </label>
                      <select
                        value={handoverPaymentMethod}
                        onChange={(e) => setHandoverPaymentMethod(e.target.value as PaymentMethod)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold focus:outline-none"
                      >
                        <option value="cash">Cash (BHD)</option>
                        <option value="benefit_pay">BenefitPay</option>
                        <option value="card">Card / Bank</option>
                      </select>
                    </div>
                  </div>

                  {fin.isReceived && (
                    <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-[11px] font-medium flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>
                        Payment and revenue for this repair have already been recorded. Saving again will not create duplicate records.
                      </span>
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => {
                        setHandoverModalOpen(false);
                        setHandoverTicket(null);
                      }}
                      className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm flex items-center gap-1.5"
                    >
                      <Check className="w-4 h-4" />
                      <span>Confirm Handover</span>
                    </button>
                  </div>
                </form>
              );
            })()}
          </div>
        </div>
      )}

      {/* Modal: Edit Repair Ticket */}
      {editTicketModalOpen && editingTicket && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl p-6 max-w-2xl w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-blue-50 text-blue-700 rounded-xl">
                  <Edit2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900">
                    Edit Repair Ticket: <span className="font-mono text-purple-700">{editingTicket.ticketNumber}</span>
                  </h3>
                  <p className="text-xs text-slate-500">
                    Update customer details, device specifications, repair status, and financials
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditTicketModalOpen(false);
                  setEditingTicket(null);
                }}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditTicket} className="space-y-4 text-xs">
              {/* Customer Information */}
              <div className="bg-slate-50/70 p-3.5 rounded-xl border border-slate-200 space-y-3">
                <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                  Customer Information
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Customer Name *</label>
                    <input
                      type="text"
                      required
                      value={editCustomerName}
                      onChange={(e) => setEditCustomerName(e.target.value)}
                      placeholder="e.g. Jasim Mohamed"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Phone Number (+973) *</label>
                    <input
                      type="text"
                      required
                      value={editCustomerPhone}
                      onChange={(e) => setEditCustomerPhone(e.target.value)}
                      placeholder="+973 36XX XXXX"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Device Details */}
              <div className="bg-slate-50/70 p-3.5 rounded-xl border border-slate-200 space-y-3">
                <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                  Device Details
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Brand *</label>
                    <select
                      required
                      value={editBrandOption}
                      onChange={(e) => {
                        setEditBrandOption(e.target.value);
                        if (e.target.value !== 'Others') {
                          setEditCustomBrand('');
                        }
                      }}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    >
                      <option value="">Select Brand...</option>
                      <option value="Apple">Apple</option>
                      <option value="Samsung">Samsung</option>
                      <option value="Xiaomi">Xiaomi</option>
                      <option value="Huawei">Huawei</option>
                      <option value="Honor">Honor</option>
                      <option value="Google">Google</option>
                      <option value="OnePlus">OnePlus</option>
                      <option value="Others">Others</option>
                    </select>
                  </div>
                  {editBrandOption === 'Others' && (
                    <div>
                      <label className="block font-semibold text-blue-700 mb-1">Custom Brand Name *</label>
                      <input
                        type="text"
                        required
                        value={editCustomBrand}
                        onChange={(e) => setEditCustomBrand(e.target.value)}
                        placeholder="e.g. Motorola, Sony, Nothing"
                        className="w-full px-3 py-2 border border-blue-300 bg-blue-50/50 rounded-xl font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-none"
                      />
                    </div>
                  )}
                  <div className={editBrandOption === 'Others' ? 'col-span-1' : 'col-span-2'}>
                    <label className="block font-semibold text-slate-700 mb-1">Device Model *</label>
                    <input
                      type="text"
                      required
                      value={editDeviceModel}
                      onChange={(e) => setEditDeviceModel(e.target.value)}
                      placeholder="e.g. iPhone 13 Pro Max"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Device Color</label>
                    <input
                      type="text"
                      value={editDeviceColor}
                      onChange={(e) => setEditDeviceColor(e.target.value)}
                      placeholder="e.g. Sierra Blue / Black"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Passcode / PIN</label>
                    <input
                      type="text"
                      value={editDevicePasscode}
                      onChange={(e) => setEditDevicePasscode(e.target.value)}
                      placeholder="e.g. 1982 / None"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono text-purple-700 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">IMEI or Serial</label>
                    <input
                      type="text"
                      value={editDeviceImei}
                      onChange={(e) => setEditDeviceImei(e.target.value)}
                      placeholder="15-digit IMEI"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Fault / Issue Description *</label>
                  <textarea
                    rows={2}
                    required
                    value={editIssueDescription}
                    onChange={(e) => setEditIssueDescription(e.target.value)}
                    placeholder="Describe problem: screen cracked, battery draining fast, no audio, water damaged..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Assignment & Status */}
              <div className="bg-slate-50/70 p-3.5 rounded-xl border border-slate-200 space-y-3">
                <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                  Assignment &amp; Repair Status
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Assigned Technician</label>
                    <input
                      type="text"
                      value={editTechnicianName}
                      onChange={(e) => setEditTechnicianName(e.target.value)}
                      placeholder="Technician name"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Repair Status *</label>
                    <select
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value as RepairStatus)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-bold focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    >
                      <option value="received">Received</option>
                      <option value="diagnosing">Diagnosing</option>
                      <option value="in_progress">In Progress</option>
                      <option value="waiting_parts">Waiting for Spare Parts</option>
                      <option value="ready">Ready for Pickup (Fixed)</option>
                      <option value="delivered">Delivered to Customer</option>
                      <option value="cancelled">Cancelled / Unrepairable</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Costs & Financials */}
              <div className="bg-slate-50/70 p-3.5 rounded-xl border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                    Costs &amp; Financials
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const parts = parseFloat(editPartsCost) || 0;
                      const labor = parseFloat(editLaborCostField) || 0;
                      setEditFinalCost((parts + labor).toFixed(3));
                    }}
                    className="text-[11px] font-semibold text-blue-700 hover:text-blue-900 hover:underline"
                    title="Auto-calculate Final Cost = Parts + Labor"
                  >
                    Sync Final = Parts + Labor
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block font-semibold text-purple-800 mb-1">Spare Part Price (BHD)</label>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={editPartsCost}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEditPartsCost(val);
                        const parts = Math.max(0, parseFloat(val) || 0);
                        const labor = Math.max(0, parseFloat(editLaborCostField) || 0);
                        setEditFinalCost((parts + labor).toFixed(3));
                      }}
                      className="w-full px-3 py-2 border border-purple-200 bg-purple-50/30 rounded-xl font-mono font-bold tabular-nums focus:ring-2 focus:ring-purple-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Labor Charge (BHD)</label>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={editLaborCostField}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEditLaborCostField(val);
                        const parts = Math.max(0, parseFloat(editPartsCost) || 0);
                        const labor = Math.max(0, parseFloat(val) || 0);
                        setEditFinalCost((parts + labor).toFixed(3));
                      }}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono font-bold tabular-nums focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-purple-700 mb-1">Total Cost (BHD) *</label>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      required
                      value={editFinalCost}
                      onChange={(e) => setEditFinalCost(e.target.value)}
                      className="w-full px-3 py-2 border border-purple-300 bg-purple-50/40 rounded-xl font-mono font-black text-purple-900 tabular-nums focus:ring-2 focus:ring-purple-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-emerald-700 mb-1">Advance Payment (BHD)</label>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={editAdvancePaid}
                      onChange={(e) => setEditAdvancePaid(e.target.value)}
                      className="w-full px-3 py-2 border border-emerald-300 bg-emerald-50/40 rounded-xl font-mono font-bold text-emerald-900 tabular-nums focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Calculation breakdown summary */}
                {(() => {
                  const partsVal = Math.max(0, parseFloat(editPartsCost) || 0);
                  const laborFieldVal = Math.max(0, parseFloat(editLaborCostField) || 0);
                  const finalVal = Math.max(0, parseFloat(editFinalCost) || 0);
                  const advVal = Math.max(0, parseFloat(editAdvancePaid) || 0);
                  const laborVal =
                    Math.abs(finalVal - (partsVal + laborFieldVal)) < 0.001
                      ? laborFieldVal
                      : Math.max(0, finalVal - partsVal);
                  const balVal = Math.max(0, finalVal - advVal);
                  return (
                    <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-1.5 font-mono text-xs tabular-nums">
                      <div className="flex justify-between text-slate-600">
                        <span>Spare Parts Cost:</span>
                        <span className="font-semibold text-purple-700">{formatBHD(partsVal)}</span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>Labor Charge:</span>
                        <span className="font-semibold text-slate-800">{formatBHD(laborVal)}</span>
                      </div>
                      <div className="flex justify-between font-bold text-slate-900 border-t border-slate-100 pt-1">
                        <span>Final Cost:</span>
                        <span className="font-black text-purple-800">{formatBHD(finalVal)}</span>
                      </div>
                      <div className="flex justify-between text-emerald-700 border-t border-slate-100 pt-1 font-semibold">
                        <span>Advance Payment:</span>
                        <span>{formatBHD(advVal)}</span>
                      </div>
                      <div className="flex justify-between items-center bg-amber-50/80 border border-amber-200 px-3 py-1.5 rounded-lg text-amber-900 font-bold mt-1">
                        <span className="font-sans text-xs">Balance Due:</span>
                        <span className="text-sm font-black">{formatBHD(balVal)}</span>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Technician Notes */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Technician Notes &amp; Repair History</label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Technician observation, test results, customer special requests..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>

              {/* Modal footer */}
              <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                <div className="flex items-center gap-2">
                  {editingTicket.status !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditTicketModalOpen(false);
                        openCancelModal(editingTicket);
                      }}
                      className="px-3 py-2 text-amber-700 hover:bg-amber-50 rounded-xl font-semibold border border-amber-200 flex items-center gap-1.5"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>Cancel Repair</span>
                    </button>
                  )}
                  {canDeleteTicket && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditTicketModalOpen(false);
                        openDeleteModal(editingTicket);
                      }}
                      className="px-3 py-2 text-rose-700 hover:bg-rose-50 rounded-xl font-semibold border border-rose-200 flex items-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Ticket</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditTicketModalOpen(false);
                      setEditingTicket(null);
                    }}
                    className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold shadow-sm transition-all flex items-center gap-1.5"
                  >
                    <Check className="w-4 h-4" />
                    <span>Save Changes</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Cancel Repair Ticket */}
      {cancelModalOpen && ticketToCancel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-start gap-3 mb-4">
              <div className="p-2.5 bg-amber-100 text-amber-800 rounded-xl">
                <Ban className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-bold text-base text-slate-900">Cancel Repair Service</h3>
                <p className="text-xs text-slate-500 font-mono">
                  Ticket #{ticketToCancel.ticketNumber} &bull; {ticketToCancel.deviceBrand} {ticketToCancel.deviceModel}
                </p>
              </div>
            </div>

            <form onSubmit={handleConfirmCancelRepair} className="space-y-4 text-xs">
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-amber-900 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 text-amber-700" />
                  <span>Cancellation retains full history</span>
                </div>
                <p className="text-[11px] text-amber-800 leading-relaxed">
                  Cancelled tickets remain safely preserved in the database and claim history. Customer contact and allocated spare parts are logged for record-keeping.
                </p>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Reason for Cancellation *
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {[
                    'Customer requested return without repair',
                    'Spare parts unavailable / obsolete',
                    'Motherboard / liquid damage beyond repair',
                    'Customer declined cost estimate',
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCancelReason(preset)}
                      className={`text-[10px] px-2 py-1 rounded-lg border transition-colors ${
                        cancelReason === preset
                          ? 'bg-amber-100 border-amber-300 text-amber-900 font-semibold'
                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={2}
                  required
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="State the reason for cancelling this repair ticket..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setCancelModalOpen(false);
                    setTicketToCancel(null);
                  }}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
                >
                  Keep Active
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold shadow-sm transition-all flex items-center gap-1.5"
                >
                  <Ban className="w-4 h-4" />
                  <span>Confirm Cancel Repair</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Delete Repair Ticket (Admin Only) */}
      {deleteModalOpen && ticketToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            {activeUser?.role === 'admin' ? (
              <div className="space-y-4 text-xs">
                <div className="flex items-start gap-3">
                  <div className="p-2.5 bg-rose-100 text-rose-700 rounded-xl">
                    <Trash2 className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold text-base text-slate-900">Delete Repair Ticket</h3>
                      <span className="text-[10px] bg-rose-100 text-rose-800 font-mono font-bold px-1.5 py-0.5 rounded uppercase">
                        Admin Only
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 font-mono mt-0.5">
                      Ticket #{ticketToDelete.ticketNumber} &bull; {ticketToDelete.customerName}
                    </p>
                  </div>
                </div>

                <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-rose-900 space-y-1.5">
                  <div className="font-bold flex items-center gap-1.5 text-rose-800">
                    <AlertTriangle className="w-4 h-4 text-rose-700" />
                    <span>Permanent Deletion Warning</span>
                  </div>
                  <p className="text-[11px] text-rose-800 leading-relaxed">
                    This option permanently removes this ticket from the system. It is designed only for incorrectly created repair tickets or test entries.
                  </p>
                  {ticketToDelete.spareParts && ticketToDelete.spareParts.length > 0 && (
                    <div className="bg-white/80 p-2 rounded-lg border border-rose-200 text-[11px] text-rose-900">
                      <strong>Inventory Stock Restoration:</strong> All {ticketToDelete.spareParts.length} spare parts recorded on this ticket will be automatically returned to your stock inventory.
                    </div>
                  )}
                </div>

                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1 text-slate-700 text-[11px]">
                  <div><strong>Device:</strong> {ticketToDelete.deviceBrand} {ticketToDelete.deviceModel}</div>
                  <div><strong>Fault:</strong> {ticketToDelete.issueDescription}</div>
                  <div><strong>Status:</strong> {ticketToDelete.status}</div>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteModalOpen(false);
                      setTicketToDelete(null);
                    }}
                    className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
                  >
                    Keep Ticket
                  </button>
                  <button
                    type="button"
                    disabled={isDeletingTicket}
                    onClick={handleConfirmDeleteTicket}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold shadow-sm transition-all flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>{isDeletingTicket ? 'Deleting...' : 'Permanently Delete Ticket'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="flex items-start gap-3">
                  <div className="p-2.5 bg-slate-100 text-slate-700 rounded-xl">
                    <Lock className="w-6 h-6 text-slate-700" />
                  </div>
                  <div>
                    <h3 className="font-bold text-base text-slate-900">Admin Permission Required</h3>
                    <p className="text-xs text-slate-500">
                      Ticket #{ticketToDelete.ticketNumber} deletion restricted
                    </p>
                  </div>
                </div>

                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-amber-900 space-y-1">
                  <div className="font-bold flex items-center gap-1.5 text-amber-800">
                    <ShieldAlert className="w-4 h-4 text-amber-700" />
                    <span>Only Admin users can permanently delete repair tickets</span>
                  </div>
                  <p className="text-[11px] text-amber-800 leading-relaxed">
                    You are currently logged in with the <strong>{activeUser?.role || 'Staff'}</strong> role. Only an Administrator can permanently remove tickets.
                  </p>
                  <p className="text-[11px] text-amber-800 mt-1">
                    If this repair is not proceeding, you can use the <strong>Cancel Repair</strong> option instead, which safely marks the ticket as Cancelled while retaining the history.
                  </p>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      const t = ticketToDelete;
                      setDeleteModalOpen(false);
                      setTicketToDelete(null);
                      openCancelModal(t);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold border border-amber-200"
                  >
                    Cancel Repair Instead
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteModalOpen(false);
                      setTicketToDelete(null);
                    }}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal 3: Printable Repair Claim Sheet (Portal-based for reliable printing) */}
      {activePrintTicket &&
        createPortal(
          (() => {
            const fin = getRepairFinancials(activePrintTicket);
            const repairShopId = activePrintTicket.shopId || state.activeShopId;
            const repairSettings = storage.getShopSettings(repairShopId);
            const shopName = (repairSettings.shopName || repairSettings.storeName || '').trim();
            const shopAddress = (repairSettings.address || repairSettings.location || '').trim();
            const shopPhone = (repairSettings.phone || '').trim();
            const shopCr = (repairSettings.crNumber || '').trim();
            const repairShopLogo = (repairSettings.logoUrl || repairSettings.logo || '').trim();
            const showRepairLogo = Boolean(repairShopLogo && !repairLogoError);
            const is58mmRoll = repairThermalRoll === '58mm';
            const rollMm = is58mmRoll ? '48mm' : '72mm';
            const thermalLogoDims = getThermalLogoDimensions(repairSettings, is58mmRoll);
            const thermalDarkness = getThermalDarknessConfig(repairSettings);
            const headerMetaParts = [
              shopAddress,
              shopPhone ? `Tel: ${shopPhone}` : '',
              shopCr ? `CR: ${shopCr}` : '',
            ].filter(Boolean);
            const repairDateTime = formatRepairDateTime(
              activePrintTicket.receivedDate,
              activePrintTicket.createdAt
            );
            const statusLabel = formatRepairStatusText(activePrintTicket.status);
            const imeiValue =
              activePrintTicket.deviceImei || activePrintTicket.imeiOrSerial || 'N/A';
            const colorValue = activePrintTicket.deviceColor || 'N/A';
            const passcodeValue =
              activePrintTicket.devicePasscode || activePrintTicket.passcode || 'None';
            const estimatedCostValue =
              activePrintTicket.estimatedCost ?? fin.laborCost ?? 0;
            const notesValue =
              activePrintTicket.technicianNotes || activePrintTicket.notes || 'None';
            const sparePartsList = Array.isArray(activePrintTicket.spareParts)
              ? activePrintTicket.spareParts
              : [];

            const handlePrintRepairSlip = async (
              targetFormat: 'a4' | 'thermal' = printSlipFormat,
              targetRoll: '80mm' | '58mm' = repairThermalRoll
            ) => {
              if (printSlipFormat !== targetFormat || repairThermalRoll !== targetRoll) {
                try {
                  flushSync(() => {
                    setPrintSlipFormat(targetFormat);
                    setRepairThermalRoll(targetRoll);
                  });
                } catch {
                  setPrintSlipFormat(targetFormat);
                  setRepairThermalRoll(targetRoll);
                }
              }

              if (targetFormat === 'thermal') {
                await executeThermal80mmPrint({
                  docNumber: activePrintTicket.ticketNumber,
                  shopName: shopName || 'QUICK BILL',
                  settings: repairSettings,
                  paperWidth: targetRoll,
                  trigger: 'button',
                });
                return;
              }

              const origTitle = document.title;
              document.title = `Repair_Ticket_${activePrintTicket.ticketNumber}`.replace(
                /[\s/\\:]+/g,
                '_'
              );
              window.focus();
              window.print();
              setTimeout(() => {
                document.title = origTitle;
              }, 1000);
            };

            const safeRepairMm = is58mmRoll ? '45mm' : '68mm';
            const repairRollCls = is58mmRoll ? '.roll-58mm' : '.roll-80mm';
            const repairPrintCss =
              printSlipFormat === 'thermal'
                ? `@media print {
                    @page { size: ${rollMm} 297mm !important; margin: 0mm !important; }
                    html, body {
                      width: 100% !important;
                      max-width: 100% !important;
                      height: auto !important;
                      min-height: 0 !important;
                      max-height: none !important;
                      margin: 0mm !important;
                      padding: 0mm !important;
                      overflow: visible !important;
                      background: #ffffff !important;
                    }
                    #printable-receipt.thermal-format,
                    #printable-receipt.thermal-format${repairRollCls} {
                      width: ${safeRepairMm} !important;
                      max-width: ${safeRepairMm} !important;
                      min-width: ${safeRepairMm} !important;
                      height: auto !important;
                      min-height: 0 !important;
                      max-height: none !important;
                      margin: 0 auto !important;
                      padding: 1mm 1mm !important;
                      box-sizing: border-box !important;
                      overflow: hidden !important;
                    }
                    #printable-receipt.thermal-format img.thermal-shop-logo {
                      height: auto !important;
                      max-height: ${Math.min(thermalLogoDims.printMaxHeightMm, is58mmRoll ? 11 : 14)}mm !important;
                      max-width: ${Math.min(thermalLogoDims.printMaxWidthMm, is58mmRoll ? 42 : 58)}mm !important;
                      width: auto !important;
                      object-fit: contain !important;
                      filter: ${thermalDarkness.logoFilter} !important;
                    }
                  }`
                : `@media print { @page { size: A4 portrait; margin: 8mm; } }`;

            return (
              <div className="print-portal-root">
                <div className="print-modal-overlay fixed inset-0 z-[80] flex items-center justify-center p-2 sm:p-4 bg-slate-900/70 backdrop-blur-xs overflow-y-auto print:static print:block print:p-0 print:m-0 print:overflow-visible print:bg-transparent print:h-auto print:max-h-none print:w-full">
                  <style dangerouslySetInnerHTML={{ __html: repairPrintCss }} />
                  <div
                    className={`print-modal-container bg-white rounded-2xl shadow-2xl w-full border border-slate-200 my-4 print:static print:block print:p-0 print:m-0 print:overflow-visible print:border-none print:shadow-none print:rounded-none print:w-full print:max-w-none print:h-auto print:max-h-none ${
                      printSlipFormat === 'a4' ? 'max-w-3xl' : 'max-w-md'
                    }`}
                  >
                    {/* Modal Controls Toolbar (Hidden when printing) */}
                    <div className="bg-slate-900 text-white p-3.5 sm:p-4 rounded-t-2xl flex flex-wrap items-center justify-between gap-3 print:hidden">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="p-1.5 rounded-lg bg-purple-500/20 text-purple-300 shrink-0">
                          <Printer className="w-4 h-4 sm:w-5 sm:h-5" />
                        </div>
                        <div className="min-w-0">
                          <span className="font-bold text-xs sm:text-sm block truncate">
                            Repair Ticket Print Preview
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono block truncate">
                            {activePrintTicket.ticketNumber}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center flex-wrap gap-2">
                        <div className="bg-slate-800 p-1 rounded-lg flex items-center text-xs gap-0.5">
                          <button
                            type="button"
                            onClick={() => setPrintSlipFormat('a4')}
                            className={`px-2.5 py-1 rounded-md font-medium transition-all cursor-pointer ${
                              printSlipFormat === 'a4'
                                ? 'bg-purple-600 text-white font-semibold'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            Standard (A4)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPrintSlipFormat('thermal');
                              setRepairThermalRoll('80mm');
                            }}
                            className={`px-2.5 py-1 rounded-md font-medium transition-all cursor-pointer ${
                              printSlipFormat === 'thermal' && repairThermalRoll === '80mm'
                                ? 'bg-purple-600 text-white font-semibold'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            Thermal 80mm
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPrintSlipFormat('thermal');
                              setRepairThermalRoll('58mm');
                            }}
                            className={`px-2.5 py-1 rounded-md font-medium transition-all cursor-pointer ${
                              printSlipFormat === 'thermal' && repairThermalRoll === '58mm'
                                ? 'bg-purple-600 text-white font-semibold'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            Thermal 58mm
                          </button>
                        </div>

                        {storage.hasFeatureAccess('special.auto_backend_whatsapp', activePrintTicket.shopId || state.activeShopId || 'branch_1') && (
                          <button
                            type="button"
                            onClick={() => void handleQuickSentRepair(activePrintTicket)}
                            disabled={quickSendingRepairId === activePrintTicket.id}
                            className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs cursor-pointer"
                            title="Send Repair Invoice PNG via WhatsApp"
                          >
                            <MessageCircle className="w-3.5 h-3.5 fill-current" />
                            <span>
                              {quickSendingRepairId === activePrintTicket.id ? 'Sending...' : 'Quick Sent (PNG)'}
                            </span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => void handlePrintRepairSlip()}
                          className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>
                            {printSlipFormat === 'thermal'
                              ? `Print ${repairThermalRoll}`
                              : 'Print Slip'}
                          </span>
                        </button>

                        {storage.hasFeatureAccess('special.email_message_pdf', activePrintTicket.shopId || state.activeShopId || 'branch_1') && (
                          <PortalActionMenu
                            dark
                            buttonTitle="More Repair Ticket Actions"
                            header={{ title: activePrintTicket.ticketNumber }}
                            items={[
                              {
                                id: 'send_email',
                                label: 'Send Email (PDF)',
                                sublabel: 'Send Repair PDF via Shop Email',
                                icon: <Mail className="w-3.5 h-3.5" />,
                                tone: 'blue',
                                onClick: () => setEmailRepairJob(activePrintTicket),
                              },
                            ]}
                          />
                        )}

                        <button
                          type="button"
                          onClick={() => setPrintClaimModal(null)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                          title="Close"
                        >
                          <X className="w-4 h-4 sm:w-5 sm:h-5" />
                        </button>
                      </div>
                    </div>

                    {/* Printable Scroll Viewport */}
                    <div className="print-modal-scroll p-4 sm:p-6 bg-slate-100 flex justify-center max-h-[80vh] overflow-y-auto print:static print:block print:p-0 print:m-0 print:overflow-visible print:bg-transparent print:h-auto print:max-h-none print:w-full">
                      {printSlipFormat === 'thermal' ? (
                        <div
                          id="printable-receipt"
                          data-paper-width={repairThermalRoll}
                          style={
                            {
                              '--thermal-logo-filter': thermalDarkness.logoFilter,
                              '--thermal-text-color': thermalDarkness.textColor,
                              '--thermal-text-weight': String(thermalDarkness.textWeight),
                              '--thermal-bold-weight': String(thermalDarkness.boldWeight),
                              '--thermal-text-stroke': thermalDarkness.textStroke,
                              '--thermal-bold-stroke': thermalDarkness.boldStroke,
                              '--thermal-text-shadow': thermalDarkness.textShadow,
                            } as React.CSSProperties
                          }
                          className={`thermal-format ${
                            is58mmRoll
                              ? 'roll-58mm w-[58mm] max-w-[58mm] min-w-[58mm] px-1.5 py-1 text-[9.5px]'
                              : 'roll-80mm w-[80mm] max-w-[80mm] min-w-[80mm] px-2 py-1.5 text-[10.5px]'
                          } mx-auto bg-white text-black font-sans h-auto min-h-0 overflow-x-hidden overflow-y-visible box-border border border-slate-300 shadow-sm leading-[1.18] print:border-none print:shadow-none print:rounded-none print:m-0`}
                        >
                          {/* Compact Store Logo + Essential Details Header */}
                          <div className="text-center border-b border-dashed border-black pb-1 space-y-0.5 print-avoid-break">
                            {showRepairLogo && (
                              <div className="flex justify-center mb-0.5">
                                <img
                                  src={repairShopLogo}
                                  alt={shopName || 'Shop Logo'}
                                  onError={() => setRepairLogoError(true)}
                                  className="thermal-shop-logo object-contain mx-auto"
                                  style={{
                                    height: `${Math.min(
                                      thermalLogoDims.screenHeightPx,
                                      is58mmRoll ? 36 : 44
                                    )}px`,
                                    maxHeight: `${Math.min(
                                      thermalLogoDims.screenHeightPx,
                                      is58mmRoll ? 36 : 44
                                    )}px`,
                                    maxWidth: `${Math.min(
                                      thermalLogoDims.screenMaxWidthPx,
                                      is58mmRoll ? 140 : 200
                                    )}px`,
                                    width: 'auto',
                                    filter: thermalDarkness.logoFilter,
                                  }}
                                />
                              </div>
                            )}
                            {shopName && (
                              <h2
                                className={`font-black text-black uppercase tracking-tight leading-[1.1] break-words [overflow-wrap:anywhere] ${
                                  is58mmRoll ? 'text-[11.5px]' : 'text-[13px]'
                                }`}
                              >
                                {shopName}
                              </h2>
                            )}
                            {headerMetaParts.length > 0 && (
                              <div className="text-[8.5px] text-black leading-[1.15] break-words [overflow-wrap:anywhere]">
                                {headerMetaParts.join(' • ')}
                              </div>
                            )}
                            <div className="pt-0.5">
                              <span
                                className={`inline-block px-1.5 py-0.5 border border-black font-black uppercase tracking-wide text-black leading-none ${
                                  is58mmRoll ? 'text-[8.5px]' : 'text-[9.5px]'
                                }`}
                              >
                                REPAIR CLAIM SLIP
                              </span>
                            </div>
                          </div>

                          {/* Compact Ticket Metadata */}
                          <div className="border-b border-dashed border-black py-1 space-y-0.5 print-avoid-break">
                            <div className="flex items-start justify-between gap-1.5">
                              <span className="text-black shrink-0">Repair ID:</span>
                              <strong className="font-mono font-black text-black text-right break-all min-w-0">
                                {activePrintTicket.ticketNumber}
                              </strong>
                            </div>
                            <div className="flex items-start justify-between gap-1.5">
                              <span className="text-black shrink-0">Date/Time:</span>
                              <strong className="font-mono text-black text-right break-words min-w-0">
                                {repairDateTime}
                              </strong>
                            </div>
                            <div className="flex items-start justify-between gap-1.5">
                              <span className="text-black shrink-0">Status:</span>
                              <strong className="font-black uppercase text-black text-right break-words min-w-0">
                                {statusLabel}
                              </strong>
                            </div>
                            <div className="flex items-start justify-between gap-1.5">
                              <span className="text-black shrink-0">Technician:</span>
                              <strong className="text-black text-right break-words [overflow-wrap:anywhere] min-w-0">
                                {activePrintTicket.technicianName || 'Unassigned'}
                              </strong>
                            </div>
                            {activePrintTicket.warranty && (
                              <div className="flex items-start justify-between gap-1.5">
                                <span className="text-black shrink-0">Warranty:</span>
                                <strong className="text-black text-right break-words [overflow-wrap:anywhere] min-w-0">
                                  {activePrintTicket.warranty}
                                </strong>
                              </div>
                            )}
                          </div>

                          {/* Compact Customer & Device Info */}
                          <div className="border-b border-dashed border-black py-1 space-y-0.5 print-avoid-break">
                            <div className="font-black uppercase text-[8.5px] tracking-wide text-black">
                              Customer &amp; Device
                            </div>
                            <div className="flex items-start justify-between gap-1.5">
                              <span className="text-black shrink-0">Customer:</span>
                              <strong className="text-black text-right break-words [overflow-wrap:anywhere] min-w-0">
                                {activePrintTicket.customerName || 'Walk-in Customer'}
                              </strong>
                            </div>
                            <div className="flex items-start justify-between gap-1.5">
                              <span className="text-black shrink-0">Phone:</span>
                              <strong className="font-mono text-black text-right break-all min-w-0">
                                {activePrintTicket.customerPhone || 'N/A'}
                              </strong>
                            </div>
                            <div className="flex items-start justify-between gap-1.5">
                              <span className="text-black shrink-0">Device:</span>
                              <strong className="text-black text-right break-words [overflow-wrap:anywhere] min-w-0">
                                {[activePrintTicket.deviceBrand, activePrintTicket.deviceModel]
                                  .filter(Boolean)
                                  .join(' ') || 'N/A'}
                              </strong>
                            </div>
                            <div className="flex items-start justify-between gap-1.5">
                              <span className="text-black shrink-0">IMEI/SN:</span>
                              <strong className="font-mono text-black text-right break-all min-w-0">
                                {imeiValue}
                              </strong>
                            </div>
                            <div className="flex items-start justify-between gap-1.5">
                              <span className="text-black shrink-0">Color/Code:</span>
                              <strong className="font-mono text-black text-right break-words [overflow-wrap:anywhere] min-w-0">
                                {colorValue} / {passcodeValue}
                              </strong>
                            </div>
                          </div>

                          {/* Compact Fault Issue & Optional Notes */}
                          <div className="border-b border-dashed border-black py-1 space-y-0.5">
                            <div className="leading-[1.2]">
                              <span className="font-black text-black">Issue: </span>
                              <span className="text-black break-words [overflow-wrap:anywhere] whitespace-pre-wrap">
                                {activePrintTicket.issueDescription || 'N/A'}
                              </span>
                            </div>
                            {notesValue && notesValue !== 'None' && (
                              <div className="leading-[1.2] pt-0.5">
                                <span className="font-black text-black">Notes: </span>
                                <span className="text-black break-words [overflow-wrap:anywhere] whitespace-pre-wrap">
                                  {notesValue}
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Compact Replaced Components List (Customer view omits internal part/labor cost split) */}
                          {sparePartsList.length > 0 && (
                            <div className="border-b border-dashed border-black py-1 space-y-0.5 print-avoid-break">
                              <div className="font-black uppercase text-[8.5px] tracking-wide text-black">
                                Replaced Parts ({sparePartsList.length})
                              </div>
                              {sparePartsList.map((sp, idx) => {
                                const qty = Number(sp.quantity) || 1;
                                return (
                                  <div
                                    key={sp.id || idx}
                                    className="flex items-start justify-between gap-1.5 leading-[1.15]"
                                  >
                                    <span className="text-black break-words [overflow-wrap:anywhere] min-w-0">
                                      • {sp.partName}
                                    </span>
                                    <strong className="font-mono text-black shrink-0 text-right">
                                      x{qty}
                                    </strong>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {/* Compact Cost & Payment Summary (Customer Slip shows Total Only — hides Labor Charge) */}
                          <div className="border-b border-dashed border-black py-1 space-y-0.5 print-avoid-break">
                            <div className="flex items-center justify-between gap-1.5 font-black text-[10.5px]">
                              <strong className="font-black text-black">Total Cost:</strong>
                              <strong className="font-mono font-black text-black text-right">
                                {formatBHD(fin.repairTotal)}
                              </strong>
                            </div>
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-black">Advance:</span>
                              <span className="font-mono text-black text-right">
                                {formatBHD(fin.advancePaid)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-1.5 font-black">
                              <strong className="font-black text-black">Balance:</strong>
                              <strong className="font-mono font-black text-black text-right">
                                {formatBHD(fin.balanceDue)}
                              </strong>
                            </div>
                          </div>

                          {/* Compact Terms & Signatures (no excessive bottom gap) */}
                          <div className="pt-1 pb-0.5 space-y-1 print-avoid-break text-[8px] leading-[1.15]">
                            <div className="text-center text-black break-words [overflow-wrap:anywhere]">
                              * Present this ticket on collection. Not responsible for unclaimed devices over 45 days.
                            </div>
                            <div className="grid grid-cols-2 gap-3 pt-3">
                              <div className="border-t border-black pt-0.5 text-center font-bold text-black">
                                Auth. Signature
                              </div>
                              <div className="border-t border-black pt-0.5 text-center font-bold text-black">
                                Cust. Signature
                              </div>
                            </div>
                          </div>
                          {(() => {
                            const extraEndLines = Math.max(
                              0,
                              Math.min(25, Math.round(Number(repairSettings.thermalExtraEndLines ?? 1) || 0))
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
                      ) : (
                        <div
                          id="printable-receipt"
                          className="a4-format max-w-[200mm] p-5 sm:p-7 text-xs bg-white text-slate-900 w-full rounded-xl border border-slate-200 shadow-sm box-border print:border-none print:shadow-none print:rounded-none"
                        >
                          <div className="space-y-3.5 print:p-1">
                            {/* Store Header */}
                            <div className="text-center pb-3 border-b-2 border-slate-800 print-avoid-break">
                              {shopName && (
                                <h2 className="font-black text-base sm:text-lg text-slate-950 uppercase tracking-tight break-words [overflow-wrap:anywhere]">
                                  {shopName}
                                </h2>
                              )}
                              {headerMetaParts.length > 0 && (
                                <div className="text-[11px] text-slate-700 break-words [overflow-wrap:anywhere] mt-0.5">
                                  {headerMetaParts.join(' \u2022 ')}
                                </div>
                              )}
                              <div className="mt-1.5 inline-block px-3 py-0.5 bg-slate-100 border border-slate-300 rounded font-bold text-xs uppercase tracking-wider text-slate-900">
                                REPAIR CLAIM SLIP / SERVICE TICKET
                              </div>
                            </div>

                          {/* Top Metadata: Repair ID, Date/Time, Repair Status, Technician */}
                          <div className="border border-slate-300 rounded-lg p-3 bg-slate-50/60 print-avoid-break">
                            <table className="w-full table-fixed border-collapse text-left">
                              <tbody>
                                <tr className="border-b border-slate-200">
                                  <td className="py-1 pr-2 font-semibold text-slate-600 w-[38%]">
                                    Repair ID:
                                  </td>
                                  <td className="py-1 font-mono font-black text-slate-950 text-right break-words [overflow-wrap:anywhere]">
                                    {activePrintTicket.ticketNumber}
                                  </td>
                                </tr>
                                <tr className="border-b border-slate-200">
                                  <td className="py-1 pr-2 font-semibold text-slate-600">
                                    Date/Time:
                                  </td>
                                  <td className="py-1 font-mono font-semibold text-slate-900 text-right break-words [overflow-wrap:anywhere]">
                                    {repairDateTime}
                                  </td>
                                </tr>
                                <tr className="border-b border-slate-200">
                                  <td className="py-1 pr-2 font-semibold text-slate-600">
                                    Repair Status:
                                  </td>
                                  <td className="py-1 font-bold text-slate-950 text-right break-words [overflow-wrap:anywhere]">
                                    {statusLabel}
                                  </td>
                                </tr>
                                <tr>
                                  <td className="py-1 pr-2 font-semibold text-slate-600">
                                    Technician:
                                  </td>
                                  <td className="py-1 font-semibold text-slate-900 text-right break-words [overflow-wrap:anywhere]">
                                    {activePrintTicket.technicianName || 'Unassigned'}
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </div>

                          {/* Customer & Device Details */}
                          <div className="border border-slate-300 rounded-lg p-3 print-avoid-break">
                            <div className="font-bold text-slate-900 uppercase tracking-wider text-[10px] border-b border-slate-200 pb-1 mb-1.5">
                              Customer &amp; Device Information
                            </div>
                            <table className="w-full table-fixed border-collapse text-left">
                              <tbody>
                                <tr className="border-b border-slate-100">
                                  <td className="py-1 pr-2 font-semibold text-slate-600 w-[38%] align-top">
                                    Customer Name:
                                  </td>
                                  <td className="py-1 font-bold text-slate-950 text-right break-words [overflow-wrap:anywhere] align-top">
                                    {activePrintTicket.customerName || 'Walk-in Customer'}
                                  </td>
                                </tr>
                                <tr className="border-b border-slate-100">
                                  <td className="py-1 pr-2 font-semibold text-slate-600 align-top">
                                    Customer Phone:
                                  </td>
                                  <td className="py-1 font-mono font-semibold text-slate-900 text-right break-words [overflow-wrap:anywhere] align-top">
                                    {activePrintTicket.customerPhone || 'N/A'}
                                  </td>
                                </tr>
                                <tr className="border-b border-slate-100">
                                  <td className="py-1 pr-2 font-semibold text-slate-600 align-top">
                                    Brand:
                                  </td>
                                  <td className="py-1 font-bold text-slate-950 text-right break-words [overflow-wrap:anywhere] align-top">
                                    {activePrintTicket.deviceBrand || 'N/A'}
                                  </td>
                                </tr>
                                <tr className="border-b border-slate-100">
                                  <td className="py-1 pr-2 font-semibold text-slate-600 align-top">
                                    Model:
                                  </td>
                                  <td className="py-1 font-bold text-slate-950 text-right break-words [overflow-wrap:anywhere] align-top">
                                    {activePrintTicket.deviceModel || 'N/A'}
                                  </td>
                                </tr>
                                <tr className="border-b border-slate-100">
                                  <td className="py-1 pr-2 font-semibold text-slate-600 align-top">
                                    IMEI:
                                  </td>
                                  <td className="py-1 font-mono font-semibold text-slate-900 text-right break-all [overflow-wrap:anywhere] align-top">
                                    {imeiValue}
                                  </td>
                                </tr>
                                <tr className="border-b border-slate-100">
                                  <td className="py-1 pr-2 font-semibold text-slate-600 align-top">
                                    Device Color:
                                  </td>
                                  <td className="py-1 font-semibold text-slate-900 text-right break-words [overflow-wrap:anywhere] align-top">
                                    {colorValue}
                                  </td>
                                </tr>
                                <tr>
                                  <td className="py-1 pr-2 font-semibold text-slate-600 align-top">
                                    Passcode:
                                  </td>
                                  <td className="py-1 font-mono font-bold text-slate-950 text-right break-words [overflow-wrap:anywhere] align-top">
                                    {passcodeValue}
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </div>

                          {/* Customer Issue & Notes (Long text wraps cleanly) */}
                          <div className="border border-slate-300 rounded-lg p-3 space-y-2.5">
                            <div>
                              <div className="font-bold text-slate-700 uppercase tracking-wider text-[10px] mb-1">
                                Customer Issue / Fault Description:
                              </div>
                              <div className="text-slate-950 font-medium leading-relaxed break-words [overflow-wrap:anywhere] whitespace-pre-wrap bg-slate-50 p-2 rounded border border-slate-200">
                                {activePrintTicket.issueDescription || 'N/A'}
                              </div>
                            </div>

                            <div className="pt-2 border-t border-slate-200">
                              <div className="font-bold text-slate-700 uppercase tracking-wider text-[10px] mb-1">
                                Notes:
                              </div>
                              <div className="text-slate-900 leading-relaxed break-words [overflow-wrap:anywhere] whitespace-pre-wrap bg-slate-50 p-2 rounded border border-slate-200">
                                {notesValue}
                              </div>
                            </div>
                          </div>

                          {/* Replaced Parts Section (Customer Slip omits internal cost breakdown) */}
                          {sparePartsList.length > 0 && (
                            <div className="border border-slate-300 rounded-lg p-3">
                              <div className="font-bold text-slate-900 uppercase tracking-wider text-[10px] border-b border-slate-200 pb-1 mb-1.5">
                                Replaced Parts ({sparePartsList.length})
                              </div>
                              <table className="w-full table-fixed border-collapse text-left">
                                <thead>
                                  <tr className="border-b border-slate-300 text-[10px] font-bold text-slate-600 uppercase">
                                    <th className="py-1 pr-1 w-[80%] text-left">Component</th>
                                    <th className="py-1 w-[20%] text-right">Qty</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200">
                                  {sparePartsList.map((sp, idx) => {
                                    const qty = Number(sp.quantity) || 1;
                                    return (
                                      <tr key={sp.id || idx}>
                                        <td className="py-1.5 pr-1 font-medium text-slate-900 break-words [overflow-wrap:anywhere] align-top">
                                          {sp.partName}
                                        </td>
                                        <td className="py-1.5 text-right font-mono text-slate-800 align-top">
                                          {qty}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          )}

                          {/* Customer Cost & Payment Summary: Total Only (Labor Charge hidden on customer ticket) */}
                          <div className="border-2 border-slate-800 rounded-lg p-3 bg-slate-50/50 print-avoid-break">
                            <div className="font-bold text-slate-900 uppercase tracking-wider text-[10px] border-b border-slate-300 pb-1 mb-1.5">
                              Cost &amp; Payment Summary
                            </div>
                            <table className="w-full table-fixed border-collapse text-left">
                              <tbody>
                                <tr className="border-b border-slate-300 bg-slate-100/80">
                                  <td className="py-1.5 pr-2 font-black text-slate-950 w-[55%]">
                                    Total Cost:
                                  </td>
                                  <td className="py-1.5 font-mono font-black text-slate-950 text-right">
                                    {formatBHD(fin.repairTotal)}
                                  </td>
                                </tr>
                                <tr className="border-b border-slate-200">
                                  <td className="py-1 pr-2 font-semibold text-emerald-800">
                                    Advance:
                                  </td>
                                  <td className="py-1 font-mono font-bold text-emerald-800 text-right">
                                    {formatBHD(fin.advancePaid)}
                                  </td>
                                </tr>
                                <tr>
                                  <td className="py-1.5 pr-2 font-black text-amber-950">
                                    Balance:
                                  </td>
                                  <td className="py-1.5 font-mono font-black text-amber-950 text-right">
                                    {formatBHD(fin.balanceDue)}
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </div>

                          {/* Terms & Signatures */}
                          <div className="pt-2 border-t border-slate-300 text-[10px] text-slate-600 space-y-2 print-avoid-break">
                            <div className="text-center leading-relaxed break-words [overflow-wrap:anywhere]">
                              * Please present this repair ticket upon device collection. Not responsible for devices left unclaimed over 45 days.
                            </div>
                            <div className="grid grid-cols-2 gap-6 pt-4">
                              <div className="border-t border-slate-400 pt-1 text-center font-semibold text-slate-700">
                                Authorized Signature
                              </div>
                              <div className="border-t border-slate-400 pt-1 text-center font-semibold text-slate-700">
                                Customer Signature
                              </div>
                            </div>
                          </div>
                        </div>
                        </div>
                      )}
                    </div>

                    {/* Modal Footer (Hidden when printing) */}
                    <div className="p-3.5 bg-slate-50 border-t border-slate-200 rounded-b-2xl flex items-center justify-between gap-2 print:hidden">
                      <span className="text-xs text-slate-500">
                        Ticket <strong className="font-mono text-slate-800">{activePrintTicket.ticketNumber}</strong> ready to print
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPrintClaimModal(null)}
                          className="px-4 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 font-semibold text-xs cursor-pointer"
                        >
                          Close
                        </button>
                        <button
                          type="button"
                          onClick={() => void handlePrintRepairSlip()}
                          className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>
                            {printSlipFormat === 'thermal'
                              ? `Print ${repairThermalRoll}`
                              : 'Print Slip'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })(),
          document.body
        )}

      {/* Modal 4: Repair Details & Spare Parts Used Section */}
      {partsModalOpen && currentSelectedTicket && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
            
            {/* Modal Header */}
            <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <span className="font-mono font-black text-purple-700 bg-purple-100/70 px-2.5 py-0.5 rounded-md text-xs">
                    {currentSelectedTicket.ticketNumber}
                  </span>
                  <span className="text-base sm:text-lg font-bold text-slate-900">
                    {currentSelectedTicket.deviceBrand} {currentSelectedTicket.deviceModel}
                  </span>
                  {getStatusBadge(currentSelectedTicket.status)}
                </div>
                <p className="text-xs text-slate-500">
                  Customer: <strong className="text-slate-700">{currentSelectedTicket.customerName}</strong> ({currentSelectedTicket.customerPhone}) &bull; Technician: <strong className="text-slate-700">{currentSelectedTicket.technicianName}</strong>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPartsModalOpen(false);
                    openEditTicketModal(currentSelectedTicket);
                  }}
                  className="hidden sm:flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors"
                  title="Edit Ticket Details"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Edit Ticket</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPartsModalOpen(false);
                    setSelectedPartProductId('');
                    setPartSearchQuery('');
                  }}
                  className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-xl transition-colors"
                  title="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Financial Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-5 divide-x divide-y sm:divide-y-0 divide-slate-100 border-b border-slate-200 bg-white text-xs">
              <div className="p-3">
                <div className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold">Spare Parts Cost</div>
                <div className="text-sm font-mono font-bold text-purple-700">
                  {formatBHD(currentSelectedTicket.partsCost || 0)}
                </div>
                <div className="text-[10px] text-slate-400">
                  {currentSelectedTicket.spareParts?.length || 0} parts linked
                </div>
              </div>

              <div className="p-3">
                <div className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold">Labor Charge</div>
                <div className="text-sm font-mono font-bold text-slate-800">
                  {formatBHD(currentSelectedTicket.laborCost ?? currentSelectedTicket.estimatedCost ?? 0)}
                </div>
                <div className="text-[10px] text-slate-400">Manual field</div>
              </div>

              <div className="p-3">
                <div className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold">Final Cost</div>
                <div className="text-sm font-mono font-black text-slate-900">
                  {formatBHD(currentSelectedTicket.finalCost || ((currentSelectedTicket.partsCost || 0) + (currentSelectedTicket.laborCost ?? currentSelectedTicket.estimatedCost ?? 0)))}
                </div>
                <div className="text-[10px] text-purple-700 font-semibold">Parts + Labor</div>
              </div>

              <div className="p-3">
                <div className="text-[10px] text-emerald-600 uppercase tracking-wider font-semibold">Advance Payment</div>
                <div className="text-sm font-mono font-bold text-emerald-700">
                  {formatBHD(currentSelectedTicket.advancePaid || 0)}
                </div>
                <div className="text-[10px] text-emerald-500">Deposit received</div>
              </div>

              <div className="p-3 col-span-2 sm:col-span-1 bg-amber-50/50">
                <div className="text-[10px] text-amber-800 uppercase tracking-wider font-semibold">Balance Due</div>
                <div className="text-sm font-mono font-black text-amber-900">
                  {formatBHD(currentSelectedTicket.balanceDue || 0)}
                </div>
                <div className="text-[10px] text-amber-700 font-semibold">Final - Advance</div>
              </div>
            </div>

            {/* Calculation Formulas Banner */}
            <div className="bg-purple-50/60 px-4 py-2 border-b border-purple-100 flex items-center justify-between flex-wrap gap-2 text-xs">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-slate-700 text-[11px] uppercase tracking-wider">Formulas:</span>
                <span className="bg-white border border-purple-200 px-2.5 py-0.5 rounded-lg font-mono text-purple-900 text-[11px] shadow-2xs">
                  Final Cost = Spare Parts ({formatBHD(currentSelectedTicket.partsCost || 0)}) + Labor ({formatBHD(currentSelectedTicket.laborCost ?? currentSelectedTicket.estimatedCost ?? 0)}) = <strong>{formatBHD(currentSelectedTicket.finalCost || 0)}</strong>
                </span>
                <span className="bg-white border border-amber-200 px-2.5 py-0.5 rounded-lg font-mono text-amber-950 text-[11px] shadow-2xs">
                  Balance Due = Final Cost ({formatBHD(currentSelectedTicket.finalCost || 0)}) - Advance ({formatBHD(currentSelectedTicket.advancePaid || 0)}) = <strong>{formatBHD(currentSelectedTicket.balanceDue || 0)}</strong>
                </span>
              </div>
              <span className="text-[10px] text-emerald-700 font-semibold bg-emerald-100 border border-emerald-300 px-2 py-0.5 rounded-full">
                Auto-calculated
              </span>
            </div>

            {/* Scrollable Main Content */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">

              {/* Notification Banners */}
              {partAddSuccess && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs flex items-center gap-2 animate-in fade-in">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{partAddSuccess}</span>
                </div>
              )}
              {partRemoveSuccess && (
                <div className="p-3 bg-blue-50 border border-blue-200 text-blue-800 rounded-xl text-xs flex items-center gap-2 animate-in fade-in">
                  <Check className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>{partRemoveSuccess}</span>
                </div>
              )}

              {/* SECTION 1: SPARE PARTS USED LIST/TABLE */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <h4 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                      <Wrench className="w-4 h-4 text-purple-600" />
                      <span>Spare Parts Used</span>
                    </h4>
                    <span className="text-[11px] font-semibold bg-purple-100 text-purple-800 px-2 py-0.5 rounded-full font-mono">
                      {currentSelectedTicket.spareParts?.length || 0}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500 hidden sm:inline">
                    Inventory deduction and stock movements are tracked automatically
                  </span>
                </div>

                <div className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-2xs">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold text-[11px]">
                        <th className="p-3">Part Name</th>
                        <th className="p-3 text-center w-28">Quantity</th>
                        <th className="p-3 text-right w-28">Unit Cost</th>
                        <th className="p-3 text-right w-28">Total Cost</th>
                        <th className="p-3 text-center w-20">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(currentSelectedTicket.spareParts || []).map((part) => {
                        const unitCost = part.costPrice || 0;
                        const qty = part.quantity || 1;
                        const totalCost = unitCost * qty;
                        return (
                          <tr key={part.id} className="hover:bg-slate-50/80 transition-colors">
                            <td className="p-3">
                              <div className="font-semibold text-slate-800">{part.partName}</div>
                              {part.sku && (
                                <div className="font-mono text-[10px] text-slate-400">
                                  SKU: {part.sku}
                                </div>
                              )}
                            </td>
                            <td className="p-3 text-center font-mono font-medium">
                              <div className="inline-flex items-center border border-slate-200 rounded-lg bg-slate-50 overflow-hidden shadow-2xs">
                                <button
                                  type="button"
                                  onClick={() => handleUpdatePartQuantity(part.id, qty - 1, part.partName)}
                                  className="px-2 py-0.5 hover:bg-slate-200 text-slate-600 font-bold transition-colors text-xs"
                                  title="Decrease quantity (restores 1 unit to inventory stock)"
                                >
                                  -
                                </button>
                                <span className="px-2 py-0.5 bg-white font-bold text-slate-800 text-[11px] min-w-[28px] text-center border-x border-slate-200">
                                  {qty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleUpdatePartQuantity(part.id, qty + 1, part.partName)}
                                  className="px-2 py-0.5 hover:bg-slate-200 text-slate-600 font-bold transition-colors text-xs"
                                  title="Increase quantity (deducts 1 unit from inventory stock)"
                                >
                                  +
                                </button>
                              </div>
                            </td>
                            <td className="p-3 text-right font-mono text-slate-700">
                              {formatBHD(unitCost)}
                            </td>
                            <td className="p-3 text-right font-mono font-bold text-slate-900">
                              {formatBHD(totalCost)}
                            </td>
                            <td className="p-3 text-center">
                              <button
                                type="button"
                                onClick={() => handleRemovePartFromRepair(part.id, part.partName)}
                                className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                                title="Remove part and restore stock to Inventory"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    {(currentSelectedTicket.spareParts || []).length > 0 && (
                      <tfoot>
                        <tr className="bg-purple-50/60 border-t border-purple-100 font-bold text-xs">
                          <td colSpan={3} className="p-3 text-purple-900 font-semibold">
                            Total Spare Parts Cost:
                          </td>
                          <td className="p-3 text-right font-mono text-purple-900 text-sm">
                            {formatBHD(currentSelectedTicket.partsCost || 0)}
                          </td>
                          <td></td>
                        </tr>
                      </tfoot>
                    )}
                  </table>

                  {(currentSelectedTicket.spareParts || []).length === 0 && (
                    <div className="text-center py-8 px-4 text-slate-400 text-xs bg-slate-50/40">
                      <Package className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                      <div className="font-medium text-slate-600">No spare parts added yet</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Select inventory items below to add parts used during this repair.
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* SECTION 2: ADD SPARE PART FROM INVENTORY */}
              <div className="border border-slate-200 rounded-2xl p-4 sm:p-5 bg-slate-50/60 space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h4 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                    <Plus className="w-4 h-4 text-purple-600" />
                    <span>Add Spare Part from Inventory</span>
                  </h4>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSparePartsCatalogOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-purple-100 hover:bg-purple-200 text-purple-900 text-xs font-bold transition-colors shadow-2xs"
                      title="Open full spare parts catalog"
                    >
                      <Wrench className="w-3.5 h-3.5 text-purple-700" />
                      <span>Browse Catalog ({availableSpareParts.length})</span>
                    </button>
                    <span className="text-[11px] text-slate-500 hidden sm:inline">
                      Connects directly to shop inventory &amp; updates stock
                    </span>
                  </div>
                </div>

                {/* Category Quick Filters */}
                <div className="flex items-center gap-1.5 flex-wrap text-xs">
                  <span className="text-[11px] text-slate-400 font-semibold mr-1">Filter:</span>
                  {[
                    { id: 'all', label: 'All Parts' },
                    { id: 'display', label: 'LCD / Display' },
                    { id: 'battery', label: 'Battery' },
                    { id: 'port', label: 'Charging Port' },
                    { id: 'camera', label: 'Camera' },
                    { id: 'speaker', label: 'Speaker' },
                    { id: 'flex', label: 'Flex Cable' },
                  ].map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setPartCategoryFilter(cat.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                        partCategoryFilter === cat.id
                          ? 'bg-purple-600 text-white shadow-2xs'
                          : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                {/* Search Bar */}
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search spare parts by name, model, SKU, or barcode..."
                    value={partSearchQuery}
                    onChange={(e) => setPartSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 bg-white border border-slate-300 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                  {partSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setPartSearchQuery('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Part Selection & Form */}
                <form onSubmit={handleAddPartToRepair} className="space-y-3">
                  <div>
                    <label className="block font-semibold text-slate-700 text-xs mb-1">
                      Select Inventory Spare Part *
                    </label>
                    <select
                      value={selectedPartProductId}
                      onChange={(e) => {
                        setSelectedPartProductId(e.target.value);
                        setPartQuantity(1);
                      }}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-purple-500"
                    >
                      <option value="">-- Choose an item from shop inventory --</option>
                      {availableSpareParts.map((p) => (
                        <option key={p.id} value={p.id} disabled={p.stock <= 0}>
                          {p.name} {p.sku ? `[${p.sku}]` : ''} - Stock: {p.stock} pcs - Cost: {formatBHD(p.costPrice || p.purchasePrice || 0)} {p.stock <= 0 ? '(OUT OF STOCK)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Selected Part Details Preview Card */}
                  {selectedPartProductId && (() => {
                    const prod = state.products.find((p) => p.id === selectedPartProductId);
                    if (!prod) return null;
                    const unitCost = prod.costPrice || prod.purchasePrice || 0;
                    const totalCost = unitCost * partQuantity;
                    const inStock = prod.stock;
                    const isOutOfStock = inStock <= 0;

                    return (
                      <div className="bg-white border border-purple-100 rounded-xl p-3.5 text-xs space-y-3 shadow-2xs">
                        <div className="flex items-start justify-between">
                          <div>
                            <div className="font-bold text-slate-900">{prod.name}</div>
                            <div className="text-[11px] text-slate-500 font-mono mt-0.5 flex items-center gap-2 flex-wrap">
                              {prod.sku && <span>SKU: {prod.sku}</span>}
                              {prod.location && <span>Location: {prod.location}</span>}
                              {prod.supplier && <span>Supplier: {prod.supplier}</span>}
                            </div>
                          </div>
                          <div className="text-right">
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-bold font-mono ${
                                inStock > 2
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : inStock > 0
                                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                  : 'bg-rose-50 text-rose-700 border border-rose-200'
                              }`}
                            >
                              {inStock} pcs in stock
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Quantity to Use *
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={Math.max(1, inStock)}
                              value={partQuantity}
                              onChange={(e) => setPartQuantity(Math.max(1, parseInt(e.target.value) || 1))}
                              className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-mono font-bold"
                            />
                            {partQuantity > inStock && (
                              <div className="text-[10px] text-rose-600 font-semibold mt-0.5">
                                Exceeds available stock ({inStock} max)
                              </div>
                            )}
                          </div>

                          <div>
                            <div className="text-[11px] font-semibold text-slate-600 mb-1">
                              Inventory Unit Cost
                            </div>
                            <div className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-mono font-bold text-slate-800">
                              {formatBHD(unitCost)}
                            </div>
                          </div>

                          <div>
                            <div className="text-[11px] font-semibold text-purple-700 mb-1">
                              Total Cost for this Part
                            </div>
                            <div className="px-3 py-1.5 bg-purple-50 border border-purple-200 rounded-lg font-mono font-black text-purple-700 text-sm">
                              {formatBHD(totalCost)}
                            </div>
                          </div>
                        </div>

                        <div className="flex justify-end pt-1">
                          <button
                            type="submit"
                            disabled={isOutOfStock || partQuantity > inStock}
                            className={`px-4 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-colors ${
                              isOutOfStock || partQuantity > inStock
                                ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                : 'bg-purple-600 hover:bg-purple-700 text-white shadow-xs'
                            }`}
                          >
                            <Plus className="w-4 h-4" />
                            <span>Add Part to Repair</span>
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </form>
              </div>

              {/* SECTION 3: FINANCIAL CHARGES & BALANCES */}
              <div className="border border-slate-200 rounded-xl p-4 bg-white space-y-4 shadow-2xs">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-bold text-slate-900 text-xs">
                      Labor Charge &amp; Advance Payment Adjustments
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Final Cost = Total Spare Parts Cost + Labor Charge &bull; Balance Due = Final Cost - Advance Payment
                    </p>
                  </div>
                  {financialUpdateSuccess && (
                    <span className="text-[11px] text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200 font-semibold animate-in fade-in">
                      {financialUpdateSuccess}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Labor Charge Field */}
                  <div className="p-3 bg-slate-50/70 border border-slate-200 rounded-xl space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="font-bold text-slate-800 text-xs">
                        Labor Charge (Manual Field)
                      </label>
                      <span className="text-[10px] text-slate-400">Separate technician fee</span>
                    </div>
                    <form onSubmit={handleUpdateLaborCharge} className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <input
                          type="number"
                          step="0.5"
                          placeholder="0.000"
                          value={editLaborCharge}
                          onChange={(e) => setEditLaborCharge(e.target.value)}
                          onBlur={() => handleUpdateLaborCharge()}
                          className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono font-bold text-xs"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[10px] text-slate-400">
                          BHD
                        </span>
                      </div>
                      <button
                        type="submit"
                        className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white font-semibold rounded-lg text-xs transition-colors shadow-2xs"
                      >
                        Update Labor
                      </button>
                    </form>
                  </div>

                  {/* Advance Payment Field */}
                  <div className="p-3 bg-slate-50/70 border border-slate-200 rounded-xl space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="font-bold text-slate-800 text-xs">
                        Advance Payment (Deposit Collected)
                      </label>
                      <span className="text-[10px] text-emerald-600 font-medium">Pre-paid deposit</span>
                    </div>
                    <form onSubmit={handleUpdateAdvancePayment} className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <input
                          type="number"
                          step="0.5"
                          placeholder="0.000"
                          value={editAdvancePayment}
                          onChange={(e) => setEditAdvancePayment(e.target.value)}
                          onBlur={() => handleUpdateAdvancePayment()}
                          className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono font-bold text-xs text-emerald-800"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[10px] text-slate-400">
                          BHD
                        </span>
                      </div>
                      <button
                        type="submit"
                        className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-lg text-xs transition-colors shadow-2xs"
                      >
                        Update Advance
                      </button>
                    </form>
                  </div>
                </div>

                {/* Clear Financial Totals Summary */}
                <div className="p-3 bg-purple-50/30 border border-purple-100 rounded-xl">
                  <div className="text-[11px] font-bold text-slate-700 mb-2 flex items-center justify-between">
                    <span>Summary of Cost &amp; Balances</span>
                    <span className="text-[10px] text-purple-700 font-mono">
                      Real-time calculations active
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 font-mono text-xs">
                    <div className="bg-white p-2 rounded-lg border border-slate-200 shadow-2xs">
                      <span className="text-[10px] text-slate-500 font-sans block">Spare Parts Cost</span>
                      <span className="font-bold text-purple-700">{formatBHD(currentSelectedTicket.partsCost || 0)}</span>
                    </div>
                    <div className="bg-white p-2 rounded-lg border border-slate-200 shadow-2xs">
                      <span className="text-[10px] text-slate-500 font-sans block">Labor Charge</span>
                      <span className="font-bold text-slate-800">{formatBHD(currentSelectedTicket.laborCost ?? currentSelectedTicket.estimatedCost ?? 0)}</span>
                    </div>
                    <div className="bg-purple-100/50 p-2 rounded-lg border border-purple-200 shadow-2xs">
                      <span className="text-[10px] text-purple-900 font-sans block font-semibold">Final Cost</span>
                      <span className="font-black text-purple-950">{formatBHD(currentSelectedTicket.finalCost || ((currentSelectedTicket.partsCost || 0) + (currentSelectedTicket.laborCost ?? currentSelectedTicket.estimatedCost ?? 0)))}</span>
                    </div>
                    <div className="bg-white p-2 rounded-lg border border-slate-200 shadow-2xs">
                      <span className="text-[10px] text-emerald-700 font-sans block">Advance Payment</span>
                      <span className="font-bold text-emerald-700">{formatBHD(currentSelectedTicket.advancePaid || 0)}</span>
                    </div>
                    <div className="bg-amber-100/60 p-2 rounded-lg border border-amber-300 shadow-2xs">
                      <span className="text-[10px] text-amber-900 font-sans block font-semibold">Balance Due</span>
                      <span className="font-black text-amber-900">{formatBHD(currentSelectedTicket.balanceDue || 0)}</span>
                    </div>
                  </div>
                </div>
              </div>

            </div>

            {/* Modal Footer with Complete Financial Breakdown */}
            <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-3 text-xs flex-wrap font-mono">
                <div>
                  <span className="text-slate-400 font-sans text-[10px] block">Spare Parts Cost</span>
                  <span className="font-bold text-purple-700">{formatBHD(currentSelectedTicket.partsCost || 0)}</span>
                </div>
                <span className="text-slate-300 font-sans">+</span>
                <div>
                  <span className="text-slate-400 font-sans text-[10px] block">Labor Charge</span>
                  <span className="font-bold text-slate-700">{formatBHD(currentSelectedTicket.laborCost ?? currentSelectedTicket.estimatedCost ?? 0)}</span>
                </div>
                <span className="text-slate-300 font-sans">=</span>
                <div className="bg-white border border-slate-200 px-2.5 py-1 rounded-lg">
                  <span className="text-slate-500 font-sans text-[10px] block font-semibold">Final Cost</span>
                  <span className="font-black text-slate-900">{formatBHD(currentSelectedTicket.finalCost || 0)}</span>
                </div>
                <span className="text-slate-300 font-sans">-</span>
                <div>
                  <span className="text-slate-400 font-sans text-[10px] block">Advance Payment</span>
                  <span className="font-bold text-emerald-700">{formatBHD(currentSelectedTicket.advancePaid || 0)}</span>
                </div>
                <span className="text-slate-300 font-sans">=</span>
                <div className="bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
                  <span className="text-amber-800 font-sans text-[10px] block font-semibold">Balance Due</span>
                  <span className="font-black text-amber-900">{formatBHD(currentSelectedTicket.balanceDue || 0)}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setPartsModalOpen(false);
                  setSelectedPartProductId('');
                  setPartSearchQuery('');
                }}
                className="px-6 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-xs transition-colors shadow-xs"
              >
                Done
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Spare Parts Catalog Modal (Reusable across Repairs workflow) */}
      <SparePartsCatalogModal
        isOpen={sparePartsCatalogOpen}
        products={state.products}
        onClose={() => setSparePartsCatalogOpen(false)}
        onSelectPart={(part) => {
          setSelectedPartProductId(part.id);
          setPartQuantity(1);
          setSparePartsCatalogOpen(false);
        }}
        onNavigateToInventorySpareParts={
          onNavigate ? () => onNavigate('inventory', 'spare_parts') : undefined
        }
      />

      <ConfirmDeleteModal
        isOpen={Boolean(partToRemove)}
        title="Remove Spare Part?"
        itemName={partToRemove?.name}
        details="Removing this spare part will restore its quantity to inventory and recalculate ticket costs."
        isDeleting={isRemovingPart}
        onCancel={() => setPartToRemove(null)}
        onConfirm={handleConfirmRemovePart}
      />

      {/* Send Email (PDF Attachment) Modal opened from 3-Dot Menu */}
      {emailRepairJob && (() => {
        const emailShopId = emailRepairJob.shopId || state.activeShopId || 'branch_1';
        const emailSettings = storage.getShopSettings(emailShopId);
        const linkedCustomer =
          state.customers.find(
            (c) =>
              (emailRepairJob.customerId && c.id === emailRepairJob.customerId) ||
              (emailRepairJob.customerPhone && c.phone === emailRepairJob.customerPhone)
          ) || null;
        const rawDt =
          emailRepairJob.completedDate ||
          emailRepairJob.receivedDate ||
          emailRepairJob.createdAt ||
          new Date().toISOString();
        const splitDt = splitDateTime12h(rawDt);
        const payLabel = (emailRepairJob.paymentMethod || 'cash').replace(/_/g, ' ').toUpperCase();
        const emailShopName = emailSettings.shopName || emailSettings.storeName || 'QUICK BILL';
        return (
          <SendEmailModal
            isOpen={Boolean(emailRepairJob)}
            onClose={() => setEmailRepairJob(null)}
            shopId={emailShopId}
            shopName={emailShopName}
            shopEmail={emailSettings.email || ''}
            defaultToEmail={linkedCustomer?.email || ''}
            recipientLabel="Customer"
            subject={`Repair Ticket ${emailRepairJob.ticketNumber} — ${emailShopName}`}
            bodyText={`Dear ${emailRepairJob.customerName},\n\nPlease find attached your Repair Ticket (${emailRepairJob.ticketNumber}).\n\nThank you for your business!\nRegards,\n${emailShopName}`}
            pdfFilename={`Repair_${emailRepairJob.ticketNumber}_A4.pdf`.replace(/[\s/\\:]+/g, '_')}
            generatePdf={() =>
              generateInvoicePdfBlob({
                repairTicket: emailRepairJob,
                settings: emailSettings,
                customerInfo: linkedCustomer,
                customers: state.customers,
                sales: state.sales,
                salesmen: state.salesmen,
                format: 'a4',
                thermalRollWidth: emailSettings.thermalWidth === '58mm' ? '58mm' : '80mm',
                invoiceDateTime: {
                  date: splitDt.date || '',
                  time: splitDt.time || '',
                  full: formatDateTime12h(rawDt),
                },
                paymentInfo: { label: payLabel, short: payLabel, arabic: '' },
              })
            }
            onSentSuccess={(toEmail) => {
              emitWhatsAppToast('success', `Repair PDF sent to ${toEmail}`);
            }}
          />
        );
      })()}
    </div>
  );
};
