import {
  Product,
  ProductCategoryItem,
  ProductBrand,
  ProductIMEI,
  IMEIPhone,
  AccessoryItem,
  Customer,
  Supplier,
  RepairTicket,
  RepairPartRecord,
  Sale,
  SaleItemRecord,
  PurchaseOrder,
  PurchaseItem,
  Expense,
  PaymentTransaction,
  InvoiceRecord,
  UserStaff,
  StockMovement,
  StoreSettings,
  CloudDatabaseConfig,
} from '../types';

export const initialStoreSettings: StoreSettings = {
  storeName: '',
  shopName: '',
  tagline: '',
  location: '',
  address: '',
  phone: '',
  email: '',
  crNumber: '',
  vatNumber: '',
  vatEnabled: true,
  enableVat: true,
  vatQrEnabled: true,
  enableVatQr: true,
  logoUrl: '',
  logo: '',
  qrCodeUrl: '',
  qrCode: '',
  thermalLogoSize: 'medium',
  thermalLogoCustomWidthMm: 44,
  thermalLogoCustomHeightMm: 18,
  qrCodeSize: 'medium',
  thermalQrSize: 'medium',
  thermalQrCustomSizeMm: 24,
  thermalLogoDarkness: 100,
  thermalQrDarkness: 100,
  thermalTextDarkness: 100,
  thermalLogoInvert: false,
  thermalLogoCrispBw: false,
  thermalExtraEndLines: 1,
  invoiceTheme: 'green',
  currency: 'BHD',
  currencySymbol: 'BD',
  taxRate: 10,
  pricesIncludeTax: true,
  receiptFooterText: '',
  invoiceFooter: '',
  invoiceTermsAndConditions: '',
  benefitPayIban: '',
  thermalWidth: '80mm',
  thermalPrinterName: 'Gainscha GA-E200I',
  barcodePrinterName: 'Zebra ZD220 / GK420t Label Printer',
  a4PrinterName: 'Standard A4 Laser / Inkjet Printer',
  directThermalPrint: true,
  directBarcodePrint: true,
  whatsappBusinessPhone: '',
  whatsappApiEnabled: false,
  whatsappPhoneNumberId: '',
  whatsappBusinessAccountId: '',
  whatsappAccessToken: '',
  whatsappAutoDownloadPdf: true,
  whatsappCopyImageToClipboard: true,
  whatsappCustomMessage1: '',
  whatsappCustomMessage: '',
  whatsappConnected: false,
  whatsappConnectedPhone: '',
  whatsappConnectedAt: '',
  whatsappConnectionMethod: 'qr_linked_device',
  whatsappDeviceLabel: '',
  whatsappSessionId: '',
  whatsappLastActiveAt: '',
  autoPrintReceipt: true,
  lowStockAlertThreshold: 5,
  enableSound: true,
  cardFeeEnabled: false,
  cardFeePercentage: 2.5,
  desktopReleaseRepo: 'gdrasel04-droid/quick-line-phone-main1',
  desktopLiveWebUrl: 'https://quick-line-phone-main1.pages.dev/',
};

export const initialStaff: UserStaff[] = [
  {
    id: 'usr_1',
    name: 'Rasel',
    username: 'rasel',
    role: 'super_admin',
    phone: '',
    email: 'gdrasel04@gmail.com',
    active: true,
    avatarColor: 'bg-purple-600',
  },
];

export const initialProducts: Product[] = [];

export const initialIMEIPhones: ProductIMEI[] = [];

export const initialAccessories: AccessoryItem[] = [];

export const initialCustomers: Customer[] = [];

export const initialSuppliers: Supplier[] = [];

export const initialRepairTickets: RepairTicket[] = [];

export const initialSales: Sale[] = [];

export const initialPurchases: PurchaseOrder[] = [];

export const initialExpenses: Expense[] = [];

export const initialPaymentTransactions: PaymentTransaction[] = [];

export const initialCloudConfig: CloudDatabaseConfig = {
  provider: 'local_indexeddb',
  isConnected: true,
  autoSync: true,
  syncIntervalMinutes: 5,
  lastSyncTimestamp: '',
  projectId: '',
  endpointUrl: '',
  apiKey: '',
  status: 'online',
  pendingChangesCount: 0,
};

// ==========================================
// CATALOG REFERENCE COLLECTIONS (CATEGORIES & BRANDS)
// ==========================================

export const initialCategories: ProductCategoryItem[] = [
  {
    id: 'cat_phones',
    name: 'Mobile Phones',
    code: 'PHONES',
    description: 'Smartphones, feature phones, and sealed devices',
    icon: 'Smartphone',
    productCount: 0,
    createdAt: '2026-01-01',
  },
  {
    id: 'cat_chargers',
    name: 'Chargers & Cables',
    code: 'CHARGERS',
    description: 'Fast chargers, braided cables, and power banks',
    icon: 'Zap',
    productCount: 0,
    createdAt: '2026-01-01',
  },
  {
    id: 'cat_cases',
    name: 'Protection & Cases',
    code: 'CASES',
    description: 'Shockproof cases, privacy glass, and screen protectors',
    icon: 'Shield',
    productCount: 0,
    createdAt: '2026-01-01',
  },
  {
    id: 'cat_parts',
    name: 'Spare Parts & Screens',
    code: 'PARTS',
    description: 'OEM screens, high-capacity batteries, charging boards, and ICs',
    icon: 'Wrench',
    productCount: 0,
    createdAt: '2026-01-01',
  },
  {
    id: 'cat_services',
    name: 'Workshop Services',
    code: 'SERVICES',
    description: 'Labor, software flashing, ultrasonic cleaning, and microsoldering',
    icon: 'Cpu',
    productCount: 0,
    createdAt: '2026-01-01',
  },
];

export const initialBrands: ProductBrand[] = [
  {
    id: 'brand_apple',
    name: 'Apple',
    originCountry: 'United States',
    description: 'iPhone, iPad, AirPods, and genuine parts',
    productCount: 0,
    createdAt: '2026-01-01',
  },
  {
    id: 'brand_samsung',
    name: 'Samsung',
    originCountry: 'South Korea',
    description: 'Galaxy flagship, A-series, and original parts',
    productCount: 0,
    createdAt: '2026-01-01',
  },
  {
    id: 'brand_xiaomi',
    name: 'Xiaomi',
    originCountry: 'China',
    description: 'Redmi, POCO, and smart accessories',
    productCount: 0,
    createdAt: '2026-01-01',
  },
  {
    id: 'brand_anker',
    name: 'Anker',
    originCountry: 'United States',
    description: 'Premium GaN chargers and power banks',
    productCount: 0,
    createdAt: '2026-01-01',
  },
  {
    id: 'brand_esr',
    name: 'ESR',
    originCountry: 'China',
    description: 'MagSafe cases, halos, and camera protectors',
    productCount: 0,
    createdAt: '2026-01-01',
  },
  {
    id: 'brand_greenlion',
    name: 'Green Lion',
    originCountry: 'UAE',
    description: 'Screen protectors, cables, and wearables',
    productCount: 0,
    createdAt: '2026-01-01',
  },
  {
    id: 'brand_joyroom',
    name: 'Joyroom',
    originCountry: 'China',
    description: 'High durability braided cables and audio gadgets',
    productCount: 0,
    createdAt: '2026-01-01',
  },
  {
    id: 'brand_deji',
    name: 'Deji',
    originCountry: 'Japan/China',
    description: 'High capacity certified replacement batteries',
    productCount: 0,
    createdAt: '2026-01-01',
  },
];

export const initialPurchaseItems: PurchaseItem[] = [];

export const initialSaleItems: SaleItemRecord[] = [];

export const initialRepairParts: RepairPartRecord[] = [];

export const initialInvoices: InvoiceRecord[] = [];

export const initialStockMovements: StockMovement[] = [];
