export type ModuleId =
  | 'dashboard'
  | 'pos'
  | 'inventory'
  | 'imei'
  | 'accessories'
  | 'purchases'
  | 'consignment'
  | 'customers'
  | 'suppliers'
  | 'repairs'
  | 'warranty_lookup'
  | 'price_stock_checker'
  | 'expenses'
  | 'payments'
  | 'invoices'
  | 'reports'
  | 'settings'
  | 'users'
  | 'backup'
  | 'salesmen'
  | 'cash_bank'
  | 'barcode_generator'
  | 'item_history_adjustment'
  | 'vat_report'
  | 'audit_log';

// --- 18 DATABASE TABLES / COLLECTIONS ---

export type ProductType = 'phone' | 'accessory' | 'spare_part' | 'service';
export type ProductCategory = 'phones' | 'accessories' | 'spare_parts' | 'services';

// 1. products table
export interface Product {
  id: string;
  name: string; // Product name
  category: ProductCategory | string; // Category
  categoryId?: string;
  categoryName?: string;
  brand: string; // Brand
  brandId?: string;
  model?: string; // Model (e.g. iPhone 15 Pro Max, 30W Charger)
  color?: string;
  storage?: string;
  ram?: string;
  sku?: string; // SKU (e.g. PH-IP15PM-256-NT)
  barcode?: string; // Barcode
  code?: string; // alias for SKU/Barcode compatibility
  purchasePrice?: number; // Purchase price (BHD)
  costPrice: number; // alias for purchasePrice
  sellingPrice: number; // Selling price (BHD)
  wholesalePrice?: number; // Wholesale price (BHD)
  quantity?: number; // Quantity in stock
  stock: number; // alias for quantity
  minimumStock?: number; // Minimum stock / reorder level
  minStockAlert?: number;
  reorderLevel: number; // alias for minimumStock
  supplier?: string; // Supplier name
  supplierId?: string;
  supplierName?: string;
  warranty?: string; // Warranty (e.g. "1 Year Apple Official")
  productType?: ProductType; // Product type ('phone' | 'accessory' | 'spare_part' | 'service')
  unit?: string; // 'pcs' | 'box' | 'set' | 'job'
  hasImei?: boolean; // Flag if individual serial/IMEI tracking is required
  isImeiTracked?: boolean;
  status?: string;
  description?: string;
  imageUrl?: string;
  location?: string; // Shelf / Cabinet location
  shopId?: string; // Multi-shop tenant ID
  createdAt: string;
  updatedAt: string;
}

// 2. product_categories table
export interface ProductCategoryItem {
  id: string;
  name: string; // e.g. "Smartphones & Mobile Handsets"
  code: string; // e.g. "phones"
  description?: string;
  icon?: string;
  itemCount?: number;
  productCount?: number;
  shopId?: string;
  createdAt: string;
}

// 3. product_brands table
export interface ProductBrand {
  id: string;
  name: string; // e.g. "Apple", "Samsung", "Anker"
  country?: string;
  originCountry?: string; // alias for country
  description?: string;
  logoUrl?: string;
  deviceTypes?: string[];
  productCount?: number;
  shopId?: string;
  createdAt: string;
}

// 4. product_imei table (Mobile Phones with IMEI tracking)
export type PhoneCondition = 'new' | 'used_grade_a' | 'used_grade_b' | 'used_grade_c';
export type PhoneStatus = 'in_stock' | 'sold' | 'in_repair' | 'reserved' | 'returned' | 'defective';

export interface ProductIMEI {
  id: string;
  productId?: string; // reference to products table
  productName?: string;
  sku?: string;
  barcode?: string;
  brand: string; // Brand
  model: string; // Model
  imei1: string; // IMEI 1 (15 digits)
  imei2?: string; // IMEI 2 (15 digits, optional)
  serialNumber?: string; // Serial number (Apple/Samsung serial)
  color: string; // Color
  ram?: string; // RAM (e.g. "8GB", "12GB", "16GB")
  storage: string; // Storage (e.g. "128GB", "256GB", "512GB", "1TB")
  condition: PhoneCondition; // Condition
  purchasePrice?: number; // Purchase price (BHD)
  purchaseCost?: number; // alias for purchasePrice
  costPrice?: number; // alias for purchasePrice
  sellingPrice: number; // Selling price (BHD)
  warranty?: string; // Warranty
  warrantyPeriod?: string; // alias for warranty
  status: PhoneStatus; // Status ('in_stock' | 'sold' | 'in_repair' | 'reserved' | 'returned')
  supplier?: string;
  supplierId?: string;
  supplierName?: string;
  purchaseDate: string;
  purchaseInvoiceNo?: string;
  soldInvoiceNo?: string;
  soldCustomerName?: string;
  soldCustomerId?: string;
  soldDate?: string;
  soldPrice?: number;
  notes?: string;
  shopId?: string;
  createdAt: string;
  updatedAt?: string;
}

export type IMEIPhone = ProductIMEI;

// Accessory compatibility interface
export type AccessorySubCategory =
  | 'screen_protector'
  | 'phone_case'
  | 'fast_charger'
  | 'cable'
  | 'powerbank'
  | 'earphones'
  | 'car_holder'
  | 'memory_card'
  | 'other';

export interface AccessoryItem {
  id: string;
  productId?: string;
  barcode: string;
  name: string;
  brand: string;
  subCategory: AccessorySubCategory;
  compatibleModels: string;
  costPrice: number;
  retailPrice: number;
  wholesalePrice?: number;
  stockQty: number;
  reorderLevel: number;
  supplierId?: string;
  supplierName?: string;
  shelfLocation?: string;
  warranty?: string;
  shopId?: string;
  createdAt: string;
  updatedAt?: string;
}

// 5. purchases table
export interface PurchaseOrder {
  id: string;
  purchaseNumber: string; // e.g. PO-2026-0012
  supplierInvoiceNo: string;
  supplierId: string;
  supplierName: string;
  supplier?: string; // alias
  date: string;
  items: PurchaseItem[];
  subtotal: number;
  taxAmount: number;
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
  paymentStatus: 'paid' | 'partial' | 'due';
  paymentMethod: string;
  notes?: string;
  shopId?: string;
  createdAt: string;
  updatedAt?: string;
}

export type Purchase = PurchaseOrder;

// 6. purchase_items table
export interface PurchaseItem {
  id: string;
  purchaseId?: string;
  purchaseNumber?: string;
  productId?: string;
  name?: string;
  productName?: string; // alias
  sku?: string;
  barcode?: string;
  model?: string;
  category: ProductCategory | string;
  costPrice: number;
  purchasePrice?: number; // alias
  unitPrice?: number;
  sellingPrice?: number;
  quantity: number;
  receivedQuantity?: number;
  total: number;
  imeis?: string[];
  warranty?: string;
  shopId?: string;
  createdAt?: string;
}

// 7. sales table
export type PaymentMethod =
  | 'cash'
  | 'benefit_pay' // Bahrain's standard instant payment
  | 'card'
  | 'customer_credit' // On Account / Due
  | 'partial' // Partial Payment (Received + Remaining Due)
  | 'split';

export interface Sale {
  id: string;
  invoiceNumber: string; // e.g. QLP-INV-2026-0045
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  items: SaleItem[];
  subtotal: number;
  discount: number;
  discountType: 'fixed' | 'percent';
  taxAmount: number; // 10% VAT
  taxRate: number;
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
  totalCost?: number; // auto-calculated sum of items cost
  grossProfit?: number; // auto-calculated gross profit (revenue - tax - cost)
  netProfit?: number; // auto-calculated net profit
  profitMargin?: number; // auto-calculated profit percentage
  cardFeePercentage?: number; // Saved Card POS Fee commission rate (e.g. 2, 2.5)
  cardFeeAmount?: number; // Calculated Card POS fee amount (BHD)
  grossSaleAmount?: number; // Customer total charged (BHD)
  netSalesAmount?: number; // Recognized net sales after card fee deduction (BHD)
  settlementDate?: string; // YYYY-MM-DD Bank / Accounting Settlement Date (for Card POS sales)
  expectedSettlementAmount?: number; // Expected bank card payout deposit (BHD)
  paymentMethod: PaymentMethod;
  splitDetails?: {
    cash?: number;
    benefitPay?: number;
    card?: number;
  };
  cashierId: string;
  cashierName: string;
  salesmanId?: string;
  salesmanName?: string;
  isFieldSale?: boolean;
  date: string;
  originalDate?: string;
  originalTransactionDate?: string;
  status: 'completed' | 'refunded' | 'partial_due';
  notes?: string;
  createdAt?: string;
  invoiceType?: 'pos_sale' | 'repair' | 'wholesale';
  repairTicketId?: string;
  repairTicketNumber?: string;
  deviceBrand?: string;
  deviceModel?: string;
  deviceColor?: string;
  deviceImei?: string;
  issueDescription?: string;
  partsCost?: number;
  laborCost?: number;
  advancePaid?: number;
  technicianName?: string;
  warrantyGranted?: string;
  shopId?: string;
  updatedAt?: string;
}

// 8. sale_items table
export type StockSourceType = 'shop_owned' | 'consignment';

export interface SaleItem {
  productId: string;
  productName: string;
  sku?: string;
  category: ProductCategory | string;
  unitCost: number; // Purchase price (BHD) or Consignment Supplier Cost (BHD)
  purchasePrice?: number; // alias
  unitPrice: number; // Selling price (BHD)
  sellingPrice?: number; // alias
  quantity: number;
  subtotal?: number;
  discount?: number;
  total: number; // unitPrice * quantity
  totalCost?: number; // unitCost * quantity
  totalRevenue?: number; // unitPrice * quantity
  profit?: number; // totalRevenue - totalCost
  profitMargin?: number; // percentage
  imeiNumbers?: string[];
  imei?: string;
  barcode?: string;
  description?: string;
  warranty?: string;
  stockType?: StockSourceType; // 'shop_owned' | 'consignment'
  consignmentStockId?: string;
  consignmentSupplierId?: string;
  consignmentSupplierName?: string;
}

export interface SaleItemRecord extends SaleItem {
  id: string;
  saleId: string;
  invoiceNumber: string;
  shopId?: string;
  createdAt: string;
}

export interface HeldCart {
  id: string;
  timestamp: string;
  customerName: string;
  customerId?: string;
  salesmanId?: string;
  salesmanName?: string;
  items: SaleItem[];
  discountAmount: number;
  discountType: 'fixed' | 'percent';
  shopId?: string;
  notes?: string;
}

// 9. customers table
export interface Customer {
  id: string;
  name: string;
  phone: string; // +973 XXXXXXXX
  cprNumber?: string; // Bahrain CPR (9 digits)
  email?: string;
  address?: string; // e.g. Sitra, Riffa, Manama
  notes?: string; // Customer remarks, preferences, notes
  totalPurchases: number;
  totalPaid?: number; // Total amount actually paid by customer across sales/due payments
  dueBalance: number; // Customer owes shop
  balanceDue?: number; // alias
  status?: 'active' | 'archived' | 'inactive';
  archivedAt?: string;
  lastVisit?: string;
  shopId?: string;
  createdAt: string;
  updatedAt?: string;
}

// 10. suppliers table
export interface Supplier {
  id: string;
  name?: string;
  companyName: string;
  contactPerson: string;
  phone: string;
  email?: string;
  address: string; // e.g. Exhibition Road, Manama, Bahrain
  crNumber?: string;
  cprNumber?: string;
  vatNumber?: string; // Bahrain VAT TRN
  notes?: string;
  totalPurchases: number;
  totalPurchased?: number; // alias
  dueBalance: number; // Shop owes supplier
  balanceDue?: number; // alias
  status?: 'active' | 'archived' | 'inactive';
  archivedAt?: string;
  suppliedCategories?: string[];
  paymentTerms?: string;
  shopId?: string;
  createdAt: string;
  updatedAt?: string;
}

// 11. repairs table
export type RepairStatus =
  | 'received'
  | 'diagnosing'
  | 'in_progress'
  | 'waiting_parts'
  | 'ready'
  | 'delivered'
  | 'cancelled';

export type RepairPaymentStatus = 'pending' | 'partial' | 'received';

export interface SparePartUsed {
  id: string;
  partName: string;
  costPrice: number;
  chargedPrice?: number;
  quantity: number;
  productId?: string;
  partRecordId?: string;
  sku?: string;
  totalCost?: number;
}

export interface RepairTicket {
  id: string;
  ticketNumber: string; // e.g. REP-2026-1042
  barcode?: string; // Linked barcode for repair ticket (defaults to ticketNumber or custom generated barcode)
  customerId?: string;
  customerName: string;
  customerPhone: string;
  deviceBrand: string;
  deviceModel: string;
  deviceColor?: string;
  imeiOrSerial?: string;
  deviceImei?: string;
  passcode?: string;
  devicePasscode?: string;
  issueDescription: string;
  physicalCondition?: string; // Scratched screen, body dented, etc.
  estimatedCost: number;
  advancePaid: number;
  partsCost?: number;
  laborCost?: number;
  finalCost: number;
  balanceDue: number;
  paidAmount?: number;
  paymentStatus?: RepairPaymentStatus;
  paymentMethod?: PaymentMethod;
  revenueRecorded?: boolean;
  technicianId?: string;
  technicianName: string;
  technicianNotes?: string;
  status: RepairStatus;
  spareParts?: SparePartUsed[];
  warrantyGranted?: string; // e.g., "30 Days Repair Warranty"
  warrantyPeriod?: string;
  receivedDate: string;
  expectedDate?: string;
  completedDate?: string;
  deliveredDate?: string;
  handoverDate?: string;
  invoiceId?: string;
  invoiceNumber?: string;
  notes?: string;
  shopId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type RepairJob = RepairTicket;
export type Repair = RepairTicket;

// 12. repair_parts table
export interface RepairPartRecord {
  id: string;
  repairId: string;
  repairTicketId?: string;
  ticketNumber: string;
  partName: string;
  sku?: string;
  partProductId?: string;
  productId?: string;
  costPrice: number;
  totalCost?: number;
  chargedPrice: number;
  totalCharged?: number;
  quantity: number;
  profit?: number;
  warranty?: string;
  dateAdded?: string;
  shopId?: string;
  createdAt?: string;
}

export type RepairPart = RepairPartRecord;

// 13. expenses table
export type ExpenseCategory =
  | 'rent'
  | 'electricity_water' // EWA
  | 'utilities'
  | 'salaries'
  | 'shop_supplies'
  | 'supplies'
  | 'hospitality'
  | 'tea_hospitality'
  | 'cr_fees'
  | 'tools_equipment'
  | 'marketing'
  | 'maintenance'
  | 'other';

export interface Expense {
  id: string;
  category: ExpenseCategory;
  title: string;
  amount: number;
  date: string;
  paymentMethod: 'cash' | 'benefit_pay' | 'card' | 'bank_transfer';
  referenceNo?: string;
  receiptNumber?: string;
  recordedBy?: string;
  paidTo?: string;
  notes?: string;
  shopId?: string;
  createdAt: string;
  updatedAt?: string;
}

export type ExpenseItem = Expense;

// 14. payments table
export type PaymentType = 'customer_receipt' | 'supplier_payment' | 'repair_payment' | 'refund';

export interface PaymentTransaction {
  id: string;
  voucherNo: string; // e.g. CR-8831 or SP-9912
  type: PaymentType;
  partyId: string;
  partyName: string;
  amount: number;
  paymentMethod: 'cash' | 'benefit_pay' | 'card' | 'bank_transfer' | PaymentMethod;
  referenceInvoice?: string;
  referenceType?: 'sale' | 'purchase' | 'repair' | 'account_settlement' | 'consignment_settlement';
  date: string;
  notes?: string;
  previousBalance: number;
  newBalance: number;
  processedBy: string;
  shopId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type Payment = PaymentTransaction;

// 15. invoices table
export interface InvoiceRecord {
  id: string;
  invoiceNumber: string; // QLP-INV-2026-0045
  invoiceType?: 'pos_sale' | 'repair' | 'wholesale';
  referenceId?: string;
  saleId?: string;
  repairTicketId?: string;
  repairTicketNumber?: string;
  deviceBrand?: string;
  deviceModel?: string;
  deviceColor?: string;
  deviceImei?: string;
  issueDescription?: string;
  partsCost?: number;
  laborCost?: number;
  advancePaid?: number;
  technicianName?: string;
  warrantyGranted?: string;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  customerCpr?: string;
  date?: string;
  issueDate?: string;
  itemsCount?: number;
  subtotal: number;
  discount: number;
  taxRate?: number;
  taxAmount: number;
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
  cardFeePercentage?: number;
  cardFeeAmount?: number;
  grossSaleAmount?: number;
  netSalesAmount?: number;
  settlementDate?: string;
  expectedSettlementAmount?: number;
  paymentStatus?: 'paid' | 'partial' | 'unpaid' | 'refunded';
  paymentMethod: string;
  cashierName?: string;
  salesmanId?: string;
  salesmanName?: string;
  isFieldSale?: boolean;
  createdById?: string;
  createdByName?: string;
  status?: 'paid' | 'partial' | 'unpaid' | 'refunded' | 'void';
  vatRegistered?: boolean;
  currency?: string;
  notes?: string;
  qrPayload?: string;
  shopId?: string;
  createdAt: string;
  updatedAt?: string;
}

export type Invoice = InvoiceRecord;

// 16. users table
export type UserRole =
  | 'super_admin'
  | 'admin'
  | 'manager'
  | 'cashier'
  | 'technician'
  | 'salesman';

export interface ShopBranch {
  id: string;
  name: string;
  location: string;
  phone?: string;
  crNumber?: string;
  vatNumber?: string;
  email?: string;
  logo?: string;
  logoUrl?: string;
  isMain?: boolean;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
  settings?: Partial<StoreSettings>;
  adminEmail?: string;
  adminName?: string;
  adminPassword?: string;
}

export interface UserStaff {
  id: string;
  name: string;
  username: string;
  role: UserRole;
  phone: string;
  email?: string;
  password?: string;
  pin?: string;
  active: boolean;
  avatarColor?: string;
  shopId?: string; // Assigned shop branch for tenant isolation
  createdAt?: string;
  updatedAt?: string;
}

export type User = UserStaff;

// 16b. Field Sales & Salesmen
export interface CashHandover {
  id: string;
  salesmanId: string;
  salesmanName?: string;
  amount: number;
  date: string;
  receivedBy: string;
  notes?: string;
  shopId?: string;
  createdAt: string;
  updatedAt?: string;
}

export type SalesmanRemittance = CashHandover;

export interface Salesman {
  id: string;
  name: string;
  phone: string;
  email?: string;
  nationalId?: string; // CPR
  commissionRate?: number; // %
  notes?: string;
  active: boolean;
  openingBalance?: number;
  handovers?: CashHandover[];
  remittances?: CashHandover[];
  shopId?: string;
  createdAt: string;
  updatedAt?: string;
}

// 17. stock_movements table (Every stock movement must be traceable)
export type MovementType =
  | 'purchase'
  | 'purchase_in'
  | 'purchase_return'
  | 'sale'
  | 'sale_out'
  | 'sale_refund'
  | 'return_in'
  | 'inventory_adjustment'
  | 'adjustment_in'
  | 'adjustment_out'
  | 'repair_usage'
  | 'repair_out'
  | 'repair_in'
  | 'transfer'
  | 'damaged_out';

export interface StockMovement {
  id: string;
  movementType: MovementType;
  productId: string;
  productName: string;
  sku: string;
  quantity: number; // positive (+) for additions, negative (-) for reductions
  previousStock: number;
  newStock: number;
  unitCost: number; // Purchase price
  unitPrice?: number; // Selling price
  totalValue?: number;
  referenceType:
    | 'purchase'
    | 'purchase_order'
    | 'sale'
    | 'repair'
    | 'repair_ticket'
    | 'adjustment'
    | 'manual'
    | 'manual_adjustment'
    | 'refund';
  referenceId?: string; // e.g. PO-2026-0012, QLP-INV-2026-0045, REP-2026-1042
  referenceNumber?: string;
  imeiNumbers?: string[]; // Serial/IMEI numbers moved if phone
  imeis?: string[];
  notes?: string;
  performedBy?: string;
  performedById?: string;
  performedByName?: string;
  shopId?: string;
  createdAt: string;
}

// 18. settings table
export interface StoreSettings {
  id?: string;
  storeName: string;
  shopName?: string; // alias
  tagline: string;
  location: string;
  address: string;
  phone: string;
  email: string;
  crNumber: string; // Bahrain Commercial Registration
  vatNumber: string; // Bahrain National Bureau for Revenue TRN
  vatEnabled?: boolean; // Working Bahrain VAT toggle
  enableVat?: boolean; // alias for vatEnabled
  vatRate?: number; // alias
  vatQrEnabled?: boolean; // Dedicated shop-specific VAT QR enable/disable setting for printed Thermal/A4 invoices & PDF/PNG exports
  enableVatQr?: boolean; // alias for vatQrEnabled
  logoUrl?: string; // Shop logo (Data URL base64 or web URL)
  logo?: string; // alias for logoUrl
  qrCodeUrl?: string; // Optional QR Code image (Data URL base64 or web URL)
  qrCode?: string; // alias for qrCodeUrl
  currency: string;
  currencySymbol: string;
  taxRate: number; // 10%
  pricesIncludeTax: boolean;
  receiptFooterText: string;
  invoiceFooter?: string; // alias
  invoiceTermsAndConditions?: string; // Separate custom Invoice Terms & Conditions
  benefitPayIban?: string;
  thermalWidth: '80mm' | '58mm' | 'a4';
  thermalPrinterName?: string; // Dedicated 80mm Thermal Receipt Printer (stored separately from Barcode Printer)
  barcodePrinterName?: string; // Dedicated Barcode Label Printer (stored separately from Thermal Printer)
  a4PrinterName?: string; // Dedicated Standard A4 Invoice Printer
  directThermalPrint?: boolean; // Send directly to saved thermal printer on Sale & Print when supported
  directBarcodePrint?: boolean; // Send directly to saved barcode label printer when supported
  invoiceTheme?: 'green' | 'blue' | 'white' | 'slate' | 'classic'; // Saved Invoice Visual Theme (Green, Blue, White, Slate, Classic Reference)
  thermalLogoSize?: 'small' | 'medium' | 'large' | 'custom'; // Saved Logo Size for Thermal Invoice Printing only
  thermalLogoCustomWidthMm?: number; // Custom Thermal Logo Width in mm
  thermalLogoCustomHeightMm?: number; // Custom Thermal Logo Height in mm
  qrCodeSize?: 'small' | 'medium' | 'large' | 'custom'; // Saved QR Code Size (Small, Medium, Large, Custom)
  thermalQrSize?: 'small' | 'medium' | 'large' | 'custom'; // alias for qrCodeSize
  thermalQrCustomSizeMm?: number; // Custom Thermal QR Size in mm
  thermalLogoDarkness?: number; // Adjustable Logo Darkness for Thermal Print only (20 - 200, default 100)
  thermalQrDarkness?: number; // Adjustable QR Darkness for Thermal Print only (20 - 200, default 100)
  thermalTextDarkness?: number; // Adjustable Text Darkness for Thermal Print only (20 - 200, default 100)
  barcodeLabelPresetId?: string; // Saved Barcode Label Size Preset ID
  barcodeLabelWidthMm?: number; // Saved Barcode Label Width in mm
  barcodeLabelHeightMm?: number; // Saved Barcode Label Height in mm
  whatsappBusinessPhone?: string; // Shop's own WhatsApp number (default +973 34586629)
  whatsappApiEnabled?: boolean; // Official Meta WhatsApp Business Cloud API toggle
  whatsappPhoneNumberId?: string; // Official Meta WhatsApp Business Phone Number ID
  whatsappBusinessAccountId?: string; // Official Meta WhatsApp Business Account ID (WABA)
  whatsappAccessToken?: string; // Official Meta WhatsApp Cloud API Permanent Access Token
  whatsappAutoDownloadPdf?: boolean; // Automatically prepare/download Invoice PDF on 1-click WhatsApp send
  whatsappCopyImageToClipboard?: boolean; // Automatically copy clear Invoice PNG image to clipboard for instant Ctrl+V paste
  whatsappInvoiceTextMessageEnabled?: boolean; // Persistent shop-specific "WhatsApp Invoice Text Message" Enable/Disable setting (default: true)
  whatsappInvoiceTextEnabled?: boolean; // alias for whatsappInvoiceTextMessageEnabled
  whatsappIncludeTransactionDetails?: boolean; // Include transaction details message in WhatsApp text (default: true)
  whatsappCustomMessage?: string; // Shop owner's saved custom message (allows any text & links including Facebook, TikTok)
  whatsappInstagram?: string; // Dedicated separate optional Instagram link
  whatsappLocation?: string; // Dedicated separate optional Location link
  autoPrintReceipt: boolean;
  lowStockAlertThreshold: number;
  enableSound: boolean;
  cashOpeningBalance?: number;
  bankOpeningBalance?: number;
  cashOpeningBalanceSetBy?: string;
  bankOpeningBalanceSetBy?: string;
  cashOpeningBalanceDate?: string;
  bankOpeningBalanceDate?: string;
  cardFeeEnabled?: boolean; // Enable / disable Card POS surcharge fee
  cardFeePercentage?: number; // Custom percentage supporting decimals e.g. 2, 2.5, etc.
  updatedAt?: string;
}

export type ShopSettings = StoreSettings;
export type Settings = StoreSettings;

// Cloud Sync interface
export interface CloudDatabaseConfig {
  provider: 'local_indexeddb' | 'firebase_firestore' | 'supabase_postgres' | 'custom_rest_api';
  isConnected: boolean;
  autoSync: boolean;
  syncIntervalMinutes: number;
  lastSyncTimestamp: string | null;
  projectId?: string;
  endpointUrl?: string;
  apiKey?: string;
  status: 'online' | 'offline' | 'syncing' | 'error';
  pendingChangesCount: number;
}

// Database schema metadata
export type DatabaseTableKey =
  | 'products'
  | 'product_categories'
  | 'product_brands'
  | 'product_imei'
  | 'purchases'
  | 'purchase_items'
  | 'sales'
  | 'sale_items'
  | 'customers'
  | 'suppliers'
  | 'repairs'
  | 'repair_parts'
  | 'expenses'
  | 'payments'
  | 'invoices'
  | 'users'
  | 'stock_movements'
  | 'settings';

export interface DatabaseTableMeta {
  key: DatabaseTableKey;
  name: string;
  description: string;
  recordCount: number;
  primaryKey: string;
  requiredFields: string[];
}

export interface OutstandingDueRecord {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
  customer: Customer;
}

// Cash & Bank Management Types
export type CashBankSource = 'cash' | 'bank';
export type CashBankDirection = 'in' | 'out';

export type CashBankTransactionType =
  | 'cash_sale'
  | 'bank_sale'
  | 'customer_due_collection'
  | 'salesman_handover'
  | 'cash_purchase'
  | 'bank_purchase'
  | 'cash_expense'
  | 'bank_expense'
  | 'supplier_due_payment'
  | 'repair_payment'
  | 'opening_balance'
  | 'other_payment';

export interface CashBankTransaction {
  id: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  dateTime: string; // Full date/time representation
  timestamp: number;
  type: CashBankTransactionType;
  typeLabel: string;
  direction: CashBankDirection;
  amount: number;
  paymentMethod: string;
  source: CashBankSource;
  reference: string;
  sourceModule: 'sales' | 'purchases' | 'expenses' | 'payments' | 'repairs' | 'salesmen' | 'settings';
  partyName?: string;
  notes?: string;
}

export interface CashBankSummary {
  mainShopCashBalance: number;
  bankBalance: number;
  salesmanHandCashTotal: number;
  totalCashAvailable: number;
  cashOpeningBalance: number;
  bankOpeningBalance: number;
  totalCashIn: number;
  totalCashOut: number;
  totalBankIn: number;
  totalBankOut: number;
  cashSalesIn: number;
  customerDueCashIn: number;
  salesmanHandoversIn: number;
  repairCashIn: number;
  cashPurchasesOut: number;
  cashExpensesOut: number;
  supplierDueCashOut: number;
  bankSalesIn: number;
  customerDueBankIn: number;
  repairBankIn: number;
  bankPurchasesOut: number;
  bankExpensesOut: number;
  supplierDueBankOut: number;
}

// ==========================================
// CONSIGNMENT MODULE TYPES
// ==========================================

export interface ConsignmentStockItem {
  id: string;
  supplierId: string;
  supplierName: string;
  productId: string;
  productName: string;
  sku?: string;
  barcode?: string;
  category?: string;
  brand?: string;
  model?: string;
  description?: string;
  warranty?: string;
  unit?: string;
  minimumStock?: number;
  stockType: 'consignment';
  receivedQuantity: number;
  soldQuantity: number;
  remainingQuantity: number;
  settledQuantity: number;
  supplierCost: number; // Supplier cost per unit (BHD)
  sellingPrice: number; // Selling price per unit (BHD)
  soldCostTotal: number; // Supplier cost of sold units
  salesTotal: number; // Total sales revenue of sold units
  consignmentProfit: number; // salesTotal - soldCostTotal
  settledAmountTotal: number; // Total supplier payable already settled/paid
  supplierPayable: number; // Current unsettled payable to supplier = soldCostTotal - settledAmountTotal
  receivedDate: string; // YYYY-MM-DD
  periodMonth: string; // YYYY-MM
  notes?: string;
  shopId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConsignmentSaleLink {
  id: string;
  consignmentStockId: string;
  saleId: string;
  invoiceNumber: string;
  supplierId: string;
  supplierName: string;
  productId: string;
  productName: string;
  sku?: string;
  quantity: number;
  supplierCost: number;
  sellingPrice: number;
  soldCostTotal: number;
  salesTotal: number;
  consignmentProfit: number;
  settledQuantity: number;
  settledAmount: number;
  isSettled: boolean;
  settlementIds?: string[];
  date: string;
  periodMonth: string;
  shopId?: string;
  createdAt: string;
}

export interface ConsignmentSettlementItem {
  consignmentStockId: string;
  productId: string;
  productName: string;
  sku?: string;
  quantitySettled: number;
  supplierCost: number;
  payableAmount: number;
  remainingStockAfter: number;
}

export interface ConsignmentSettlement {
  id: string;
  settlementNumber: string; // e.g. CS-2026-0001
  supplierId: string;
  supplierName: string;
  periodMonth?: string;
  date: string;
  items: ConsignmentSettlementItem[];
  totalSoldUnitsSettled: number;
  totalPayableAmount: number;
  paidAmount: number;
  paymentMethod: 'cash' | 'benefit_pay' | 'card' | 'bank_transfer';
  status: 'paid' | 'partial';
  referenceNo?: string;
  notes?: string;
  processedBy: string;
  shopId?: string;
  createdAt: string;
}

export interface ConsignmentStockLog {
  id: string;
  consignmentStockId: string;
  supplierId: string;
  supplierName: string;
  productId: string;
  productName: string;
  sku?: string;
  type: 'received' | 'replenished' | 'adjusted' | 'sold' | 'sale_reversed' | 'settled';
  quantity: number;
  supplierCost: number;
  sellingPrice: number;
  referenceNo?: string;
  date: string;
  periodMonth: string;
  notes?: string;
  shopId?: string;
  createdAt: string;
}

// ==========================================
// SYSTEM AUDIT & VAT REPORTING TYPES
// ==========================================

export type AuditActionCategory =
  | 'sales'
  | 'purchases'
  | 'invoice_edits'
  | 'returns_refunds'
  | 'payments'
  | 'stock_adjustments'
  | 'vat_adjustments';

export type AuditActionType =
  | 'sale_created'
  | 'sale_updated'
  | 'invoice_edited'
  | 'invoice_cancelled'
  | 'invoice_deleted'
  | 'return_processed'
  | 'refund_processed'
  | 'purchase_created'
  | 'purchase_updated'
  | 'payment_received'
  | 'payment_made'
  | 'stock_adjusted'
  | 'vat_adjustment'
  | 'vat_return_filed';

export interface AuditLogEntry {
  id: string;
  timestamp: string; // ISO string
  dateTime: string; // e.g. "2026-10-29 10:30 AM"
  userId?: string;
  userName: string;
  userRole?: string;
  shopId: string;
  shopName: string;
  action: AuditActionType;
  actionLabel: string;
  actionCategory: AuditActionCategory;
  reference: string; // e.g. QLP-INV-2026-0045, PO-2026-0012, SP-9912
  referenceId?: string;
  amount?: number;
  vatAmount?: number;
  vatAdjustmentType?: 'output_vat' | 'input_vat' | 'credit_note' | 'debit_note' | 'bad_debt' | 'none';
  vatImpact?: number; // +/- impact on net VAT payable to NBR
  details: string;
  metadata?: Record<string, any>;
  createdAt?: string;
}

export interface VatManualAdjustment {
  id: string;
  date: string;
  type: 'output_vat_adjustment' | 'input_vat_adjustment' | 'bad_debt_relief' | 'other_adjustment';
  typeLabel: string;
  direction: 'increase_payable' | 'decrease_payable';
  amount: number;
  referenceNo: string;
  reason: string;
  recordedBy: string;
  shopId: string;
  createdAt: string;
}

export type PurchaseVatRecoveryOverride = 'fully_recoverable' | 'non_recoverable' | 'custom';
