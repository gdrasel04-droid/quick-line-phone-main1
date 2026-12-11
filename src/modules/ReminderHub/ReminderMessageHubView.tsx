import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Edit3,
  ExternalLink,
  FileText,
  Globe,
  MessageSquare,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Trash2,
  User,
  Wrench,
  AlertTriangle,
  Receipt,
  X,
  MessageCircle,
} from 'lucide-react';
import {
  ReminderCustomTemplate,
  ReminderTemplateCategory,
  RepairTicket,
  Sale,
  StoreSettings,
} from '../../types';
import { useStorage } from '../../hooks/useStorage';
import { isTabAllowedForUser } from '../../services/storage';
import {
  BUILTIN_REMINDER_TEMPLATES,
  REMINDER_DYNAMIC_VARIABLES,
  ReminderCustomerEntry,
  ReminderHubTab,
  ReminderInvoiceOption,
  ReminderRepairOption,
  buildReminderHubDataset,
  buildReminderVariableValues,
  dispatchReminderViaCloudApiText,
  dispatchReminderViaPcWhatsApp,
  dispatchReminderViaWhatsAppWeb,
  filterCustomersForReminderTab,
  formatReminderBHD,
  resolveReminderVariables,
} from '../../utils/reminderHubService';
import {
  ReminderStatementImagePayload,
  executeOneClickWhatsAppSend,
  normalizeWhatsAppNumber,
} from '../../utils/whatsappInvoiceService';
import { getShopWhatsAppConnection } from '../../utils/whatsappConnectionService';
import { formatTime12h } from '../../utils/dateUtils';
import { emitWhatsAppToast } from '../../utils/whatsappToast';
import { isDesktopApp } from '../../services/desktopBridgeService';

const ALL_TABS: Array<{ id: ReminderHubTab; label: string }> = [
  { id: 'all', label: 'All Customers' },
  { id: 'due_partial', label: 'Due & Partial' },
  { id: 'repairs', label: 'Repairs' },
  { id: 'invoices', label: 'Invoices' },
];

const PAYMENT_LABEL_MAP: Record<string, { label: string; short: string; arabic: string }> = {
  cash: { label: 'Cash Payment', short: 'Cash', arabic: 'نقداً' },
  benefit_pay: { label: 'BenefitPay Transfer', short: 'BenefitPay', arabic: 'بنفت باي' },
  card: { label: 'Debit / Credit Card', short: 'Card', arabic: 'بطاقة' },
  bank_transfer: { label: 'Bank Transfer', short: 'Bank Transfer', arabic: 'تحويل بنكي' },
  credit: { label: 'Credit / Due', short: 'Credit', arabic: 'آجل' },
};

export const ReminderMessageHubView: React.FC = () => {
  const { state, storage, activeUser } = useStorage();
  const permissions = storage.getUserPermissions(activeUser);
  const canManageTemplates = permissions.isSuperAdmin || permissions.isAdmin;
  const activeShopId = storage.getActiveShopId() || state.activeShopId || 'branch_1';

  const visibleTabs = useMemo(
    () =>
      ALL_TABS.filter((tab) =>
        isTabAllowedForUser(activeUser, 'reminder_hub', tab.id)
      ),
    [activeUser, state.custom_roles, state.branches, state.subscription_plans]
  );

  const [activeTab, setActiveTab] = useState<ReminderHubTab>(() =>
    visibleTabs[0]?.id || 'all'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  // Strictly SINGLE customer + SINGLE record selection (no multi-select)
  const [selectedCustomerKey, setSelectedCustomerKey] = useState<string>('');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>('');
  const [selectedRepairId, setSelectedRepairId] = useState<string>('');

  // Optional one-off manual phone input ONLY when the customer record has no valid phone
  const [manualPhoneInput, setManualPhoneInput] = useState<string>('');

  // Template & Composer State
  const [activeTemplateId, setActiveTemplateId] = useState<string>('builtin_due_partial');
  const [activeTemplateBody, setActiveTemplateBody] = useState<string>(
    BUILTIN_REMINDER_TEMPLATES[0].body
  );
  const [composerText, setComposerText] = useState<string>('');

  // Custom Template Editor Modal / Panel State (Shop Admin / Super Admin)
  const [templateEditorOpen, setTemplateEditorOpen] = useState<boolean>(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [templateFormName, setTemplateFormName] = useState<string>('');
  const [templateFormCategory, setTemplateFormCategory] =
    useState<ReminderTemplateCategory>('custom');
  const [templateFormBody, setTemplateFormBody] = useState<string>('');
  const [templateFormError, setTemplateFormError] = useState<string | null>(null);

  // Action feedback & duplicate-click guard
  const [copiedNotice, setCopiedNotice] = useState<boolean>(false);
  const [isDispatching, setIsDispatching] = useState<boolean>(false);
  const [quickSendingKey, setQuickSendingKey] = useState<string | null>(null);
  const [dispatchStatus, setDispatchStatus] = useState<{
    type: 'info' | 'success' | 'error';
    message: string;
  } | null>(null);
  const lastClickAtRef = useRef<number>(0);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const templateBodyRef = useRef<HTMLTextAreaElement | null>(null);

  // Live snapshot pulled straight from StorageRepository so partial settlements & repair updates appear immediately
  const liveSnapshot = useMemo(() => {
    void refreshTick;
    return storage.getState();
  }, [
    storage,
    refreshTick,
    state.customers,
    state.invoices,
    state.sales,
    state.repairs,
    state.payments,
    state.reminder_templates,
    activeShopId,
  ]);

  const dataset = useMemo(
    () =>
      buildReminderHubDataset({
        customers: liveSnapshot.customers || [],
        invoices: liveSnapshot.invoices || [],
        sales: liveSnapshot.sales || [],
        repairs: liveSnapshot.repairs || [],
        activeShopId,
      }),
    [liveSnapshot, activeShopId]
  );

  // Ensure activeTab remains within role-allowed tabs
  useEffect(() => {
    if (visibleTabs.length > 0 && !visibleTabs.some((t) => t.id === activeTab)) {
      setActiveTab(visibleTabs[0].id);
    }
  }, [visibleTabs, activeTab]);

  const filteredCustomers = useMemo(
    () => filterCustomersForReminderTab(dataset.customers, activeTab, searchQuery),
    [dataset.customers, activeTab, searchQuery]
  );

  // Resolve currently selected ONE customer
  const selectedCustomer: ReminderCustomerEntry | null = useMemo(() => {
    if (!filteredCustomers.length && !dataset.customers.length) return null;
    const fromFiltered = filteredCustomers.find((c) => c.key === selectedCustomerKey);
    if (fromFiltered) return fromFiltered;
    const fromDataset = dataset.customers.find((c) => c.key === selectedCustomerKey);
    if (fromDataset && filteredCustomers.length === 0) return fromDataset;
    return filteredCustomers[0] || dataset.customers[0] || null;
  }, [filteredCustomers, dataset.customers, selectedCustomerKey]);

  // Keep selectedCustomerKey aligned if list changed
  useEffect(() => {
    if (selectedCustomer && selectedCustomer.key !== selectedCustomerKey) {
      setSelectedCustomerKey(selectedCustomer.key);
    } else if (!selectedCustomer && selectedCustomerKey) {
      setSelectedCustomerKey('');
    }
  }, [selectedCustomer, selectedCustomerKey]);

  // Determine available invoices & repairs for the selected ONE customer
  const availableCustomerInvoices: ReminderInvoiceOption[] = useMemo(() => {
    if (!selectedCustomer) return [];
    if (activeTab === 'due_partial') {
      return selectedCustomer.dueInvoices;
    }
    if (activeTab === 'invoices') {
      return selectedCustomer.allInvoices;
    }
    return selectedCustomer.dueInvoices.length > 0
      ? selectedCustomer.dueInvoices
      : selectedCustomer.allInvoices;
  }, [selectedCustomer, activeTab]);

  const availableReadyRepairs: ReminderRepairOption[] = useMemo(
    () => (selectedCustomer ? selectedCustomer.readyRepairs : []),
    [selectedCustomer]
  );

  // Resolve currently selected ONE invoice
  const selectedInvoice: ReminderInvoiceOption | null = useMemo(() => {
    if (!selectedCustomer || availableCustomerInvoices.length === 0) return null;
    const match = availableCustomerInvoices.find(
      (inv) => inv.id === selectedInvoiceId || inv.invoiceNumber === selectedInvoiceId
    );
    return match || availableCustomerInvoices[0] || null;
  }, [selectedCustomer, availableCustomerInvoices, selectedInvoiceId]);

  // Resolve currently selected ONE ready repair ticket
  const selectedRepair: ReminderRepairOption | null = useMemo(() => {
    if (!selectedCustomer || availableReadyRepairs.length === 0) return null;
    const match = availableReadyRepairs.find(
      (rep) => rep.id === selectedRepairId || rep.ticketNumber === selectedRepairId
    );
    return match || availableReadyRepairs[0] || null;
  }, [selectedCustomer, availableReadyRepairs, selectedRepairId]);

  // Effective Shop ID for settings, templates, and plan permission checks
  const effectiveShopId = useMemo(() => {
    if (selectedCustomer?.shopId) return selectedCustomer.shopId;
    if (activeShopId && activeShopId !== 'all') return activeShopId;
    return 'branch_1';
  }, [selectedCustomer, activeShopId]);

  const effectiveShopSettings: StoreSettings = useMemo(
    () => storage.getShopSettings(effectiveShopId),
    [storage, effectiveShopId, state.branches, state.settings]
  );

  const savedCustomTemplates: ReminderCustomTemplate[] = useMemo(() => {
    void refreshTick;
    return storage.getReminderTemplates(effectiveShopId);
  }, [storage, effectiveShopId, refreshTick, state.reminder_templates]);

  // Permission & WhatsApp Capability checks (respects Part 2 Subscription Plan + Overrides)
  const allowNormalWhatsAppText = storage.hasFeatureAccess(
    'whatsapp.normal_text',
    effectiveShopId
  );
  const allowSendInvoiceWhatsApp = storage.hasFeatureAccess(
    'whatsapp.send_invoice',
    effectiveShopId
  );
  const allowCloudApi = storage.hasFeatureAccess(
    'special.whatsapp_cloud_api',
    effectiveShopId
  );
  const allowCtrlVPng = storage.hasFeatureAccess('whatsapp.ctrl_v_png', effectiveShopId);
  const allowPdfAttachment = storage.hasFeatureAccess(
    'whatsapp.pdf_image_attachment',
    effectiveShopId
  );
  const allowAutoBackendWhatsApp = storage.hasFeatureAccess(
    'special.auto_backend_whatsapp',
    effectiveShopId
  );
  const waConnection = useMemo(
    () => getShopWhatsAppConnection(effectiveShopSettings, effectiveShopId),
    [effectiveShopSettings, effectiveShopId]
  );

  // Build dynamic variable dictionary for the active customer + single invoice/repair
  const variableValues = useMemo(
    () =>
      buildReminderVariableValues({
        customer: selectedCustomer,
        invoice: selectedInvoice,
        repair: selectedRepair,
        shopSettings: effectiveShopSettings,
      }),
    [selectedCustomer, selectedInvoice, selectedRepair, effectiveShopSettings]
  );

  // Automatically select smart default template when tab switches (only between built-in defaults if user hasn't picked a custom template)
  const handleTabChange = (nextTab: ReminderHubTab) => {
    setActiveTab(nextTab);
    setDispatchStatus(null);
    if (nextTab === 'due_partial') {
      const tpl = BUILTIN_REMINDER_TEMPLATES.find((t) => t.id === 'builtin_due_partial')!;
      setActiveTemplateId(tpl.id);
      setActiveTemplateBody(tpl.body);
    } else if (nextTab === 'repairs') {
      const tpl = BUILTIN_REMINDER_TEMPLATES.find((t) => t.id === 'builtin_repair_ready')!;
      setActiveTemplateId(tpl.id);
      setActiveTemplateBody(tpl.body);
    } else if (nextTab === 'invoices') {
      const tpl = BUILTIN_REMINDER_TEMPLATES.find((t) => t.id === 'builtin_invoice_thank_you')!;
      setActiveTemplateId(tpl.id);
      setActiveTemplateBody(tpl.body);
    }
  };

  // Select a single customer cleanly
  const handleSelectCustomer = (customer: ReminderCustomerEntry) => {
    setSelectedCustomerKey(customer.key);
    setManualPhoneInput('');
    setDispatchStatus(null);
    const defaultInv =
      activeTab === 'due_partial'
        ? customer.dueInvoices[0]
        : customer.dueInvoices[0] || customer.allInvoices[0];
    setSelectedInvoiceId(defaultInv?.id || '');
    setSelectedRepairId(customer.readyRepairs[0]?.id || '');
  };

  // Re-compose personalized text whenever customer, single invoice/repair, or active template changes
  useEffect(() => {
    const resolved = resolveReminderVariables(activeTemplateBody, variableValues);
    setComposerText(resolved);
  }, [activeTemplateBody, variableValues]);

  // Effective recipient phone: saved customer phone takes priority, otherwise optional one-off input
  const effectiveRawPhone = useMemo(() => {
    if (selectedCustomer?.hasValidPhone && selectedCustomer.customerPhone) {
      return selectedCustomer.customerPhone;
    }
    if (manualPhoneInput.trim()) {
      return manualPhoneInput.trim();
    }
    return selectedCustomer?.customerPhone || '';
  }, [selectedCustomer, manualPhoneInput]);

  const normalizedRecipient = useMemo(
    () => normalizeWhatsAppNumber(effectiveRawPhone),
    [effectiveRawPhone]
  );

  // Duplicate-click prevention guard
  const acquireDispatchGuard = (): boolean => {
    const now = Date.now();
    if (isDispatching || now - lastClickAtRef.current < 800) {
      return false;
    }
    lastClickAtRef.current = now;
    return true;
  };

  const handleSelectTemplate = (id: string, body: string) => {
    setActiveTemplateId(id);
    setActiveTemplateBody(body);
    setDispatchStatus(null);
  };

  const handleInsertVariableIntoComposer = (token: string) => {
    const resolvedTokenValue = resolveReminderVariables(token, variableValues);
    const el = composerRef.current;
    if (!el) {
      setComposerText((prev) => (prev ? `${prev} ${resolvedTokenValue}` : resolvedTokenValue));
      return;
    }
    const start = el.selectionStart ?? composerText.length;
    const end = el.selectionEnd ?? composerText.length;
    const next =
      composerText.slice(0, start) + resolvedTokenValue + composerText.slice(end);
    setComposerText(next);
    setTimeout(() => {
      el.focus();
      const pos = start + resolvedTokenValue.length;
      el.setSelectionRange(pos, pos);
    }, 0);
  };

  const handleInsertVariableIntoTemplateForm = (token: string) => {
    const el = templateBodyRef.current;
    if (!el) {
      setTemplateFormBody((prev) => (prev ? `${prev} ${token}` : token));
      return;
    }
    const start = el.selectionStart ?? templateFormBody.length;
    const end = el.selectionEnd ?? templateFormBody.length;
    const next =
      templateFormBody.slice(0, start) + token + templateFormBody.slice(end);
    setTemplateFormBody(next);
    setTimeout(() => {
      el.focus();
      const pos = start + token.length;
      el.setSelectionRange(pos, pos);
    }, 0);
  };

  const openNewCustomTemplateForm = () => {
    setEditingTemplateId(null);
    setTemplateFormName('');
    setTemplateFormCategory('custom');
    setTemplateFormBody(composerText || activeTemplateBody);
    setTemplateFormError(null);
    setTemplateEditorOpen(true);
  };

  const openEditCustomTemplateForm = (tpl: ReminderCustomTemplate) => {
    setEditingTemplateId(tpl.id);
    setTemplateFormName(tpl.name);
    setTemplateFormCategory(tpl.category);
    setTemplateFormBody(tpl.body);
    setTemplateFormError(null);
    setTemplateEditorOpen(true);
  };

  const handleSaveCustomTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    setTemplateFormError(null);
    if (editingTemplateId) {
      const res = storage.updateReminderTemplate(editingTemplateId, {
        name: templateFormName,
        category: templateFormCategory,
        body: templateFormBody,
      });
      if (!res.success || !res.template) {
        setTemplateFormError(res.error || 'Unable to update custom template.');
        return;
      }
      setActiveTemplateId(res.template.id);
      setActiveTemplateBody(res.template.body);
      setTemplateEditorOpen(false);
      setDispatchStatus({
        type: 'success',
        message: `Updated custom template "${res.template.name}".`,
      });
    } else {
      const res = storage.createReminderTemplate({
        shopId: effectiveShopId,
        name: templateFormName,
        category: templateFormCategory,
        body: templateFormBody,
      });
      if (!res.success || !res.template) {
        setTemplateFormError(res.error || 'Unable to save custom template.');
        return;
      }
      setActiveTemplateId(res.template.id);
      setActiveTemplateBody(res.template.body);
      setTemplateEditorOpen(false);
      setDispatchStatus({
        type: 'success',
        message: `Saved new custom template "${res.template.name}" for this shop.`,
      });
    }
  };

  const handleDeleteCustomTemplate = (tpl: ReminderCustomTemplate) => {
    const res = storage.deleteReminderTemplate(tpl.id);
    if (!res.success) {
      setDispatchStatus({
        type: 'error',
        message: res.error || 'Failed to delete template.',
      });
      return;
    }
    if (activeTemplateId === tpl.id) {
      const fallback = BUILTIN_REMINDER_TEMPLATES[0];
      setActiveTemplateId(fallback.id);
      setActiveTemplateBody(fallback.body);
    }
    setDispatchStatus({
      type: 'info',
      message: `Deleted custom template "${tpl.name}".`,
    });
  };

  const handleSendPcWhatsApp = () => {
    if (!allowNormalWhatsAppText) {
      setDispatchStatus({
        type: 'error',
        message: 'Normal WhatsApp Text Messaging is disabled on this shop subscription plan.',
      });
      return;
    }
    if (!acquireDispatchGuard()) return;
    setIsDispatching(true);
    try {
      const result = dispatchReminderViaPcWhatsApp(effectiveRawPhone, composerText);
      setDispatchStatus({
        type: result.ok ? 'info' : 'error',
        message: result.notice,
      });
    } finally {
      setTimeout(() => setIsDispatching(false), 350);
    }
  };

  const handleOpenWhatsAppWeb = () => {
    if (!allowNormalWhatsAppText) {
      setDispatchStatus({
        type: 'error',
        message: 'Normal WhatsApp Text Messaging is disabled on this shop subscription plan.',
      });
      return;
    }
    if (!acquireDispatchGuard()) return;
    setIsDispatching(true);
    try {
      const result = dispatchReminderViaWhatsAppWeb(effectiveRawPhone, composerText);
      setDispatchStatus({
        type: result.ok ? 'info' : 'error',
        message: result.notice,
      });
    } finally {
      setTimeout(() => setIsDispatching(false), 350);
    }
  };

  const handleCopyText = async () => {
    const cleanMsg = composerText.trim();
    if (!cleanMsg) {
      setDispatchStatus({ type: 'error', message: 'Composer message is empty.' });
      return;
    }
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(cleanMsg);
      } else {
        const ta = document.createElement('textarea');
        ta.value = cleanMsg;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedNotice(true);
      setDispatchStatus({
        type: 'success',
        message: 'Reminder message copied to clipboard (ready to paste into SMS or WhatsApp).',
      });
      setTimeout(() => setCopiedNotice(false), 2200);
    } catch {
      setDispatchStatus({
        type: 'error',
        message: 'Clipboard permission denied by browser. Please select and copy text manually.',
      });
    }
  };

  const handleSendViaCloudApi = async () => {
    if (!allowCloudApi || !waConnection.hasApiCredentials) {
      setDispatchStatus({
        type: 'error',
        message: 'Official Meta WhatsApp Cloud API is not enabled or configured for this shop.',
      });
      return;
    }
    if (!acquireDispatchGuard()) return;
    setIsDispatching(true);
    try {
      const res = await dispatchReminderViaCloudApiText({
        rawPhone: effectiveRawPhone,
        message: composerText,
        settings: effectiveShopSettings,
      });
      setDispatchStatus({
        type: res.ok ? 'success' : 'error',
        message: res.notice,
      });
    } finally {
      setIsDispatching(false);
    }
  };

  const buildCustomerReminderStatement = (
    customer: ReminderCustomerEntry,
    captionText: string,
    invoiceOpt?: ReminderInvoiceOption | null,
    repairOpt?: ReminderRepairOption | null
  ): ReminderStatementImagePayload => {
    const refInvoices =
      customer.dueInvoices.length > 0 ? customer.dueInvoices : customer.allInvoices.slice(0, 5);
    const docSeed =
      invoiceOpt?.invoiceNumber ||
      repairOpt?.ticketNumber ||
      customer.latestInvoiceNumber ||
      customer.latestRepairTicketNumber ||
      customer.customerId?.slice(-6) ||
      'NOTICE';
    return {
      docNumber: `REM-${docSeed}`,
      title:
        customer.totalOutstandingDue > 0.0001
          ? 'PAYMENT DUE REMINDER / تذكير بدفع المستحقات'
          : 'CUSTOMER REMINDER NOTICE / إشعار تذكير للعميل',
      customerName: customer.customerName,
      customerPhone: customer.customerPhone,
      messageText: captionText,
      outstandingDue: customer.totalOutstandingDue,
      warrantyPeriod: invoiceOpt?.warrantyPeriod || repairOpt?.warrantyPeriod || '',
      pendingInvoices: refInvoices.map((inv) => ({
        invoiceNumber: inv.invoiceNumber,
        date: inv.invoiceDate,
        total: inv.grandTotal,
        paid: inv.paidAmount,
        due: inv.dueAmount,
      })),
    };
  };

  const handleQuickSentReminder = async (opts: {
    key: string;
    customer: ReminderCustomerEntry;
    invoiceOpt?: ReminderInvoiceOption | null;
    repairOpt?: ReminderRepairOption | null;
    overridePhone?: string;
    customCaption?: string;
    preferRepair?: boolean;
    preferStatement?: boolean;
  }) => {
    const targetShopId = opts.customer.shopId || effectiveShopId;
    const canSendInvoice = storage.hasFeatureAccess('whatsapp.send_invoice', targetShopId);
    if (!canSendInvoice) {
      const msg = 'Sending Invoices on WhatsApp is disabled on this shop subscription plan.';
      setDispatchStatus({ type: 'error', message: msg });
      emitWhatsAppToast('error', msg);
      return;
    }

    const rawPhone =
      opts.overridePhone !== undefined
        ? opts.overridePhone
        : opts.customer.customerPhone || effectiveRawPhone;
    const phoneCheck = normalizeWhatsAppNumber(rawPhone);
    if (!phoneCheck.isValid) {
      const msg =
        phoneCheck.errorMessage ||
        `Enter a valid WhatsApp phone number for ${opts.customer.customerName}.`;
      setDispatchStatus({ type: 'error', message: msg });
      emitWhatsAppToast('error', msg);
      return;
    }

    if (quickSendingKey || isDispatching) return;
    setQuickSendingKey(opts.key);
    try {
      const shopSettings = storage.getShopSettings(targetShopId);
      const useStatement = Boolean(opts.preferStatement);
      const targetRepair: RepairTicket | null =
        !useStatement &&
        opts.repairOpt?.repairTicket &&
        (opts.preferRepair || !opts.invoiceOpt?.saleRecord)
          ? opts.repairOpt.repairTicket
          : null;
      const targetSale: Sale | null =
        !useStatement && !targetRepair && opts.invoiceOpt?.saleRecord
          ? opts.invoiceOpt.saleRecord
          : null;

      const resolvedVars = buildReminderVariableValues({
        customer: opts.customer,
        invoice: opts.invoiceOpt || null,
        repair: opts.repairOpt || null,
        shopSettings,
      });
      const caption =
        opts.customCaption !== undefined
          ? opts.customCaption.trim()
          : resolveReminderVariables(activeTemplateBody, resolvedVars).trim();

      const statementPayload =
        !targetSale && !targetRepair
          ? buildCustomerReminderStatement(
              opts.customer,
              caption,
              opts.invoiceOpt || null,
              opts.repairOpt || null
            )
          : null;

      const rawMethod = (targetSale?.paymentMethod || targetRepair?.paymentMethod || 'cash') as string;
      const payInfo = PAYMENT_LABEL_MAP[rawMethod] || PAYMENT_LABEL_MAP.cash;
      const rawDate =
        targetSale?.date ||
        targetSale?.createdAt ||
        targetRepair?.completedDate ||
        targetRepair?.receivedDate ||
        opts.invoiceOpt?.invoiceDate ||
        opts.repairOpt?.completedDate ||
        new Date().toISOString();
      const datePart = rawDate.slice(0, 10);
      const timePart = formatTime12h(rawDate);

      const res = await executeOneClickWhatsAppSend({
        sale: targetSale,
        repairTicket: targetRepair,
        reminderStatement: statementPayload,
        settings: shopSettings,
        customerInfo: opts.customer.customerRecord || null,
        customersList: liveSnapshot.customers || [],
        salesList: liveSnapshot.sales || [],
        salesmenList: liveSnapshot.salesmen || [],
        format: 'a4',
        invoiceDateTime: {
          date: datePart,
          time: timePart,
          full: `${datePart} ${timePart}`,
        },
        paymentInfo: payInfo,
        overridePhone: phoneCheck.normalizedPhone,
        customCaption: caption,
        shopId: targetShopId,
        silentBackgroundOnly: false,
        requireBackendSend: true,
      });

      if (res.status === 'sent' && res.record) {
        emitWhatsAppToast('success', 'WhatsApp Sent Successfully');
        setDispatchStatus({
          type: 'success',
          message:
            res.record.deliveryMode === 'desktop_qr_silent'
              ? `Quick Sent PNG silently to ${res.record.recipientDisplay} (${res.record.docNumber}).`
              : `WhatsApp opened for ${res.record.recipientDisplay} (${res.record.docNumber}) with PNG ready.`,
        });
      } else {
        const errMsg = res.errorMessage || 'WhatsApp Send Failed';
        emitWhatsAppToast('error', errMsg);
        setDispatchStatus({ type: 'error', message: errMsg });
      }
    } catch {
      emitWhatsAppToast('error', 'WhatsApp Send Failed');
      setDispatchStatus({ type: 'error', message: 'WhatsApp Send Failed' });
    } finally {
      setQuickSendingKey(null);
    }
  };

  const handleSendAttachedInvoiceOrRepair = async () => {
    if (!allowSendInvoiceWhatsApp) {
      setDispatchStatus({
        type: 'error',
        message: 'Sending Invoices on WhatsApp is disabled on this shop subscription plan.',
      });
      return;
    }
    if (!normalizedRecipient.isValid) {
      setDispatchStatus({
        type: 'error',
        message:
          normalizedRecipient.errorMessage ||
          'Enter a valid customer WhatsApp phone number before sending invoice.',
      });
      return;
    }
    if (!acquireDispatchGuard()) return;

    const targetSale: Sale | null = selectedInvoice?.saleRecord || null;
    const targetRepair = !targetSale && selectedRepair ? selectedRepair.repairTicket : null;
    if (!targetSale && !targetRepair) {
      setDispatchStatus({
        type: 'error',
        message: 'Select a customer invoice or ready repair ticket first to attach PDF / PNG.',
      });
      return;
    }

    setIsDispatching(true);
    try {
      const rawMethod = (targetSale?.paymentMethod || targetRepair?.paymentMethod || 'cash') as string;
      const payInfo = PAYMENT_LABEL_MAP[rawMethod] || PAYMENT_LABEL_MAP.cash;
      const rawDate =
        targetSale?.date ||
        targetSale?.createdAt ||
        targetRepair?.completedDate ||
        targetRepair?.receivedDate ||
        new Date().toISOString();
      const datePart = rawDate.slice(0, 10);
      const timePart = formatTime12h(rawDate);

      const res = await executeOneClickWhatsAppSend({
        sale: targetSale,
        repairTicket: targetRepair,
        settings: effectiveShopSettings,
        customerInfo: selectedCustomer?.customerRecord || null,
        customersList: liveSnapshot.customers || [],
        salesList: liveSnapshot.sales || [],
        salesmenList: liveSnapshot.salesmen || [],
        format: 'a4',
        invoiceDateTime: {
          date: datePart,
          time: timePart,
          full: `${datePart} ${timePart}`,
        },
        paymentInfo: payInfo,
        overridePhone: normalizedRecipient.normalizedPhone,
        shopId: effectiveShopId,
      });

      if (res.status === 'sent' && res.record) {
        const parts: string[] = [];
        if (res.record.imageCopiedToClipboard) {
          parts.push('Invoice PNG copied to clipboard (press Ctrl+V in WhatsApp)');
        }
        if (res.record.pdfSizeBytes > 0) {
          parts.push('A4 PDF prepared');
        }
        setDispatchStatus({
          type: 'info',
          message: `WhatsApp opened for ${res.record.recipientDisplay} (${res.record.docNumber})${
            parts.length > 0 ? ` — ${parts.join(' & ')}` : ''
          }. Review and press Send inside WhatsApp.`,
        });
      } else {
        setDispatchStatus({
          type: 'error',
          message: res.errorMessage || 'Could not prepare invoice attachment for WhatsApp.',
        });
      }
    } finally {
      setIsDispatching(false);
    }
  };

  const charCount = composerText.length;
  const smsSegments = charCount === 0 ? 0 : Math.ceil(charCount / 160);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 px-5 py-4 shadow-2xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <BellRing className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-slate-900 tracking-tight leading-tight">
              Customer WhatsApp &amp; SMS Reminder Hub
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Select one customer at a time to send due balance follow-ups, ready-for-pickup repair alerts, or personalized messages.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700">
            <User className="w-3.5 h-3.5 text-blue-600" />
            <span>Single-Customer Mode</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setRefreshTick((t) => t + 1);
              setDispatchStatus({
                type: 'info',
                message: 'Refreshed live balances, invoices, and Ready-for-Pickup repairs.',
              });
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 text-xs font-bold transition-colors whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh Live Records</span>
          </button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT PANEL: Single-Select Customer Selection + Individual Record Selector */}
        <section className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col">
          <div className="p-4 border-b border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                1. Select One Customer
              </h2>
              <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                {filteredCustomers.length} shown
              </span>
            </div>

            {/* Customer Search */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search customer, phone, invoice # or repair #..."
                className="w-full pl-9 pr-8 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label="Clear customer search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* 4 Category Tabs with Live Counts */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-1.5">
              {visibleTabs.map((tab) => {
                const isActive = activeTab === tab.id;
                const count = dataset.tabCounts[tab.id] || 0;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleTabChange(tab.id)}
                    className={`flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-semibold border transition-all whitespace-nowrap ${
                      isActive
                        ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <span className="truncate">{tab.label}</span>
                    <span
                      className={`ml-1.5 px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-white text-slate-600 border border-slate-200'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Single-Select Customer Directory List */}
          <div className="max-h-[340px] overflow-y-auto divide-y divide-slate-100">
            {filteredCustomers.length === 0 ? (
              <div className="p-8 text-center">
                <User className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <div className="text-xs font-bold text-slate-700">
                  No matching customers found
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  {activeTab === 'due_partial'
                    ? 'No customers currently have unpaid or partially paid invoices.'
                    : activeTab === 'repairs'
                    ? 'No repairs are currently marked "Ready for Pickup".'
                    : 'Try clearing the search box or switching category tabs.'}
                </p>
              </div>
            ) : (
              filteredCustomers.map((customer) => {
                const isSelected = selectedCustomer?.key === customer.key;
                const rowKey = `cust_${customer.key}`;
                const rowInv =
                  activeTab === 'due_partial'
                    ? customer.dueInvoices[0] || null
                    : customer.dueInvoices[0] || customer.allInvoices[0] || null;
                const rowRep = customer.readyRepairs[0] || null;
                return (
                  <div
                    key={customer.key}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleSelectCustomer(customer)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleSelectCustomer(customer);
                      }
                    }}
                    className={`w-full text-left px-4 py-3 transition-colors flex items-start justify-between gap-3 cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50/80 border-l-4 border-l-blue-600'
                        : 'hover:bg-slate-50 border-l-4 border-l-transparent'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-xs font-bold truncate ${
                            isSelected ? 'text-blue-950' : 'text-slate-900'
                          }`}
                        >
                          {customer.customerName}
                        </span>
                        {customer.dueInvoices.length > 1 && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 shrink-0 tabular-nums">
                            {customer.dueInvoices.length} Unpaid Inv
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5">
                        <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="font-mono truncate">
                          {customer.displayWhatsAppPhone}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        {customer.readyRepairs.length > 0 && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                            <Wrench className="w-2.5 h-2.5" />
                            <span>
                              {customer.latestRepairTicketNumber} (Ready)
                            </span>
                          </span>
                        )}
                        {customer.latestInvoiceNumber && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                            <FileText className="w-2.5 h-2.5" />
                            <span>{customer.latestInvoiceNumber}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      {customer.totalOutstandingDue > 0.0001 ? (
                        <div className="text-right">
                          <div className="text-[10px] font-semibold uppercase text-rose-600">
                            Due
                          </div>
                          <div className="text-xs font-extrabold text-rose-700 font-mono tabular-nums">
                            BHD {formatReminderBHD(customer.totalOutstandingDue)}
                          </div>
                        </div>
                      ) : (
                        <span className="text-[10px] font-semibold text-slate-400">
                          {customer.allInvoices.length} inv
                        </span>
                      )}

                      {allowSendInvoiceWhatsApp && allowAutoBackendWhatsApp && customer.hasValidPhone && (
                        <button
                          type="button"
                          disabled={Boolean(quickSendingKey)}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectCustomer(customer);
                            void handleQuickSentReminder({
                              key: rowKey,
                              customer,
                              invoiceOpt: rowInv,
                              repairOpt: rowRep,
                              preferRepair: activeTab === 'repairs',
                              preferStatement:
                                activeTab === 'due_partial' && customer.dueInvoices.length > 1,
                            });
                          }}
                          className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:opacity-60 text-white font-semibold rounded-lg text-[10px] shadow-2xs cursor-pointer inline-flex items-center gap-1 transition-all active:scale-95 whitespace-nowrap"
                          title={`Quick Sent PNG + reminder to ${customer.customerName}`}
                        >
                          <MessageCircle className="w-3 h-3 fill-current shrink-0" />
                          <span>{quickSendingKey === rowKey ? 'Sending...' : 'Quick Sent'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Individual Invoice & Ready-Repair Record Picker for Selected Customer */}
          {selectedCustomer &&
            (availableCustomerInvoices.length > 0 ||
              availableReadyRepairs.length > 0) && (
              <div className="border-t border-slate-200 bg-slate-50/70 p-4 space-y-3">
                {availableCustomerInvoices.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                        <Receipt className="w-3.5 h-3.5 text-blue-600" />
                        <span>
                          Select One Invoice ({availableCustomerInvoices.length})
                        </span>
                      </span>
                      {availableCustomerInvoices.length > 1 && (
                        <span className="text-[10px] font-medium text-slate-500">
                          Pick exact invoice to reference
                        </span>
                      )}
                    </div>

                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                      {availableCustomerInvoices.map((inv) => {
                        const isInvSelected = selectedInvoice?.id === inv.id;
                        const invSendKey = `inv_${inv.id}`;
                        return (
                          <div
                            key={inv.id}
                            role="button"
                            tabIndex={0}
                            onClick={() => {
                              setSelectedInvoiceId(inv.id);
                              setDispatchStatus(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setSelectedInvoiceId(inv.id);
                                setDispatchStatus(null);
                              }
                            }}
                            className={`w-full text-left p-2.5 rounded-xl border transition-all cursor-pointer ${
                              isInvSelected
                                ? 'bg-white border-blue-600 ring-1 ring-blue-600/20 shadow-2xs'
                                : 'bg-white/80 border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${
                                    isInvSelected
                                      ? 'border-blue-600 bg-blue-600'
                                      : 'border-slate-300 bg-white'
                                  }`}
                                >
                                  {isInvSelected && (
                                    <span className="w-1.5 h-1.5 rounded-full bg-white" />
                                  )}
                                </span>
                                <span className="text-xs font-bold text-slate-900 truncate">
                                  {inv.invoiceNumber}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="text-[11px] text-slate-500 font-mono">
                                  {inv.invoiceDate}
                                </span>
                                {allowSendInvoiceWhatsApp && allowAutoBackendWhatsApp && (
                                  <button
                                    type="button"
                                    disabled={Boolean(quickSendingKey)}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedInvoiceId(inv.id);
                                      void handleQuickSentReminder({
                                        key: invSendKey,
                                        customer: selectedCustomer,
                                        invoiceOpt: inv,
                                        repairOpt: selectedRepair,
                                        overridePhone: normalizedRecipient.isValid
                                          ? normalizedRecipient.normalizedPhone
                                          : selectedCustomer.customerPhone,
                                        customCaption: isInvSelected ? composerText : undefined,
                                      });
                                    }}
                                    className="px-2 py-0.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:opacity-60 text-white font-semibold rounded-md text-[10px] shadow-2xs cursor-pointer inline-flex items-center gap-1 transition-all active:scale-95"
                                    title={`Quick Sent Invoice ${inv.invoiceNumber} PNG`}
                                  >
                                    <MessageCircle className="w-2.5 h-2.5 fill-current shrink-0" />
                                    <span>
                                      {quickSendingKey === invSendKey ? 'Sending...' : 'Quick Sent'}
                                    </span>
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="grid grid-cols-3 gap-2 mt-2 pt-2 border-t border-slate-100 text-[11px]">
                              <div>
                                <div className="text-slate-400 text-[10px]">Total</div>
                                <div className="font-semibold text-slate-800 font-mono tabular-nums">
                                  BHD {formatReminderBHD(inv.grandTotal)}
                                </div>
                              </div>
                              <div>
                                <div className="text-slate-400 text-[10px]">Paid</div>
                                <div className="font-semibold text-emerald-700 font-mono tabular-nums">
                                  BHD {formatReminderBHD(inv.paidAmount)}
                                </div>
                              </div>
                              <div className="text-right">
                                <div className="text-slate-400 text-[10px]">Remaining Due</div>
                                <div
                                  className={`font-bold font-mono tabular-nums ${
                                    inv.dueAmount > 0.0001
                                      ? 'text-rose-700'
                                      : 'text-emerald-700'
                                  }`}
                                >
                                  BHD {formatReminderBHD(inv.dueAmount)}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {availableReadyRepairs.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                        <Wrench className="w-3.5 h-3.5 text-emerald-600" />
                        <span>
                          Ready for Pickup Repairs ({availableReadyRepairs.length})
                        </span>
                      </span>
                    </div>

                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                      {availableReadyRepairs.map((rep) => {
                        const isRepSelected = selectedRepair?.id === rep.id;
                        const repSendKey = `rep_${rep.id}`;
                        return (
                          <div
                            key={rep.id}
                            role="button"
                            tabIndex={0}
                            onClick={() => {
                              setSelectedRepairId(rep.id);
                              setDispatchStatus(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setSelectedRepairId(rep.id);
                                setDispatchStatus(null);
                              }
                            }}
                            className={`w-full text-left p-2.5 rounded-xl border transition-all cursor-pointer ${
                              isRepSelected
                                ? 'bg-white border-emerald-600 ring-1 ring-emerald-600/20 shadow-2xs'
                                : 'bg-white/80 border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${
                                    isRepSelected
                                      ? 'border-emerald-600 bg-emerald-600'
                                      : 'border-slate-300 bg-white'
                                  }`}
                                >
                                  {isRepSelected && (
                                    <span className="w-1.5 h-1.5 rounded-full bg-white" />
                                  )}
                                </span>
                                <span className="text-xs font-bold text-slate-900 truncate">
                                  {rep.ticketNumber}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800">
                                  Ready for Pickup
                                </span>
                                {allowSendInvoiceWhatsApp && allowAutoBackendWhatsApp && (
                                  <button
                                    type="button"
                                    disabled={Boolean(quickSendingKey)}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedRepairId(rep.id);
                                      void handleQuickSentReminder({
                                        key: repSendKey,
                                        customer: selectedCustomer,
                                        invoiceOpt: selectedInvoice,
                                        repairOpt: rep,
                                        overridePhone: normalizedRecipient.isValid
                                          ? normalizedRecipient.normalizedPhone
                                          : selectedCustomer.customerPhone,
                                        customCaption: isRepSelected ? composerText : undefined,
                                        preferRepair: true,
                                      });
                                    }}
                                    className="px-2 py-0.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:opacity-60 text-white font-semibold rounded-md text-[10px] shadow-2xs cursor-pointer inline-flex items-center gap-1 transition-all active:scale-95"
                                    title={`Quick Sent Repair ${rep.ticketNumber} PNG`}
                                  >
                                    <MessageCircle className="w-2.5 h-2.5 fill-current shrink-0" />
                                    <span>
                                      {quickSendingKey === repSendKey ? 'Sending...' : 'Quick Sent'}
                                    </span>
                                  </button>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center justify-between gap-2 mt-1.5 text-[11px] text-slate-600">
                              <span className="truncate font-medium">{rep.deviceName}</span>
                              {rep.balanceDue > 0.0001 && (
                                <span className="font-mono font-bold text-rose-700 tabular-nums shrink-0">
                                  Due BHD {formatReminderBHD(rep.balanceDue)}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
        </section>

        {/* RIGHT PANEL: Message Composer, Templates, Preview & Single-Recipient Send Controls */}
        <section className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          {!selectedCustomer ? (
            <div className="p-12 text-center">
              <MessageSquare className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <h3 className="text-sm font-bold text-slate-800">No Customer Selected</h3>
              <p className="text-xs text-slate-500 mt-1">
                Select one customer on the left panel to personalize and send a reminder.
              </p>
            </div>
          ) : (
            <div className="p-5 space-y-4">
              {/* Pre-Sending Verification Header */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    2. Recipient Verification (Single Customer)
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-extrabold text-slate-900">
                      {selectedCustomer.customerName}
                    </span>
                    {normalizedRecipient.isValid ? (
                      <span className="inline-flex items-center gap-1 text-xs font-mono font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-lg">
                        <Phone className="w-3 h-3" />
                        {normalizedRecipient.displayPhone}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-lg">
                        <AlertTriangle className="w-3 h-3" />
                        Phone missing
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                    {selectedInvoice && (
                      <span>
                        Invoice <strong>{selectedInvoice.invoiceNumber}</strong> • Due{' '}
                        <strong className="text-rose-700 font-mono tabular-nums">
                          BHD {formatReminderBHD(selectedInvoice.dueAmount)}
                        </strong>
                      </span>
                    )}
                    {selectedRepair && (
                      <span>
                        {selectedInvoice ? '• ' : ''}Ticket{' '}
                        <strong>{selectedRepair.ticketNumber}</strong> ({selectedRepair.deviceName})
                      </span>
                    )}
                  </div>
                </div>

                {!selectedCustomer.hasValidPhone && (
                  <div className="sm:w-56 shrink-0">
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Enter Phone for Dispatch
                    </label>
                    <input
                      type="tel"
                      value={manualPhoneInput}
                      onChange={(e) => setManualPhoneInput(e.target.value)}
                      placeholder="e.g. 33112233 or +973..."
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-amber-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>
                )}
              </div>

              {/* Templates Selector: Pre-Built + Shop Custom Templates */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                    <span>3. Message Templates</span>
                  </span>

                  {canManageTemplates && (
                    <button
                      type="button"
                      onClick={openNewCustomTemplateForm}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold transition-colors whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>New Custom Template</span>
                    </button>
                  )}
                </div>

                {/* 5 Pre-Built Templates */}
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
                  {BUILTIN_REMINDER_TEMPLATES.map((tpl) => {
                    const isSelected = activeTemplateId === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => handleSelectTemplate(tpl.id, tpl.body)}
                        className={`text-left px-3 py-2 rounded-xl border transition-all ${
                          isSelected
                            ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                            : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
                        }`}
                      >
                        <div className="text-xs font-bold leading-snug line-clamp-1">
                          {tpl.name}
                        </div>
                        <div
                          className={`text-[10px] mt-0.5 line-clamp-1 ${
                            isSelected ? 'text-blue-100' : 'text-slate-500'
                          }`}
                        >
                          {tpl.description}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Saved Per-Shop Custom Templates */}
                {savedCustomTemplates.length > 0 && (
                  <div className="pt-1 space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Shop Saved Custom Templates ({savedCustomTemplates.length})
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {savedCustomTemplates.map((tpl) => {
                        const isSelected = activeTemplateId === tpl.id;
                        return (
                          <div
                            key={tpl.id}
                            className={`inline-flex items-center rounded-xl border transition-all ${
                              isSelected
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-white text-slate-800 border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => handleSelectTemplate(tpl.id, tpl.body)}
                              className="px-3 py-1.5 text-xs font-semibold text-left"
                            >
                              {tpl.name}
                            </button>
                            {canManageTemplates && (
                              <div
                                className={`flex items-center pr-1.5 border-l ${
                                  isSelected ? 'border-indigo-500' : 'border-slate-200'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => openEditCustomTemplateForm(tpl)}
                                  className={`p-1 rounded hover:bg-black/10 ${
                                    isSelected ? 'text-indigo-100 hover:text-white' : 'text-slate-500 hover:text-slate-900'
                                  }`}
                                  title="Edit custom template"
                                >
                                  <Edit3 className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCustomTemplate(tpl)}
                                  className={`p-1 rounded hover:bg-black/10 ${
                                    isSelected ? 'text-indigo-100 hover:text-white' : 'text-rose-500 hover:text-rose-700'
                                  }`}
                                  title="Delete custom template"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Shop Admin Custom Template Builder Drawer */}
                {templateEditorOpen && canManageTemplates && (
                  <form
                    onSubmit={handleSaveCustomTemplate}
                    className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-extrabold text-indigo-950">
                        {editingTemplateId ? 'Edit Custom Template' : 'Create Shop Custom Template'}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setTemplateEditorOpen(false)}
                        className="text-slate-400 hover:text-slate-700 p-1"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {templateFormError && (
                      <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                        {templateFormError}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Template Name *
                        </label>
                        <input
                          type="text"
                          value={templateFormName}
                          onChange={(e) => setTemplateFormName(e.target.value)}
                          placeholder="e.g. Friendly Friday Due Reminder"
                          className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Category
                        </label>
                        <select
                          value={templateFormCategory}
                          onChange={(e) =>
                            setTemplateFormCategory(e.target.value as ReminderTemplateCategory)
                          }
                          className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                        >
                          <option value="custom">Custom Template</option>
                          <option value="due_partial">Due / Partial Payment</option>
                          <option value="repair_ready">Repair Ready</option>
                          <option value="invoice_thank_you">Invoice &amp; Warranty</option>
                          <option value="promo_stock">New Stock &amp; Promo</option>
                          <option value="greetings">Festival &amp; Greetings</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-bold text-slate-700">
                          Click Variable to Insert Placeholder:
                        </label>
                      </div>
                      <div className="flex flex-wrap gap-1 mb-2">
                        {REMINDER_DYNAMIC_VARIABLES.map((v) => (
                          <button
                            key={v.token}
                            type="button"
                            onClick={() => handleInsertVariableIntoTemplateForm(v.token)}
                            className="px-2 py-0.5 rounded bg-white hover:bg-indigo-100 border border-indigo-200 text-[10px] font-mono font-semibold text-indigo-900 transition-colors"
                          >
                            {v.token}
                          </button>
                        ))}
                      </div>
                      <textarea
                        ref={templateBodyRef}
                        rows={5}
                        value={templateFormBody}
                        onChange={(e) => setTemplateFormBody(e.target.value)}
                        placeholder="Write template message with dynamic [Variables]..."
                        className="w-full p-2.5 text-xs bg-white border border-slate-200 rounded-xl font-sans focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                        required
                      />
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setTemplateEditorOpen(false)}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200/60"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-2xs"
                      >
                        {editingTemplateId ? 'Update Template' : 'Save Template'}
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* Editable Message Composer */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    4. Personalized Message Composer
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setComposerText(
                          resolveReminderVariables(activeTemplateBody, variableValues)
                        )
                      }
                      className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 hover:underline"
                    >
                      Reset to Template
                    </button>
                    <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                      {charCount} chars{smsSegments > 0 ? ` • ${smsSegments} SMS` : ''}
                    </span>
                  </div>
                </div>

                {/* Clickable Dynamic Field Chips for Composer */}
                <div className="flex flex-wrap gap-1">
                  {REMINDER_DYNAMIC_VARIABLES.map((v) => (
                    <button
                      key={v.token}
                      type="button"
                      onClick={() => handleInsertVariableIntoComposer(v.token)}
                      title={`Insert live ${v.label}`}
                      className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 text-[10px] font-semibold text-slate-700 hover:text-blue-800 transition-colors"
                    >
                      + {v.label}
                    </button>
                  ))}
                </div>

                <textarea
                  ref={composerRef}
                  rows={7}
                  value={composerText}
                  onChange={(e) => setComposerText(e.target.value)}
                  placeholder="Type or customize your message for this customer..."
                  className="w-full p-3.5 text-sm leading-relaxed text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                />
              </div>

              {/* Final Message Preview */}
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-900">
                    Final Message Preview
                  </span>
                  <span className="text-[10px] font-semibold text-emerald-800">
                    Recipient: {selectedCustomer.customerName}
                  </span>
                </div>
                <pre className="whitespace-pre-wrap break-words font-sans text-xs text-slate-800 leading-relaxed">
                  {composerText.trim() || '(Empty message)'}
                </pre>
              </div>

              {/* Dispatch Status Feedback */}
              {dispatchStatus && (
                <div
                  className={`flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs font-medium ${
                    dispatchStatus.type === 'error'
                      ? 'bg-rose-50 border-rose-200 text-rose-800'
                      : dispatchStatus.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-blue-50 border-blue-200 text-blue-900'
                  }`}
                >
                  {dispatchStatus.type === 'error' ? (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  )}
                  <span>{dispatchStatus.message}</span>
                </div>
              )}

              {/* Primary Individual Send Action Bar */}
              <div className="pt-1 space-y-2.5">
                {!allowNormalWhatsAppText && (
                  <div className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                    Normal WhatsApp Text Messaging is currently disabled on this shop subscription plan. Copy Text remains available for SMS/manual messaging.
                  </div>
                )}

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  {/* Primary 1-Click Silent Backend PNG Send */}
                  <button
                    type="button"
                    disabled={Boolean(quickSendingKey) || isDispatching || !allowSendInvoiceWhatsApp || !allowAutoBackendWhatsApp}
                    onClick={() =>
                      void handleQuickSentReminder({
                        key: 'primary_action',
                        customer: selectedCustomer,
                        invoiceOpt: selectedInvoice,
                        repairOpt: selectedRepair,
                        overridePhone: normalizedRecipient.isValid
                          ? normalizedRecipient.normalizedPhone
                          : effectiveRawPhone,
                        customCaption: composerText,
                        preferRepair: activeTab === 'repairs',
                      })
                    }
                    className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-extrabold shadow-sm transition-all whitespace-nowrap cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4 fill-current shrink-0" />
                    <span>{quickSendingKey === 'primary_action' ? 'Sending PNG...' : 'Quick Sent (PNG)'}</span>
                  </button>

                  {/* Open PC WhatsApp Text */}
                  <button
                    type="button"
                    disabled={isDispatching || !allowNormalWhatsAppText}
                    onClick={handleSendPcWhatsApp}
                    className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 disabled:opacity-50 disabled:cursor-not-allowed text-emerald-900 text-xs font-extrabold transition-all whitespace-nowrap cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Send via PC WhatsApp</span>
                  </button>

                  {/* Secondary: Open WhatsApp Web */}
                  <button
                    type="button"
                    disabled={isDispatching || !allowNormalWhatsAppText}
                    onClick={handleOpenWhatsAppWeb}
                    className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold transition-all whitespace-nowrap"
                  >
                    <Globe className="w-4 h-4 text-emerald-400" />
                    <span>Open WhatsApp Web</span>
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                  </button>

                  {/* Copy Text (WhatsApp / SMS ready) */}
                  <button
                    type="button"
                    onClick={handleCopyText}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 text-xs font-bold transition-all whitespace-nowrap"
                  >
                    {copiedNotice ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-600" />
                        <span className="text-emerald-700">Copied</span>
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="w-4 h-4" />
                        <span>Copy Text</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Optional Invoice Attachment / Cloud API Direct Send when enabled */}
                <div className="flex flex-wrap items-center gap-2">
                  {allowSendInvoiceWhatsApp &&
                    (selectedInvoice?.saleRecord || selectedRepair?.repairTicket) && (
                      <button
                        type="button"
                        disabled={isDispatching}
                        onClick={handleSendAttachedInvoiceOrRepair}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 text-xs font-bold transition-colors disabled:opacity-50 whitespace-nowrap"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>
                          Attach &amp; Send {selectedInvoice?.saleRecord ? 'Invoice' : 'Repair Slip'} (
                          {[
                            allowPdfAttachment ? 'PDF' : null,
                            allowCtrlVPng ? 'Ctrl+V PNG' : null,
                          ]
                            .filter(Boolean)
                            .join(' / ') || 'Summary'}
                          )
                        </span>
                      </button>
                    )}

                  {waConnection.hasApiCredentials && allowCloudApi && (
                    <button
                      type="button"
                      disabled={isDispatching}
                      onClick={handleSendViaCloudApi}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs font-bold transition-colors disabled:opacity-50 whitespace-nowrap"
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Send Direct via Meta Cloud API</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
