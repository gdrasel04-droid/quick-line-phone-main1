export type ModuleId =
  | 'dashboard'
  | 'pos'
  | 'inventory'
  | 'imei'
  | 'accessories'
  | 'purchases'
  | 'quick_purchase'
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
  | 'audit_log'
  | 'owner_handover'
  | 'reminder_hub'
  | 'customers_parties'
  | 'business_transactions';

// --- 18 DATABASE TABLES / COLLECTIONS ---

export type ProductType = 'phone' | 'accessory' | 'spare_part' | 'service';
export type ProductCategory = 'phones' | 'accessories' | 'spare_parts' | 'services';

export interface StockBatchAllocation {
  batchId: string;
  sourceType?: 'purchase' | 'adjustment_in' | 'opening' | 'return_in' | 'consignment';
  referenceNumber?: string;
  receivedAt?: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  unitVat?: number;
  unitCostInclVat?: number;
  vatRate?: number;
}

export interface StockBatch {
  id: string;
  productId: string;
  shopId?: string;
  sourceType: 'purchase' | 'adjustment_in' | 'opening' | 'return_in';
  sourceId?: string;
  referenceNumber?: string;
  unitCost: number;
  sellingPrice?: number;
  initialQuantity: number;
  remainingQuantity: number;
  receivedAt: string;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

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
  stockBatches?: StockBatch[]; // FIFO cost batches (separate batch per purchase/adjustment rate)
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
  locationStocks?: Record<string, number>; // Location-wise stock quantities keyed by 'main_showroom' or godown ID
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
export interface AttachedBillMeta {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  uploadedAt: string;
  previewDataUrl?: string; // Lightweight <=120KB preview thumbnail for cloud sync safety; full file kept in IndexedDB
  extractedSupplierName?: string | null;
  extractedBillNumber?: string | null;
  extractedBillDate?: string | null;
}

export interface PurchaseOrder {
  id: string;
  purchaseNumber: string; // e.g. PO-2026-0012
  supplierInvoiceNo: string;
  poNumber?: string;
  supplierId: string;
  supplierName: string;
  supplier?: string; // alias
  date: string;
  dueDate?: string;
  paymentTerms?: string;
  currency?: string;
  vatPricingMode?: 'exclusive' | 'inclusive';
  discountAmount?: number;
  shippingCost?: number;
  adjustmentAmount?: number;
  transportName?: string;
  deliveryLocation?: string;
  vehicleNumber?: string;
  deliveryDate?: string;
  attachedBill?: AttachedBillMeta | null;
  createdVia?: 'purchase_invoice' | 'quick_purchase';
  items: PurchaseItem[];
  subtotal: number;
  taxAmount: number;
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
  paymentStatus: 'paid' | 'partial' | 'due';
  paymentMethod: string;
  bankAccountId?: string;
  bankAccountName?: string;
  bankName?: string;
  targetLocationId?: string;
  targetLocationName?: string;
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
  batchNo?: string;
  model?: string;
  category: ProductCategory | string;
  unit?: string;
  costPrice: number;
  purchasePrice?: number; // alias
  unitPrice?: number;
  sellingPrice?: number;
  allowZeroSellingPrice?: boolean;
  lineDiscount?: number;
  vatRate?: number;
  quantity: number;
  receivedQuantity?: number;
  total: number;
  imeis?: string[];
  warranty?: string;
  taxTreatment?: TaxTreatment;
  targetLocationId?: string;
  targetLocationName?: string;
  shopId?: string;
  createdAt?: string;
  updatedAt?: string;
}

// 7. sales table
export type PaymentMethod =
  | 'cash'
  | 'benefit_pay' // Bahrain's standard instant payment
  | 'card'
  | 'customer_credit' // On Account / Due
  | 'partial' // Partial Payment (Received + Remaining Due)
  | 'split'
  | 'customer_advance'; // Applied from Customer Advance Balance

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
  additionalCharges?: number;
  additionalChargesLabel?: string;
  taxAmount: number; // 10% VAT
  taxRate: number;
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
  previousCustomerBalance?: number;
  currentCustomerBalance?: number;
  advanceAmountUsed?: number; // Advance deposit amount applied towards this invoice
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
  bankAccountId?: string;
  bankAccountName?: string;
  bankName?: string;
  splitDetails?: {
    cash?: number;
    benefitPay?: number;
    card?: number;
  };
  cashierId: string;
  cashierName: string;
  salesmanId?: string;
  salesmanName?: string;
  assignedStaffId?: string;
  assignedStaffName?: string;
  assignmentMode?: 'staff' | 'field_agent' | 'owner_admin' | 'unassigned';
  isFieldSale?: boolean;
  commissionSnapshot?: SaleCommissionSnapshot;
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
  publicQrId?: string; // Stable unguessable public receipt ID for QR verification link
  publicQrToken?: string; // Secret verification token scoped to this specific invoice
  staffAssignmentUpdatedAt?: string;
  staffAssignmentUpdatedBy?: string;
  updatedAt?: string;
}

export interface PublicInvoiceLineItem {
  name: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  total: number;
  warranty?: string;
  imeiSummary?: string;
}

export interface PublicInvoiceReceipt {
  id: string;
  shopId: string;
  saleId: string;
  accessToken: string;
  sellerName: string;
  sellerTagline?: string;
  sellerLogoUrl?: string;
  vatNumber: string;
  crNumber?: string;
  sellerAddress?: string;
  sellerPhone?: string;
  sellerEmail?: string;
  invoiceNumber: string;
  invoiceDateTime: string;
  items: PublicInvoiceLineItem[];
  subtotal: number;
  discount: number;
  vatRate: number;
  vatAmount: number;
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
  paymentMethod?: string;
  currency: string;
  status: 'completed' | 'partial_due' | 'refunded';
  notes?: string;
  footerText?: string;
  termsText?: string;
  createdAt: string;
  updatedAt: string;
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
  discountType?: 'fixed' | 'percent';
  discountValue?: number;
  discountPercent?: number;
  total: number; // (unitPrice * quantity) - discount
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
  sourceLocationId?: string; // 'main_showroom' or Godown.id
  sourceLocationName?: string; // 'Main Showroom' or Godown.name
  consignmentStockId?: string;
  consignmentSupplierId?: string;
  consignmentSupplierName?: string;
  consignmentSupplierPayable?: number;
  vatApplicable?: boolean;
  taxRate?: number;
  taxableAmount?: number;
  taxAmount?: number;
  totalInclVat?: number;
  sellingVatMode?: 'exclusive' | 'inclusive' | 'exempt';
  taxTreatment?: TaxTreatment;
  returnStatus?: 'returned' | 'refunded' | null;
  isRefunded?: boolean;
  isReturned?: boolean;
  batchAllocations?: StockBatchAllocation[];
  notes?: string;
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
  assignedStaffId?: string;
  assignedStaffName?: string;
  assignmentMode?: 'staff' | 'field_agent' | 'owner_admin' | 'unassigned';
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
  dueBalance: number; // Customer owes shop (Customer Due)
  balanceDue?: number; // alias
  advanceBalance?: number; // Available Customer Advance deposit with shop (strictly separate from Due)
  status?: 'active' | 'archived' | 'inactive';
  archivedAt?: string;
  lastVisit?: string;
  shopId?: string;
  createdAt: string;
  updatedAt?: string;
}

export type CustomerAdvanceTxType = 'deposit' | 'deduction' | 'refund' | 'correction';

export interface CustomerAdvanceTransaction {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone?: string;
  type: CustomerAdvanceTxType; // 'deposit' = advance received; 'deduction' = used on invoice; 'refund' = returned to customer; 'correction' = manual balance adjustment
  amount: number;
  previousBalance: number;
  balanceAfter: number;
  paymentMethod?: PaymentMethod | string;
  invoiceId?: string;
  invoiceNumber?: string;
  reference?: string;
  notes?: string;
  cashierName?: string;
  cashierId?: string;
  shopId?: string;
  date: string;
  createdAt: string;
  updatedAt?: string;
  status?: 'active' | 'edited' | 'reversed';
  isReversal?: boolean;
  reversedTransactionId?: string;
  reversedByTransactionId?: string;
  editedFromTransactionId?: string;
  auditReason?: string;
}

// Credit Note Models
export interface CreditNoteItem {
  productId?: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  total: number;
  imei?: string;
  returnToStock?: boolean;
  stockType?: StockSourceType;
  consignmentStockId?: string;
  consignmentSupplierId?: string;
}

export interface CreditNote {
  id: string;
  creditNoteNumber: string; // e.g. "CN-20261109-0001"
  date: string; // Credit date (YYYY-MM-DD or ISO)
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  invoiceId?: string;
  invoiceNumber?: string;
  amount: number; // Custom credit amount (e.g. 2.000, 5.500, 10.000 BHD)
  reason: string; // e.g. "Price Adjustment", "Customer Goodwill", "Defective Item", "Sales Return", "Overcharge", "Other"
  notes?: string;
  hasProductReturn: boolean; // false for manual credit note; true ONLY if explicitly recorded as product return
  items?: CreditNoteItem[];
  createdByName?: string;
  createdById?: string;
  shopId?: string;
  createdAt: string;
  updatedAt?: string;
}

// Business Transactions: Payment In & Payment Out
export type BusinessPaymentDirection = 'in' | 'out';
export type BusinessPaymentDestinationSource = 'cash' | 'bank';

export interface BusinessPaymentTransaction {
  id: string;
  paymentNumber: string; // e.g. "PAYIN-20261109-0001" or "PAYOUT-20261109-0001"
  direction: BusinessPaymentDirection; // 'in' or 'out'
  amount: number; // custom decimal amount e.g. 5.500 BHD
  date: string; // YYYY-MM-DD
  destinationSource: BusinessPaymentDestinationSource; // Destination for Payment In, Source for Payment Out
  paymentMethod: string; // 'cash' | 'bank_transfer' | 'benefit_pay' | 'card' | 'cheque' | 'other'
  bankAccountId?: string;
  bankAccountName?: string;
  bankName?: string;
  partyType?: 'customer' | 'supplier' | 'other';
  partyId?: string;
  partyName?: string;
  partyPhone?: string;
  reference?: string; // Optional reference / cheque / bank slip / invoice reference
  notes?: string;
  isInterBankTransfer?: boolean;
  transferPairId?: string;
  transferAccountName?: string;
  createdById?: string;
  createdByName?: string;
  shopId?: string;
  createdAt: string;
  updatedAt?: string;
}

// Business Transactions: Sale Order & Proforma Invoice
export type BusinessDocType = 'sale_order' | 'proforma_invoice';
export type BusinessDocStatus = 'pending' | 'converted' | 'cancelled';

export interface BusinessOrderItem {
  productId?: string;
  productName: string;
  barcode?: string;
  sku?: string;
  quantity: number;
  rate: number; // Unit selling price (BHD)
  unitCost?: number; // Cost price for reference
  discount?: number; // Line discount (BHD)
  total: number; // (quantity * rate) - (discount || 0)
  warranty?: string;
  imeiNumbers?: string[];
}

export interface BusinessOrderDocument {
  id: string;
  docNumber: string; // e.g. "SO-20261110-0001" or "PI-20261110-0001"
  docType: BusinessDocType; // 'sale_order' | 'proforma_invoice'
  date: string; // Document creation date (YYYY-MM-DD)
  status: BusinessDocStatus; // 'pending' | 'converted' | 'cancelled'
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  customerEmail?: string;
  customerAddress?: string;
  items: BusinessOrderItem[];
  subtotal: number;
  discount: number; // Order-level discount
  tax?: number;
  grandTotal: number;
  notes?: string;
  validUntil?: string; // Delivery/validity target date
  convertedSaleId?: string;
  convertedInvoiceNumber?: string;
  convertedDate?: string; // Selected sale date for the converted invoice
  convertedAt?: string;
  cancelledAt?: string;
  cancelledReason?: string;
  createdById?: string;
  createdByName?: string;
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
  totalPaid?: number; // Total settled to supplier
  dueBalance: number; // Shop owes supplier
  balanceDue?: number; // alias
  advanceBalance?: number; // Advance paid to supplier held against future purchases (Asset, strictly separate from Payable)
  partyType?: 'wholesale' | 'supplier' | 'distributor';
  status?: 'active' | 'archived' | 'inactive';
  archivedAt?: string;
  suppliedCategories?: string[];
  paymentTerms?: string;
  shopId?: string;
  createdAt: string;
  updatedAt?: string;
}

export type SupplierAdvanceTxType = 'deposit' | 'deduction' | 'refund' | 'correction';

export interface SupplierAdvanceTransaction {
  id: string;
  supplierId: string;
  supplierName: string;
  supplierPhone?: string;
  type: SupplierAdvanceTxType; // 'deposit' = advance paid to supplier; 'deduction' = applied to PO/bill; 'refund' = returned by supplier; 'correction' = manual balance adjustment
  amount: number;
  previousBalance: number;
  balanceAfter: number;
  paymentMethod?: PaymentMethod | string;
  purchaseId?: string;
  purchaseNumber?: string;
  reference?: string;
  notes?: string;
  processedByName?: string;
  processedById?: string;
  shopId?: string;
  date: string;
  createdAt: string;
  updatedAt?: string;
  status?: 'active' | 'edited' | 'reversed';
  isReversal?: boolean;
  reversedTransactionId?: string;
  reversedByTransactionId?: string;
  editedFromTransactionId?: string;
  auditReason?: string;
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
  bankAccountId?: string;
  bankAccountName?: string;
  bankName?: string;
  referenceNo?: string;
  receiptNumber?: string;
  recordedBy?: string;
  paidTo?: string;
  notes?: string;
  vatApplicable?: boolean;
  vatRate?: number;
  vatAmount?: number;
  isRecoverableVat?: boolean;
  supplierName?: string;
  supplierTrn?: string;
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
  bankAccountId?: string;
  bankAccountName?: string;
  bankName?: string;
  referenceInvoice?: string;
  invoiceAllocations?: Array<{ invoiceNumber: string; amount: number }>;
  referenceType?:
    | 'sale'
    | 'purchase'
    | 'repair'
    | 'account_settlement'
    | 'consignment_settlement'
    | 'advance_deposit'
    | 'advance_refund'
    | 'advance_reversal'
    | 'supplier_advance_deposit'
    | 'supplier_advance_refund';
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
  additionalCharges?: number;
  additionalChargesLabel?: string;
  taxRate?: number;
  taxAmount: number;
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
  previousCustomerBalance?: number;
  currentCustomerBalance?: number;
  cardFeePercentage?: number;
  cardFeeAmount?: number;
  grossSaleAmount?: number;
  netSalesAmount?: number;
  settlementDate?: string;
  expectedSettlementAmount?: number;
  paymentStatus?: 'paid' | 'partial' | 'unpaid' | 'refunded';
  paymentMethod: string;
  bankAccountId?: string;
  bankAccountName?: string;
  bankName?: string;
  cashierName?: string;
  salesmanId?: string;
  salesmanName?: string;
  assignedStaffId?: string;
  assignedStaffName?: string;
  assignmentMode?: 'staff' | 'field_agent' | 'owner_admin' | 'unassigned';
  isFieldSale?: boolean;
  commissionSnapshot?: SaleCommissionSnapshot;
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

export type ShopLicenseType =
  | '1_month'
  | '6_months'
  | '1_year'
  | 'unlimited'
  | 'custom_days'
  | 'custom_dates';

export type ShopLicenseStatus =
  | 'active'
  | 'expiring_soon'
  | 'expired'
  | 'unlimited'
  | 'suspended';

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
  slotNumber?: number;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
  settings?: Partial<StoreSettings>;
  adminEmail?: string;
  adminName?: string;
  adminPassword?: string;
  // Shop License & Expiry Management (Additive)
  licenseType?: ShopLicenseType;
  licenseStartDate?: string | null; // YYYY-MM-DD (Asia/Bahrain)
  licenseExpiryDate?: string | null; // YYYY-MM-DD (Asia/Bahrain) or null for unlimited
  licenseDurationDays?: number | null; // Total days or null for unlimited
  licenseExpiresAtMs?: number | null; // UTC epoch ms at 23:59:59.999 Asia/Bahrain on expiry date
  licenseStatusOverride?: 'active' | 'suspended';
  licenseUpdatedAt?: string;
  licenseUpdatedBy?: string;
  licenseNotes?: string;
  // Subscription Plan & Custom Feature Overrides (Part 2 - Additive)
  subscriptionPlanId?: string; // 'silver' | 'gold' | 'platinum' | custom plan id
  featureOverrides?: Record<string, ShopFeatureOverrideEntry>;
  subscriptionUpdatedAt?: string;
  subscriptionUpdatedBy?: string;
  // Staff Account Limits (Part 3 - Additive)
  staffLimitType?: StaffLimitType;
  maxStaffLimit?: number | null; // null or undefined means unlimited for legacy shops unless configured
  staffLimitUpdatedAt?: string;
  staffLimitUpdatedBy?: string;
}

export type StaffLimitType = '1' | '2' | '5' | '10' | 'unlimited' | 'custom';

export type StaffRolePresetId =
  | 'shop_manager'
  | 'cashier_pos'
  | 'salesman_field'
  | 'repair_technician'
  | 'inventory_purchase_clerk'
  | 'accounts_audit'
  | 'custom';

export interface RoleCrudPermissions {
  view: boolean;
  create: boolean;
  edit: boolean;
  delete: boolean;
}

export interface RoleSpecialPermissions {
  viewProfitAndCost: boolean;
  editProductPricesAndStock: boolean;
  deleteInvoicesOrRecords: boolean;
  modifyShopSettings: boolean;
  exportRestoreBackups: boolean;
}

export interface CustomRole {
  id: string;
  shopId: string;
  name: string;
  description?: string;
  basePresetId?: StaffRolePresetId;
  allowedModules: ModuleId[];
  allowedTabs: Partial<Record<ModuleId, string[]>>;
  actions: RoleCrudPermissions;
  special: RoleSpecialPermissions;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
  updatedBy?: string;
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
  rolePresetId?: StaffRolePresetId;
  customRoleId?: string | null;
  customRoleName?: string | null;
  passcodeEnabled?: boolean; // Optional 4-digit app passcode protection
  passcodeHash?: string; // Salted SHA-256 hash (never plain text)
  passcodeSalt?: string; // Cryptographic salt
  passcodeUpdatedAt?: string;
  // Staff Compensation, Commission & Field Agent Link (Additive)
  monthlySalary?: number;
  commissionType?: StaffCommissionType;
  commissionRate?: number; // % of profit OR % of sales depending on commissionType
  profitBlockSize?: number;
  commissionPerBlock?: number;
  fixedAmountPerItem?: number;
  eligibleCategories?: string[]; // empty/undefined = all categories eligible
  excludedProductIds?: string[];
  itemRates?: Record<string, StaffItemCommissionRate>; // key: 'product:<id>' or 'category:<name>'
  alsoEnableAsFieldAgent?: boolean;
  linkedSalesmanId?: string;
  historicalSalesmanIds?: string[]; // Preserved historical Field Agent IDs when Dual-Role is switched OFF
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

export type StaffCommissionType =
  | 'none'
  | 'percentage'
  | 'sales_percentage'
  | 'fixed_per_item'
  | 'fixed_block';

export interface StaffItemCommissionRate {
  commissionType: StaffCommissionType;
  rate: number; // % for percentage/sales_percentage, BHD per item for fixed_per_item, or BHD per block for fixed_block
  blockSize?: number;
  commissionPerBlock?: number;
}

export interface StaffCommissionRule {
  commissionType: StaffCommissionType;
  commissionRate: number;
  profitBlockSize: number;
  commissionPerBlock: number;
  fixedAmountPerItem: number;
  eligibleCategories?: string[];
  excludedProductIds?: string[];
  itemRates?: Record<string, StaffItemCommissionRate>;
}

export interface SaleItemCommissionSnapshot {
  productId: string;
  productName: string;
  category: string;
  quantity: number;
  netRevenue: number;
  cost: number;
  profit: number;
  eligible: boolean;
  ruleApplied: StaffCommissionType;
  rateApplied: number;
  earnedCommission: number;
  source?: 'override_product' | 'override_category' | 'default_rule' | 'excluded' | 'none';
}

export interface SaleCommissionSnapshot {
  assigneeType: 'staff' | 'field_agent' | 'owner_admin' | 'none';
  assigneeId: string;
  assigneeName: string;
  status: 'active' | 'refunded' | 'unassigned';
  ruleSnapshot: StaffCommissionRule;
  grossProfitUsed: number;
  netSalesUsed: number;
  earnedCommission: number;
  blocksCount?: number;
  description?: string;
  itemBreakdown: SaleItemCommissionSnapshot[];
  snapshotAt: string;
}

export interface StaffCommissionResult {
  commissionType: StaffCommissionType;
  actualGrossProfit: number;
  earnedCommission: number;
  monthlySalary: number;
  description: string;
  blocksCount?: number;
}

export interface Salesman {
  id: string;
  name: string;
  phone: string;
  email?: string;
  nationalId?: string; // CPR
  monthlySalary?: number; // Optional Monthly Base Salary in BHD (not required)
  commissionType?: StaffCommissionType; // 'none' | 'percentage' | 'sales_percentage' | 'fixed_per_item' | 'fixed_block' (optional)
  commissionRate?: number; // % of actual profit or sales
  profitBlockSize?: number; // e.g. every 5 BHD profit (used when commissionType === 'fixed_block')
  commissionPerBlock?: number; // e.g. 0.500 BHD earned per block (used when commissionType === 'fixed_block')
  fixedAmountPerItem?: number;
  eligibleCategories?: string[];
  excludedProductIds?: string[];
  itemRates?: Record<string, StaffItemCommissionRate>;
  linkedUserId?: string;
  dualRoleDisabled?: boolean; // True when a staff dual-role link was switched OFF while preserving historical financials
  isDeleted?: boolean;
  notes?: string;
  active: boolean;
  openingBalance?: number;
  handovers?: CashHandover[];
  remittances?: CashHandover[];
  shopId?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface EmployeeProfitItemRow {
  productId: string;
  productName: string;
  category: string;
  quantity: number;
  unitSellingPrice: number;
  netRevenue: number;
  cost: number;
  profit: number;
  marginPct: number;
  isReturned?: boolean;
}

export interface EmployeeProfitInvoiceRow {
  saleId: string;
  invoiceNumber: string;
  date: string;
  customerName: string;
  paymentMethod: string;
  assignmentMode: string;
  isReassigned: boolean;
  grossSales: number;
  discount: number;
  netSales: number;
  cost: number;
  profit: number;
  marginPct: number;
  earnedCommission: number;
  itemsCount: number;
  totalQty: number;
  items: EmployeeProfitItemRow[];
}

export interface EmployeeProfitReportEntry {
  employeeKey: string;
  employeeType: 'staff' | 'field_agent' | 'linked';
  employeeId?: string;
  user?: UserStaff;
  salesman?: Salesman;
  name: string;
  roleLabel: string;
  phone: string;
  shopId: string;
  active: boolean;
  totalInvoices: number;
  refundedInvoicesCount: number;
  totalItemsSold: number;
  grossSales: number;
  totalDiscounts: number;
  netSales: number;
  totalCost: number;
  totalProfit: number;
  profitMarginPct: number;
  earnedCommission: number;
  monthlySalary: number;
  invoices: EmployeeProfitInvoiceRow[];
  refundedSales: Sale[];
}

export interface CombinedEmployeeProfitSummary {
  month?: string;
  startDate?: string;
  endDate?: string;
  periodLabel: string;
  rows: EmployeeProfitReportEntry[];
  totals: {
    totalEmployees: number;
    totalInvoices: number;
    totalItemsSold: number;
    grossSales: number;
    totalDiscounts: number;
    netSales: number;
    totalCost: number;
    totalProfit: number;
    profitMarginPct: number;
    totalEarnedCommission: number;
  };
}

export interface StaffCommissionPayment {
  id: string;
  shopId: string;
  salesmanId: string;
  salesmanName: string;
  staffUserId?: string;
  employeeType?: 'staff' | 'field_agent';
  paymentCategory?: 'commission' | 'salary'; // Defaults to 'commission' for legacy records
  paymentMethod?: string;
  referenceNo?: string;
  month: string; // YYYY-MM
  amount: number;
  paymentDate: string; // YYYY-MM-DD
  notes?: string;
  paidById?: string;
  paidByName?: string;
  createdAt: string;
  updatedAt?: string;
  isDeleted?: boolean;
}

export interface StaffCommissionAdjustment {
  id: string;
  shopId: string;
  employeeKey: string;
  employeeType: 'staff' | 'field_agent';
  employeeId: string;
  employeeName: string;
  linkedSalesmanId?: string;
  linkedUserId?: string;
  month: string; // YYYY-MM
  adjustmentType: 'bonus' | 'deduction';
  amount: number; // Always positive in BHD; sign derived from adjustmentType
  reason: string;
  date: string; // YYYY-MM-DD
  createdById?: string;
  createdByName?: string;
  createdAt: string;
  updatedAt?: string;
  isDeleted?: boolean;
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
  | 'damaged_out'
  | 'warranty_replacement_out'
  | 'warranty_return_defective'
  | 'warranty_return_restock';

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
    | 'refund'
    | 'warranty_replacement'
    | 'godown_transfer';
  referenceId?: string; // e.g. PO-2026-0012, QLP-INV-2026-0045, REP-2026-1042
  referenceNumber?: string;
  imeiNumbers?: string[]; // Serial/IMEI numbers moved if phone
  imeis?: string[];
  batchAllocations?: StockBatchAllocation[];
  locationId?: string;
  locationName?: string;
  fromLocationId?: string;
  fromLocationName?: string;
  toLocationId?: string;
  toLocationName?: string;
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
  invoicePrefix?: string; // Shop-specific 3-letter invoice prefix (e.g. QLI, RAH, ALA)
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
  publicInvoiceBaseUrl?: string; // Optional public HTTPS hosting origin for customer VAT QR links (never an AI Studio proxy URL)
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
  thermalLogoInvert?: boolean; // Invert dark/black logo backgrounds to white for thermal print only
  thermalLogoCrispBw?: boolean; // Crisp B&W pure monochrome threshold mode for thermal logos
  thermalExtraEndLines?: number; // Extra blank lines at the bottom before thermal auto-cut (0 - 25)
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
  whatsappCustomMessage1?: string; // Optional custom message 1 shown at the very top before invoice details
  whatsappCustomMessage?: string; // Shop owner's saved custom message 2 (allows any text & links including Facebook, TikTok)
  whatsappInstagram?: string; // Dedicated separate optional Instagram link
  whatsappLocation?: string; // Dedicated separate optional Location link
  // WhatsApp Connection & Linked Account (Requirements 1 - 7)
  whatsappConnected?: boolean; // Connection status: true = Connected, false = Disconnected
  whatsappConnectedPhone?: string; // Connected shop phone number e.g. "+973 3458 6629"
  whatsappConnectedAt?: string; // ISO timestamp when connection was established
  whatsappConnectionMethod?: 'qr_linked_device' | 'pairing_code' | 'meta_cloud_api'; // Method used
  whatsappDeviceLabel?: string; // e.g. "QUICK BILL PC Workstation"
  whatsappSessionId?: string; // Secure per-shop pairing session ID / hash
  whatsappLastActiveAt?: string; // ISO timestamp of last activity
  whatsappAutoSendOnCtrlP?: boolean; // Automatically send WhatsApp PNG silently on Ctrl+P when desktop QR session is connected
  desktopReleaseRepo?: string; // GitHub owner/repo for Windows Desktop .exe download & auto-update
  desktopLiveWebUrl?: string; // Live Cloudflare web URL loaded by Electron Desktop App when online
  smtpEnabled?: boolean; // Enable background PDF email sending (Desktop App local SMTP)
  smtpProvider?: 'gmail' | 'custom'; // Email SMTP provider
  smtpEmail?: string; // Sender email address (defaults to Shop email)
  smtpHost?: string; // SMTP server hostname
  smtpPort?: number; // SMTP port (e.g. 465 or 587)
  smtpSecure?: boolean; // TLS/SSL flag
  smtpFromName?: string; // Display sender name on emailed PDFs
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
  appPasscodeEnabled?: boolean; // Optional shop-specific 4-digit app passcode
  appPasscodeHash?: string; // Salted SHA-256 hash (never plain text)
  appPasscodeSalt?: string; // Cryptographic salt
  appPasscodeUpdatedAt?: string;
  balanceSheetConfig?: BalanceSheetConfig;
  aiExtractionConfig?: AiExtractionSettings;
  updatedAt?: string;
}

export type AiModelAvailabilityStatus =
  | 'available'
  | 'rate_limited'
  | 'quota_exhausted'
  | 'unavailable'
  | 'disabled'
  | 'unknown';

export type AiExtractionModelId =
  | 'gemini-3.1-flash-lite'
  | 'gemini-flash-latest'
  | 'gemini-3.8-flash'
  | 'gemini-4-hydrogen';

export interface AiExtractionModelSlot {
  slotId: 'model_1' | 'model_2' | 'model_3' | 'model_4';
  slotLabel: string;
  displayName: string;
  modelId: AiExtractionModelId;
  roleDescription: string;
  enabled: boolean;
  isPrimary: boolean;
  priority: number; // 1 = Primary, 2 = Backup #1, 3 = Backup #2, 4 = Backup #3
  availabilityStatus: AiModelAvailabilityStatus;
  lastCheckedAt?: string | null;
  lastSuccessfulAt?: string | null;
  lastErrorAt?: string | null;
  lastErrorCode?: string | null;
  lastErrorStatus?: number | null;
  lastErrorMessage?: string | null;
}

export interface AiExtractionSettings {
  slots: AiExtractionModelSlot[];
  autoFallbackEnabled: boolean;
  updatedAt?: string;
}

export type TaxTreatment = 'standard' | 'zero_rated' | 'exempt' | 'out_of_scope';

export interface BalanceSheetCustomLine {
  id: string;
  label: string;
  amount: number;
  notes?: string;
}

export interface BalanceSheetConfig {
  openingOwnerCapital?: number | null;
  additionalOwnerCapital?: number | null;
  ownerDrawings?: number | null;
  retainedEarnings?: number | null;
  otherAssets?: number | null;
  otherReceivables?: number | null;
  unpaidExpenses?: number | null;
  outstandingLoans?: number | null;
  otherLiabilities?: number | null;
  customAssets?: BalanceSheetCustomLine[];
  customLiabilities?: BalanceSheetCustomLine[];
  customEquity?: BalanceSheetCustomLine[];
  notes?: string;
  updatedAt?: string;
  updatedBy?: string;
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
  | 'customer_advance_deposit'
  | 'customer_advance_refund'
  | 'customer_advance_reversal'
  | 'supplier_advance_deposit'
  | 'supplier_advance_refund'
  | 'supplier_advance_reversal'
  | 'salesman_handover'
  | 'cash_purchase'
  | 'bank_purchase'
  | 'cash_expense'
  | 'bank_expense'
  | 'supplier_due_payment'
  | 'repair_payment'
  | 'opening_balance'
  | 'other_payment'
  | 'business_payment_in'
  | 'business_payment_out'
  | 'cheque_cleared_in'
  | 'cheque_cleared_out'
  | 'bank_transfer_in'
  | 'bank_transfer_out';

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
  bankAccountId?: string;
  bankAccountName?: string;
  bankName?: string;
  reference: string;
  sourceModule:
    | 'sales'
    | 'purchases'
    | 'expenses'
    | 'payments'
    | 'repairs'
    | 'salesmen'
    | 'settings'
    | 'advance'
    | 'business_transactions'
    | 'cheques';
  partyName?: string;
  notes?: string;
}

export interface BankAccount {
  id: string;
  shopId: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  iban?: string;
  openingBalance: number;
  active: boolean;
  isDefault?: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  isDeleted?: boolean;
}

export interface BankAccountBalanceSummary {
  account: BankAccount;
  openingBalance: number;
  totalIn: number;
  totalOut: number;
  clearedChequesIn: number;
  clearedChequesOut: number;
  currentBalance: number;
  transactionCount: number;
}

export type ChequeDirection = 'incoming' | 'outgoing';
export type ChequeStatus = 'pending' | 'deposited' | 'cleared' | 'bounced' | 'cancelled';
export type ChequePartyType = 'customer' | 'supplier' | 'other';

export interface ChequeRecord {
  id: string;
  shopId: string;
  chequeNumber: string;
  direction: ChequeDirection;
  bankName: string;
  bankAccountId?: string;
  bankAccountName?: string;
  accountNumber?: string;
  partyType: ChequePartyType;
  partyId?: string;
  partyName: string;
  amount: number;
  issueDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD (PDC / maturity date)
  status: ChequeStatus;
  depositedDate?: string;
  clearedDate?: string;
  bouncedDate?: string;
  bouncedReason?: string;
  cancelledDate?: string;
  referenceNo?: string;
  notes?: string;
  createdById?: string;
  createdByName?: string;
  createdAt: string;
  updatedAt: string;
  isDeleted?: boolean;
}

export interface ChequeSummaryStats {
  totalCount: number;
  pendingCount: number;
  depositedCount: number;
  clearedCount: number;
  bouncedCount: number;
  cancelledCount: number;
  upcomingCount: number;
  upcomingAmount: number;
  dueSoonCount: number; // Due within 7 days (including today)
  dueSoonAmount: number;
  overdueCount: number;
  overdueAmount: number;
  pendingInAmount: number;
  pendingOutAmount: number;
  clearedInAmount: number;
  clearedOutAmount: number;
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
  clearedChequesIn?: number;
  clearedChequesOut?: number;
  accountBalances?: BankAccountBalanceSummary[];
  unassignedBankOpeningBalance?: number;
  unassignedBankIn?: number;
  unassignedBankOut?: number;
  unassignedBankBalance?: number;
  pendingChequesSummary?: ChequeSummaryStats;
}

// ==========================================
// CONSIGNMENT MODULE TYPES
// ==========================================

export type ConsignmentVatModeType = 'exclusive' | 'inclusive' | 'exempt';

export interface ConsignmentBatch {
  id: string;
  consignmentStockId: string;
  supplierId: string;
  supplierName: string;
  productId: string;
  productName: string;
  sku?: string;
  barcode?: string;
  initialQuantity: number;
  remainingQuantity: number;
  vatApplicable: boolean;
  vatMode: ConsignmentVatModeType;
  vatRate: number;
  unitCostExclVat: number;
  purchaseVatPerUnit: number;
  unitCostInclVat: number;
  totalPurchaseExclVat: number;
  totalPurchaseVat: number;
  totalPurchaseInclVat: number;
  sellingPrice: number; // Selling price excl. VAT
  sellingVatApplicable?: boolean;
  sellingVatMode?: ConsignmentVatModeType;
  sellingVatRate?: number;
  sellingPriceInclVat?: number;
  receivedDate: string; // YYYY-MM-DD
  periodMonth: string; // YYYY-MM
  referenceNo?: string;
  notes?: string;
  shopId?: string;
  createdAt: string;
  updatedAt?: string;
}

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
  supplierCost: number; // Latest/active supplier cost per unit excl. VAT (BHD)
  sellingPrice: number; // Selling price per unit excl. VAT (BHD)
  vatApplicable?: boolean;
  vatMode?: ConsignmentVatModeType;
  vatRate?: number;
  unitCostExclVat?: number;
  purchaseVatPerUnit?: number;
  unitCostInclVat?: number;
  totalPurchaseExclVat?: number;
  totalPurchaseVat?: number;
  totalPurchaseInclVat?: number;
  sellingVatApplicable?: boolean;
  sellingVatMode?: ConsignmentVatModeType;
  sellingVatRate?: number;
  sellingPriceInclVat?: number;
  soldCostTotal: number; // FIFO COGS excl. VAT of sold units
  soldPayableTotal?: number; // Total supplier payable incurred on sold units (incl. supplier VAT if charged)
  salesTotal: number; // Total net sales excl. VAT of sold units
  salesVatTotal?: number; // Total Output VAT collected on sold consignment units
  salesTotalInclVat?: number; // Total gross sales incl. VAT of sold consignment units
  consignmentProfit: number; // salesTotal (excl. VAT) - soldCostTotal (excl. VAT)
  settledAmountTotal: number; // Total supplier payable already settled/paid
  supplierPayable: number; // Current unsettled payable to supplier = (soldPayableTotal ?? soldCostTotal) - settledAmountTotal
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
  saleLineIndex?: number;
  supplierId: string;
  supplierName: string;
  productId: string;
  productName: string;
  sku?: string;
  quantity: number;
  supplierCost: number; // Weighted average FIFO cost excl. VAT
  sellingPrice: number; // Weighted selling price excl. VAT
  soldCostTotal: number; // Total FIFO COGS excl. VAT
  soldPayableTotal?: number; // Total supplier payable incl. purchase VAT
  salesTotal: number; // Net sales excl. VAT
  vatApplicable?: boolean;
  vatRate?: number;
  salesVatAmount?: number; // Output VAT charged on sale line
  salesTotalInclVat?: number; // Gross sales incl. VAT
  batchAllocations?: StockBatchAllocation[];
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
  purchaseVatAmount?: number;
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
  batchId?: string;
  supplierId: string;
  supplierName: string;
  productId: string;
  productName: string;
  sku?: string;
  type: 'received' | 'replenished' | 'adjusted' | 'sold' | 'sale_reversed' | 'settled';
  quantity: number;
  supplierCost: number; // Cost excl. VAT
  sellingPrice: number; // Selling price excl. VAT
  vatApplicable?: boolean;
  vatMode?: ConsignmentVatModeType;
  vatRate?: number;
  unitCostExclVat?: number;
  purchaseVatPerUnit?: number;
  unitCostInclVat?: number;
  totalPurchaseExclVat?: number;
  totalPurchaseVat?: number;
  totalPurchaseInclVat?: number;
  salesVatAmount?: number;
  salesTotalInclVat?: number;
  batchAllocations?: StockBatchAllocation[];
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
  | 'vat_adjustments'
  | 'bank_accounts'
  | 'cheques_pdc'
  | 'inventory';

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
  | 'payment_deleted'
  | 'expense_created'
  | 'expense_updated'
  | 'expense_deleted'
  | 'stock_adjusted'
  | 'godown_created'
  | 'stock_transferred'
  | 'vat_adjustment'
  | 'vat_return_filed'
  | 'bank_account_created'
  | 'bank_account_updated'
  | 'bank_account_deleted'
  | 'bank_transfer'
  | 'cheque_created'
  | 'cheque_updated'
  | 'cheque_status_changed'
  | 'cheque_deleted'
  | 'balance_sheet_config_updated';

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
  beforeValue?: string;
  afterValue?: string;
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
 
// --- OWNER HANDOVER MODULE COLLECTIONS ---
export interface OwnerHandoverPurchase {
  id: string;
  shopId: string;
  supplierOrShopName: string;
  amount: number;
  billDate: string; // YYYY-MM-DD
  notes?: string;
  createdById?: string;
  createdByName?: string;
  createdAt: string; // ISO
  updatedAt: string; // ISO
}

export interface OwnerHandoverExpense {
  id: string;
  shopId: string;
  expenseName: string;
  amount: number;
  date: string; // YYYY-MM-DD
  notes?: string;
  createdById?: string;
  createdByName?: string;
  createdAt: string; // ISO
  updatedAt: string; // ISO
}

export interface OwnerHandoverRecord {
  id: string;
  shopId: string;
  handoverNumber: string; // e.g. OH-2026-0001
  fromDate: string; // YYYY-MM-DD
  toDate: string; // YYYY-MM-DD
  totalSales: number;
  totalProfit: number;
  totalManualPurchases: number;
  totalOtherExpenses: number;
  finalHandoverAmount: number;
  salesCount: number;
  manualPurchasesCount: number;
  otherExpensesCount: number;
  manualPurchases: OwnerHandoverPurchase[];
  otherExpenses: OwnerHandoverExpense[];
  completedAt: string; // ISO
  completedById?: string;
  completedByName?: string;
  notes?: string;
  status: 'completed' | 'cancelled';
  createdAt: string; // ISO
  updatedAt: string; // ISO
}

// --- SUBSCRIPTION PLANS & FEATURE REGISTRY (PART 2 - ADDITIVE) ---

export type FeatureCategoryId =
  | 'dashboard_pos'
  | 'sales_invoices'
  | 'inventory_stock'
  | 'purchases_consignment'
  | 'repairs_warranty'
  | 'customers_suppliers'
  | 'field_sales_agents'
  | 'cash_bank'
  | 'expenses_accounting'
  | 'reports_vat'
  | 'item_history_adjustments'
  | 'backup_restore'
  | 'whatsapp_sharing'
  | 'advanced_tools'
  | 'special_features';

export interface FeatureDefinition {
  key: string;
  name: string;
  description: string;
  category: FeatureCategoryId;
  kind: 'module' | 'tab' | 'action' | 'special';
  moduleId?: ModuleId;
  defaultEnabledFallback: boolean;
  defaultPlans?: {
    silver?: boolean;
    gold?: boolean;
    platinum?: boolean;
  };
}

export type ShopFeatureOverrideMode = 'enabled' | 'disabled';

export interface ShopFeatureOverrideEntry {
  mode: ShopFeatureOverrideMode;
  expiresAt?: string | null; // YYYY-MM-DD (Asia/Bahrain) or null/undefined for permanent
  expiresAtMs?: number | null; // UTC epoch ms at 23:59:59.999 Asia/Bahrain on expiry date
  updatedAt?: string;
  updatedBy?: string;
  notes?: string;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  description: string;
  tierType: 'system' | 'custom';
  featureAccessPercentage: number; // 1 to 100
  features: Record<string, boolean>;
  autoEnableNewFeatures?: boolean;
  sortOrder?: number;
  createdAt?: string;
  updatedAt?: string;
  updatedBy?: string;
}

// --- REMINDER MESSAGE HUB (ADDITIVE MODULE) ---

export type ReminderTemplateCategory =
  | 'due_partial'
  | 'repair_ready'
  | 'invoice_thank_you'
  | 'promo_stock'
  | 'greetings'
  | 'custom';

export interface ReminderCustomTemplate {
  id: string;
  shopId: string;
  name: string;
  category: ReminderTemplateCategory;
  body: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
  updatedBy?: string;
}

// --- WARRANTY REPLACEMENT TRACKING & HISTORY SYSTEM ---

export type DefectiveUnitDisposition = 'damaged_defective' | 'vendor_claim' | 'restock_sellable';

export interface WarrantyReplacementRecord {
  id: string;
  replacementDocumentNumber: string; // e.g., WRP-2026-0001
  shopId: string;
  originalSaleId: string;
  originalInvoiceNumber: string;
  originalSaleDate: string; // Immutable YYYY-MM-DD
  saleItemIndex: number;
  originalProductId: string;
  originalProductName: string;
  originalProductModel?: string;
  originalProductSku?: string;
  originalQuantity: number;
  originalUnitSellingPrice?: number; // Reference only from original invoice item
  originalTotalSellingPrice?: number; // Reference only from original invoice item total
  originalWarrantyDuration: string; // Immutable original duration label (e.g., "1 Year")
  originalWarrantyStartDate: string; // Immutable YYYY-MM-DD
  originalWarrantyExpiryDate: string; // Immutable YYYY-MM-DD
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  replacementNumber: number; // Sequential 1, 2, 3...
  replacementDate: string; // YYYY-MM-DD
  replacementDateTime: string; // YYYY-MM-DD HH:mm:ss
  replacedQuantity: number;
  newProductId?: string;
  newProductName: string;
  newProductModel?: string;
  newProductSku?: string;
  oldSerialImei?: string;
  newSerialImei?: string;
  oldSerialImeis?: string[];
  newSerialImeis?: string[];
  defectiveDisposition: DefectiveUnitDisposition;
  replacementNotes: string;
  isAuthorizedException?: boolean;
  exceptionReason?: string;
  remainingDaysAtReplacement: number;
  processedById: string;
  processedByName: string;
  unitCostAtReplacement?: number;
  totalReplacementCost?: number;
  batchAllocations?: StockBatchAllocation[];
  clientRequestId?: string;
  createdAt: string;
  updatedAt?: string;
}

// --- POST-SALE STAFF / SALESMAN REASSIGNMENT HISTORY ---

export type StaffAssignmentType = 'staff' | 'salesman' | 'owner_admin' | 'unassigned' | 'legacy';

export interface StaffAssignmentHistoryEntry {
  id: string;
  shopId: string;
  saleId: string;
  invoiceNumber: string;
  previousStaffId: string;
  previousStaffName: string;
  previousStaffType: StaffAssignmentType;
  newStaffId: string;
  newStaffName: string;
  newStaffType: Exclude<StaffAssignmentType, 'legacy'>;
  changedAt: string; // ISO string
  changedAtDisplay: string; // e.g. 2026-11-21 10:30 AM
  changedByUserId: string;
  changedByUserName: string;
  changedByUserRole: string;
  reason?: string;
  clientRequestId?: string;
  createdAt: string;
  updatedAt: string;
}

// --- MULTIPLE GODOWN / WAREHOUSE MANAGEMENT SYSTEM ---

export interface Godown {
  id: string;
  shopId: string;
  name: string;
  code?: string;
  address?: string;
  contactDetails?: string;
  status: 'active' | 'inactive';
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
  updatedBy?: string;
}

export interface StockTransferRecord {
  id: string;
  transferNumber: string; // e.g. TRF-2026-0001
  shopId: string;
  date: string; // YYYY-MM-DD HH:mm or YYYY-MM-DD
  productId: string;
  productName: string;
  sku?: string;
  unit?: string;
  quantity: number;
  fromLocationId: string; // 'main_showroom' or Godown.id
  fromLocationName: string; // 'Main Showroom' or Godown.name
  toLocationId: string; // 'main_showroom' or Godown.id
  toLocationName: string; // 'Main Showroom' or Godown.name
  remarks?: string;
  status: 'completed' | 'cancelled';
  unitCost?: number;
  totalValue?: number;
  performedById?: string;
  performedByName?: string;
  createdAt: string;
  updatedAt?: string;
}

