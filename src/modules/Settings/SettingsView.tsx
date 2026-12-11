import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Store,
  Printer,
  Receipt,
  Save,
  CheckCircle2,
  Upload,
  Trash2,
  Image as ImageIcon,
  Building,
  Phone as PhoneIcon,
  Mail,
  Percent,
  CreditCard,
  FileText,
  AlertCircle,
  Barcode,
  RefreshCw,
  MessageCircle,
  ShieldCheck,
  Palette,
  Maximize2,
  QrCode,
  Lock,
  KeyRound,
  Shield,
  Link2,
  Copy,
  HelpCircle,
  Sparkles,
  Laptop,
  Wifi,
  LogOut,
  Loader2,
  Globe,
} from 'lucide-react';
import { useStorage } from '../../hooks/useStorage';
import {
  isDesktopApp,
  isDesktopEngineAvailable,
  probeDesktopEngine,
  getActiveEngineBaseUrl,
  getCustomEngineServerUrl,
  setCustomEngineServerUrl,
  getDesktopInfo,
  setDesktopRuntimePrefs,
  checkDesktopUpdates,
  installDesktopUpdate,
  subscribeDesktopUpdates,
  startDesktopWhatsAppQr,
  getDesktopWhatsAppStatus,
  disconnectDesktopWhatsApp,
  subscribeDesktopWhatsAppEvents,
  getDesktopEmailConfig,
  saveDesktopEmailConfig,
  testDesktopEmailConnection,
  DesktopWhatsAppStatus,
  DesktopUpdateStatus,
  DesktopRuntimeInfo,
} from '../../services/desktopBridgeService';
import {
  DEFAULT_GITHUB_REPO,
  DEFAULT_LIVE_WEB_URL,
  formatFriendlyDesktopUpdateError,
  getConfiguredGithubRepo,
  getConfiguredLiveWebUrl,
  saveConfiguredGithubRepo,
  saveConfiguredLiveWebUrl,
} from '../../config/desktopRelease';
import { pwaService } from '../../services/pwaService';
import { setUserPasscode, setShopPasscode } from '../../services/passcodeService';
import { ConfirmDeleteModal } from '../../components/common/ConfirmDeleteModal';
import { ReadOnlyShopLicenseCard } from '../../components/common/ReadOnlyShopLicenseCard';
import { AiModelSettingsPanel } from '../QuickPurchase/components/AiModelSettingsPanel';
import { normalizeAiExtractionSettings } from '../../utils/aiExtractionModels';
import type { AiExtractionSettings, StoreSettings } from '../../types';
import {
  getInvoiceThemePalette,
  getThermalLogoDimensions,
  getQrCodeDimensions,
  InvoiceThemeOption,
  ThermalLogoSizeOption,
  QrCodeSizeOption,
} from '../../utils/invoicePdfGenerator';
import { LiveThermalPrintSimulation } from './components/LiveThermalPrintSimulation';
import {
  parseWhatsAppCustomMessageParts,
  formatWhatsAppInvoiceTextMessage,
} from '../../utils/whatsappInvoiceService';
import {
  getDefaultPublicProductionOrigin,
  isWorkspaceOrProxyUrl,
  normalizePublicProductionBaseUrl,
} from '../../utils/publicInvoiceLinks';
import {
  COMMON_THERMAL_80MM_PRINTERS,
  COMMON_BARCODE_LABEL_PRINTERS,
  COMMON_A4_PRINTERS,
  DEFAULT_THERMAL_PRINTER,
  DEFAULT_BARCODE_PRINTER,
  DEFAULT_A4_PRINTER,
  getSavedThermalPrinter,
  getSavedBarcodePrinter,
  getSavedA4Printer,
  savePrinterSelectionsToStorage,
  syncLocalPrintersWithSystem,
  executeTestPrinterJob,
  getCachedDetectedPrinters,
  hasDirectDesktopPrintBridge,
  isBarcodePrinterName,
  isThermalReceiptPrinterName,
  PrinterDeviceOption,
} from '../../utils/thermalPrintService';

export const SettingsView: React.FC = () => {
  const { state, storage } = useStorage();
  const isSuper = storage.isSuperAdmin();
  const canModifySettings = storage.hasSpecialPermission('modifyShopSettings');
  const isAdmin = storage.isAdmin() || canModifySettings;
  const shops = storage.getAllShopsRaw();
  const activeShopId = storage.getActiveShopId();
  const defaultShopId =
    activeShopId === 'all'
      ? (shops.find((s) => s.isMain)?.id || shops[0]?.id || '')
      : (activeShopId || shops[0]?.id || '');

  const [selectedShopId, setSelectedShopId] = useState<string>(defaultShopId);
  const selectedShopIdRef = useRef<string>(selectedShopId);
  selectedShopIdRef.current = selectedShopId;
  const pendingDebouncedSettingsRef = useRef<Partial<StoreSettings>>({});
  const settingsDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushDebouncedSettingsUpdate = () => {
    if (settingsDebounceTimerRef.current) {
      clearTimeout(settingsDebounceTimerRef.current);
      settingsDebounceTimerRef.current = null;
    }
    const patch = pendingDebouncedSettingsRef.current;
    if (Object.keys(patch).length > 0) {
      pendingDebouncedSettingsRef.current = {};
      storage.updateSettings(patch, selectedShopIdRef.current);
    }
  };

  const scheduleDebouncedSettingsUpdate = (patch: Partial<StoreSettings>, delayMs: number = 700) => {
    pendingDebouncedSettingsRef.current = {
      ...pendingDebouncedSettingsRef.current,
      ...patch,
    };
    if (settingsDebounceTimerRef.current) {
      clearTimeout(settingsDebounceTimerRef.current);
    }
    settingsDebounceTimerRef.current = setTimeout(() => {
      flushDebouncedSettingsUpdate();
    }, delayMs);
  };

  useEffect(() => {
    return () => {
      flushDebouncedSettingsUpdate();
    };
  }, []);

  const currentShop = shops.find((s) => s.id === selectedShopId) || shops.find((s) => s.isMain) || shops[0];
  const isMainShop = Boolean(currentShop?.isMain) || selectedShopId === 'branch_1';
  const initialConfig = storage.getShopSettings(selectedShopId || undefined);

  useEffect(() => {
    if (shops.length === 0) {
      if (selectedShopId !== '') {
        setSelectedShopId('');
      }
      return;
    }
    if (!shops.some((s) => s.id === selectedShopId)) {
      const nextDefault =
        activeShopId === 'all'
          ? (shops.find((s) => s.isMain)?.id || shops[0]?.id || '')
          : (shops.find((s) => s.id === activeShopId)?.id || shops[0]?.id || '');
      if (nextDefault !== selectedShopId) {
        setSelectedShopId(nextDefault);
      }
    }
  }, [shops, selectedShopId, activeShopId]);

  const canUseCtrlVPng = storage.hasFeatureAccess('whatsapp.ctrl_v_png', selectedShopId);
  const canUseWaCustomTemplates = storage.hasFeatureAccess('whatsapp.custom_templates', selectedShopId);
  const canUseWaCloudApi = storage.hasFeatureAccess('special.whatsapp_cloud_api', selectedShopId);
  const canUseAutoBackendWhatsapp = storage.hasFeatureAccess('special.auto_backend_whatsapp', selectedShopId);
  const canUseEmailMessage = storage.hasFeatureAccess('special.email_message_pdf', selectedShopId);
  const canUsePasscodeLock = storage.hasFeatureAccess('special.custom_branding_passcode', selectedShopId);
  const canUseCustomBranding = storage.hasFeatureAccess('special.premium_invoice_themes', selectedShopId);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const qrFileInputRef = useRef<HTMLInputElement>(null);

  // Active Settings Tab State
  type SettingsTabId =
    | 'shop_details'
    | 'print_settings'
    | 'whatsapp_settings'
    | 'vat_settings'
    | 'card_fee_settings'
    | 'other_settings';

  const allowedSettingsTabs = useMemo(() => {
    const allTabs: SettingsTabId[] = [
      'shop_details',
      'print_settings',
      'whatsapp_settings',
      'vat_settings',
      'card_fee_settings',
      'other_settings',
    ];
    const filtered = allTabs.filter((t) => storage.isTabAllowed('settings', t));
    return filtered.length > 0 ? filtered : (['shop_details'] as SettingsTabId[]);
  }, [storage, state.users, state.custom_roles]);

  const [activeTab, setActiveTab] = useState<SettingsTabId>(() => {
    try {
      const hash = window.location.hash.replace('#', '').toLowerCase();
      if (hash.includes('print') && allowedSettingsTabs.includes('print_settings')) return 'print_settings';
      if (hash.includes('whatsapp') && allowedSettingsTabs.includes('whatsapp_settings')) return 'whatsapp_settings';
      if (hash.includes('vat') && allowedSettingsTabs.includes('vat_settings')) return 'vat_settings';
      if (hash.includes('card') && allowedSettingsTabs.includes('card_fee_settings')) return 'card_fee_settings';
      if ((hash.includes('passcode') || hash.includes('security') || hash.includes('other')) && allowedSettingsTabs.includes('other_settings')) return 'other_settings';
    } catch {}
    return allowedSettingsTabs[0] || 'shop_details';
  });

  useEffect(() => {
    if (!allowedSettingsTabs.includes(activeTab)) {
      setActiveTab(allowedSettingsTabs[0]);
    }
  }, [allowedSettingsTabs, activeTab]);

  // Shop Details State
  const [shopName, setShopName] = useState(
    initialConfig.shopName !== undefined
      ? initialConfig.shopName
      : initialConfig.storeName !== undefined
      ? initialConfig.storeName
      : (currentShop?.name || '')
  );
  const [tagline, setTagline] = useState(initialConfig.tagline || '');
  const [address, setAddress] = useState(
    initialConfig.address !== undefined
      ? initialConfig.address
      : initialConfig.location !== undefined
      ? initialConfig.location
      : (currentShop?.location || '')
  );
  const [phone, setPhone] = useState(initialConfig.phone !== undefined ? initialConfig.phone : (currentShop?.phone || ''));
  const [email, setEmail] = useState(initialConfig.email !== undefined ? initialConfig.email : (currentShop?.email || ''));
  const [crNumber, setCrNumber] = useState(initialConfig.crNumber !== undefined ? initialConfig.crNumber : (currentShop?.crNumber || ''));

  // VAT Configuration State
  const [vatEnabled, setVatEnabled] = useState(initialConfig.vatEnabled !== false);
  const [vatNumber, setVatNumber] = useState(initialConfig.vatNumber !== undefined ? initialConfig.vatNumber : (currentShop?.vatNumber || ''));
  const [taxRate, setTaxRate] = useState((initialConfig.taxRate ?? 10).toString());
  const [pricesIncludeTax, setPricesIncludeTax] = useState(
    initialConfig.pricesIncludeTax ?? true
  );
  const [vatQrEnabled, setVatQrEnabled] = useState<boolean>(
    Boolean(initialConfig.vatQrEnabled ?? initialConfig.enableVatQr)
  );
  const [publicInvoiceBaseUrl, setPublicInvoiceBaseUrl] = useState<string>(
    initialConfig.publicInvoiceBaseUrl || ''
  );

  // Card POS Surcharge Fee State (Per-Shop)
  const [cardFeeEnabled, setCardFeeEnabled] = useState<boolean>(initialConfig.cardFeeEnabled ?? false);
  const [cardFeePercentage, setCardFeePercentage] = useState<string>(
    (initialConfig.cardFeePercentage ?? 2.5).toString()
  );

  // Quick Purchase 4-Model AI Extraction State
  const [aiExtractionConfig, setAiExtractionConfig] = useState<AiExtractionSettings>(() =>
    normalizeAiExtractionSettings(initialConfig.aiExtractionConfig)
  );

  // Logo & Optional QR Code State
  const [logoUrl, setLogoUrl] = useState(initialConfig.logoUrl || initialConfig.logo || '');
  const [logoError, setLogoError] = useState<string | null>(null);
  const [qrCodeUrl, setQrCodeUrl] = useState(
    initialConfig.qrCodeUrl || initialConfig.qrCode || ''
  );
  const [qrCodeError, setQrCodeError] = useState<string | null>(null);
  const [pendingMediaRemoval, setPendingMediaRemoval] = useState<'logo' | 'qr' | null>(null);

  // Receipt & Payment Details State
  const [invoiceFooter, setInvoiceFooter] = useState(
    initialConfig.invoiceFooter ?? initialConfig.receiptFooterText ?? ''
  );
  const [invoiceTermsAndConditions, setInvoiceTermsAndConditions] = useState(
    initialConfig.invoiceTermsAndConditions ?? ''
  );
  const [benefitPayIban, setBenefitPayIban] = useState(
    initialConfig.benefitPayIban || ''
  );
  const [thermalWidth, setThermalWidth] = useState<'80mm' | '58mm' | 'a4'>(
    initialConfig.thermalWidth === 'a4' ? 'a4' : '80mm'
  );
  const [invoiceTheme, setInvoiceTheme] = useState<InvoiceThemeOption>(
    (initialConfig.invoiceTheme as InvoiceThemeOption) || 'green'
  );
  const [thermalLogoSize, setThermalLogoSize] = useState<ThermalLogoSizeOption>(
    (initialConfig.thermalLogoSize as ThermalLogoSizeOption) || 'medium'
  );
  const [thermalLogoCustomWidthMm, setThermalLogoCustomWidthMm] = useState<number>(
    initialConfig.thermalLogoCustomWidthMm || 44
  );
  const [thermalLogoCustomHeightMm, setThermalLogoCustomHeightMm] = useState<number>(
    initialConfig.thermalLogoCustomHeightMm || 18
  );
  const [qrCodeSize, setQrCodeSize] = useState<QrCodeSizeOption>(
    ((initialConfig.qrCodeSize || initialConfig.thermalQrSize) as QrCodeSizeOption) || 'medium'
  );
  const [thermalQrCustomSizeMm, setThermalQrCustomSizeMm] = useState<number>(
    initialConfig.thermalQrCustomSizeMm || 24
  );
  const [thermalLogoDarkness, setThermalLogoDarkness] = useState<number>(
    typeof initialConfig.thermalLogoDarkness === 'number' ? initialConfig.thermalLogoDarkness : 100
  );
  const [thermalQrDarkness, setThermalQrDarkness] = useState<number>(
    typeof initialConfig.thermalQrDarkness === 'number' ? initialConfig.thermalQrDarkness : 100
  );
  const [thermalTextDarkness, setThermalTextDarkness] = useState<number>(
    typeof initialConfig.thermalTextDarkness === 'number' ? initialConfig.thermalTextDarkness : 100
  );
  const [thermalLogoInvert, setThermalLogoInvert] = useState<boolean>(
    Boolean(initialConfig.thermalLogoInvert)
  );
  const [thermalLogoCrispBw, setThermalLogoCrispBw] = useState<boolean>(
    Boolean(initialConfig.thermalLogoCrispBw)
  );
  const [thermalExtraEndLines, setThermalExtraEndLines] = useState<string>(
    String(
      typeof initialConfig.thermalExtraEndLines === 'number'
        ? Math.max(0, Math.min(25, Math.round(initialConfig.thermalExtraEndLines)))
        : 1
    )
  );
  const [themeSavedFeedback, setThemeSavedFeedback] = useState<string | null>(null);

  // Dedicated Printer Settings State (Thermal Receipt vs Barcode Label vs A4 stored separately)
  const [thermalPrinterName, setThermalPrinterName] = useState<string>(() =>
    getSavedThermalPrinter(initialConfig)
  );
  const [barcodePrinterName, setBarcodePrinterName] = useState<string>(() =>
    getSavedBarcodePrinter(initialConfig)
  );
  const [a4PrinterName, setA4PrinterName] = useState<string>(() =>
    getSavedA4Printer(initialConfig)
  );
  const [directThermalPrint, setDirectThermalPrint] = useState<boolean>(
    initialConfig.directThermalPrint !== false
  );
  const [directBarcodePrint, setDirectBarcodePrint] = useState<boolean>(
    initialConfig.directBarcodePrint !== false
  );
  const [detectedPrinters, setDetectedPrinters] = useState<PrinterDeviceOption[]>(() =>
    getCachedDetectedPrinters()
  );
  const [detectingPrinters, setDetectingPrinters] = useState(false);
  const [printerError, setPrinterError] = useState<string | null>(null);
  const [printerSavedMessage, setPrinterSavedMessage] = useState<string | null>(null);

  // WhatsApp Business & One-Click Invoice Workflow State
  const [whatsappApiEnabled, setWhatsappApiEnabled] = useState<boolean>(
    Boolean(initialConfig.whatsappApiEnabled)
  );
  const [whatsappPhoneNumberId, setWhatsappPhoneNumberId] = useState<string>(
    initialConfig.whatsappPhoneNumberId || ''
  );
  const [whatsappBusinessAccountId, setWhatsappBusinessAccountId] = useState<string>(
    initialConfig.whatsappBusinessAccountId || ''
  );
  const [whatsappAccessToken, setWhatsappAccessToken] = useState<string>(
    initialConfig.whatsappAccessToken || ''
  );
  const [whatsappAutoDownloadPdf, setWhatsappAutoDownloadPdf] = useState<boolean>(
    initialConfig.whatsappAutoDownloadPdf !== false
  );
  const [whatsappCopyImageToClipboard, setWhatsappCopyImageToClipboard] = useState<boolean>(
    initialConfig.whatsappCopyImageToClipboard !== false
  );
  const [whatsappInvoiceTextMessageEnabled, setWhatsappInvoiceTextMessageEnabled] = useState<boolean>(
    initialConfig.whatsappInvoiceTextMessageEnabled !== undefined
      ? initialConfig.whatsappInvoiceTextMessageEnabled
      : (initialConfig.whatsappInvoiceTextEnabled !== false)
  );
  const [whatsappInvoiceTextEnabled, setWhatsappInvoiceTextEnabled] = useState<boolean>(
    initialConfig.whatsappInvoiceTextMessageEnabled !== undefined
      ? initialConfig.whatsappInvoiceTextMessageEnabled
      : (initialConfig.whatsappInvoiceTextEnabled !== false)
  );
  const [previewTransactionType, setPreviewTransactionType] = useState<'sale' | 'purchase'>('sale');
  const [whatsappCustomMessage1, setWhatsappCustomMessage1] = useState<string>(
    () => initialConfig.whatsappCustomMessage1 ?? ''
  );
  const [whatsappCustomMessage, setWhatsappCustomMessage] = useState<string>(() => {
    if (initialConfig.whatsappInstagram !== undefined || initialConfig.whatsappLocation !== undefined) {
      return initialConfig.whatsappCustomMessage ?? '';
    }
    const parsed = parseWhatsAppCustomMessageParts(initialConfig.whatsappCustomMessage);
    return parsed.customText;
  });
  const [whatsappInstagram, setWhatsappInstagram] = useState<string>(() => {
    if (initialConfig.whatsappInstagram !== undefined) {
      return initialConfig.whatsappInstagram;
    }
    const parsed = parseWhatsAppCustomMessageParts(initialConfig.whatsappCustomMessage);
    return parsed.instaInputValue;
  });
  const [whatsappLocation, setWhatsappLocation] = useState<string>(() => {
    if (initialConfig.whatsappLocation !== undefined) {
      return initialConfig.whatsappLocation;
    }
    const parsed = parseWhatsAppCustomMessageParts(initialConfig.whatsappCustomMessage);
    return parsed.locInputValue;
  });
  const [customMsgSavedNotice, setCustomMsgSavedNotice] = useState<boolean>(false);

  // Desktop PC Auto-Send WhatsApp PNG on Ctrl+P & Live QR Session State
  const desktopMode = isDesktopApp();
  const [localEngineActive, setLocalEngineActive] = useState<boolean>(() => isDesktopEngineAvailable());
  const [localEngineUrl, setLocalEngineUrl] = useState<string>(() => getActiveEngineBaseUrl());
  const [showCustomServerInput, setShowCustomServerInput] = useState<boolean>(false);
  const [customServerUrlInput, setCustomServerUrlInput] = useState<string>(() => getCustomEngineServerUrl());
  const engineReady = desktopMode || localEngineActive;
  const [whatsappAutoSendOnCtrlP, setWhatsappAutoSendOnCtrlP] = useState<boolean>(
    Boolean(initialConfig.whatsappAutoSendOnCtrlP)
  );
  const [desktopWaStatus, setDesktopWaStatus] = useState<DesktopWhatsAppStatus | null>(null);
  const [desktopWaBusy, setDesktopWaBusy] = useState<boolean>(false);

  // Shop Details Silent Background Email (SMTP / Gmail App Password stored locally on PC)
  const [smtpEnabled, setSmtpEnabled] = useState<boolean>(Boolean(initialConfig.smtpEnabled));
  const [smtpProvider, setSmtpProvider] = useState<'gmail' | 'custom'>(
    initialConfig.smtpProvider || 'gmail'
  );
  const [smtpEmail, setSmtpEmail] = useState<string>(
    initialConfig.smtpEmail || initialConfig.email || currentShop?.email || ''
  );
  const [smtpHost, setSmtpHost] = useState<string>(initialConfig.smtpHost || 'smtp.gmail.com');
  const [smtpPort, setSmtpPort] = useState<string>(String(initialConfig.smtpPort || 465));
  const [smtpSecure, setSmtpSecure] = useState<boolean>(initialConfig.smtpSecure !== false);
  const [smtpFromName, setSmtpFromName] = useState<string>(
    initialConfig.smtpFromName || initialConfig.shopName || currentShop?.name || 'QUICK BILL'
  );
  const [smtpPassword, setSmtpPassword] = useState<string>('');
  const [desktopHasSavedSmtpPass, setDesktopHasSavedSmtpPass] = useState<boolean>(false);
  const [smtpFeedback, setSmtpFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [smtpBusy, setSmtpBusy] = useState<boolean>(false);

  // Desktop Release Repo & GitHub Auto-Update State
  const [desktopReleaseRepo, setDesktopReleaseRepo] = useState<string>(
    () => initialConfig.desktopReleaseRepo || getConfiguredGithubRepo() || DEFAULT_GITHUB_REPO
  );
  const [desktopLiveWebUrl, setDesktopLiveWebUrl] = useState<string>(
    () => initialConfig.desktopLiveWebUrl || getConfiguredLiveWebUrl() || DEFAULT_LIVE_WEB_URL
  );
  const [desktopInfo, setDesktopInfo] = useState<DesktopRuntimeInfo | null>(null);
  const [desktopUpdateStatus, setDesktopUpdateStatus] = useState<DesktopUpdateStatus | null>(null);
  const [desktopUpdateFeedback, setDesktopUpdateFeedback] = useState<{
    type: 'info' | 'success' | 'error';
    msg: string;
  } | null>(null);
  const [checkingAppUpdate, setCheckingAppUpdate] = useState<boolean>(false);
  const [webUpdateAvailable, setWebUpdateAvailable] = useState<boolean>(false);
  const [pendingUpdateRestart, setPendingUpdateRestart] = useState<boolean>(false);

  // Feedback State
  const [savedSuccess, setSavedSuccess] = useState(false);

  // App Passcode Security State
  const activeUser = storage.getActiveUser();
  const [passcodeScope, setPasscodeScope] = useState<'user' | 'shop'>('user');
  const [userPinInput, setUserPinInput] = useState<string>('');
  const [userPinConfirm, setUserPinConfirm] = useState<string>('');
  const [userPasscodeFeedback, setUserPasscodeFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const [shopPinInput, setShopPinInput] = useState<string>('');
  const [shopPinConfirm, setShopPinConfirm] = useState<string>('');
  const [shopPasscodeFeedback, setShopPasscodeFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const handleSaveUserPasscode = async () => {
    setUserPasscodeFeedback(null);
    if (!/^\d{4}$/.test(userPinInput)) {
      setUserPasscodeFeedback({ type: 'error', msg: 'Passcode must be exactly 4 numeric digits (0-9).' });
      return;
    }
    if (userPinInput !== userPinConfirm) {
      setUserPasscodeFeedback({ type: 'error', msg: 'Confirmation passcode does not match.' });
      return;
    }
    const res = await setUserPasscode(activeUser.id, userPinInput);
    if (res.success) {
      setUserPinInput('');
      setUserPinConfirm('');
      setUserPasscodeFeedback({ type: 'success', msg: 'Your 4-digit personal passcode was successfully saved and enabled!' });
      setTimeout(() => setUserPasscodeFeedback(null), 4000);
    } else {
      setUserPasscodeFeedback({ type: 'error', msg: res.error || 'Failed to save passcode.' });
    }
  };

  const handleDisableUserPasscode = async () => {
    const res = await setUserPasscode(activeUser.id, null);
    if (res.success) {
      setUserPinInput('');
      setUserPinConfirm('');
      setUserPasscodeFeedback({ type: 'success', msg: 'Personal passcode protection has been disabled.' });
      setTimeout(() => setUserPasscodeFeedback(null), 4000);
    } else {
      setUserPasscodeFeedback({ type: 'error', msg: res.error || 'Failed to disable passcode.' });
    }
  };

  const handleSaveShopPasscode = async () => {
    if (!isAdmin || !selectedShopId) return;
    setShopPasscodeFeedback(null);
    if (!/^\d{4}$/.test(shopPinInput)) {
      setShopPasscodeFeedback({ type: 'error', msg: 'Shop passcode must be exactly 4 numeric digits (0-9).' });
      return;
    }
    if (shopPinInput !== shopPinConfirm) {
      setShopPasscodeFeedback({ type: 'error', msg: 'Confirmation passcode does not match.' });
      return;
    }
    const res = await setShopPasscode(selectedShopId, shopPinInput);
    if (res.success) {
      setShopPinInput('');
      setShopPinConfirm('');
      setShopPasscodeFeedback({
        type: 'success',
        msg: `Shop passcode for ${currentShop?.name || 'selected shop'} was successfully saved and enabled!`,
      });
      setTimeout(() => setShopPasscodeFeedback(null), 4000);
    } else {
      setShopPasscodeFeedback({ type: 'error', msg: res.error || 'Failed to save shop passcode.' });
    }
  };

  const handleDisableShopPasscode = async () => {
    if (!isAdmin || !selectedShopId) return;
    const res = await setShopPasscode(selectedShopId, null);
    if (res.success) {
      setShopPinInput('');
      setShopPinConfirm('');
      setShopPasscodeFeedback({
        type: 'success',
        msg: `Shop passcode for ${currentShop?.name || 'selected shop'} has been disabled.`,
      });
      setTimeout(() => setShopPasscodeFeedback(null), 4000);
    } else {
      setShopPasscodeFeedback({ type: 'error', msg: res.error || 'Failed to disable shop passcode.' });
    }
  };

  // Detect OS / Electron / Desktop printers and auto-bind per-PC if needed
  const handleRefreshPrinters = async (forceAutoBind = false, silentBoot = false) => {
    setDetectingPrinters(true);
    setPrinterError(null);
    try {
      const result = await syncLocalPrintersWithSystem({
        settings: storage.getShopSettings(selectedShopId),
        forceAutoBind,
      });
      setDetectedPrinters(result.detectedPrinters);

      if (result.updatedSlots.length > 0 || forceAutoBind) {
        setThermalPrinterName(result.resolved.thermalPrinter);
        setBarcodePrinterName(result.resolved.barcodePrinter);
        setA4PrinterName(result.resolved.a4Printer);
      }

      if (!silentBoot) {
        if (result.detectedPrinters.length > 0) {
          const boundNames = [
            result.matched.thermalPrinter ? `Thermal: ${result.matched.thermalPrinter}` : null,
            result.matched.barcodePrinter ? `Barcode: ${result.matched.barcodePrinter}` : null,
            result.matched.a4Printer ? `A4: ${result.matched.a4Printer}` : null,
          ].filter(Boolean);
          setPrinterSavedMessage(
            `Detected ${result.detectedPrinters.length} printer(s) on this PC.${
              boundNames.length > 0
                ? ` Auto-matched → ${boundNames.join(' • ')}`
                : ' Select your installed printer queues below.'
            }`
          );
          setTimeout(() => setPrinterSavedMessage(null), 5000);
        } else {
          setPrinterSavedMessage(
            hasDirectDesktopPrintBridge()
              ? 'No OS printers returned. Check Windows Printers & Scanners and click Detect again.'
              : 'Browser preview mode: select your printer brand below or use the Desktop App (.exe) for automatic Windows printer detection.'
          );
          setTimeout(() => setPrinterSavedMessage(null), 5000);
        }
      }
    } finally {
      setDetectingPrinters(false);
    }
  };

  const handleTestPrinter = async (type: 'thermal' | 'barcode' | 'a4') => {
    setPrinterError(null);
    const queue =
      type === 'thermal'
        ? thermalPrinterName
        : type === 'barcode'
        ? barcodePrinterName
        : a4PrinterName;
    const res = await executeTestPrinterJob({
      type,
      printerName: queue,
      shopName: shopName || currentShop?.name || 'QUICK BILL POS',
    });
    if (res.success) {
      setPrinterSavedMessage(
        `Test ${type.toUpperCase()} page sent to "${res.printerName}" (${
          res.method === 'direct_desktop' ? 'Silent Direct Print' : 'Browser Print Dialog'
        }).`
      );
      setTimeout(() => setPrinterSavedMessage(null), 4500);
    } else {
      setPrinterError(res.error || `Failed to send ${type.toUpperCase()} test print to "${queue}".`);
    }
  };

  useEffect(() => {
    void handleRefreshPrinters(false, true);
  }, []);

  // Track settings version for selectedShopId so real-time cloud updates reload form without manual refresh
  const currentSettings = storage.getShopSettings(selectedShopId);
  const settingsVersion = `${selectedShopId}_${currentSettings.updatedAt || currentShop?.updatedAt || ''}_${currentSettings.shopName || currentSettings.storeName || ''}_${currentSettings.logoUrl || currentSettings.logo || ''}_${currentSettings.qrCodeUrl || currentSettings.qrCode || ''}_${currentSettings.vatEnabled}_${currentSettings.vatQrEnabled}_${currentSettings.vatNumber}_${currentSettings.publicInvoiceBaseUrl || ''}_${currentSettings.cardFeeEnabled}_${currentSettings.cardFeePercentage}_${currentSettings.invoiceTheme}_${currentSettings.thermalWidth}_${currentSettings.thermalLogoSize}_${currentSettings.thermalLogoCustomWidthMm}_${currentSettings.thermalLogoCustomHeightMm}_${currentSettings.qrCodeSize}_${currentSettings.thermalQrCustomSizeMm}_${currentSettings.thermalLogoDarkness}_${currentSettings.thermalQrDarkness}_${currentSettings.thermalTextDarkness}_${Boolean(currentSettings.thermalLogoInvert)}_${Boolean(currentSettings.thermalLogoCrispBw)}_${currentSettings.thermalExtraEndLines ?? 1}_${currentSettings.whatsappInvoiceTextEnabled}_${currentSettings.whatsappIncludeTransactionDetails}_${currentSettings.whatsappCustomMessage1}_${currentSettings.whatsappCustomMessage}_${currentSettings.whatsappInstagram}_${currentSettings.whatsappLocation}_${currentSettings.whatsappAutoSendOnCtrlP}_${currentSettings.smtpEmail || ''}_${currentSettings.desktopReleaseRepo || ''}_${currentSettings.desktopLiveWebUrl || ''}`;

  // Load shop settings when selectedShopId or shop settings change
  useEffect(() => {
    const config = storage.getShopSettings(selectedShopId);
    const branch = shops.find((s) => s.id === selectedShopId);
    setShopName(
      config.shopName !== undefined
        ? config.shopName
        : config.storeName !== undefined
        ? config.storeName
        : (branch?.name || '')
    );
    setTagline(config.tagline || '');
    setAddress(
      config.address !== undefined
        ? config.address
        : config.location !== undefined
        ? config.location
        : (branch?.location || '')
    );
    setPhone(config.phone !== undefined ? config.phone : (branch?.phone || ''));
    setEmail(config.email !== undefined ? config.email : (branch?.email || ''));
    setCrNumber(config.crNumber !== undefined ? config.crNumber : (branch?.crNumber || ''));
    setVatEnabled(config.vatEnabled !== false);
    setVatNumber(config.vatNumber !== undefined ? config.vatNumber : (branch?.vatNumber || ''));
    setTaxRate((config.taxRate ?? 10).toString());
    setPricesIncludeTax(config.pricesIncludeTax ?? true);
    setVatQrEnabled(
      typeof config.vatQrEnabled === 'boolean'
        ? config.vatQrEnabled
        : typeof config.enableVatQr === 'boolean'
        ? config.enableVatQr
        : config.vatEnabled !== false
    );
    setPublicInvoiceBaseUrl(config.publicInvoiceBaseUrl || '');
    setCardFeeEnabled(Boolean(config.cardFeeEnabled));
    setCardFeePercentage((config.cardFeePercentage ?? 2.5).toString());
    setLogoUrl(config.logoUrl || config.logo || '');
    setQrCodeUrl(config.qrCodeUrl || config.qrCode || '');
    setInvoiceFooter(config.invoiceFooter ?? config.receiptFooterText ?? '');
    setInvoiceTermsAndConditions(config.invoiceTermsAndConditions ?? '');
    setBenefitPayIban(config.benefitPayIban || '');
    setThermalWidth(config.thermalWidth === 'a4' ? 'a4' : '80mm');
    setInvoiceTheme((config.invoiceTheme as InvoiceThemeOption) || 'green');
    setThermalLogoSize((config.thermalLogoSize as ThermalLogoSizeOption) || 'medium');
    setThermalLogoCustomWidthMm(config.thermalLogoCustomWidthMm || 44);
    setThermalLogoCustomHeightMm(config.thermalLogoCustomHeightMm || 18);
    setQrCodeSize(((config.qrCodeSize || config.thermalQrSize) as QrCodeSizeOption) || 'medium');
    setThermalQrCustomSizeMm(config.thermalQrCustomSizeMm || 24);
    setThermalLogoDarkness(typeof config.thermalLogoDarkness === 'number' ? config.thermalLogoDarkness : 100);
    setThermalQrDarkness(typeof config.thermalQrDarkness === 'number' ? config.thermalQrDarkness : 100);
    setThermalTextDarkness(typeof config.thermalTextDarkness === 'number' ? config.thermalTextDarkness : 100);
    setThermalLogoInvert(Boolean(config.thermalLogoInvert));
    setThermalLogoCrispBw(Boolean(config.thermalLogoCrispBw));
    setThermalExtraEndLines(
      String(
        typeof config.thermalExtraEndLines === 'number'
          ? Math.max(0, Math.min(25, Math.round(config.thermalExtraEndLines)))
          : 1
      )
    );
    setThermalPrinterName(getSavedThermalPrinter(config));
    setBarcodePrinterName(getSavedBarcodePrinter(config));
    setA4PrinterName(getSavedA4Printer(config));
    setDirectThermalPrint(config.directThermalPrint !== false);
    setDirectBarcodePrint(config.directBarcodePrint !== false);
    setWhatsappApiEnabled(Boolean(config.whatsappApiEnabled));
    setWhatsappPhoneNumberId(config.whatsappPhoneNumberId || '');
    setWhatsappBusinessAccountId(config.whatsappBusinessAccountId || '');
    setWhatsappAccessToken(config.whatsappAccessToken || '');
    setWhatsappAutoDownloadPdf(config.whatsappAutoDownloadPdf !== false);
    setWhatsappCopyImageToClipboard(config.whatsappCopyImageToClipboard !== false);
    const isTextMsgOn =
      config.whatsappInvoiceTextMessageEnabled !== undefined
        ? config.whatsappInvoiceTextMessageEnabled
        : (config.whatsappInvoiceTextEnabled !== false);
    setWhatsappInvoiceTextMessageEnabled(isTextMsgOn);
    setWhatsappInvoiceTextEnabled(isTextMsgOn);
    setWhatsappCustomMessage1(config.whatsappCustomMessage1 ?? '');
    if (config.whatsappInstagram !== undefined || config.whatsappLocation !== undefined) {
      setWhatsappCustomMessage(config.whatsappCustomMessage ?? '');
      setWhatsappInstagram(config.whatsappInstagram ?? '');
      setWhatsappLocation(config.whatsappLocation ?? '');
    } else {
      const parsed = parseWhatsAppCustomMessageParts(config.whatsappCustomMessage);
      setWhatsappCustomMessage(parsed.customText);
      setWhatsappInstagram(parsed.instaInputValue);
      setWhatsappLocation(parsed.locInputValue);
    }
    setWhatsappAutoSendOnCtrlP(Boolean(config.whatsappAutoSendOnCtrlP));
    setSmtpEnabled(Boolean(config.smtpEnabled));
    setSmtpProvider(config.smtpProvider || 'gmail');
    setSmtpEmail(config.smtpEmail || config.email || branch?.email || '');
    setSmtpHost(config.smtpHost || 'smtp.gmail.com');
    setSmtpPort(String(config.smtpPort || 465));
    setSmtpSecure(config.smtpSecure !== false);
    setSmtpFromName(config.smtpFromName || config.shopName || branch?.name || 'QUICK BILL');
    const resolvedRepo = config.desktopReleaseRepo || getConfiguredGithubRepo() || DEFAULT_GITHUB_REPO;
    setDesktopReleaseRepo(resolvedRepo);
    saveConfiguredGithubRepo(resolvedRepo);
    const resolvedLiveUrl = config.desktopLiveWebUrl || getConfiguredLiveWebUrl() || DEFAULT_LIVE_WEB_URL;
    setDesktopLiveWebUrl(resolvedLiveUrl);
    saveConfiguredLiveWebUrl(resolvedLiveUrl);
    setAiExtractionConfig(normalizeAiExtractionSettings(config.aiExtractionConfig));
  }, [selectedShopId, settingsVersion]);

  // Probe Electron Local Engine (IPC or http://127.0.0.1:3877) & WhatsApp QR Status Subscription
  const refreshEngineConnection = async (force = false) => {
    const probe = await probeDesktopEngine(force);
    setLocalEngineActive(probe.active);
    setLocalEngineUrl(probe.url);
    return probe.active;
  };

  useEffect(() => {
    let cancelled = false;
    const targetShop = selectedShopId || 'branch_1';

    (async () => {
      const reachable = desktopMode ? true : await refreshEngineConnection(true);
      if (cancelled || !reachable) return;
      const st = await getDesktopWhatsAppStatus(targetShop);
      if (!cancelled && st) setDesktopWaStatus(st);
    })();

    const unsubWa = subscribeDesktopWhatsAppEvents((st) => {
      if (!st?.shopId || st.shopId === targetShop) {
        setDesktopWaStatus(st);
        setDesktopWaBusy(false);
      }
    });

    return () => {
      cancelled = true;
      unsubWa();
    };
  }, [desktopMode, selectedShopId]);

  // Poll live status in browser tabs while QR/connecting so scan completes immediately without IPC
  useEffect(() => {
    if (desktopMode || !localEngineActive) return;
    const st = desktopWaStatus?.state;
    if (st !== 'connecting' && st !== 'qr_ready') return;
    const targetShop = selectedShopId || 'branch_1';
    const interval = setInterval(() => {
      void getDesktopWhatsAppStatus(targetShop).then((next) => {
        if (next) {
          setDesktopWaStatus(next);
          if (next.state === 'connected' || next.state === 'disconnected') {
            setDesktopWaBusy(false);
          }
        }
      });
    }, 1500);
    return () => clearInterval(interval);
  }, [desktopMode, localEngineActive, desktopWaStatus?.state, selectedShopId]);

  // Desktop Email config & Runtime Update Info loader (IPC or Local Engine)
  useEffect(() => {
    if (!engineReady) return;
    const targetShop = selectedShopId || 'branch_1';
    getDesktopEmailConfig(targetShop).then((cfg) => {
      if (!cfg) return;
      setDesktopHasSavedSmtpPass(Boolean(cfg.hasPassword));
      if (cfg.user) setSmtpEmail((prev) => prev || cfg.user);
      if (cfg.host) setSmtpHost(cfg.host);
      if (cfg.port) setSmtpPort(String(cfg.port));
      setSmtpSecure(cfg.secure !== false);
      setSmtpProvider(cfg.provider || 'gmail');
      if (cfg.fromName) setSmtpFromName(cfg.fromName);
    });
    if (!desktopMode) return;
    getDesktopInfo().then((info) => {
      if (!info) return;
      setDesktopInfo(info);
      if (info.localEngineUrl) setLocalEngineUrl(info.localEngineUrl);
      setDesktopUpdateStatus(info.updateStatus);
      setDesktopLiveWebUrl((prev) => info.liveWebUrl || prev || DEFAULT_LIVE_WEB_URL);
      if (info.githubOwner && info.githubRepo && !info.githubOwner.includes('YOUR_GITHUB')) {
        const fullRepo = `${info.githubOwner}/${info.githubRepo}`;
        setDesktopReleaseRepo((prev) => prev || fullRepo);
      }
    });
    const unsubUpd = subscribeDesktopUpdates((st) => {
      setDesktopUpdateStatus(st);
      if (st?.error) {
        setDesktopUpdateFeedback({
          type: 'error',
          msg: formatFriendlyDesktopUpdateError(st.error),
        });
      } else if (st?.downloaded) {
        setDesktopUpdateFeedback({
          type: 'success',
          msg: `Update v${st.latestVersion || ''} downloaded and ready to install!`,
        });
      } else if (st?.available && !st.checking) {
        setDesktopUpdateFeedback({
          type: 'info',
          msg: `New version v${st.latestVersion || ''} found — downloading (${st.progressPercent || 0}%)...`,
        });
      } else if (st?.upToDate && !st.checking) {
        setDesktopUpdateFeedback({
          type: 'success',
          msg: `You are already on the latest desktop version (v${st.version || st.latestVersion || ''}).`,
        });
      }
    });
    return () => unsubUpd();
  }, [desktopMode, engineReady, selectedShopId]);

  useEffect(() => {
    if (pendingUpdateRestart && desktopUpdateStatus?.downloaded) {
      void installDesktopUpdate();
    }
  }, [pendingUpdateRestart, desktopUpdateStatus?.downloaded]);

  const handleConnectDesktopWhatsApp = async () => {
    if (!canUseAutoBackendWhatsapp) return;
    if (!engineReady) {
      const active = await refreshEngineConnection(true);
      if (!active) return;
    }
    setDesktopWaBusy(true);
    try {
      const targetShop = selectedShopId || 'branch_1';
      const st = await startDesktopWhatsAppQr(targetShop);
      if (st) setDesktopWaStatus(st);
    } finally {
      setDesktopWaBusy(false);
    }
  };

  const handleDisconnectDesktopWhatsApp = async () => {
    if (!canUseAutoBackendWhatsapp || !engineReady) return;
    setDesktopWaBusy(true);
    try {
      const st = await disconnectDesktopWhatsApp(selectedShopId || 'branch_1');
      if (st) setDesktopWaStatus(st);
    } finally {
      setDesktopWaBusy(false);
    }
  };

  const handleSaveAndTestSmtp = async (runTest: boolean) => {
    setSmtpFeedback(null);
    if (!canUseEmailMessage) {
      setSmtpFeedback({
        type: 'error',
        msg: 'Email Message (PDF Delivery) is locked on this shop plan. Upgrade to Gold/Platinum or allow it in Custom Feature Overrides.',
      });
      return;
    }
    const cleanSender = (smtpEmail || email).trim();
    if (!cleanSender) {
      setSmtpFeedback({ type: 'error', msg: 'Please enter the shop Gmail / SMTP sender email address.' });
      return;
    }

    const host = smtpProvider === 'gmail' ? 'smtp.gmail.com' : (smtpHost.trim() || 'smtp.gmail.com');
    const port = smtpProvider === 'gmail' ? 465 : (parseInt(smtpPort, 10) || 465);
    const secure = smtpProvider === 'gmail' ? true : smtpSecure;
    const fromName = (smtpFromName || shopName || 'QUICK BILL').trim();

    storage.updateSettings(
      {
        smtpEnabled: true,
        smtpProvider,
        smtpEmail: cleanSender,
        smtpHost: host,
        smtpPort: port,
        smtpSecure: secure,
        smtpFromName: fromName,
      },
      selectedShopId
    );
    setSmtpEnabled(true);

    if (!engineReady) {
      setSmtpFeedback({
        type: 'success',
        msg: 'Sender SMTP address & host saved for this shop. Launch the QUICK BILL Windows Desktop App and enter the Gmail App Password to enable silent background PDF emailing.',
      });
      return;
    }

    if (!smtpPassword.trim() && !desktopHasSavedSmtpPass) {
      setSmtpFeedback({
        type: 'error',
        msg: 'Please enter your Gmail App Password / SMTP password (stored encrypted on this PC only).',
      });
      return;
    }

    setSmtpBusy(true);
    try {
      const saved = await saveDesktopEmailConfig({
        shopId: selectedShopId || 'branch_1',
        provider: smtpProvider,
        host,
        port,
        secure,
        user: cleanSender,
        password: smtpPassword.trim() || undefined,
        fromName,
      });
      if (saved?.hasPassword) setDesktopHasSavedSmtpPass(true);
      setSmtpPassword('');

      if (runTest) {
        const testRes = await testDesktopEmailConnection({ shopId: selectedShopId || 'branch_1' });
        if (!testRes.success) {
          setSmtpFeedback({
            type: 'error',
            msg: `SMTP Connection Failed: ${testRes.error || 'Check email and App Password.'}`,
          });
          return;
        }
        setSmtpFeedback({
          type: 'success',
          msg: `SMTP verified & encrypted locally on this PC! Silent PDF emails will send from ${cleanSender}.`,
        });
      } else {
        setSmtpFeedback({
          type: 'success',
          msg: `Email settings encrypted & saved on this PC for ${cleanSender}.`,
        });
      }
    } finally {
      setSmtpBusy(false);
    }
  };

  const handleSaveDesktopRepoConfig = async () => {
    const cleanRepo = saveConfiguredGithubRepo(desktopReleaseRepo);
    const cleanLiveUrl = saveConfiguredLiveWebUrl(desktopLiveWebUrl);
    setDesktopReleaseRepo(cleanRepo);
    setDesktopLiveWebUrl(cleanLiveUrl);
    storage.updateSettings(
      {
        desktopReleaseRepo: cleanRepo,
        desktopLiveWebUrl: cleanLiveUrl,
      },
      selectedShopId
    );
    if (desktopMode) {
      const [owner = '', repo = ''] = cleanRepo.split('/');
      await setDesktopRuntimePrefs({
        githubOwner: owner,
        githubRepo: repo,
        liveWebUrl: cleanLiveUrl,
      });
    }
    setDesktopUpdateFeedback({
      type: 'success',
      msg: 'GitHub Release repository & Live Cloudflare Web URL saved!',
    });
    setTimeout(() => setDesktopUpdateFeedback(null), 4000);
  };

  const handleCheckDesktopUpdates = async () => {
    setCheckingAppUpdate(true);
    try {
      if (desktopMode) {
        setDesktopUpdateFeedback({
          type: 'info',
          msg: isSuper
            ? 'Checking GitHub Releases for a newer Windows installer...'
            : 'Checking for a new app update...',
        });
        const res = await checkDesktopUpdates();
        if (!res.ok) {
          setDesktopUpdateFeedback({
            type: 'error',
            msg: isSuper
              ? formatFriendlyDesktopUpdateError(res.error) || 'Could not check for updates right now.'
              : 'Unable to check for updates right now. Please try again.',
          });
        } else if (res.status?.error) {
          setDesktopUpdateFeedback({
            type: 'error',
            msg: isSuper
              ? formatFriendlyDesktopUpdateError(res.status.error)
              : 'No new update available right now.',
          });
        } else if (res.status?.downloaded) {
          setDesktopUpdateFeedback({
            type: 'success',
            msg: `New update v${res.status.latestVersion || ''} is ready to install!`,
          });
        } else if (res.status?.available) {
          setDesktopUpdateFeedback({
            type: 'info',
            msg: `New update v${res.status.latestVersion || ''} available — downloading in background...`,
          });
        } else if (res.status?.upToDate) {
          setDesktopUpdateFeedback({
            type: 'success',
            msg: `You are already on the latest version${
              res.status.version || desktopInfo?.version ? ` (v${res.status.version || desktopInfo?.version})` : ''
            }.`,
          });
        }
        return;
      }

      setDesktopUpdateFeedback({
        type: 'info',
        msg: 'Checking for new app updates...',
      });
      const swStatus = await pwaService.refreshOfflineCache();
      if (swStatus.updateAvailable) {
        setWebUpdateAvailable(true);
        setDesktopUpdateFeedback({
          type: 'success',
          msg: 'New app update is available! Click Restart & Update to apply.',
        });
      } else {
        setWebUpdateAvailable(false);
        setDesktopUpdateFeedback({
          type: 'success',
          msg: 'You are already on the latest app version.',
        });
      }
    } finally {
      setCheckingAppUpdate(false);
    }
  };

  const handleRestartAndApplyUpdate = async () => {
    if (desktopMode) {
      if (desktopUpdateStatus?.downloaded) {
        await installDesktopUpdate();
      } else {
        setPendingUpdateRestart(true);
        setDesktopUpdateFeedback({
          type: 'info',
          msg: `Downloading update (${desktopUpdateStatus?.progressPercent || 0}%) — app will restart & update automatically once ready...`,
        });
      }
      return;
    }
    if (webUpdateAvailable) {
      await pwaService.refreshOfflineCache();
      window.location.reload();
    }
  };

  // Handle Logo File Upload with safe canvas resizing for optimal storage footprint
  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setLogoError(null);

    // Validate type
    if (!file.type.startsWith('image/')) {
      setLogoError('Please upload an image file (PNG, JPG, WEBP, or SVG).');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      if (!result) return;

      // For SVGs, store directly
      if (file.type.includes('svg')) {
        setLogoUrl(result);
        storage.updateSettings({ logoUrl: result, logo: result }, selectedShopId);
        return;
      }

      // For raster images, downscale to max 360px dimension to keep localStorage light & fast
      const img = new Image();
      img.onload = () => {
        const maxDimension = 360;
        let { width, height } = img;

        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const compressedDataUrl = canvas.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.9);
          setLogoUrl(compressedDataUrl);
          storage.updateSettings({ logoUrl: compressedDataUrl, logo: compressedDataUrl }, selectedShopId);
        } else {
          setLogoUrl(result);
          storage.updateSettings({ logoUrl: result, logo: result }, selectedShopId);
        }
      };
      img.onerror = () => {
        setLogoUrl(result);
        storage.updateSettings({ logoUrl: result, logo: result }, selectedShopId);
      };
      img.src = result;
    };

    reader.onerror = () => {
      setLogoError('Failed to read image file. Please try another image.');
    };

    reader.readAsDataURL(file);
  };

  const handleRemoveLogo = () => {
    setPendingMediaRemoval('logo');
  };

  const executeRemoveLogo = () => {
    setLogoUrl('');
    setLogoError(null);
    storage.updateSettings({ logoUrl: '', logo: '' }, selectedShopId);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setPendingMediaRemoval(null);
  };

  // Handle Optional QR Code Upload with safe canvas resizing for optimal storage footprint
  const handleQrFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setQrCodeError(null);

    if (!file.type.startsWith('image/')) {
      setQrCodeError('Please upload an image file (PNG, JPG, WEBP, or SVG).');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      if (!result) return;

      if (file.type.includes('svg')) {
        setQrCodeUrl(result);
        storage.updateSettings({ qrCodeUrl: result, qrCode: result }, selectedShopId);
        return;
      }

      const img = new Image();
      img.onload = () => {
        const maxDimension = 360;
        let { width, height } = img;

        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const compressedDataUrl = canvas.toDataURL(
            file.type === 'image/png' ? 'image/png' : 'image/jpeg',
            0.92
          );
          setQrCodeUrl(compressedDataUrl);
          storage.updateSettings({ qrCodeUrl: compressedDataUrl, qrCode: compressedDataUrl }, selectedShopId);
        } else {
          setQrCodeUrl(result);
          storage.updateSettings({ qrCodeUrl: result, qrCode: result }, selectedShopId);
        }
      };
      img.onerror = () => {
        setQrCodeUrl(result);
        storage.updateSettings({ qrCodeUrl: result, qrCode: result }, selectedShopId);
      };
      img.src = result;
    };

    reader.onerror = () => {
      setQrCodeError('Failed to read QR code image file. Please try another image.');
    };

    reader.readAsDataURL(file);
  };

  const handleRemoveQrCode = () => {
    setPendingMediaRemoval('qr');
  };

  const executeRemoveQrCode = () => {
    setQrCodeUrl('');
    setQrCodeError(null);
    storage.updateSettings({ qrCodeUrl: '', qrCode: '' }, selectedShopId);
    if (qrFileInputRef.current) {
      qrFileInputRef.current.value = '';
    }
    setPendingMediaRemoval(null);
  };

  const persistPrintersImmediately = (
    nextThermal: string,
    nextBarcode: string,
    nextA4: string,
    nextDirectThermal: boolean,
    nextDirectBarcode: boolean
  ): boolean => {
    const cleanThermalPrinter = nextThermal.trim() || DEFAULT_THERMAL_PRINTER;
    const cleanBarcodePrinter = nextBarcode.trim() || DEFAULT_BARCODE_PRINTER;
    const cleanA4Printer = nextA4.trim() || DEFAULT_A4_PRINTER;

    if (isBarcodePrinterName(cleanThermalPrinter, cleanBarcodePrinter)) {
      setPrinterError(
        'Thermal Receipt Printer cannot be set to the Barcode Label Printer. Please select an 80mm Thermal Receipt Printer.'
      );
      return false;
    }

    if (isThermalReceiptPrinterName(cleanBarcodePrinter, cleanThermalPrinter)) {
      setPrinterError(
        'Barcode Label Printer cannot be set to the 80mm Thermal Receipt Printer. Please select a Barcode Label Printer (e.g. Zebra).'
      );
      return false;
    }

    setPrinterError(null);

    savePrinterSelectionsToStorage({
      thermalPrinterName: cleanThermalPrinter,
      barcodePrinterName: cleanBarcodePrinter,
      a4PrinterName: cleanA4Printer,
    });

    storage.updateSettings({
      thermalPrinterName: cleanThermalPrinter,
      barcodePrinterName: cleanBarcodePrinter,
      a4PrinterName: cleanA4Printer,
      directThermalPrint: nextDirectThermal,
      directBarcodePrint: nextDirectBarcode,
    }, selectedShopId);

    return true;
  };

  const handleSavePrinterSettings = () => {
    if (!canModifySettings) {
      setPrinterError('Permission Denied: Your assigned role does not allow modifying shop settings.');
      return;
    }
    const ok = persistPrintersImmediately(
      thermalPrinterName,
      barcodePrinterName,
      a4PrinterName,
      directThermalPrint,
      directBarcodePrint
    );
    if (ok) {
      setPrinterSavedMessage(
        `Saved! Thermal: ${thermalPrinterName.trim() || DEFAULT_THERMAL_PRINTER} • Barcode: ${barcodePrinterName.trim() || DEFAULT_BARCODE_PRINTER}`
      );
      setTimeout(() => setPrinterSavedMessage(null), 4000);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canModifySettings) {
      setPrinterError('Permission Denied: Your assigned role has read-only access to Shop Settings.');
      return;
    }
    const currentConfig = storage.getShopSettings(selectedShopId);

    const cleanShopName = shopName.trim();
    const cleanFooter = invoiceFooter.trim();
    const cleanThermalPrinter = thermalPrinterName.trim() || DEFAULT_THERMAL_PRINTER;
    const cleanBarcodePrinter = barcodePrinterName.trim() || DEFAULT_BARCODE_PRINTER;
    const cleanA4Printer = a4PrinterName.trim() || DEFAULT_A4_PRINTER;

    // Prevent assigning the Barcode Label Printer as the 80mm Thermal Receipt Printer or vice versa
    if (isBarcodePrinterName(cleanThermalPrinter, cleanBarcodePrinter)) {
      setPrinterError(
        'Thermal Receipt Printer cannot be set to the Barcode Label Printer. Please select an 80mm Thermal Receipt Printer.'
      );
      return;
    }
    if (isThermalReceiptPrinterName(cleanBarcodePrinter, cleanThermalPrinter)) {
      setPrinterError(
        'Barcode Label Printer cannot be set to the 80mm Thermal Receipt Printer. Please select a Barcode Label Printer (e.g. Zebra).'
      );
      return;
    }
    setPrinterError(null);

    savePrinterSelectionsToStorage({
      thermalPrinterName: cleanThermalPrinter,
      barcodePrinterName: cleanBarcodePrinter,
      a4PrinterName: cleanA4Printer,
    });

    const parsedCardFeePct = parseFloat(cardFeePercentage);
    const cleanCardFeePct = !isNaN(parsedCardFeePct) && parsedCardFeePct >= 0 ? parsedCardFeePct : 2.5;

    storage.updateSettings({
      shopName: cleanShopName,
      storeName: cleanShopName,
      tagline: tagline.trim(),
      address: address.trim(),
      location: address.trim(),
      phone: phone.trim(),
      email: email.trim(),
      crNumber: crNumber.trim(),
      vatEnabled,
      enableVat: vatEnabled,
      vatNumber: vatNumber.trim(),
      vatQrEnabled,
      enableVatQr: vatQrEnabled,
      publicInvoiceBaseUrl: normalizePublicProductionBaseUrl(publicInvoiceBaseUrl) || '',
      taxRate: parseFloat(taxRate) || 10,
      pricesIncludeTax,
      cardFeeEnabled,
      cardFeePercentage: cleanCardFeePct,
      logoUrl: logoUrl.trim(),
      logo: logoUrl.trim(),
      qrCodeUrl: qrCodeUrl.trim(),
      qrCode: qrCodeUrl.trim(),
      invoiceFooter: cleanFooter,
      receiptFooterText: cleanFooter,
      invoiceTermsAndConditions: invoiceTermsAndConditions.trim(),
      benefitPayIban: benefitPayIban.trim(),
      thermalWidth,
      invoiceTheme: isAdmin ? invoiceTheme : (currentConfig.invoiceTheme || 'green'),
      thermalLogoSize: isAdmin ? thermalLogoSize : (currentConfig.thermalLogoSize || 'medium'),
      thermalLogoCustomWidthMm: isAdmin
        ? thermalLogoCustomWidthMm
        : (currentConfig.thermalLogoCustomWidthMm || 44),
      thermalLogoCustomHeightMm: isAdmin
        ? thermalLogoCustomHeightMm
        : (currentConfig.thermalLogoCustomHeightMm || 18),
      qrCodeSize: isAdmin
        ? qrCodeSize
        : (currentConfig.qrCodeSize || currentConfig.thermalQrSize || 'medium'),
      thermalQrSize: isAdmin
        ? qrCodeSize
        : (currentConfig.qrCodeSize || currentConfig.thermalQrSize || 'medium'),
      thermalQrCustomSizeMm: isAdmin
        ? thermalQrCustomSizeMm
        : (currentConfig.thermalQrCustomSizeMm || 24),
      thermalLogoDarkness,
      thermalQrDarkness,
      thermalTextDarkness,
      thermalLogoInvert,
      thermalLogoCrispBw,
      thermalExtraEndLines: isAdmin
        ? Math.max(0, Math.min(25, Math.round(Number(thermalExtraEndLines) || 0)))
        : (typeof currentConfig.thermalExtraEndLines === 'number' ? currentConfig.thermalExtraEndLines : 1),
      thermalPrinterName: cleanThermalPrinter,
      barcodePrinterName: cleanBarcodePrinter,
      a4PrinterName: cleanA4Printer,
      directThermalPrint,
      directBarcodePrint,
      whatsappApiEnabled,
      whatsappPhoneNumberId: whatsappPhoneNumberId.trim(),
      whatsappBusinessAccountId: whatsappBusinessAccountId.trim(),
      whatsappAccessToken: whatsappAccessToken.trim(),
      whatsappAutoDownloadPdf,
      whatsappCopyImageToClipboard,
      whatsappInvoiceTextMessageEnabled,
      whatsappInvoiceTextEnabled: whatsappInvoiceTextMessageEnabled,
      whatsappCustomMessage1: whatsappCustomMessage1.trim(),
      whatsappCustomMessage: whatsappCustomMessage.trim(),
      whatsappInstagram: whatsappInstagram.trim(),
      whatsappLocation: whatsappLocation.trim(),
      whatsappAutoSendOnCtrlP,
      smtpEnabled,
      smtpProvider,
      smtpEmail: (smtpEmail || email).trim(),
      smtpHost: smtpProvider === 'gmail' ? 'smtp.gmail.com' : smtpHost.trim(),
      smtpPort: smtpProvider === 'gmail' ? 465 : (parseInt(smtpPort, 10) || 465),
      smtpSecure: smtpProvider === 'gmail' ? true : smtpSecure,
      smtpFromName: (smtpFromName || cleanShopName).trim(),
      desktopReleaseRepo: saveConfiguredGithubRepo(desktopReleaseRepo),
      desktopLiveWebUrl: saveConfiguredLiveWebUrl(desktopLiveWebUrl),
      aiExtractionConfig: isAdmin
        ? normalizeAiExtractionSettings(aiExtractionConfig)
        : (currentConfig.aiExtractionConfig || normalizeAiExtractionSettings(aiExtractionConfig)),
    }, selectedShopId);

    setShopName(cleanShopName);
    setLogoUrl(logoUrl.trim());
    setQrCodeUrl(qrCodeUrl.trim());
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3500);
  };

  const handleSaveCustomWhatsAppMessage = () => {
    if (!canModifySettings) return;
    storage.updateSettings({
      whatsappInvoiceTextMessageEnabled,
      whatsappInvoiceTextEnabled: whatsappInvoiceTextMessageEnabled,
      whatsappCustomMessage1: whatsappCustomMessage1.trim(),
      whatsappCustomMessage: whatsappCustomMessage.trim(),
      whatsappInstagram: whatsappInstagram.trim(),
      whatsappLocation: whatsappLocation.trim(),
    }, selectedShopId);
    setCustomMsgSavedNotice(true);
    setTimeout(() => setCustomMsgSavedNotice(false), 3500);
  };

  return (
    <div className={`space-y-6 pb-16 ${activeTab === 'print_settings' ? 'max-w-7xl' : 'max-w-4xl'}`}>
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl lg:text-2xl font-black text-slate-900 tracking-tight">
              Shop Settings &amp; Configuration
            </h2>
            {currentShop && (
              <span className="text-xs px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 font-bold border border-blue-200">
                {currentShop.name}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure shop profile, official logo, Bahrain CR/VAT rules, and receipt formatting
          </p>
        </div>

        {savedSuccess && (
          <div className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-100 text-emerald-800 text-xs font-bold border border-emerald-200 animate-in fade-in">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Settings Saved Successfully</span>
          </div>
        )}
      </div>

      {shops.length === 0 && (
        <div className="bg-amber-50 border border-amber-200 p-4 rounded-2xl flex items-start gap-2.5 text-xs text-amber-900">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">No Shop Branches Registered (Fresh Start State)</div>
            <div className="text-[11px] text-amber-800 mt-0.5">
              Go to <strong>User Management &rarr; Manage Shops</strong> to register your first shop branch, license, and store branding.
            </div>
          </div>
        </div>
      )}

      {isSuper && shops.length > 1 && (
        <div className="bg-purple-50/80 border border-purple-200 p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-purple-600 text-white flex items-center justify-center shrink-0 shadow-2xs">
              <Store className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-xs sm:text-sm text-purple-950">
                Super Admin Shop Selector
              </h3>
              <p className="text-[11px] text-purple-700">
                Configure isolated settings, logo branding, Bahrain CR/VAT &amp; receipt layout per branch
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label htmlFor="select-configure-shop" className="text-xs font-semibold text-purple-900 shrink-0">
              Active Branch:
            </label>
            <select
              id="select-configure-shop"
              value={selectedShopId}
              onChange={(e) => setSelectedShopId(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-white border border-purple-300 text-xs font-bold text-purple-900 shadow-2xs focus:ring-2 focus:ring-purple-500 focus:outline-hidden cursor-pointer"
            >
              {shops.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} {s.isMain ? '(Main Branch)' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {!canModifySettings && (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center gap-2.5">
          <Lock className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Read-Only Mode: Your assigned role allows viewing settings tabs, but <strong>Modify Shop Settings</strong> permission is disabled. Saving changes is locked.
          </span>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        {/* Navigation Tabs Bar */}
        <div className="bg-slate-100/90 p-1.5 rounded-2xl border border-slate-200/80 shadow-2xs">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5">
            {[
              {
                id: 'shop_details' as const,
                label: 'Shop Details',
                shortLabel: 'Name, Logo & CR',
                badge: currentShop?.name ? 'Active' : undefined,
                icon: Building,
              },
              {
                id: 'print_settings' as const,
                label: 'Print Settings',
                shortLabel: 'Thermal & A4',
                badge: thermalWidth.toUpperCase(),
                icon: Printer,
              },
              {
                id: 'whatsapp_settings' as const,
                label: 'WhatsApp Settings',
                shortLabel: 'Messages & PNG',
                badge: whatsappInvoiceTextMessageEnabled ? 'Active' : 'PNG Only',
                icon: MessageCircle,
              },
              {
                id: 'vat_settings' as const,
                label: 'VAT Settings',
                shortLabel: 'Tax & Rates',
                badge: vatEnabled ? `${taxRate}% VAT` : 'Disabled',
                icon: Receipt,
              },
              {
                id: 'card_fee_settings' as const,
                label: 'Card POS Fee',
                shortLabel: 'Fee & Settlement',
                badge: cardFeeEnabled ? `${cardFeePercentage}%` : 'Off',
                icon: CreditCard,
              },
              {
                id: 'other_settings' as const,
                label: 'Other Settings',
                shortLabel: 'App Passcode',
                badge: 'Security',
                icon: Lock,
              },
            ].filter((tab) => allowedSettingsTabs.includes(tab.id)).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex flex-col items-start p-2.5 sm:p-3 rounded-xl transition-all cursor-pointer text-left relative ${
                    isActive
                      ? 'bg-white text-slate-900 shadow-xs border border-blue-500/40 ring-2 ring-blue-500/20'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60 border border-transparent'
                  }`}
                >
                  <div className="flex items-center justify-between w-full mb-1">
                    <div
                      className={`p-1.5 rounded-lg ${
                        isActive ? 'bg-blue-600 text-white shadow-2xs' : 'bg-slate-200/70 text-slate-700'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    {tab.badge && (
                      <span
                        className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md ${
                          isActive ? 'bg-blue-50 text-blue-700' : 'bg-slate-200/70 text-slate-600'
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </div>
                  <span className="font-bold text-xs truncate w-full">{tab.label}</span>
                  <span
                    className={`text-[10px] truncate w-full mt-0.5 ${
                      isActive ? 'text-blue-600 font-semibold' : 'text-slate-400'
                    }`}
                  >
                    {tab.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* TAB 1: Shop Details */}
        {activeTab === 'shop_details' && (
          <div className="space-y-6 animate-in fade-in-50 duration-150">
            {/* Read-Only Shop License Information */}
            <ReadOnlyShopLicenseCard shop={currentShop} compact />

            {/* Tab Header Banner */}
            <div className="flex items-center justify-between p-4 bg-gradient-to-r from-blue-50/80 to-slate-50 border border-blue-100 rounded-2xl">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <Building className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900">Shop Details &amp; Commercial Identity</h3>
                  <p className="text-xs text-slate-500">
                    Shop name, address, phone, CR/VAT details, logo, QR code, and invoice branding
                  </p>
                </div>
              </div>
              <button
                type="submit"
                disabled={!canModifySettings}
                className="hidden sm:flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white font-bold text-xs shadow-xs transition-all cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Changes</span>
              </button>
            </div>

            {/* 1. Official Logo Branding Section */}
            <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-blue-600" />
                  <h3 className="font-bold text-sm text-slate-900">Shop Logo &amp; Visual Identity</h3>
                </div>
                {logoUrl && (
                  <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                    Logo Active
                  </span>
                )}
              </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
            {/* Logo Preview Container */}
            <div className="relative group w-32 h-28 sm:w-36 sm:h-28 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0 shadow-inner">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt="Shop Logo Preview"
                  className="max-h-full max-w-full object-contain p-2"
                />
              ) : (
                <div className="flex flex-col items-center justify-center text-slate-400 p-2 text-center">
                  <Store className="w-8 h-8 mb-1 text-slate-300" />
                  <span className="text-[10px] font-medium leading-tight">No Logo Uploaded</span>
                </div>
              )}
            </div>

            {/* Logo Upload Actions */}
            <div className="space-y-2 flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleLogoFileChange}
                  accept="image/png,image/jpeg,image/jpg,image/webp,image/svg+xml"
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{logoUrl ? 'Change Logo Image' : 'Upload Shop Logo'}</span>
                </button>

                {logoUrl && (
                  <button
                    type="button"
                    onClick={handleRemoveLogo}
                    className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove Logo</span>
                  </button>
                )}
              </div>

              <p className="text-[11px] text-slate-500 leading-relaxed">
                PNG, JPG, WEBP, or SVG recommended. The saved logo automatically prints at the top of Thermal Receipts, A4 Sales Invoices, and exported PDFs.
              </p>

              {logoError && (
                <div className="flex items-center gap-1.5 text-xs text-rose-600 font-medium">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{logoError}</span>
                </div>
              )}
            </div>
          </div>

          {/* Optional QR Code Upload Field ("Scan To Pay") */}
          <div className="pt-4 border-t border-slate-100">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <QrCode className="w-4 h-4 text-emerald-600" />
                <div>
                  <h4 className="font-bold text-xs sm:text-sm text-slate-900">
                    QR Code Upload (Optional — Scan To Pay)
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    When uploaded, the Logo appears on one side and this QR Code appears on the other side with &ldquo;Scan To Pay&rdquo; below it. If not uploaded, your Logo stays centered.
                  </p>
                </div>
              </div>
              {qrCodeUrl && (
                <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 shrink-0">
                  QR Active
                </span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
              {/* QR Code Preview Container */}
              <div className="relative group w-32 h-32 sm:w-36 sm:h-32 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center overflow-hidden shrink-0 shadow-inner p-2">
                {qrCodeUrl ? (
                  <>
                    <img
                      src={qrCodeUrl}
                      alt="QR Code Preview"
                      className="max-h-20 max-w-20 object-contain"
                    />
                    <span className="text-[9.5px] font-black uppercase tracking-wider text-slate-800 mt-1">
                      Scan To Pay
                    </span>
                  </>
                ) : (
                  <div className="flex flex-col items-center justify-center text-slate-400 p-2 text-center">
                    <QrCode className="w-8 h-8 mb-1 text-slate-300" />
                    <span className="text-[10px] font-medium leading-tight">No QR Uploaded</span>
                  </div>
                )}
              </div>

              {/* QR Upload Actions */}
              <div className="space-y-2 flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="file"
                    ref={qrFileInputRef}
                    onChange={handleQrFileChange}
                    accept="image/png,image/jpeg,image/jpg,image/webp,image/svg+xml"
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => qrFileInputRef.current?.click()}
                    className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{qrCodeUrl ? 'Change QR Code' : 'Upload QR Code'}</span>
                  </button>

                  {qrCodeUrl && (
                    <button
                      type="button"
                      onClick={handleRemoveQrCode}
                      className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove QR Code</span>
                    </button>
                  )}
                </div>

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Upload your BenefitPay / Payment QR code image (PNG, JPG, WEBP, or SVG). Saved persistently and displayed alongside your shop logo with &ldquo;Scan To Pay&rdquo; underneath.
                </p>

                {qrCodeError && (
                  <div className="flex items-center gap-1.5 text-xs text-rose-600 font-medium">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{qrCodeError}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* 2. Shop Details & Commercial Registration */}
        <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <Building className="w-4 h-4 text-blue-600" />
            <h3 className="font-bold text-sm text-slate-900">Shop Profile &amp; Commercial Registration</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Shop Business Name *
              </label>
              <input
                type="text"
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder="Enter registered shop / business name"
                className="w-full px-3 py-2.5 border border-slate-300 rounded-xl font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Tagline / Subtitle
              </label>
              <input
                type="text"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="Enter business tagline or subtitle"
                className="w-full px-3 py-2.5 border border-slate-300 rounded-xl text-slate-800 focus:outline-hidden focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Shop Location &amp; Physical Address
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Enter shop address and location"
                className="w-full px-3 py-2.5 border border-slate-300 rounded-xl text-slate-800 focus:outline-hidden focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Contact Phone (+973)
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Enter contact phone number"
                  className="w-full pl-8 pr-3 py-2.5 border border-slate-300 rounded-xl font-mono text-slate-800 focus:outline-hidden focus:border-blue-500"
                />
                <PhoneIcon className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3.5" />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Official Business Email
              </label>
              <div className="relative">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter business email address"
                  className="w-full pl-8 pr-3 py-2.5 border border-slate-300 rounded-xl text-slate-800 focus:outline-hidden focus:border-blue-500"
                />
                <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3.5" />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Bahrain Commercial Registration (CR Number)
              </label>
              <input
                type="text"
                value={crNumber}
                onChange={(e) => setCrNumber(e.target.value)}
                placeholder="Enter CR number"
                className="w-full px-3 py-2.5 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
              />
            </div>
          </div>
        </div>

        {/* App Updates (Full GitHub/Cloudflare Config for Super Admin Only; Clean Check/Restart Update for Shop Admin) */}
        {isSuper ? (
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Laptop className="w-4 h-4 text-indigo-600" />
                <div>
                  <h3 className="font-bold text-sm text-slate-900">
                    Windows Desktop App (.exe) &amp; GitHub Auto-Update
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Link your GitHub repository so the Login Page Download Button &amp; Desktop App Auto-Updater pull official releases directly.
                  </p>
                </div>
              </div>
              {desktopInfo && (
                <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 font-mono text-[11px] font-bold">
                  Desktop v{desktopInfo.version}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  GitHub Releases Repository (owner/repo)
                </label>
                <input
                  type="text"
                  value={desktopReleaseRepo}
                  onChange={(e) => setDesktopReleaseRepo(e.target.value)}
                  placeholder={DEFAULT_GITHUB_REPO}
                  className="w-full px-3 py-2.5 border border-slate-300 rounded-xl font-mono text-slate-900"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Live Cloudflare Web URL (Auto-Sync)
                </label>
                <div className="relative">
                  <input
                    type="url"
                    value={desktopLiveWebUrl}
                    onChange={(e) => setDesktopLiveWebUrl(e.target.value)}
                    placeholder={DEFAULT_LIVE_WEB_URL}
                    className="w-full pl-8 pr-3 py-2.5 border border-slate-300 rounded-xl font-mono text-slate-900"
                  />
                  <Globe className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                </div>
              </div>
            </div>

            {desktopUpdateFeedback && (
              <div
                className={`p-2.5 rounded-xl border text-xs font-semibold flex items-start gap-2 ${
                  desktopUpdateFeedback.type === 'error'
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : desktopUpdateFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-indigo-50 border-indigo-200 text-indigo-900'
                }`}
              >
                {desktopUpdateFeedback.type === 'error' ? (
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                ) : desktopUpdateFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <RefreshCw className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                )}
                <span>{desktopUpdateFeedback.msg}</span>
              </div>
            )}

            {desktopMode && desktopUpdateStatus?.downloaded && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center justify-between gap-2">
                <span className="font-bold">
                  Update v{desktopUpdateStatus.latestVersion} downloaded and ready to install!
                </span>
                <button
                  type="button"
                  onClick={() => installDesktopUpdate()}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                >
                  Restart &amp; Install
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100 text-xs">
              {desktopMode && (
                <button
                  type="button"
                  onClick={handleCheckDesktopUpdates}
                  className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${desktopUpdateStatus?.checking || checkingAppUpdate ? 'animate-spin' : ''}`} />
                  <span>{desktopUpdateStatus?.checking || checkingAppUpdate ? 'Checking...' : 'Check for Desktop Updates'}</span>
                </button>
              )}
              <button
                type="button"
                disabled={!canModifySettings}
                onClick={handleSaveDesktopRepoConfig}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Desktop Update Settings</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-indigo-600" />
                <div>
                  <h3 className="font-bold text-sm text-slate-900">App Update</h3>
                  <p className="text-[11px] text-slate-500">
                    Check if a new version of the app is available.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  disabled={checkingAppUpdate || Boolean(desktopUpdateStatus?.checking)}
                  onClick={handleCheckDesktopUpdates}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      checkingAppUpdate || desktopUpdateStatus?.checking ? 'animate-spin' : ''
                    }`}
                  />
                  <span>
                    {checkingAppUpdate || desktopUpdateStatus?.checking
                      ? 'Checking...'
                      : 'Check New Update'}
                  </span>
                </button>

                {((desktopMode &&
                  (desktopUpdateStatus?.available || desktopUpdateStatus?.downloaded)) ||
                  (!desktopMode && webUpdateAvailable)) && (
                  <button
                    type="button"
                    disabled={pendingUpdateRestart && !desktopUpdateStatus?.downloaded}
                    onClick={() => void handleRestartAndApplyUpdate()}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-75 text-white font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${
                        pendingUpdateRestart && !desktopUpdateStatus?.downloaded ? 'animate-spin' : ''
                      }`}
                    />
                    <span>
                      {pendingUpdateRestart && !desktopUpdateStatus?.downloaded
                        ? `Updating (${desktopUpdateStatus?.progressPercent ?? 0}%)...`
                        : 'Restart & Update'}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {desktopUpdateFeedback && (
              <div
                className={`p-2.5 rounded-xl border text-xs font-semibold flex items-start gap-2 ${
                  desktopUpdateFeedback.type === 'error'
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : desktopUpdateFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-indigo-50 border-indigo-200 text-indigo-900'
                }`}
              >
                {desktopUpdateFeedback.type === 'error' ? (
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                ) : desktopUpdateFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <RefreshCw className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                )}
                <span>{desktopUpdateFeedback.msg}</span>
              </div>
            )}
          </div>
        )}
      </div>
    )}

    {/* TAB 4: VAT Settings */}
    {activeTab === 'vat_settings' && (
      <div className="space-y-6 animate-in fade-in-50 duration-150">
        {/* Tab Header Banner */}
        <div className="flex items-center justify-between p-4 bg-gradient-to-r from-emerald-50/80 to-slate-50 border border-emerald-100 rounded-2xl">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900">Bahrain VAT &amp; Tax Configuration</h3>
              <p className="text-xs text-slate-500">
                VAT enable/disable, tax rate (10%), tax-inclusive/exclusive pricing, and TRN rules
              </p>
            </div>
          </div>
          <button
            type="submit"
            disabled={!canModifySettings}
            className="hidden sm:flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white font-bold text-xs shadow-xs transition-all cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Changes</span>
          </button>
        </div>

        {/* 3. Bahrain VAT Configuration (Enable/Disable & TRN) */}
        <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Receipt className="w-4 h-4 text-emerald-600" />
              <h3 className="font-bold text-sm text-slate-900">Bahrain VAT (Value Added Tax) Settings</h3>
            </div>
            <div
              className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                vatEnabled
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-slate-100 text-slate-600 border-slate-200'
              }`}
            >
              {vatEnabled ? 'VAT Enabled (10%)' : 'VAT Disabled (0% Exempt)'}
            </div>
          </div>

          {/* VAT Enable / Disable Toggle Switch */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="font-bold text-xs text-slate-900">
                Enable Bahrain VAT Calculation
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {vatEnabled
                  ? '10% VAT is automatically calculated on POS checkout, listed on customer invoices, and reported with TRN.'
                  : 'VAT calculation is deactivated (0% rate). Invoices and prints will display VAT Exempt / Non-VAT.'}
              </p>
            </div>

            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                id="toggle-vat-enabled"
                type="checkbox"
                checked={vatEnabled}
                onChange={(e) => {
                  const nextVal = e.target.checked;
                  setVatEnabled(nextVal);
                  if (nextVal) {
                    setVatQrEnabled(true);
                  }
                  storage.updateSettings(
                    {
                      vatEnabled: nextVal,
                      enableVat: nextVal,
                      ...(nextVal ? { vatQrEnabled: true, enableVatQr: true } : {}),
                    },
                    selectedShopId
                  );
                }}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-300 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
              <span className="ml-2 text-xs font-bold text-slate-800">
                {vatEnabled ? 'Enabled' : 'Disabled'}
              </span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Bahrain VAT TRN Number (15 Digits)
              </label>
              <input
                type="text"
                value={vatNumber}
                onChange={(e) => setVatNumber(e.target.value)}
                placeholder="Enter 15-digit VAT TRN"
                disabled={!vatEnabled}
                className={`w-full px-3 py-2.5 border rounded-xl font-mono font-bold ${
                  vatEnabled
                    ? 'border-slate-300 text-slate-900 bg-white'
                    : 'border-slate-200 text-slate-400 bg-slate-100 cursor-not-allowed'
                }`}
              />
              {!vatEnabled && (
                <span className="text-[10px] text-slate-400 mt-0.5 block">
                  TRN inactive while VAT is disabled
                </span>
              )}
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                VAT Tax Rate (% in Bahrain)
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="100"
                  value={vatEnabled ? taxRate : '0'}
                  onChange={(e) => setTaxRate(e.target.value)}
                  disabled={!vatEnabled}
                  className={`w-full pr-8 pl-3 py-2.5 border rounded-xl font-mono font-bold ${
                    vatEnabled
                      ? 'border-slate-300 text-slate-900 bg-white'
                      : 'border-slate-200 text-slate-400 bg-slate-100 cursor-not-allowed'
                  }`}
                />
                <Percent className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-3.5" />
              </div>
            </div>

            <div className="flex items-center pt-2 sm:pt-6">
              <label className={`flex items-center gap-2 select-none ${vatEnabled ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}`}>
                <input
                  type="checkbox"
                  checked={pricesIncludeTax}
                  onChange={(e) => setPricesIncludeTax(e.target.checked)}
                  disabled={!vatEnabled}
                  className="w-4 h-4 text-blue-600 rounded"
                />
                <span className="font-semibold text-slate-800">
                  Retail shelf prices already include VAT
                </span>
              </label>
            </div>
          </div>

          {/* Dedicated Shop-Specific VAT QR Code Option */}
          <div className="pt-3 border-t border-slate-200">
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <QrCode className="w-4 h-4 text-emerald-600" />
                    <span className="font-bold text-xs text-slate-900">
                      VAT QR Code on Invoices &amp; Exports
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        vatEnabled && vatQrEnabled
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-slate-200 text-slate-600 border-slate-300'
                      }`}
                    >
                      {vatEnabled && vatQrEnabled ? 'VAT QR Active' : 'VAT QR Disabled'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    When enabled, renders a scannable VAT QR code at the bottom of printed Thermal/A4 invoices and exported PDF/PNG files. Scanning opens a cookie-free public read-only tax invoice displaying Shop Name &amp; Logo, VAT TRN, CR Number, Address &amp; Contact, Invoice No, Date/Time, Itemized Quantities &amp; Prices, Subtotal, VAT Rate &amp; Amount, Grand Total, Paid Amount, Balance Due, Payment Method, and Terms — with all customer personal details excluded.
                  </p>
                </div>

                <label className={`relative inline-flex items-center shrink-0 ${vatEnabled ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}`}>
                  <input
                    id="toggle-vat-qr-enabled"
                    type="checkbox"
                    checked={vatEnabled && vatQrEnabled}
                    disabled={!vatEnabled}
                    onChange={(e) => {
                      const nextVal = e.target.checked;
                      setVatQrEnabled(nextVal);
                      storage.updateSettings(
                        {
                          vatQrEnabled: nextVal,
                          enableVatQr: nextVal,
                        },
                        selectedShopId
                      );
                    }}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-300 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                  <span className="ml-2 text-xs font-bold text-slate-800">
                    {vatEnabled && vatQrEnabled ? 'Enabled' : 'Disabled'}
                  </span>
                </label>
              </div>

              {/* Public Production URL Input */}
              <div className="p-3 bg-white rounded-lg border border-slate-200 space-y-2">
                <label className="block text-[11px] font-bold text-slate-800">
                  Public Invoice QR Base URL (Production HTTPS Domain)
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={publicInvoiceBaseUrl}
                    onChange={(e) => setPublicInvoiceBaseUrl(e.target.value)}
                    placeholder={getDefaultPublicProductionOrigin()}
                    disabled={!vatEnabled}
                    className="flex-1 px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-hidden"
                  />
                  <button
                    type="button"
                    onClick={() => setPublicInvoiceBaseUrl(getDefaultPublicProductionOrigin())}
                    disabled={!vatEnabled}
                    className="px-3 py-2 text-[11px] font-semibold rounded-lg border border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                  >
                    Use Firebase Hosting Default
                  </button>
                </div>
                {publicInvoiceBaseUrl.trim() && isWorkspaceOrProxyUrl(publicInvoiceBaseUrl) ? (
                  <p className="text-[11px] font-semibold text-rose-600">
                    Workspace/preview URLs (such as ais-dev or ais-pre) require login cookies and are automatically blocked. Customer QRs will use {getDefaultPublicProductionOrigin()} until a public HTTPS domain is entered.
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-500">
                    Active QR Host:{' '}
                    <span className="font-mono font-semibold text-slate-800">
                      {normalizePublicProductionBaseUrl(publicInvoiceBaseUrl) || getDefaultPublicProductionOrigin()}
                    </span>
                    . Customer QR codes never use temporary AI Studio preview URLs so Safari on iOS and Android Chrome open receipts without security-cookie prompts.
                  </p>
                )}
              </div>

              {/* Compliance & Separation Notice */}
              <div className="p-3 bg-white rounded-lg border border-slate-200 text-[11px] text-slate-600 space-y-1 leading-relaxed">
                <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span>Important Compliance &amp; Separation Details</span>
                </div>
                <p>
                  • <strong>BenefitPay Payment QR Kept Separate:</strong> Your BenefitPay Payment QR (&ldquo;Scan To Pay&rdquo;) remains at the top header of receipts and is never replaced or altered by this VAT QR. Both operate independently.
                </p>
                <p>
                  • <strong>Regulatory Status:</strong> Follows official Bahrain Decree-Law No. (48) of 2018 on VAT and Executive Regulations for tax invoice verification. Official NBR Continuous Transaction Control (CTC) cryptographic digital signing endpoints will be integrated once the NBR central platform standard is formally finalized and published for retail SMEs.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    )}

    {/* TAB 5: Card POS Fee & Settlement Settings */}
    {activeTab === 'card_fee_settings' && (
      <div className="space-y-6 animate-in fade-in-50 duration-150">
        {/* Tab Header Banner */}
        <div className="flex items-center justify-between p-4 bg-gradient-to-r from-indigo-50/80 to-slate-50 border border-indigo-100 rounded-2xl">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900">Card POS Fee &amp; Settlement Settings</h3>
              <p className="text-xs text-slate-500">
                Fee percentage, enable/disable, and settlement date options
              </p>
            </div>
          </div>
          <button
            type="submit"
            disabled={!canModifySettings}
            className="hidden sm:flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white font-bold text-xs shadow-xs transition-all cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Changes</span>
          </button>
        </div>

        {/* Card POS Fee Settings (Per-Shop Isolation & Decimal Percentage) */}
        <div
          id="card-pos-fee-settings-section"
          className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <div className="p-2 bg-indigo-50 text-indigo-600 rounded-xl">
                <CreditCard className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-sm text-slate-900">
                    Card POS Fee Settings
                  </h3>
                  <span className="text-[10px] bg-indigo-100 text-indigo-800 font-semibold px-2 py-0.5 rounded-full">
                    Shop-Specific
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Configure credit / debit card machine surcharge commission rate for{' '}
                  <strong className="text-slate-700">{currentShop?.name || 'this shop'}</strong>.
                </p>
              </div>
            </div>

            <div className="text-[11px] text-slate-400 font-mono">
              Branch ID: <span className="text-slate-600 font-bold">{selectedShopId}</span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border border-slate-200 bg-slate-50/70">
            <div>
              <div className="font-bold text-xs text-slate-900">
                Enable Card POS Fee Surcharge
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {cardFeeEnabled
                  ? `Card POS surcharge of ${cardFeePercentage}% is active for card payment transactions in this shop.`
                  : 'Card POS fee is deactivated (0%). No extra surcharge applied for card payments in this shop.'}
              </p>
            </div>

            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                id="toggle-card-fee-enabled"
                type="checkbox"
                checked={cardFeeEnabled}
                onChange={(e) => {
                  const nextVal = e.target.checked;
                  setCardFeeEnabled(nextVal);
                  const parsedRate = parseFloat(cardFeePercentage);
                  storage.updateSettings(
                    {
                      cardFeeEnabled: nextVal,
                      cardFeePercentage: !isNaN(parsedRate) && parsedRate >= 0 ? parsedRate : 2.5,
                    },
                    selectedShopId
                  );
                }}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-300 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
              <span className="ml-2 text-xs font-bold text-slate-800">
                {cardFeeEnabled ? 'Enabled' : 'Disabled'}
              </span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Card POS Fee Percentage (%)
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  placeholder="e.g. 2.5"
                  value={cardFeePercentage}
                  onChange={(e) => {
                    setCardFeePercentage(e.target.value);
                    const val = parseFloat(e.target.value);
                    if (!isNaN(val) && val >= 0) {
                      storage.updateSettings(
                        {
                          cardFeeEnabled,
                          cardFeePercentage: val,
                        },
                        selectedShopId
                      );
                    }
                  }}
                  disabled={!cardFeeEnabled}
                  className={`w-full pr-8 pl-3 py-2.5 border rounded-xl font-mono font-bold transition-colors ${
                    cardFeeEnabled
                      ? 'border-indigo-300 text-slate-900 bg-white focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500'
                      : 'border-slate-200 text-slate-400 bg-slate-100 cursor-not-allowed'
                  }`}
                />
                <Percent className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-3.5" />
              </div>
              <p className="text-[10px] text-slate-400 mt-1">
                Supports decimal percentages such as 2%, 2.25%, 2.5%, etc.
              </p>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Quick Preset Rates
              </label>
              <div className="flex flex-wrap gap-2 pt-0.5">
                {[
                  { label: '1.5%', value: '1.5' },
                  { label: '2.0%', value: '2.0' },
                  { label: '2.25%', value: '2.25' },
                  { label: '2.5%', value: '2.5' },
                  { label: '3.0%', value: '3.0' },
                ].map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    disabled={!cardFeeEnabled}
                    onClick={() => {
                      setCardFeePercentage(preset.value);
                      storage.updateSettings(
                        {
                          cardFeeEnabled,
                          cardFeePercentage: parseFloat(preset.value),
                        },
                        selectedShopId
                      );
                    }}
                    className={`px-3 py-2 rounded-lg text-xs font-mono font-semibold transition-all ${
                      cardFeeEnabled && parseFloat(cardFeePercentage) === parseFloat(preset.value)
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : cardFeeEnabled
                        ? 'bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-200'
                        : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-slate-400 mt-1.5">
                Click a preset button or enter any custom decimal percentage above.
              </p>
            </div>
          </div>
        </div>
      </div>
    )}

    {/* TAB 2: Print Settings */}
    {activeTab === 'print_settings' && (
      <div className="space-y-6 animate-in fade-in-50 duration-150">
        {/* Tab Header Banner */}
        <div className="flex items-center justify-between p-4 bg-gradient-to-r from-blue-50/80 to-slate-50 border border-blue-100 rounded-2xl">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Printer className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900">Print Settings</h3>
              <p className="text-xs text-slate-500">
                Thermal POS 80mm receipts, barcode labels, A4 format, invoice layout, and logo/QR sizes
              </p>
            </div>
          </div>
          <button
            type="submit"
            disabled={!canModifySettings}
            className="hidden sm:flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white font-bold text-xs shadow-xs transition-all cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Changes</span>
          </button>
        </div>

        {/* 4. Printer Settings (80mm Thermal Receipt Printer & Barcode Label Printer Stored Separately) */}
        <div
          id="printer-settings-section"
          className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Printer className="w-4 h-4 text-blue-600" />
              <div>
                <h3 className="font-bold text-sm text-slate-900">
                  Printer Settings (Thermal POS Receipt vs. Barcode Label vs. A4)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Thermal Receipt Printer and Barcode Label Printer are stored separately. Sale &amp; Print routes 80mm receipts exclusively to your saved Thermal Printer.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200">
                {hasDirectDesktopPrintBridge()
                  ? `Direct Desktop Print Active${detectedPrinters.length > 0 ? ` (${detectedPrinters.length} OS)` : ''}`
                  : 'Native Print Spooler Ready'}
              </span>
              <button
                type="button"
                id="btn-auto-detect-printers"
                disabled={detectingPrinters}
                onClick={() => handleRefreshPrinters(true, false)}
                className="px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                title="Scan connected Windows/OS printers on this PC and auto-bind Thermal, Barcode & A4 printers"
              >
                <RefreshCw className={`w-3 h-3 ${detectingPrinters ? 'animate-spin' : ''}`} />
                <span>{detectingPrinters ? 'Scanning...' : 'Auto-Detect & Bind Printers'}</span>
              </button>
            </div>
          </div>

          {printerError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{printerError}</span>
            </div>
          )}

          {printerSavedMessage && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{printerSavedMessage}</span>
            </div>
          )}

          {/* Default Sale Auto-Print Format Switch (Thermal 80mm vs A4 Full Page) */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-slate-900">
                  Invoice Print Mode (Sale &amp; Print / Ctrl+P Auto-Routing)
                </div>
                <p className="text-[11px] text-slate-500">
                  Choose whether <strong>Sale &amp; Print</strong> and <strong>Ctrl+P</strong> automatically print to <strong>80mm Thermal Roll</strong> (silent backend print) or <strong>Full Page A4 Sheet</strong>.
                </p>
              </div>
              <span className="text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-white border border-slate-300 text-slate-800">
                Active: {thermalWidth === 'a4' ? 'Full Page A4' : 'Thermal 80mm'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                id="btn-print-mode-thermal"
                onClick={() => {
                  setThermalWidth('80mm');
                  if (canModifySettings) {
                    storage.updateSettings({ thermalWidth: '80mm' }, selectedShopId);
                    setPrinterSavedMessage('Default Print Mode set to Thermal 80mm (Backend Silent Auto-Print).');
                    setTimeout(() => setPrinterSavedMessage(null), 3500);
                  }
                }}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-2.5 ${
                  thermalWidth !== 'a4'
                    ? 'border-blue-600 bg-white ring-2 ring-blue-500/20 shadow-2xs'
                    : 'border-slate-200 bg-white/70 hover:bg-white'
                }`}
              >
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${thermalWidth !== 'a4' ? 'bg-blue-600 text-white' : 'bg-slate-200 text-slate-600'}`}>
                  <Receipt className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 flex items-center gap-1.5">
                    <span>Thermal 80mm Receipt</span>
                    {thermalWidth !== 'a4' && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-bold">Selected</span>
                    )}
                  </div>
                  <div className="text-[10.5px] text-slate-500 mt-0.5">
                    Backend silent auto-print to your connected 80mm POS printer (any brand).
                  </div>
                </div>
              </button>

              <button
                type="button"
                id="btn-print-mode-a4"
                onClick={() => {
                  setThermalWidth('a4');
                  if (canModifySettings) {
                    storage.updateSettings({ thermalWidth: 'a4' }, selectedShopId);
                    setPrinterSavedMessage('Default Print Mode set to Full Page A4 Invoice.');
                    setTimeout(() => setPrinterSavedMessage(null), 3500);
                  }
                }}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-2.5 ${
                  thermalWidth === 'a4'
                    ? 'border-emerald-600 bg-white ring-2 ring-emerald-500/20 shadow-2xs'
                    : 'border-slate-200 bg-white/70 hover:bg-white'
                }`}
              >
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${thermalWidth === 'a4' ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'}`}>
                  <FileText className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 flex items-center gap-1.5">
                    <span>Full Page A4 Invoice</span>
                    {thermalWidth === 'a4' && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">Selected</span>
                    )}
                  </div>
                  <div className="text-[10.5px] text-slate-500 mt-0.5">
                    Sale &amp; Print and Ctrl+P automatically print full-page A4 VAT invoices.
                  </div>
                </div>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            {/* A. 80mm Thermal Receipt Printer */}
            <div className="p-4 rounded-xl bg-blue-50/50 border border-blue-200/80 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="select-thermal-printer"
                  className="font-bold text-slate-900 flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span>80mm Thermal Printer</span>
                </label>
                <button
                  type="button"
                  onClick={() => handleTestPrinter('thermal')}
                  className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white cursor-pointer shrink-0"
                >
                  Test Print
                </button>
              </div>

              <select
                id="select-thermal-printer"
                value={
                  COMMON_THERMAL_80MM_PRINTERS.some((p) => p.name === thermalPrinterName) ||
                  detectedPrinters.some((p) => p.name === thermalPrinterName)
                    ? thermalPrinterName
                    : '__custom__'
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (val !== '__custom__') {
                    setThermalPrinterName(val);
                    setPrinterError(null);
                    persistPrintersImmediately(
                      val,
                      barcodePrinterName,
                      a4PrinterName,
                      directThermalPrint,
                      directBarcodePrint
                    );
                  }
                }}
                className="w-full px-3 py-2 border border-blue-300 rounded-xl text-slate-900 bg-white font-semibold focus:outline-hidden focus:border-blue-600"
              >
                {detectedPrinters.length > 0 && (
                  <optgroup label="Detected Printers on This PC">
                    {detectedPrinters
                      .filter((p) => !isBarcodePrinterName(p.name, barcodePrinterName))
                      .map((p) => (
                        <option key={`det-th-${p.name}`} value={p.name}>
                          {p.label}
                        </option>
                      ))}
                  </optgroup>
                )}
                <optgroup label="Any 80mm POS Thermal Printer Brand">
                  {COMMON_THERMAL_80MM_PRINTERS.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.label}
                    </option>
                  ))}
                </optgroup>
                <option value="__custom__">Custom Windows / OS Queue Name...</option>
              </select>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Active Queue Name (This PC):
                </label>
                <input
                  id="input-thermal-printer-name"
                  type="text"
                  value={thermalPrinterName}
                  onChange={(e) => {
                    setThermalPrinterName(e.target.value);
                    setPrinterError(null);
                  }}
                  placeholder="e.g. POS80 Printer / EPSON TM-T20III"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-mono text-xs font-bold text-slate-900 focus:outline-hidden focus:border-blue-600"
                />
              </div>

              <p className="text-[10px] text-slate-600 leading-relaxed">
                Works with Gainscha, POS80, Epson, Xprinter, Rongta, Star, Bixolon, Citizen, HPRT &amp; more.
              </p>
            </div>

            {/* B. Dedicated Barcode Label Printer */}
            <div className="p-4 rounded-xl bg-purple-50/50 border border-purple-200/80 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="select-barcode-printer"
                  className="font-bold text-slate-900 flex items-center gap-1.5"
                >
                  <Barcode className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                  <span>Barcode Label Printer</span>
                </label>
                <button
                  type="button"
                  onClick={() => handleTestPrinter('barcode')}
                  className="text-[10px] font-bold px-2 py-0.5 rounded bg-purple-600 hover:bg-purple-700 text-white cursor-pointer shrink-0"
                >
                  Test Print
                </button>
              </div>

              <select
                id="select-barcode-printer"
                value={
                  COMMON_BARCODE_LABEL_PRINTERS.some((p) => p.name === barcodePrinterName) ||
                  detectedPrinters.some((p) => p.name === barcodePrinterName)
                    ? barcodePrinterName
                    : '__custom__'
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (val !== '__custom__') {
                    setBarcodePrinterName(val);
                    setPrinterError(null);
                    persistPrintersImmediately(
                      thermalPrinterName,
                      val,
                      a4PrinterName,
                      directThermalPrint,
                      directBarcodePrint
                    );
                  }
                }}
                className="w-full px-3 py-2 border border-purple-300 rounded-xl text-slate-900 bg-white font-semibold focus:outline-hidden focus:border-purple-600"
              >
                {detectedPrinters.length > 0 && (
                  <optgroup label="Detected Printers on This PC">
                    {detectedPrinters
                      .filter((p) => !isThermalReceiptPrinterName(p.name, thermalPrinterName))
                      .map((p) => (
                        <option key={`det-bc-${p.name}`} value={p.name}>
                          {p.label}
                        </option>
                      ))}
                  </optgroup>
                )}
                <optgroup label="Any Barcode Sticker Printer Brand">
                  {COMMON_BARCODE_LABEL_PRINTERS.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.label}
                    </option>
                  ))}
                </optgroup>
                <option value="__custom__">Custom Barcode Label Queue...</option>
              </select>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Active Queue Name (This PC):
                </label>
                <input
                  id="input-barcode-printer-name"
                  type="text"
                  value={barcodePrinterName}
                  onChange={(e) => {
                    setBarcodePrinterName(e.target.value);
                    setPrinterError(null);
                  }}
                  placeholder="e.g. ZDesigner ZD220 / Xprinter XP-365B / TSC"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-mono text-xs font-bold text-slate-900 focus:outline-hidden focus:border-purple-600"
                />
              </div>

              <p className="text-[10px] text-slate-600 leading-relaxed">
                Stored separately from Receipt Printer. Used by Barcode Generator &amp; Purchase Labels.
              </p>
            </div>

            {/* C. Standard A4 Invoice Printer */}
            <div className="p-4 rounded-xl bg-emerald-50/50 border border-emerald-200/80 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="select-a4-printer"
                  className="font-bold text-slate-900 flex items-center gap-1.5"
                >
                  <FileText className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Standard A4 Printer</span>
                </label>
                <button
                  type="button"
                  onClick={() => handleTestPrinter('a4')}
                  className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer shrink-0"
                >
                  Test Print
                </button>
              </div>

              <select
                id="select-a4-printer"
                value={
                  COMMON_A4_PRINTERS.some((p) => p.name === a4PrinterName) ||
                  detectedPrinters.some((p) => p.name === a4PrinterName)
                    ? a4PrinterName
                    : '__custom__'
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (val !== '__custom__') {
                    setA4PrinterName(val);
                    setPrinterError(null);
                    persistPrintersImmediately(
                      thermalPrinterName,
                      barcodePrinterName,
                      val,
                      directThermalPrint,
                      directBarcodePrint
                    );
                  }
                }}
                className="w-full px-3 py-2 border border-emerald-300 rounded-xl text-slate-900 bg-white font-semibold focus:outline-hidden focus:border-emerald-600"
              >
                {detectedPrinters.length > 0 && (
                  <optgroup label="Detected Printers on This PC">
                    {detectedPrinters.map((p) => (
                      <option key={`det-a4-${p.name}`} value={p.name}>
                        {p.label}
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="Standard A4 Laser / Inkjet Printers">
                  {COMMON_A4_PRINTERS.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.label}
                    </option>
                  ))}
                </optgroup>
                <option value="__custom__">Custom A4 Printer Queue...</option>
              </select>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Active Queue Name (This PC):
                </label>
                <input
                  id="input-a4-printer-name"
                  type="text"
                  value={a4PrinterName}
                  onChange={(e) => setA4PrinterName(e.target.value)}
                  placeholder="e.g. HP LaserJet / Canon / Epson EcoTank"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-mono text-xs font-bold text-slate-900 focus:outline-hidden focus:border-emerald-600"
                />
              </div>

              <p className="text-[10px] text-slate-600 leading-relaxed">
                Used automatically when <strong>Full Page A4 Invoice</strong> mode is selected.
              </p>
            </div>
          </div>

          {/* Direct Print Toggles */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
              <div>
                <div className="font-bold text-slate-900">
                  Direct Silent Print on &ldquo;Sale &amp; Print&rdquo; (Thermal / A4)
                </div>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Sends invoice directly to your selected Thermal or A4 printer silently in Desktop mode.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={directThermalPrint}
                  onChange={(e) => setDirectThermalPrint(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-10 h-5 bg-slate-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
              </label>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
              <div>
                <div className="font-bold text-slate-900">
                  Direct Barcode Print to Zebra / Label Printer
                </div>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Sends single &amp; bulk barcode labels silently to your saved Barcode Printer when supported.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={directBarcodePrint}
                  onChange={(e) => setDirectBarcodePrint(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-10 h-5 bg-slate-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-purple-600"></div>
              </label>
            </div>
          </div>

          {/* Dedicated Save Printer Settings Footer */}
          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="text-[11px] text-slate-500 font-mono">
              Routing: <strong className="text-blue-700">80mm → {thermalPrinterName || DEFAULT_THERMAL_PRINTER}</strong>{' '}
              | <strong className="text-purple-700">Barcode → {barcodePrinterName || DEFAULT_BARCODE_PRINTER}</strong>{' '}
              | <strong className="text-emerald-700">A4 → {a4PrinterName || DEFAULT_A4_PRINTER}</strong>
            </div>

            <button
              type="button"
              id="btn-save-printer-settings"
              disabled={!canModifySettings}
              onClick={handleSavePrinterSettings}
              className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white font-bold text-xs flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Printer Settings</span>
            </button>
          </div>
        </div>

        {/* 5. Thermal Receipt, Invoice Theme, Thermal Logo Size & BenefitPay Details */}
        <div
          id="invoice-theme-and-receipt-section"
          className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-purple-600" />
              <div>
                <h3 className="font-bold text-sm text-slate-900">
                  Invoice Theme, Thermal Logo Size &amp; Receipt Paper Format
                </h3>
                <p className="text-[11px] text-slate-500">
                  Configure saved visual theme for A4, PDF, WhatsApp Invoice Image &amp; Thermal receipts, plus dedicated Thermal Logo sizing.
                </p>
              </div>
            </div>

            {themeSavedFeedback && (
              <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>{themeSavedFeedback}</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-7 space-y-5 min-w-0">
          {/* A) INVOICE THEME SETTINGS */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Palette className="w-4 h-4 text-emerald-600" />
                <div>
                  <span className="font-bold text-slate-900 block">
                    Invoice Theme / Color Scheme (A4 Invoice, PDF, WhatsApp Image &amp; Thermal)
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Applied consistently across A4 Print, exported Invoice PDF, WhatsApp Invoice Image, and Thermal Receipt headers.
                  </span>
                </div>
              </div>
              {!isAdmin && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                  Admin Only
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {(
                [
                  {
                    id: 'green' as InvoiceThemeOption,
                    label: 'Green',
                    desc: 'Emerald / Forest Green',
                    swatchBg: '#047857',
                    swatchBorder: '#a7f3d0',
                    badgeBg: '#ecfdf5',
                    badgeText: '#065f46',
                  },
                  {
                    id: 'blue' as InvoiceThemeOption,
                    label: 'Blue',
                    desc: 'Royal / Corporate Blue',
                    swatchBg: '#1d4ed8',
                    swatchBorder: '#bfdbfe',
                    badgeBg: '#eff6ff',
                    badgeText: '#1e40af',
                  },
                  {
                    id: 'white' as InvoiceThemeOption,
                    label: 'White',
                    desc: 'Clean Monochrome / Ink-Saver',
                    swatchBg: '#ffffff',
                    swatchBorder: '#0f172a',
                    badgeBg: '#f8fafc',
                    badgeText: '#0f172a',
                  },
                  {
                    id: 'slate' as InvoiceThemeOption,
                    label: 'Classic Dark',
                    desc: 'Executive Dark Slate',
                    swatchBg: '#0f172a',
                    swatchBorder: '#cbd5e1',
                    badgeBg: '#f1f5f9',
                    badgeText: '#0f172a',
                  },
                  {
                    id: 'classic' as InvoiceThemeOption,
                    label: 'Classic Pro',
                    desc: 'Reference Navy & Gold Style',
                    swatchBg: '#b45309',
                    swatchBorder: '#fcd34d',
                    badgeBg: '#fffbeb',
                    badgeText: '#92400e',
                  },
                ] as const
              ).map((opt) => {
                const isSelected = invoiceTheme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    id={`btn-invoice-theme-${opt.id}`}
                    disabled={!isAdmin || !canUseCustomBranding}
                    onClick={() => {
                      if (!isAdmin || !canUseCustomBranding) return;
                      setInvoiceTheme(opt.id);
                      storage.updateSettings({ invoiceTheme: opt.id }, selectedShopId);
                      setThemeSavedFeedback(`Invoice Theme saved: ${opt.label}`);
                      setTimeout(() => setThemeSavedFeedback(null), 3500);
                    }}
                    className={`p-3 rounded-xl border text-left transition-all flex flex-col justify-between gap-2 ${
                      !isAdmin || !canUseCustomBranding ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                    } ${
                      isSelected
                        ? 'border-blue-600 bg-white ring-2 ring-blue-500/20 shadow-2xs'
                        : 'border-slate-200 bg-white/80 hover:bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="w-6 h-6 rounded-lg border-2 shrink-0 shadow-2xs"
                        style={{
                          backgroundColor: opt.swatchBg,
                          borderColor: opt.swatchBorder,
                        }}
                      />
                      {isSelected && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                          Active
                        </span>
                      )}
                    </div>
                    <div>
                      <div className="font-bold text-xs text-slate-900">{opt.label}</div>
                      <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                        {opt.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* B) THERMAL LOGO SIZE */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Maximize2 className="w-4 h-4 text-blue-600" />
                <div>
                  <span className="font-bold text-slate-900 block">
                    Thermal Receipt Logo Size (80mm Thermal Print Only)
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Controls the size of your saved shop logo on Thermal Receipts without altering your stored logo or A4 layout.
                  </span>
                </div>
              </div>
              <span className="text-[11px] font-mono font-bold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-200">
                Current:{' '}
                {
                  getThermalLogoDimensions(
                    thermalLogoSize,
                    false,
                    thermalLogoCustomWidthMm,
                    thermalLogoCustomHeightMm
                  ).label
                }
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {(
                [
                  {
                    id: 'small' as ThermalLogoSizeOption,
                    title: 'Small',
                    subtitle: 'Compact (26mm × 9mm)',
                  },
                  {
                    id: 'medium' as ThermalLogoSizeOption,
                    title: 'Medium',
                    subtitle: 'Balanced Standard (38mm × 14mm)',
                  },
                  {
                    id: 'large' as ThermalLogoSizeOption,
                    title: 'Large',
                    subtitle: 'Prominent Banner (56mm × 22mm)',
                  },
                  {
                    id: 'custom' as ThermalLogoSizeOption,
                    title: 'Custom',
                    subtitle: `Custom (${thermalLogoCustomWidthMm}mm × ${thermalLogoCustomHeightMm}mm)`,
                  },
                ] as const
              ).map((sz) => {
                const active = thermalLogoSize === sz.id;
                return (
                  <button
                    key={sz.id}
                    type="button"
                    id={`btn-thermal-logo-size-${sz.id}`}
                    disabled={!isAdmin}
                    onClick={() => {
                      if (!isAdmin) return;
                      setThermalLogoSize(sz.id);
                      storage.updateSettings({
                        thermalLogoSize: sz.id,
                        thermalLogoCustomWidthMm,
                        thermalLogoCustomHeightMm,
                      }, selectedShopId);
                      setThemeSavedFeedback(`Thermal Logo Size saved: ${sz.title}`);
                      setTimeout(() => setThemeSavedFeedback(null), 3500);
                    }}
                    className={`p-3 rounded-xl border text-left transition-all flex items-center justify-between gap-2 ${
                      !isAdmin ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                    } ${
                      active
                        ? 'border-blue-600 bg-white ring-2 ring-blue-500/20 shadow-2xs'
                        : 'border-slate-200 bg-white/80 hover:bg-white hover:border-slate-300'
                    }`}
                  >
                    <div>
                      <div className="font-bold text-xs text-slate-900">{sz.title}</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">{sz.subtitle}</div>
                    </div>
                    {active && (
                      <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>

            {thermalLogoSize === 'custom' && (
              <div className="p-3 rounded-xl bg-white border border-blue-200 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Custom Logo Width (mm):{' '}
                    <span className="font-mono text-blue-700">{thermalLogoCustomWidthMm}mm</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={12}
                      max={72}
                      disabled={!isAdmin}
                      value={thermalLogoCustomWidthMm}
                      onChange={(e) => {
                        const w = Math.min(72, Math.max(12, Number(e.target.value) || 44));
                        setThermalLogoCustomWidthMm(w);
                        scheduleDebouncedSettingsUpdate({
                          thermalLogoSize: 'custom',
                          thermalLogoCustomWidthMm: w,
                          thermalLogoCustomHeightMm,
                        });
                      }}
                      onPointerUp={() => flushDebouncedSettingsUpdate()}
                      onKeyUp={() => flushDebouncedSettingsUpdate()}
                      className="flex-1 accent-blue-600 cursor-pointer"
                    />
                    <input
                      type="number"
                      min={12}
                      max={72}
                      disabled={!isAdmin}
                      value={thermalLogoCustomWidthMm}
                      onChange={(e) => {
                        const w = Math.min(72, Math.max(12, Number(e.target.value) || 44));
                        setThermalLogoCustomWidthMm(w);
                        scheduleDebouncedSettingsUpdate({
                          thermalLogoSize: 'custom',
                          thermalLogoCustomWidthMm: w,
                          thermalLogoCustomHeightMm,
                        });
                      }}
                      onBlur={() => flushDebouncedSettingsUpdate()}
                      className="w-16 px-2 py-1 border border-slate-300 rounded-lg font-mono text-xs font-bold text-slate-900 text-center"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Custom Logo Height (mm):{' '}
                    <span className="font-mono text-blue-700">{thermalLogoCustomHeightMm}mm</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={6}
                      max={45}
                      disabled={!isAdmin}
                      value={thermalLogoCustomHeightMm}
                      onChange={(e) => {
                        const h = Math.min(45, Math.max(6, Number(e.target.value) || 18));
                        setThermalLogoCustomHeightMm(h);
                        scheduleDebouncedSettingsUpdate({
                          thermalLogoSize: 'custom',
                          thermalLogoCustomWidthMm,
                          thermalLogoCustomHeightMm: h,
                        });
                      }}
                      onPointerUp={() => flushDebouncedSettingsUpdate()}
                      onKeyUp={() => flushDebouncedSettingsUpdate()}
                      className="flex-1 accent-blue-600 cursor-pointer"
                    />
                    <input
                      type="number"
                      min={6}
                      max={45}
                      disabled={!isAdmin}
                      value={thermalLogoCustomHeightMm}
                      onChange={(e) => {
                        const h = Math.min(45, Math.max(6, Number(e.target.value) || 18));
                        setThermalLogoCustomHeightMm(h);
                        scheduleDebouncedSettingsUpdate({
                          thermalLogoSize: 'custom',
                          thermalLogoCustomWidthMm,
                          thermalLogoCustomHeightMm: h,
                        });
                      }}
                      onBlur={() => flushDebouncedSettingsUpdate()}
                      className="w-16 px-2 py-1 border border-slate-300 rounded-lg font-mono text-xs font-bold text-slate-900 text-center"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* C) QR CODE SIZE */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <QrCode className="w-4 h-4 text-emerald-600" />
                <div>
                  <span className="font-bold text-slate-900 block">
                    QR Code Size (Scan To Pay)
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Controls the size of your uploaded QR code so both Logo and QR appear balanced on thermal receipts.
                  </span>
                </div>
              </div>
              <span className="text-[11px] font-mono font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                Current: {getQrCodeDimensions(qrCodeSize, false, thermalQrCustomSizeMm).label}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {(
                [
                  {
                    id: 'small' as QrCodeSizeOption,
                    title: 'Small',
                    subtitle: 'Compact QR (16mm × 16mm)',
                  },
                  {
                    id: 'medium' as QrCodeSizeOption,
                    title: 'Medium',
                    subtitle: 'Balanced Standard (22mm × 22mm)',
                  },
                  {
                    id: 'large' as QrCodeSizeOption,
                    title: 'Large',
                    subtitle: 'Prominent QR (28mm × 28mm)',
                  },
                  {
                    id: 'custom' as QrCodeSizeOption,
                    title: 'Custom',
                    subtitle: `Custom QR (${thermalQrCustomSizeMm}mm × ${thermalQrCustomSizeMm}mm)`,
                  },
                ] as const
              ).map((sz) => {
                const active = qrCodeSize === sz.id;
                return (
                  <button
                    key={sz.id}
                    type="button"
                    id={`btn-qr-code-size-${sz.id}`}
                    disabled={!isAdmin}
                    onClick={() => {
                      if (!isAdmin) return;
                      setQrCodeSize(sz.id);
                      storage.updateSettings({
                        qrCodeSize: sz.id,
                        thermalQrSize: sz.id,
                        thermalQrCustomSizeMm,
                      }, selectedShopId);
                      setThemeSavedFeedback(`QR Code Size saved: ${sz.title}`);
                      setTimeout(() => setThemeSavedFeedback(null), 3500);
                    }}
                    className={`p-3 rounded-xl border text-left transition-all flex items-center justify-between gap-2 ${
                      !isAdmin ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                    } ${
                      active
                        ? 'border-emerald-600 bg-white ring-2 ring-emerald-500/20 shadow-2xs'
                        : 'border-slate-200 bg-white/80 hover:bg-white hover:border-slate-300'
                    }`}
                  >
                    <div>
                      <div className="font-bold text-xs text-slate-900">{sz.title}</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">{sz.subtitle}</div>
                    </div>
                    {active && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>

            {qrCodeSize === 'custom' && (
              <div className="p-3 rounded-xl bg-white border border-emerald-200">
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Custom Thermal QR Size (mm × mm):{' '}
                  <span className="font-mono text-emerald-700">
                    {thermalQrCustomSizeMm}mm × {thermalQrCustomSizeMm}mm
                  </span>
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={10}
                    max={48}
                    disabled={!isAdmin}
                    value={thermalQrCustomSizeMm}
                    onChange={(e) => {
                      const s = Math.min(48, Math.max(10, Number(e.target.value) || 24));
                      setThermalQrCustomSizeMm(s);
                      scheduleDebouncedSettingsUpdate({
                        qrCodeSize: 'custom',
                        thermalQrSize: 'custom',
                        thermalQrCustomSizeMm: s,
                      });
                    }}
                    onPointerUp={() => flushDebouncedSettingsUpdate()}
                    onKeyUp={() => flushDebouncedSettingsUpdate()}
                    className="flex-1 accent-emerald-600 cursor-pointer"
                  />
                  <input
                    type="number"
                    min={10}
                    max={48}
                    disabled={!isAdmin}
                    value={thermalQrCustomSizeMm}
                    onChange={(e) => {
                      const s = Math.min(48, Math.max(10, Number(e.target.value) || 24));
                      setThermalQrCustomSizeMm(s);
                      scheduleDebouncedSettingsUpdate({
                        qrCodeSize: 'custom',
                        thermalQrSize: 'custom',
                        thermalQrCustomSizeMm: s,
                      });
                    }}
                    onBlur={() => flushDebouncedSettingsUpdate()}
                    className="w-16 px-2 py-1 border border-slate-300 rounded-lg font-mono text-xs font-bold text-slate-900 text-center"
                  />
                </div>
              </div>
            )}
          </div>

          {/* D) THERMAL PRINT DARKNESS CONTROLS (Logo Darkness, QR Darkness, Text Darkness - Thermal Only) */}
          <div
            id="thermal-darkness-controls-section"
            className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Printer className="w-4 h-4 text-slate-800" />
                <div>
                  <span className="font-bold text-slate-900 block">
                    Thermal Print Darkness Controls (Thermal Print Only)
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Independently adjust Logo Darkness, QR Darkness, and Text Darkness for Thermal Print output without affecting PDF, PNG, or A4.
                  </span>
                </div>
              </div>
              <button
                type="button"
                id="btn-reset-thermal-darkness"
                onClick={() => {
                  setThermalLogoDarkness(100);
                  setThermalQrDarkness(100);
                  setThermalTextDarkness(100);
                  storage.updateSettings({
                    thermalLogoDarkness: 100,
                    thermalQrDarkness: 100,
                    thermalTextDarkness: 100,
                  }, selectedShopId);
                  setThemeSavedFeedback('Thermal Print Darkness reset to 100%');
                  setTimeout(() => setThemeSavedFeedback(null), 3000);
                }}
                className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-[11px] font-semibold cursor-pointer transition-colors"
              >
                Reset to 100%
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* 1. Logo Darkness */}
              <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="slider-thermal-logo-darkness"
                    className="font-bold text-slate-900 text-xs"
                  >
                    Logo Darkness
                  </label>
                  <span className="font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200 text-[11px]">
                    {thermalLogoDarkness}%
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id="slider-thermal-logo-darkness"
                    type="range"
                    min={20}
                    max={200}
                    step={5}
                    value={thermalLogoDarkness}
                    onChange={(e) => {
                      const val = Math.min(200, Math.max(20, Number(e.target.value) || 100));
                      setThermalLogoDarkness(val);
                      scheduleDebouncedSettingsUpdate({ thermalLogoDarkness: val });
                    }}
                    onPointerUp={() => flushDebouncedSettingsUpdate()}
                    onKeyUp={() => flushDebouncedSettingsUpdate()}
                    className="flex-1 accent-blue-600 cursor-pointer"
                  />
                  <input
                    id="input-thermal-logo-darkness"
                    type="number"
                    min={20}
                    max={200}
                    value={thermalLogoDarkness}
                    onChange={(e) => {
                      const val = Math.min(200, Math.max(20, Number(e.target.value) || 100));
                      setThermalLogoDarkness(val);
                      scheduleDebouncedSettingsUpdate({ thermalLogoDarkness: val });
                    }}
                    onBlur={() => flushDebouncedSettingsUpdate()}
                    className="w-16 px-2 py-1 border border-slate-300 rounded-lg font-mono text-xs font-bold text-slate-900 text-center"
                  />
                </div>
                <div className="flex justify-between text-[10px] text-slate-400">
                  <span>Lighter (20%)</span>
                  <span>Default (100%)</span>
                  <span>Darker (200%)</span>
                </div>
              </div>

              {/* 2. QR Darkness */}
              <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="slider-thermal-qr-darkness"
                    className="font-bold text-slate-900 text-xs"
                  >
                    QR Darkness
                  </label>
                  <span className="font-mono font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 text-[11px]">
                    {thermalQrDarkness}%
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id="slider-thermal-qr-darkness"
                    type="range"
                    min={20}
                    max={200}
                    step={5}
                    value={thermalQrDarkness}
                    onChange={(e) => {
                      const val = Math.min(200, Math.max(20, Number(e.target.value) || 100));
                      setThermalQrDarkness(val);
                      scheduleDebouncedSettingsUpdate({ thermalQrDarkness: val });
                    }}
                    onPointerUp={() => flushDebouncedSettingsUpdate()}
                    onKeyUp={() => flushDebouncedSettingsUpdate()}
                    className="flex-1 accent-emerald-600 cursor-pointer"
                  />
                  <input
                    id="input-thermal-qr-darkness"
                    type="number"
                    min={20}
                    max={200}
                    value={thermalQrDarkness}
                    onChange={(e) => {
                      const val = Math.min(200, Math.max(20, Number(e.target.value) || 100));
                      setThermalQrDarkness(val);
                      scheduleDebouncedSettingsUpdate({ thermalQrDarkness: val });
                    }}
                    onBlur={() => flushDebouncedSettingsUpdate()}
                    className="w-16 px-2 py-1 border border-slate-300 rounded-lg font-mono text-xs font-bold text-slate-900 text-center"
                  />
                </div>
                <div className="flex justify-between text-[10px] text-slate-400">
                  <span>Lighter (20%)</span>
                  <span>Default (100%)</span>
                  <span>Darker (200%)</span>
                </div>
              </div>

              {/* 3. Text Darkness */}
              <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="slider-thermal-text-darkness"
                    className="font-bold text-slate-900 text-xs"
                  >
                    Text Darkness
                  </label>
                  <span className="font-mono font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded border border-slate-300 text-[11px]">
                    {thermalTextDarkness}%
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id="slider-thermal-text-darkness"
                    type="range"
                    min={20}
                    max={200}
                    step={5}
                    value={thermalTextDarkness}
                    onChange={(e) => {
                      const val = Math.min(200, Math.max(20, Number(e.target.value) || 100));
                      setThermalTextDarkness(val);
                      scheduleDebouncedSettingsUpdate({ thermalTextDarkness: val });
                    }}
                    onPointerUp={() => flushDebouncedSettingsUpdate()}
                    onKeyUp={() => flushDebouncedSettingsUpdate()}
                    className="flex-1 accent-slate-900 cursor-pointer"
                  />
                  <input
                    id="input-thermal-text-darkness"
                    type="number"
                    min={20}
                    max={200}
                    value={thermalTextDarkness}
                    onChange={(e) => {
                      const val = Math.min(200, Math.max(20, Number(e.target.value) || 100));
                      setThermalTextDarkness(val);
                      scheduleDebouncedSettingsUpdate({ thermalTextDarkness: val });
                    }}
                    onBlur={() => flushDebouncedSettingsUpdate()}
                    className="w-16 px-2 py-1 border border-slate-300 rounded-lg font-mono text-xs font-bold text-slate-900 text-center"
                  />
                </div>
                <div className="flex justify-between text-[10px] text-slate-400">
                  <span>Lighter (20%)</span>
                  <span>Default (100%)</span>
                  <span>Darker (200%)</span>
                </div>
              </div>
            </div>

            {/* Logo Thermal Processing Modes (Invert Dark Logo Background & Crisp B&W Thermal Mode) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                id="toggle-thermal-logo-invert"
                disabled={!canModifySettings}
                onClick={() => {
                  const next = !thermalLogoInvert;
                  setThermalLogoInvert(next);
                  storage.updateSettings({ thermalLogoInvert: next }, selectedShopId);
                  setThemeSavedFeedback(
                    next ? 'Invert Dark Logo Background enabled' : 'Invert Dark Logo Background disabled'
                  );
                  setTimeout(() => setThemeSavedFeedback(null), 3000);
                }}
                className={`p-3 rounded-xl border text-left transition-all flex items-start justify-between gap-3 ${
                  !canModifySettings ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                } ${
                  thermalLogoInvert
                    ? 'border-blue-600 bg-white ring-2 ring-blue-500/20'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-bold text-xs text-slate-900">
                    Invert Dark Logo Background
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5 leading-snug">
                    Turns dark/black logo boxes white so white artwork prints crisp black on thermal paper.
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-bold shrink-0 ${
                    thermalLogoInvert
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-600 border border-slate-200'
                  }`}
                >
                  {thermalLogoInvert ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                id="toggle-thermal-logo-crisp-bw"
                disabled={!canModifySettings}
                onClick={() => {
                  const next = !thermalLogoCrispBw;
                  setThermalLogoCrispBw(next);
                  storage.updateSettings({ thermalLogoCrispBw: next }, selectedShopId);
                  setThemeSavedFeedback(
                    next ? 'Crisp B&W Thermal Mode enabled' : 'Crisp B&W Thermal Mode disabled'
                  );
                  setTimeout(() => setThemeSavedFeedback(null), 3000);
                }}
                className={`p-3 rounded-xl border text-left transition-all flex items-start justify-between gap-3 ${
                  !canModifySettings ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                } ${
                  thermalLogoCrispBw
                    ? 'border-emerald-600 bg-white ring-2 ring-emerald-500/20'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-bold text-xs text-slate-900">
                    Crisp B&amp;W Thermal Mode
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5 leading-snug">
                    Applies sharp pure black-and-white contrast for clean 203-DPI thermal output with zero gray blur.
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-bold shrink-0 ${
                    thermalLogoCrispBw
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-600 border border-slate-200'
                  }`}
                >
                  {thermalLogoCrispBw ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                BenefitPay IBAN / Account Number
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={benefitPayIban}
                  onChange={(e) => setBenefitPayIban(e.target.value)}
                  placeholder="Enter BenefitPay IBAN or account number"
                  className="w-full pl-8 pr-3 py-2.5 border border-slate-300 rounded-xl font-mono text-slate-800 focus:outline-hidden focus:border-blue-500"
                />
                <CreditCard className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3.5" />
              </div>
              <p className="text-[10px] text-slate-500 mt-1">
                Embedded in the BenefitPay QR code on printed customer receipts.
              </p>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Default Invoice Paper Format (Thermal 80mm / A4)
              </label>
              <select
                id="select-default-paper-format"
                value={thermalWidth === 'a4' ? 'a4' : '80mm'}
                onChange={(e) => {
                  const val = e.target.value === 'a4' ? 'a4' : '80mm';
                  setThermalWidth(val);
                  if (isAdmin) {
                    storage.updateSettings({ thermalWidth: val }, selectedShopId);
                  }
                }}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-xl text-slate-800 bg-white font-semibold focus:outline-hidden focus:border-blue-500"
              >
                <option value="80mm">Thermal 80mm POS Receipt (Backend Silent Auto-Print)</option>
                <option value="a4">Full Page A4 Invoice Sheet (A4 Auto-Print)</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Extra Lines at the End (Before Auto-Cut)
              </label>
              <input
                id="input-thermal-extra-end-lines"
                type="number"
                min={0}
                max={25}
                step={1}
                value={thermalExtraEndLines}
                onChange={(e) => {
                  const raw = e.target.value;
                  setThermalExtraEndLines(raw);
                  if (isAdmin && raw !== '') {
                    const clamped = Math.max(0, Math.min(25, Math.round(Number(raw) || 0)));
                    scheduleDebouncedSettingsUpdate({ thermalExtraEndLines: clamped });
                  }
                }}
                onBlur={() => {
                  const clamped = Math.max(0, Math.min(25, Math.round(Number(thermalExtraEndLines) || 0)));
                  setThermalExtraEndLines(String(clamped));
                  if (isAdmin) {
                    scheduleDebouncedSettingsUpdate({ thermalExtraEndLines: clamped });
                    flushDebouncedSettingsUpdate();
                  }
                }}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-xl font-mono font-bold text-slate-800 bg-white focus:outline-hidden focus:border-blue-500"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                Number of blank lines to feed at the bottom of thermal receipts before auto-cut (0–25).
              </p>
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Invoice &amp; Receipt Footer Return Policy
              </label>
              <textarea
                rows={3}
                value={invoiceFooter}
                onChange={(e) => setInvoiceFooter(e.target.value)}
                placeholder="Terms and conditions printed at the bottom of the invoice..."
                className="w-full px-3 py-2.5 border border-slate-300 rounded-xl text-slate-800 leading-relaxed focus:outline-hidden focus:border-blue-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Invoice Terms &amp; Conditions
              </label>
              <textarea
                rows={3}
                value={invoiceTermsAndConditions}
                onChange={(e) => setInvoiceTermsAndConditions(e.target.value)}
                placeholder="Enter custom Invoice Terms & Conditions to print on PDF, PNG, and thermal invoices..."
                className="w-full px-3 py-2.5 border border-slate-300 rounded-xl text-slate-800 leading-relaxed focus:outline-hidden focus:border-blue-500"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                Separate from the Warranty / Return Policy above. Saved persistently and displayed on invoice PDF, PNG, and thermal print.
              </p>
            </div>
          </div>
            </div>

            {/* Right Sticky Live Print Simulation */}
            <div className="lg:col-span-5 lg:sticky lg:top-4 min-w-0">
              <LiveThermalPrintSimulation
                shopName={shopName}
                tagline={tagline}
                address={address}
                phone={phone}
                email={email}
                crNumber={crNumber}
                vatNumber={vatNumber}
                vatEnabled={vatEnabled}
                vatQrEnabled={vatQrEnabled}
                logoUrl={logoUrl}
                qrCodeUrl={qrCodeUrl}
                invoiceTheme={invoiceTheme}
                thermalWidth={thermalWidth}
                thermalLogoSize={thermalLogoSize}
                thermalLogoCustomWidthMm={thermalLogoCustomWidthMm}
                thermalLogoCustomHeightMm={thermalLogoCustomHeightMm}
                qrCodeSize={qrCodeSize}
                thermalQrCustomSizeMm={thermalQrCustomSizeMm}
                thermalLogoDarkness={thermalLogoDarkness}
                thermalQrDarkness={thermalQrDarkness}
                thermalTextDarkness={thermalTextDarkness}
                thermalLogoInvert={thermalLogoInvert}
                thermalLogoCrispBw={thermalLogoCrispBw}
                thermalExtraEndLines={Number(thermalExtraEndLines) || 0}
                invoiceFooter={invoiceFooter}
                invoiceTermsAndConditions={invoiceTermsAndConditions}
                currencySymbol={currentSettings.currencySymbol || 'BD'}
                taxRate={Number(taxRate) || 10}
              />
            </div>
          </div>
        </div>
      </div>
    )}

    {/* TAB 3: WhatsApp Settings */}
    {activeTab === 'whatsapp_settings' && (
      <div className="space-y-6 animate-in fade-in-50 duration-150">
        {/* Tab Header Banner */}
        <div className="flex items-center justify-between p-4 bg-gradient-to-r from-emerald-50/80 to-slate-50 border border-emerald-100 rounded-2xl">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900">WhatsApp Settings</h3>
              <p className="text-xs text-slate-500">
                Customize invoice messages, PNG image copy, and dispatch options
              </p>
            </div>
          </div>
          <button
            type="submit"
            disabled={!canModifySettings}
            className="hidden sm:flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white font-bold text-xs shadow-xs transition-all cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Changes</span>
          </button>
        </div>

        {/* One-Click WhatsApp Invoice Workflow & Official Meta Cloud API Settings */}
        <div
          id="whatsapp-settings-section"
          className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <MessageCircle className="w-4 h-4 text-emerald-600 fill-current" />
              <div>
                <h3 className="font-bold text-sm text-slate-900">
                  One-Click WhatsApp Invoice Workflow &amp; Desktop QR Auto-Send
                </h3>
                <p className="text-[11px] text-slate-500">
                  Connect WhatsApp via QR scan in the Windows Desktop App for silent background PNG delivery on Ctrl+P. Web &amp; Mobile keep Ctrl+V PNG / Share.
                </p>
              </div>
            </div>
          </div>

          {/* Desktop PC WhatsApp QR Linked Device + Ctrl+P Silent Background PNG Card */}
          <div className={`p-4 rounded-2xl bg-slate-900 text-white border border-slate-800 space-y-4 text-xs ${!canUseAutoBackendWhatsapp ? 'opacity-80' : ''}`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center border border-emerald-500/30 shrink-0">
                  <QrCode className="w-5 h-5" />
                </div>
                <div>
                  <div className="font-bold text-sm flex items-center gap-2 flex-wrap">
                    <span>WhatsApp Backend QR Login (Smart Connection)</span>
                    {!canUseAutoBackendWhatsapp && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-400/40">
                        Special Add-On • Gold / Platinum Only
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/20 text-indigo-200 border border-indigo-400/30 inline-flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3" />
                      <span>Strictly 1-Way Send Only</span>
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        engineReady && desktopWaStatus?.connected
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-slate-800 text-slate-300 border border-slate-700'
                      }`}
                    >
                      {engineReady
                        ? desktopWaStatus?.connected
                          ? `Connected${desktopWaStatus.phone ? `: ${desktopWaStatus.phone}` : ''}`
                          : desktopWaStatus?.state === 'qr_ready'
                          ? 'Scan QR Below'
                          : desktopWaStatus?.state === 'connecting'
                          ? 'Connecting...'
                          : 'Disconnected'
                        : 'Desktop Engine Offline'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {!canUseAutoBackendWhatsapp
                      ? 'Auto Backend WhatsApp Message (QR Login, Quick Sent & Ctrl+P background send) requires Gold/Platinum plan or a Custom Feature Override in Users & Access Control.'
                      : engineReady
                      ? 'Strictly 1-Way outbound only: invoices go out to customers, and zero incoming chats or history are synced back into the app. Once QR-linked, Quick Sent & Ctrl+P dispatch PNG + text silently in the background.'
                      : 'Launch QUICK BILL Desktop App (.exe) on this PC to activate the Electron Local Engine (http://127.0.0.1:3877) for silent background WhatsApp sending from both Desktop & Browser.'}
                  </p>
                </div>
              </div>

              {engineReady && canUseAutoBackendWhatsapp && (
                <div className="flex items-center gap-2">
                  {desktopWaStatus?.connected ? (
                    <button
                      type="button"
                      disabled={desktopWaBusy}
                      onClick={handleDisconnectDesktopWhatsApp}
                      className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Disconnect / Logout</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={desktopWaBusy}
                      onClick={handleConnectDesktopWhatsApp}
                      className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      {desktopWaBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <QrCode className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {desktopWaStatus?.qrDataUrl ? 'Refresh QR Code' : 'Generate WhatsApp QR'}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {engineReady && canUseAutoBackendWhatsapp && desktopWaStatus?.lastError && (
              <div className="p-2.5 rounded-xl bg-rose-950/70 border border-rose-800 text-rose-200 text-[11px] font-semibold">
                {desktopWaStatus.lastError}
              </div>
            )}

            {engineReady && canUseAutoBackendWhatsapp && !desktopWaStatus?.connected && desktopWaStatus?.qrDataUrl && (
              <div className="p-4 rounded-xl bg-white text-slate-900 flex flex-col sm:flex-row items-center gap-4">
                <img
                  src={desktopWaStatus.qrDataUrl}
                  alt="Scan WhatsApp Linked Device QR"
                  className="w-44 h-44 rounded-lg border border-slate-200 shrink-0"
                />
                <div className="space-y-1.5">
                  <div className="font-bold text-sm text-slate-900">
                    Scan with WhatsApp on Your Phone
                  </div>
                  <ol className="list-decimal list-inside text-[11.5px] text-slate-600 space-y-1">
                    <li>Open WhatsApp on your mobile phone.</li>
                    <li>Tap <strong>Settings / Menu (⋮) → Linked Devices → Link a Device</strong>.</li>
                    <li>Point your camera at this QR code.</li>
                  </ol>
                </div>
              </div>
            )}

            {engineReady && canUseAutoBackendWhatsapp && desktopWaStatus?.connected && (
              <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-700/60 flex flex-wrap items-center justify-between gap-2 text-emerald-100">
                <div className="flex items-center gap-2">
                  <Wifi className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    <strong>{desktopWaStatus.pushName || 'Shop WhatsApp'}</strong>{' '}
                    {desktopWaStatus.phone && (
                      <span className="font-mono text-emerald-300">
                        ({desktopWaStatus.phone.startsWith('+') ? desktopWaStatus.phone : `+${desktopWaStatus.phone}`})
                      </span>
                    )}
                    {shopName ? ` (${shopName})` : ''}
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                  ✓ Isolated to This Shop Only
                </span>
              </div>
            )}

            {/* Auto-send WhatsApp PNG on Ctrl+P Toggle */}
            <div className="p-3.5 rounded-xl bg-slate-800/80 border border-slate-700 flex items-center justify-between gap-3">
              <div>
                <div className="font-bold text-white flex items-center gap-1.5">
                  <span>PC Ctrl+P Auto Print &amp; Background WhatsApp Send</span>
                </div>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  On PC, pressing <strong>Ctrl+P</strong> prints directly and automatically sends the invoice PNG &amp; text via backend WhatsApp if a customer/supplier number is entered.
                </p>
              </div>
              <input
                type="checkbox"
                disabled={!canUseAutoBackendWhatsapp}
                checked={canUseAutoBackendWhatsapp && whatsappAutoSendOnCtrlP}
                onChange={(e) => {
                  if (!canUseAutoBackendWhatsapp) return;
                  const nextVal = e.target.checked;
                  setWhatsappAutoSendOnCtrlP(nextVal);
                  storage.updateSettings({ whatsappAutoSendOnCtrlP: nextVal }, selectedShopId);
                }}
                className="h-4 w-4 rounded border-slate-500 text-emerald-500 focus:ring-emerald-500 shrink-0 cursor-pointer disabled:opacity-50"
              />
            </div>

            {/* Electron Local Engine Status & Custom Server URL Bar */}
            <div className="pt-2 border-t border-slate-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-2">
                  {engineReady ? (
                    <span className="text-emerald-400 font-semibold flex items-center gap-1.5">
                      <span>✓ Electron Local Engine Active ({localEngineUrl})</span>
                    </span>
                  ) : (
                    <span className="text-amber-300 font-semibold flex items-center gap-2">
                      <span>Electron Local Engine Not Detected ({localEngineUrl})</span>
                      <button
                        type="button"
                        onClick={() => void refreshEngineConnection(true)}
                        className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
                      >
                        Retry
                      </button>
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setShowCustomServerInput((prev) => !prev)}
                  className="text-slate-300 hover:text-white underline font-medium cursor-pointer"
                >
                  Custom Server URL (Optional)
                </button>
              </div>

              {showCustomServerInput && (
                <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-slate-800/70 border border-slate-700">
                  <input
                    type="text"
                    value={customServerUrlInput}
                    onChange={(e) => setCustomServerUrlInput(e.target.value)}
                    placeholder="http://127.0.0.1:3877"
                    className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-600 text-white font-mono text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const savedUrl = setCustomEngineServerUrl(customServerUrlInput);
                      setLocalEngineUrl(savedUrl || 'http://127.0.0.1:3877');
                      await refreshEngineConnection(true);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] cursor-pointer"
                  >
                    Save &amp; Connect
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setCustomServerUrlInput('');
                      setCustomEngineServerUrl('');
                      setLocalEngineUrl('http://127.0.0.1:3877');
                      await refreshEngineConnection(true);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 font-semibold text-[11px] cursor-pointer"
                  >
                    Reset
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* WhatsApp Invoice Message Settings (Requirements: Exact 4-step order, arbitrary text & links including Facebook/TikTok, separate Instagram & Location) */}
          <div className="p-4 rounded-2xl bg-emerald-50/50 border border-emerald-200/90 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <label
                  htmlFor="input-whatsapp-custom-message"
                  className="font-bold text-slate-900 flex items-center gap-1.5 text-sm"
                >
                  <MessageCircle className="w-4 h-4 text-emerald-600" />
                  <span>WhatsApp Invoice Text Message</span>
                </label>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Persistent, shop-specific setting to enable or disable accompanying text when sending invoice PNG photos.
                </p>
              </div>

              <div className="flex items-center gap-2">
                {customMsgSavedNotice && (
                  <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2.5 py-1 rounded-full border border-emerald-200 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>WhatsApp Settings Saved</span>
                  </span>
                )}
                <button
                  type="button"
                  id="btn-save-whatsapp-custom-message"
                  disabled={!canModifySettings}
                  onClick={handleSaveCustomWhatsAppMessage}
                  className={`px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-2xs transition-colors ${
                    !canModifySettings
                      ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                      : 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                  }`}
                  title={!canModifySettings ? 'Modify Shop Settings permission required' : 'Save WhatsApp Message Settings for this shop'}
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save WhatsApp Settings</span>
                </button>
              </div>
            </div>

            {/* Persistent Shop-Specific Enable/Disable Setting Card */}
            <div
              className={`p-3.5 rounded-xl border transition-all ${
                whatsappInvoiceTextMessageEnabled
                  ? 'bg-white border-emerald-300 ring-2 ring-emerald-500/20 shadow-xs'
                  : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900 text-sm">
                      WhatsApp Invoice Text Message
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                        whatsappInvoiceTextMessageEnabled
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : 'bg-slate-200 text-slate-600 border border-slate-300'
                      }`}
                    >
                      {whatsappInvoiceTextMessageEnabled ? 'Enabled' : 'Disabled'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    {whatsappInvoiceTextMessageEnabled ? (
                      <span>
                        <strong className="text-emerald-700">Enabled:</strong> Sends the invoice PNG photo attachment <strong className="text-slate-900">plus</strong> the structured text message (Custom Message 1, Transaction details, Thanks &amp; Firm Name, Custom Message 2, Instagram, Location).
                      </span>
                    ) : (
                      <span>
                        <strong className="text-slate-700">Disabled:</strong> Sends <strong className="text-slate-900">only</strong> the invoice PNG photo attachment. Does <strong className="text-rose-600">not</strong> send transaction details, custom messages, Instagram, or Location text.
                      </span>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    id="toggle-whatsapp-invoice-text-message"
                    disabled={!isAdmin}
                    onClick={() => {
                      if (!isAdmin) return;
                      const nextState = !whatsappInvoiceTextMessageEnabled;
                      setWhatsappInvoiceTextMessageEnabled(nextState);
                      setWhatsappInvoiceTextEnabled(nextState);
                      storage.updateSettings(
                        {
                          whatsappInvoiceTextMessageEnabled: nextState,
                          whatsappInvoiceTextEnabled: nextState,
                        },
                        selectedShopId
                      );
                    }}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
                      !isAdmin
                        ? 'cursor-not-allowed opacity-50 bg-slate-300'
                        : whatsappInvoiceTextMessageEnabled
                        ? 'bg-emerald-600'
                        : 'bg-slate-300'
                    }`}
                    role="switch"
                    aria-checked={whatsappInvoiceTextMessageEnabled}
                    title={
                      !isAdmin
                        ? 'Authorized Admins only'
                        : `Click to ${whatsappInvoiceTextMessageEnabled ? 'Disable' : 'Enable'} WhatsApp Invoice Text Message`
                    }
                  >
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                        whatsappInvoiceTextMessageEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                  <span className="text-xs font-bold text-slate-700 select-none">
                    {whatsappInvoiceTextMessageEnabled ? 'Active' : 'Muted'}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-3 pt-1">
              {/* Custom Message 1 Field (Appears at the very top, before the default invoice message) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="input-whatsapp-custom-message-1"
                    className="font-bold text-slate-800 text-[11px] flex items-center gap-1.5"
                  >
                    <span>Custom Message 1</span>
                    <span className="text-[10px] font-normal text-slate-500">
                      (Optional — appears at the very top before the default invoice message; skipped if empty)
                    </span>
                  </label>
                  {!isAdmin && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                      Admin Only
                    </span>
                  )}
                </div>
                <textarea
                  id="input-whatsapp-custom-message-1"
                  rows={2}
                  disabled={!isAdmin}
                  value={whatsappCustomMessage1}
                  onChange={(e) => {
                    if (!isAdmin) return;
                    setWhatsappCustomMessage1(e.target.value);
                  }}
                  onBlur={() => {
                    if (!isAdmin) return;
                    storage.updateSettings(
                      {
                        whatsappCustomMessage1: whatsappCustomMessage1.trim(),
                        whatsappCustomMessage: whatsappCustomMessage.trim(),
                        whatsappInstagram: whatsappInstagram.trim(),
                        whatsappLocation: whatsappLocation.trim(),
                      },
                      selectedShopId
                    );
                  }}
                  placeholder="Optional top greeting or header note (appears at the very top, before Sale Invoice / Invoice Amount)..."
                  className={`w-full px-3.5 py-2.5 border rounded-xl text-slate-800 leading-relaxed font-sans text-xs focus:outline-hidden ${
                    !isAdmin
                      ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                      : 'bg-white border-emerald-300 focus:border-emerald-600'
                  }`}
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  Appears at the very top, above the default invoice message. Skipped automatically without blank lines if left empty.
                </p>
              </div>

              {/* Custom Message 2 Field (Appears after the default invoice message; allows any text and links including Facebook & TikTok) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="input-whatsapp-custom-message"
                    className="font-bold text-slate-800 text-[11px] flex items-center gap-1.5"
                  >
                    <span>Custom Message 2</span>
                    <span className="text-[10px] font-normal text-slate-500">
                      (Optional — appears after the default invoice message; allows any text &amp; links, including Facebook and TikTok)
                    </span>
                  </label>
                  {!isAdmin && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                      Admin Only
                    </span>
                  )}
                </div>
                <textarea
                  id="input-whatsapp-custom-message"
                  rows={3}
                  disabled={!isAdmin}
                  value={whatsappCustomMessage}
                  onChange={(e) => {
                    if (!isAdmin) return;
                    setWhatsappCustomMessage(e.target.value);
                  }}
                  onBlur={() => {
                    if (!isAdmin) return;
                    storage.updateSettings(
                      {
                        whatsappCustomMessage1: whatsappCustomMessage1.trim(),
                        whatsappCustomMessage: whatsappCustomMessage.trim(),
                        whatsappInstagram: whatsappInstagram.trim(),
                        whatsappLocation: whatsappLocation.trim(),
                      },
                      selectedShopId
                    );
                  }}
                  placeholder="Type any custom text, special offers, greetings, terms, and links (e.g. Facebook https://facebook.com/..., TikTok https://tiktok.com/@...)..."
                  className={`w-full px-3.5 py-2.5 border rounded-xl text-slate-800 leading-relaxed font-sans text-xs focus:outline-hidden ${
                    !isAdmin
                      ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                      : 'bg-white border-emerald-300 focus:border-emerald-600'
                  }`}
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  Appears directly after Regards &amp; Firm Name. Skipped automatically if left empty.
                </p>
              </div>

              {/* Instagram Link Field (Optional separate field) */}
              <div>
                <label className="block text-[11px] font-bold text-slate-800 mb-1">
                  Instagram Link <span className="text-[10px] font-normal text-slate-500">(Optional separate field — skipped if empty)</span>
                </label>
                <div className="flex items-center bg-white border border-emerald-300 rounded-xl overflow-hidden focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-500/20">
                  <div
                    className="flex items-center gap-1.5 px-3 py-2.5 bg-slate-50 border-r border-emerald-200 shrink-0 select-none"
                    title="Instagram Link"
                  >
                    <svg
                      className="w-4 h-4 shrink-0"
                      viewBox="0 0 24 24"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <defs>
                        <linearGradient
                          id="ig-official-grad-settings"
                          x1="2"
                          y1="22"
                          x2="22"
                          y2="2"
                          gradientUnits="userSpaceOnUse"
                        >
                          <stop offset="0%" stopColor="#feda75" />
                          <stop offset="25%" stopColor="#fa7e1e" />
                          <stop offset="50%" stopColor="#d62976" />
                          <stop offset="75%" stopColor="#962fbf" />
                          <stop offset="100%" stopColor="#4f5bd5" />
                        </linearGradient>
                      </defs>
                      <rect
                        x="2"
                        y="2"
                        width="20"
                        height="20"
                        rx="5.5"
                        fill="url(#ig-official-grad-settings)"
                      />
                      <rect
                        x="5"
                        y="5"
                        width="14"
                        height="14"
                        rx="4"
                        stroke="#ffffff"
                        strokeWidth="1.75"
                      />
                      <circle cx="12" cy="12" r="3.2" stroke="#ffffff" strokeWidth="1.75" />
                      <circle cx="16.2" cy="7.8" r="1" fill="#ffffff" />
                    </svg>
                    <span className="font-bold text-slate-700 text-[11px]">Instagram</span>
                  </div>
                  <input
                    id="input-whatsapp-instagram-link"
                    type="text"
                    disabled={!isAdmin}
                    value={whatsappInstagram}
                    onChange={(e) => {
                      if (!isAdmin) return;
                      setWhatsappInstagram(e.target.value);
                    }}
                    onBlur={() => {
                      if (!isAdmin) return;
                      storage.updateSettings(
                        {
                          whatsappCustomMessage1: whatsappCustomMessage1.trim(),
                          whatsappCustomMessage: whatsappCustomMessage.trim(),
                          whatsappInstagram: whatsappInstagram.trim(),
                          whatsappLocation: whatsappLocation.trim(),
                        },
                        selectedShopId
                      );
                    }}
                    placeholder="https://instagram.com/yourshop or @yourshop"
                    className={`w-full px-3 py-2.5 text-slate-800 focus:outline-hidden font-sans text-xs ${
                      !isAdmin ? 'bg-slate-100 text-slate-400 cursor-not-allowed' : 'bg-white'
                    }`}
                  />
                </div>
              </div>

              {/* Location Link Field (Optional separate field) */}
              <div>
                <label className="block text-[11px] font-bold text-slate-800 mb-1">
                  Location Link <span className="text-[10px] font-normal text-slate-500">(Optional separate field — skipped if empty)</span>
                </label>
                <div className="flex items-center bg-white border border-emerald-300 rounded-xl overflow-hidden focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-500/20">
                  <div
                    className="flex items-center gap-1.5 px-3 py-2.5 bg-slate-50 border-r border-emerald-200 shrink-0 select-none"
                    title="Google Maps Location Link"
                  >
                    <svg
                      className="w-4 h-4 shrink-0"
                      viewBox="0 0 24 24"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <path
                        d="M12 22C16.2 17.4 19.5 13.7 19.5 9.5C19.5 5.35786 16.1421 2 12 2C7.85786 2 4.5 5.35786 4.5 9.5C4.5 13.7 7.8 17.4 12 22Z"
                        fill="#EA4335"
                      />
                      <circle cx="12" cy="9.5" r="3.2" fill="#B31412" />
                      <circle cx="12" cy="9.5" r="2.2" fill="#ffffff" />
                    </svg>
                    <span className="font-bold text-slate-700 text-[11px]">Location</span>
                  </div>
                  <input
                    id="input-whatsapp-location-link"
                    type="text"
                    disabled={!isAdmin}
                    value={whatsappLocation}
                    onChange={(e) => {
                      if (!isAdmin) return;
                      setWhatsappLocation(e.target.value);
                    }}
                    onBlur={() => {
                      if (!isAdmin) return;
                      storage.updateSettings(
                        {
                          whatsappCustomMessage1: whatsappCustomMessage1.trim(),
                          whatsappCustomMessage: whatsappCustomMessage.trim(),
                          whatsappInstagram: whatsappInstagram.trim(),
                          whatsappLocation: whatsappLocation.trim(),
                        },
                        selectedShopId
                      );
                    }}
                    placeholder="https://maps.google.com/?q=Quick+Line+Phone"
                    className={`w-full px-3 py-2.5 text-slate-800 focus:outline-hidden font-sans text-xs ${
                      !isAdmin ? 'bg-slate-100 text-slate-400 cursor-not-allowed' : 'bg-white'
                    }`}
                  />
                </div>
              </div>

              {/* Exact Live Message Preview Box with Sale vs Purchase Switcher */}
              <div className="mt-3 p-3.5 bg-white border border-emerald-200 rounded-xl space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-emerald-800 text-[11px] uppercase tracking-wider flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>WhatsApp Invoice Message Live Preview</span>
                  </span>

                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-slate-400 mr-1">Preview Type:</span>
                    <button
                      type="button"
                      onClick={() => setPreviewTransactionType('sale')}
                      className={`px-2 py-0.5 rounded text-[10.5px] font-bold cursor-pointer transition-colors ${
                        previewTransactionType === 'sale'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      Sale Invoice
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewTransactionType('purchase')}
                      className={`px-2 py-0.5 rounded text-[10.5px] font-bold cursor-pointer transition-colors ${
                        previewTransactionType === 'purchase'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      Purchase Invoice
                    </button>
                  </div>
                </div>

                <div
                  id="whatsapp-message-live-preview-box"
                  className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-800 whitespace-pre-wrap leading-relaxed max-h-56 overflow-y-auto"
                >
                  {(() => {
                    if (!whatsappInvoiceTextMessageEnabled) {
                      return (
                        <div className="py-3 text-center text-slate-500 italic space-y-1 font-sans">
                          <div className="font-bold text-slate-700 not-italic">
                            📸 WhatsApp Invoice Text Message is Disabled
                          </div>
                          <div className="text-[11px]">
                            Only the invoice PNG photo attachment will be sent. No transaction text, custom message, Instagram, or Location text will be included.
                          </div>
                        </div>
                      );
                    }

                    const isSale = previewTransactionType === 'sale';
                    const sampleText = formatWhatsAppInvoiceTextMessage({
                      transactionType: isSale ? 'Sale Invoice' : 'Purchase Invoice',
                      invoiceAmount: isSale ? 430.0 : 1250.0,
                      transactionBalance: isSale ? 0.0 : 250.0,
                      firmName: shopName || '',
                      customMessage1: whatsappCustomMessage1,
                      customMessage: whatsappCustomMessage,
                      instagramUrl: whatsappInstagram,
                      locationUrl: whatsappLocation,
                      isEnabled: true,
                    });

                    return sampleText;
                  })()}
                </div>

                <p className="text-[10px] text-slate-400">
                  {whatsappInvoiceTextMessageEnabled
                    ? 'Placeholders [Transaction_Type], [Invoice_Amount], [Transaction_Balance], and [Firm_Name] are dynamically replaced. Empty optional fields and labels are skipped.'
                    : 'When toggled to Disabled, opening WhatsApp sends only the phone number without any message parameter (&text=).'
                  }
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
              <div>
                <div className="font-bold text-slate-900">
                  Auto-Prepare &amp; Attach Invoice PDF on One-Click Send
                </div>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Automatically generates and downloads the existing Invoice PDF when clicking &ldquo;Send Invoice on WhatsApp&rdquo;.
                </p>
              </div>
              <input
                type="checkbox"
                checked={whatsappAutoDownloadPdf}
                onChange={(e) => setWhatsappAutoDownloadPdf(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
            </div>

            <div className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${canUseCtrlVPng ? 'bg-slate-50 border-slate-200' : 'bg-amber-50/70 border-amber-200'}`}>
              <div>
                <div className="font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                  <span>Auto-Copy Clear Invoice Image (PNG) to Clipboard</span>
                  {!canUseCtrlVPng && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[9px] font-bold uppercase">
                      Locked on Current Plan
                    </span>
                  )}
                </div>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Copies a high-resolution Invoice PNG to clipboard so pressing Ctrl+V in WhatsApp attaches the invoice image immediately.
                </p>
              </div>
              <input
                type="checkbox"
                disabled={!canUseCtrlVPng}
                checked={canUseCtrlVPng && whatsappCopyImageToClipboard}
                onChange={(e) => {
                  if (!canUseCtrlVPng) return;
                  setWhatsappCopyImageToClipboard(e.target.checked);
                }}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 disabled:opacity-50"
              />
            </div>
          </div>

          {!canUseWaCustomTemplates && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 font-semibold flex items-center justify-between gap-2">
              <span>Custom WhatsApp Greeting &amp; Link Templates are currently locked on this shop&apos;s Subscription Plan / Feature Overrides. Saved template text remains preserved.</span>
            </div>
          )}

          {/* Official Meta WhatsApp Business Cloud API Authorization Block */}
          <div className={`p-4 rounded-2xl border space-y-3 text-xs ${canUseWaCloudApi ? 'bg-emerald-50/40 border-emerald-200/80' : 'bg-slate-50 border-slate-200 opacity-75'}`}>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-700" />
                <div>
                  <span className="font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                    <span>Official Meta WhatsApp Business Cloud API (Optional Direct Background Send)</span>
                    {!canUseWaCloudApi && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[9px] font-bold uppercase">
                        Locked on Plan
                      </span>
                    )}
                  </span>
                  <span className="text-[10px] text-slate-500">
                    Connect official Meta Graph API credentials for one-click background PDF attachment sending (no unofficial automation or QR scraping).
                  </span>
                </div>
              </div>
              <label className="inline-flex items-center gap-2 font-bold text-emerald-800 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  disabled={!canUseWaCloudApi}
                  checked={whatsappApiEnabled}
                  onChange={(e) => {
                    if (!canUseWaCloudApi) return;
                    setWhatsappApiEnabled(e.target.checked);
                  }}
                  className="h-4 w-4 rounded border-emerald-300 text-emerald-600 focus:ring-emerald-500 disabled:opacity-50"
                />
                <span>Enable Cloud API</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  WhatsApp Phone Number ID
                </label>
                <input
                  type="text"
                  disabled={!canUseWaCloudApi}
                  value={whatsappPhoneNumberId}
                  onChange={(e) => setWhatsappPhoneNumberId(e.target.value)}
                  placeholder="e.g. 109283746512345"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-mono text-xs text-slate-800 disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Permanent Access Token
                </label>
                <input
                  type="password"
                  disabled={!canUseWaCloudApi}
                  value={whatsappAccessToken}
                  onChange={(e) => setWhatsappAccessToken(e.target.value)}
                  placeholder="EAAGm0PX4ZCpsBA..."
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-mono text-xs text-slate-800 disabled:bg-slate-100"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Silent Background Email Setup (Moved into WhatsApp & Communication Settings) */}
        <div className={`bg-white p-5 sm:p-6 rounded-2xl border shadow-xs space-y-4 ${canUseEmailMessage ? 'border-slate-200' : 'border-amber-200 opacity-80'}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-sky-600" />
              <div>
                <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2 flex-wrap">
                  <span>Silent Background Email Setup (PDF Attachments)</span>
                  {!canUseEmailMessage && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                      Special Add-On • Gold / Platinum Only
                    </span>
                  )}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {canUseEmailMessage
                    ? 'Send Sale Invoices, Tax Invoices, Repair Tickets & Purchase Orders as PDF attachments directly from your Shop Email with zero popup window.'
                    : 'Locked on current plan. Upgrade to Gold/Platinum or allow Email Message (Silent Background PDF Delivery) in Users & Access Control.'}
                </p>
              </div>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                !canUseEmailMessage
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : engineReady && desktopHasSavedSmtpPass
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-slate-100 text-slate-600 border-slate-200'
              }`}
            >
              {!canUseEmailMessage
                ? 'Locked on Current Plan'
                : engineReady
                ? desktopHasSavedSmtpPass
                  ? 'Desktop SMTP Connected'
                  : 'Password Needed on PC'
                : 'Desktop App Required for Silent Send'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Email Provider</label>
              <select
                disabled={!canUseEmailMessage}
                value={smtpProvider}
                onChange={(e) => {
                  const val = e.target.value as 'gmail' | 'custom';
                  setSmtpProvider(val);
                  if (val === 'gmail') {
                    setSmtpHost('smtp.gmail.com');
                    setSmtpPort('465');
                    setSmtpSecure(true);
                  }
                }}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-xl bg-white font-semibold text-slate-900 disabled:bg-slate-100"
              >
                <option value="gmail">Gmail (Google App Password — Recommended)</option>
                <option value="custom">Custom SMTP Server</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Sender Shop Email Address *
              </label>
              <input
                type="email"
                disabled={!canUseEmailMessage}
                value={smtpEmail}
                onChange={(e) => setSmtpEmail(e.target.value)}
                placeholder={email || 'quickline@gmail.com'}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-xl font-medium text-slate-900 disabled:bg-slate-100"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Sender Display Name</label>
              <input
                type="text"
                disabled={!canUseEmailMessage}
                value={smtpFromName}
                onChange={(e) => setSmtpFromName(e.target.value)}
                placeholder={shopName || 'QUICK BILL'}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-xl text-slate-900 disabled:bg-slate-100"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {smtpProvider === 'gmail' ? 'Gmail 16-Character App Password' : 'SMTP Password'}
                {desktopHasSavedSmtpPass && ' (Saved Encrypted — Leave blank to keep)'}
              </label>
              <input
                type="password"
                disabled={!canUseEmailMessage}
                value={smtpPassword}
                onChange={(e) => setSmtpPassword(e.target.value)}
                placeholder={desktopHasSavedSmtpPass ? '••••••••••••••••' : 'xxxx xxxx xxxx xxxx'}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-xl font-mono text-slate-900 disabled:bg-slate-100"
              />
            </div>

            {smtpProvider === 'custom' && (
              <>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">SMTP Host</label>
                  <input
                    type="text"
                    disabled={!canUseEmailMessage}
                    value={smtpHost}
                    onChange={(e) => setSmtpHost(e.target.value)}
                    placeholder="smtp.yourdomain.com"
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-xl font-mono text-slate-900 disabled:bg-slate-100"
                  />
                </div>
                <div className="flex items-end gap-3">
                  <div className="flex-1">
                    <label className="block font-semibold text-slate-700 mb-1">Port</label>
                    <input
                      type="number"
                      disabled={!canUseEmailMessage}
                      value={smtpPort}
                      onChange={(e) => setSmtpPort(e.target.value)}
                      className="w-full px-3 py-2.5 border border-slate-300 rounded-xl font-mono text-slate-900 disabled:bg-slate-100"
                    />
                  </div>
                  <label className="flex items-center gap-2 pb-2.5 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canUseEmailMessage}
                      checked={smtpSecure}
                      onChange={(e) => setSmtpSecure(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-sky-600"
                    />
                    <span>SSL/TLS</span>
                  </label>
                </div>
              </>
            )}
          </div>

          {smtpFeedback && (
            <div
              className={`p-3 rounded-xl text-xs font-semibold flex items-start gap-2 border ${
                smtpFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {smtpFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              )}
              <span>{smtpFeedback.msg}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
            <span className="text-[11px] text-slate-500">
              Security: Passwords are encrypted locally via Windows DPAPI &amp; never uploaded to Firestore.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!canUseEmailMessage || smtpBusy || !canModifySettings}
                onClick={() => handleSaveAndTestSmtp(true)}
                className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {smtpBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
                <span>{engineReady ? 'Save & Test Email Connection' : 'Save Sender Email'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    )}

    {/* TAB 6: Other Settings */}
    {activeTab === 'other_settings' && (
      <div className="space-y-6 animate-in fade-in-50 duration-150">
        {/* Tab Header Banner */}
        <div className="flex items-center justify-between p-4 bg-gradient-to-r from-purple-50/80 to-slate-50 border border-purple-100 rounded-2xl">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900">Other Settings &amp; Security</h3>
              <p className="text-xs text-slate-500">
                App passcode protection, window security, and cryptographic architecture
              </p>
            </div>
          </div>
          <button
            type="submit"
            disabled={!canModifySettings}
            className="hidden sm:flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white font-bold text-xs shadow-xs transition-all cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Changes</span>
          </button>
        </div>

        {/* AI Bill Extraction Model Backup & Priority */}
        <AiModelSettingsPanel
          settings={aiExtractionConfig}
          canEdit={canModifySettings && isAdmin}
          onChange={(next) => {
            setAiExtractionConfig(next);
            if (canModifySettings && isAdmin) {
              storage.updateAiExtractionSettings(next, selectedShopId);
            }
          }}
        />

        {/* 7. App Passcode & Window Security (Requirements 1, 2, 3, 5, 6) */}
        <div
          id="app-passcode-settings-section"
          className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center border border-purple-200 shrink-0">
                <Lock className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                  <span>App Passcode &amp; Window Security</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200">
                    Optional 4-Digit Protection
                  </span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Protect application access when reopening the window. Standard browser page refreshes remain unlocked.
                </p>
              </div>
            </div>

            {/* Scope Switcher: Personal vs Shop Passcode */}
            <div className="bg-slate-100 p-1 rounded-xl flex items-center border border-slate-200 text-xs font-semibold shrink-0">
              <button
                type="button"
                onClick={() => setPasscodeScope('user')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all ${
                  passcodeScope === 'user'
                    ? 'bg-white text-slate-900 shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5 text-blue-600" />
                <span>My Passcode ({activeUser.name})</span>
              </button>
              {isAdmin && Boolean(currentShop) && (
                <button
                  type="button"
                  onClick={() => setPasscodeScope('shop')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all ${
                    passcodeScope === 'shop'
                      ? 'bg-white text-slate-900 shadow-xs font-bold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Store className="w-3.5 h-3.5 text-purple-600" />
                  <span>Shop Passcode ({currentShop?.name || 'Shop'})</span>
                </button>
              )}
            </div>
          </div>

          {/* Scope 1: Personal User Passcode */}
          {passcodeScope === 'user' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <div className="text-xs font-bold text-slate-800 flex items-center gap-2">
                    <span>Personal Passcode Status:</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        activeUser.passcodeEnabled && activeUser.passcodeHash
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {activeUser.passcodeEnabled && activeUser.passcodeHash ? 'Enabled (Active)' : 'Disabled'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    User account: <strong className="text-slate-700">{activeUser.name}</strong> ({activeUser.email || activeUser.username})
                  </p>
                </div>

                {activeUser.passcodeEnabled && activeUser.passcodeHash && (
                  <button
                    type="button"
                    onClick={handleDisableUserPasscode}
                    className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition-colors cursor-pointer"
                  >
                    Disable Passcode
                  </button>
                )}
              </div>

              {/* Set / Change Form */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-3">
                <div className="font-bold text-xs text-slate-800">
                  {activeUser.passcodeEnabled && activeUser.passcodeHash ? 'Change 4-Digit Passcode' : 'Set New 4-Digit Passcode'}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      New 4-Digit Passcode
                    </label>
                    <input
                      type="password"
                      maxLength={4}
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={userPinInput}
                      onChange={(e) => setUserPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="••••"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-center font-mono text-base tracking-widest text-slate-900 bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Confirm 4-Digit Passcode
                    </label>
                    <input
                      type="password"
                      maxLength={4}
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={userPinConfirm}
                      onChange={(e) => setUserPinConfirm(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="••••"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-center font-mono text-base tracking-widest text-slate-900 bg-white"
                    />
                  </div>
                </div>

                {userPasscodeFeedback && (
                  <div
                    className={`p-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${
                      userPasscodeFeedback.type === 'success'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-rose-50 text-rose-800 border border-rose-200'
                    }`}
                  >
                    {userPasscodeFeedback.type === 'success' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                    )}
                    <span>{userPasscodeFeedback.msg}</span>
                  </div>
                )}

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={handleSaveUserPasscode}
                    disabled={userPinInput.length !== 4 || userPinConfirm.length !== 4}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white font-bold text-xs shadow-xs transition-all cursor-pointer"
                  >
                    Save Personal Passcode
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Scope 2: Shop-Level Passcode (Admins) */}
          {passcodeScope === 'shop' && isAdmin && !canUsePasscodeLock && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 font-semibold flex items-center gap-2">
              <Lock className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Shop-level 4-digit Passcode Lock is not enabled on this branch&apos;s current subscription plan or overrides. Contact Super Admin to enable App Passcode &amp; Window Security Lock.</span>
            </div>
          )}
          {passcodeScope === 'shop' && isAdmin && canUsePasscodeLock && (
            <div className="space-y-4">
              <div className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <div className="text-xs font-bold text-slate-800 flex items-center gap-2">
                    <span>Shop Passcode Status:</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        initialConfig.appPasscodeEnabled && initialConfig.appPasscodeHash
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {initialConfig.appPasscodeEnabled && initialConfig.appPasscodeHash ? 'Enabled (Active)' : 'Disabled'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Branch: <strong className="text-slate-700">{currentShop?.name || 'No Shop Selected'}</strong> ({selectedShopId || '—'})
                  </p>
                </div>

                {initialConfig.appPasscodeEnabled && initialConfig.appPasscodeHash && (
                  <button
                    type="button"
                    onClick={handleDisableShopPasscode}
                    className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition-colors cursor-pointer"
                  >
                    Disable Shop Passcode
                  </button>
                )}
              </div>

              {/* Set / Change Form */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-3">
                <div className="font-bold text-xs text-slate-800">
                  {initialConfig.appPasscodeEnabled && initialConfig.appPasscodeHash ? 'Change Shop 4-Digit Passcode' : 'Set New Shop 4-Digit Passcode'}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      New 4-Digit Shop Passcode
                    </label>
                    <input
                      type="password"
                      maxLength={4}
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={shopPinInput}
                      onChange={(e) => setShopPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="••••"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-center font-mono text-base tracking-widest text-slate-900 bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Confirm 4-Digit Shop Passcode
                    </label>
                    <input
                      type="password"
                      maxLength={4}
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={shopPinConfirm}
                      onChange={(e) => setShopPinConfirm(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="••••"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-center font-mono text-base tracking-widest text-slate-900 bg-white"
                    />
                  </div>
                </div>

                {shopPasscodeFeedback && (
                  <div
                    className={`p-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${
                      shopPasscodeFeedback.type === 'success'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-rose-50 text-rose-800 border border-rose-200'
                    }`}
                  >
                    {shopPasscodeFeedback.type === 'success' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                    )}
                    <span>{shopPasscodeFeedback.msg}</span>
                  </div>
                )}

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={handleSaveShopPasscode}
                    disabled={shopPinInput.length !== 4 || shopPinConfirm.length !== 4}
                    className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-40 text-white font-bold text-xs shadow-xs transition-all cursor-pointer"
                  >
                    Save Shop Passcode
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Cryptographic Security & Lifecycle Notice (Requirements 5 & 6) */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1.5">
            <div className="font-bold text-slate-800 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Passcode Cryptographic Architecture &amp; Lifecycle Notice</span>
            </div>
            <ul className="list-disc list-inside space-y-1 text-[11px] text-slate-500 leading-relaxed pl-1">
              <li>
                <strong>No Plain Text Storage:</strong> Passcodes are salted with a 16-byte random key and hashed using the Web Crypto SHA-256 standard. Plain text passcodes are never stored on disk or in the database.
              </li>
              <li>
                <strong>Window Reopening vs Normal Refresh:</strong> When enabled, the passcode is required when reopening the app after the window has been closed. Normal browser page refreshes (F5/Ctrl+R or the Top Bar Refresh button) safely retain the active unlock state.
              </li>
              <li>
                <strong>Browser Standards Limitation:</strong> Modern browsers and PWAs do not dispatch a pre-termination event for the OS-level X/close window button. To ensure maximum safety without false triggers, the system utilizes the W3C Web Storage specification (<code>sessionStorage</code>), which is reliably cleared upon window closure while persisting across page reloads.
              </li>
            </ul>
          </div>
        </div>
      </div>
    )}

    {/* Persistent Bottom Action Bar */}
    <div className="sticky bottom-4 z-20 mt-6 p-3.5 sm:p-4 bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200/90 shadow-lg flex flex-col sm:flex-row items-center justify-between gap-3">
      <div className="flex items-center gap-2 text-xs">
        {savedSuccess ? (
          <div className="flex items-center gap-1.5 text-emerald-700 font-bold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>Settings saved successfully!</span>
          </div>
        ) : (
          <div className="text-slate-500 text-[11px] sm:text-xs">
            <span className="font-semibold text-slate-700">Quick Tip:</span> Changes saved here apply immediately to POS billing, thermal prints, VAT invoices, and receipts.
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
        <button
          type="submit"
          disabled={!canModifySettings}
          className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white font-black text-xs shadow-md transition-all active:scale-98 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>{canModifySettings ? 'Save Settings Changes' : 'Save Locked (Read-Only Role)'}</span>
        </button>
      </div>
    </div>
  </form>

  <ConfirmDeleteModal
    isOpen={pendingMediaRemoval !== null}
    title={pendingMediaRemoval === 'logo' ? 'Remove Shop Logo?' : 'Remove QR Code?'}
    onCancel={() => setPendingMediaRemoval(null)}
    onConfirm={() => {
      if (pendingMediaRemoval === 'logo') {
        executeRemoveLogo();
      } else if (pendingMediaRemoval === 'qr') {
        executeRemoveQrCode();
      }
    }}
  />
</div>
  );
};
