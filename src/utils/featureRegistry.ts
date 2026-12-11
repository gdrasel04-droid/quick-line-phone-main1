import { FeatureCategoryId, FeatureDefinition, ModuleId } from '../types';

export interface FeatureCategoryMeta {
  id: FeatureCategoryId;
  label: string;
  description: string;
  sortOrder: number;
}

export const FEATURE_CATEGORIES: FeatureCategoryMeta[] = [
  {
    id: 'dashboard_pos',
    label: 'Dashboard & POS',
    description: 'Store overview metrics, POS checkout terminal, held carts, and line-level sales actions',
    sortOrder: 1,
  },
  {
    id: 'sales_invoices',
    label: 'Sales & Invoices',
    description: 'Invoice history, thermal/A4 printing, invoice edits/refunds, price checker, and QR verification',
    sortOrder: 2,
  },
  {
    id: 'inventory_stock',
    label: 'Inventory & Stock',
    description: 'Catalog stock, mobile IMEI tracking, accessories, stock transfers, and FIFO stock alerts',
    sortOrder: 3,
  },
  {
    id: 'purchases_consignment',
    label: 'Purchases & Consignment',
    description: 'Supplier purchase orders, landed stock intake, and consignment batches & settlements',
    sortOrder: 4,
  },
  {
    id: 'repairs_warranty',
    label: 'Repairs & Warranty',
    description: 'Repair workshop ticketing, parts allocation, and IMEI/invoice warranty lookups',
    sortOrder: 5,
  },
  {
    id: 'customers_suppliers',
    label: 'Customers & Suppliers',
    description: 'CRM customer profiles, advances, suppliers ledger, and account statements',
    sortOrder: 6,
  },
  {
    id: 'field_sales_agents',
    label: 'Field Sales & Agents',
    description: 'Salesman assignments, field invoicing, cash handovers, and commission tracking',
    sortOrder: 7,
  },
  {
    id: 'cash_bank',
    label: 'Cash & Bank',
    description: 'Till cash management, bank ledger, due book, and payment voucher settlements',
    sortOrder: 8,
  },
  {
    id: 'expenses_accounting',
    label: 'Expenses & Accounting',
    description: 'Expense vouchers, owner handovers, credit notes, business payments, and proforma orders',
    sortOrder: 9,
  },
  {
    id: 'reports_vat',
    label: 'Reports & VAT',
    description: 'Business summaries, advanced charts, profit margin analysis, Bahrain VAT returns, and audit trail',
    sortOrder: 10,
  },
  {
    id: 'item_history_adjustments',
    label: 'Item History & Adjustments',
    description: 'Full SKU movement ledger, batch history audit, and manual stock adjustments',
    sortOrder: 11,
  },
  {
    id: 'backup_restore',
    label: 'Backup & Restore',
    description: 'Local IndexedDB / cloud sync status and full JSON backup export/import recovery tools',
    sortOrder: 12,
  },
  {
    id: 'whatsapp_sharing',
    label: 'WhatsApp & Invoice Sharing',
    description: 'Granular WhatsApp text messages, invoice sending, Ctrl+V PNG clipboard paste, PDF/image attachments, and custom templates',
    sortOrder: 13,
  },
  {
    id: 'advanced_tools',
    label: 'Advanced Tools',
    description: 'Barcode label printing, store settings, staff management, passcode lock, and multi-theme branding',
    sortOrder: 14,
  },
  {
    id: 'special_features',
    label: 'Special Features',
    description: 'Premium add-ons enabled on Gold & Platinum plans (Auto Backend WhatsApp Message & Silent Email PDF Delivery)',
    sortOrder: 15,
  },
];

export const BUILTIN_FEATURES: FeatureDefinition[] = [
  // 1. Dashboard & POS
  {
    key: 'module.dashboard',
    name: 'Dashboard Overview',
    description: 'Daily KPIs, sales snapshots, and quick store shortcuts',
    category: 'dashboard_pos',
    kind: 'module',
    moduleId: 'dashboard',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'module.pos',
    name: 'Sales / POS Terminal',
    description: 'Front-counter checkout, multi-payment tendered collection, and instant billing',
    category: 'dashboard_pos',
    kind: 'module',
    moduleId: 'pos',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'action.pos_hold_cart',
    name: 'Hold & Resume Sales Carts',
    description: 'Park active POS carts and restore them later at the counter',
    category: 'dashboard_pos',
    kind: 'action',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'action.pos_per_item_discount',
    name: 'Per-Item POS Line Discounts',
    description: 'Apply independent discounts per line item during sale creation',
    category: 'dashboard_pos',
    kind: 'action',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'action.pos_price_override',
    name: 'POS Live Price Override',
    description: 'Allow editing unit selling prices directly inside the POS checkout cart',
    category: 'dashboard_pos',
    kind: 'action',
    defaultEnabledFallback: false,
    defaultPlans: { silver: false, gold: false, platinum: true },
  },

  // 2. Sales & Invoices
  {
    key: 'module.invoices',
    name: 'Invoices & Receipts',
    description: 'Browse, filter, print, and manage sales and repair invoices',
    category: 'sales_invoices',
    kind: 'module',
    moduleId: 'invoices',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'module.price_stock_checker',
    name: 'Price & IMEI Quick Checker',
    description: 'Instant barcode / IMEI / model lookup for counter staff',
    category: 'sales_invoices',
    kind: 'module',
    moduleId: 'price_stock_checker',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'action.invoice_print_thermal',
    name: '80mm Thermal Receipt Printing',
    description: 'ESC/POS 80mm thermal invoice and receipt printing',
    category: 'sales_invoices',
    kind: 'action',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'action.invoice_thermal_58mm',
    name: '58mm Mobile Thermal Roll Support',
    description: 'Compact 58mm mobile receipt roll layout option',
    category: 'sales_invoices',
    kind: 'action',
    defaultEnabledFallback: false,
    defaultPlans: { silver: false, gold: false, platinum: true },
  },
  {
    key: 'action.invoice_print_pdf',
    name: 'Standard A4 Print & PDF Download',
    description: 'Generate and print A4 tax invoices or export PDF copies',
    category: 'sales_invoices',
    kind: 'action',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'action.invoice_edit_refund',
    name: 'Edit Invoices & Process Sales Refunds',
    description: 'Modify completed invoices or issue returns/refunds back to stock',
    category: 'sales_invoices',
    kind: 'action',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'special.public_qr_invoice',
    name: 'Public QR Verification Invoice Links',
    description: 'Publish customer-facing digital QR tax invoice links',
    category: 'sales_invoices',
    kind: 'special',
    defaultEnabledFallback: false,
    defaultPlans: { silver: false, gold: false, platinum: true },
  },

  // 3. Inventory & Stock
  {
    key: 'module.inventory',
    name: 'Basic Inventory & Stock',
    description: 'Product catalog, stock levels, categories, brands, and product creation',
    category: 'inventory_stock',
    kind: 'module',
    moduleId: 'inventory',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'module.imei',
    name: 'Mobile IMEI Management',
    description: 'Serialized IMEI phone tracking, conditions, specs, and unit status',
    category: 'inventory_stock',
    kind: 'module',
    moduleId: 'imei',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'module.accessories',
    name: 'Accessories Inventory',
    description: 'Dedicated accessories catalog, compatible models, and stock alerts',
    category: 'inventory_stock',
    kind: 'module',
    moduleId: 'accessories',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'special.advanced_inventory',
    name: 'Advanced Inventory Tabs & Transfers',
    description: 'Stock transfer workflows, low/out-of-stock smart filters, and FIFO cost batch breakdown',
    category: 'inventory_stock',
    kind: 'tab',
    defaultEnabledFallback: false,
    defaultPlans: { silver: false, gold: true, platinum: true },
  },
  {
    key: 'action.bulk_catalog_export',
    name: 'Inventory & Stock CSV Export',
    description: 'Export catalog valuations, stock sheets, and batch cost summaries',
    category: 'inventory_stock',
    kind: 'action',
    defaultEnabledFallback: false,
    defaultPlans: { silver: false, gold: false, platinum: true },
  },

  // 4. Purchases & Consignment
  {
    key: 'module.purchases',
    name: 'Purchases & PO',
    description: 'Supplier purchase orders, bill entry, VAT recovery, and stock intake',
    category: 'purchases_consignment',
    kind: 'module',
    moduleId: 'purchases',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'module.quick_purchase',
    name: 'Quick Purchase',
    description: 'Fast manual or supplier-bill AI purchase entry with batch barcodes, VAT modes, and warranty controls',
    category: 'purchases_consignment',
    kind: 'module',
    moduleId: 'quick_purchase',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'module.consignment',
    name: 'Consignment Stock & Settlements',
    description: 'Track vendor consignment items, sales allocations, VAT, and vendor settlements',
    category: 'purchases_consignment',
    kind: 'module',
    moduleId: 'consignment',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },

  // 5. Repairs & Warranty
  {
    key: 'module.repairs',
    name: 'Repair Management & Job Tickets',
    description: 'Device repair intake, technician tracking, spare parts usage, and claim slips',
    category: 'repairs_warranty',
    kind: 'module',
    moduleId: 'repairs',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'module.warranty_lookup',
    name: 'Warranty Lookup',
    description: 'Search IMEI or invoice numbers for active device or accessory warranty coverage',
    category: 'repairs_warranty',
    kind: 'module',
    moduleId: 'warranty_lookup',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'action.warranty_replacement',
    name: 'Warranty Replacement Processing & Document',
    description: 'Process item-level warranty replacements linked to original invoices with NO NEW SALE replacement documents',
    category: 'repairs_warranty',
    kind: 'action',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'action.warranty_expired_override',
    name: 'Authorized Expired Warranty Exception',
    description: 'Allow authorized admins to record exceptional replacements on expired warranty items with an audit reason',
    category: 'repairs_warranty',
    kind: 'special',
    defaultEnabledFallback: false,
    defaultPlans: { silver: false, gold: false, platinum: true },
  },

  // 6. Customers & Suppliers
  {
    key: 'module.customers',
    name: 'Customers & Advance Ledger',
    description: 'Customer directory, balances, advance deposits, and purchase history',
    category: 'customers_suppliers',
    kind: 'module',
    moduleId: 'customers',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'module.suppliers',
    name: 'Suppliers & Accounts',
    description: 'Vendor directory, payable balances, and purchase history',
    category: 'customers_suppliers',
    kind: 'module',
    moduleId: 'suppliers',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'module.customers_parties',
    name: 'Customers & Parties Workspace',
    description: 'Unified CRM dashboard with strict customer/supplier separation, full running ledgers, advances, exports, and WhatsApp sharing',
    category: 'customers_suppliers',
    kind: 'module',
    moduleId: 'customers_parties',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'action.customer_supplier_statements',
    name: 'Customer & Supplier Statement Generator',
    description: 'Generate, copy PNG, download, or share formatted ledger statements',
    category: 'customers_suppliers',
    kind: 'action',
    defaultEnabledFallback: false,
    defaultPlans: { silver: false, gold: false, platinum: true },
  },

  // 7. Field Sales & Agents
  {
    key: 'module.salesmen',
    name: 'Field Sales / Agents',
    description: 'External salesmen/agents roster, field sales bills, and cash handovers',
    category: 'field_sales_agents',
    kind: 'module',
    moduleId: 'salesmen',
    defaultEnabledFallback: false,
    defaultPlans: { silver: false, gold: true, platinum: true },
  },
  {
    key: 'special.salesmen_commissions',
    name: 'Agent Profit Commission & Payouts',
    description: 'Gross-profit commission rules, monthly salary calculations, and commission payout ledger',
    category: 'field_sales_agents',
    kind: 'special',
    defaultEnabledFallback: false,
    defaultPlans: { silver: false, gold: false, platinum: true },
  },

  // 8. Cash & Bank
  {
    key: 'module.cash_bank',
    name: 'Cash & Bank Register',
    description: 'Track till cash balance, bank deposits, BenefitPay, and transfers',
    category: 'cash_bank',
    kind: 'module',
    moduleId: 'cash_bank',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'module.payments',
    name: 'Due Book & Payments Collection',
    description: 'Collect customer dues, pay suppliers, and settle invoice balances',
    category: 'cash_bank',
    kind: 'module',
    moduleId: 'payments',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },

  // 9. Expenses & Accounting
  {
    key: 'module.expenses',
    name: 'Expenses & Cost Tracking',
    description: 'Record rent, salaries, utilities, and daily shop operating expenses',
    category: 'expenses_accounting',
    kind: 'module',
    moduleId: 'expenses',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'module.owner_handover',
    name: 'Owner Handover Settlement',
    description: 'Period closeout, manual owner purchases/expenses deduction, and net handover sheets',
    category: 'expenses_accounting',
    kind: 'module',
    moduleId: 'owner_handover',
    defaultEnabledFallback: false,
    defaultPlans: { silver: false, gold: true, platinum: true },
  },
  {
    key: 'special.advanced_accounting',
    name: 'Advanced Accounting (Credit Notes & Orders)',
    description: 'Commercial credit notes, business payment in/out vouchers, and sale/proforma orders',
    category: 'expenses_accounting',
    kind: 'special',
    defaultEnabledFallback: false,
    defaultPlans: { silver: false, gold: true, platinum: true },
  },

  // 10. Reports & VAT
  {
    key: 'module.reports',
    name: 'Basic Business Reports',
    description: 'Standard daily sales, payments, and expense summary views',
    category: 'reports_vat',
    kind: 'module',
    moduleId: 'reports',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'special.advanced_reports',
    name: 'Advanced Reports & Analytics',
    description: 'Multi-period comparative trends, top sellers, and category breakdowns',
    category: 'reports_vat',
    kind: 'tab',
    defaultEnabledFallback: false,
    defaultPlans: { silver: false, gold: true, platinum: true },
  },
  {
    key: 'special.profit_analysis',
    name: 'Gross Profit & Margin Analysis',
    description: 'COGS, net profit, and margin breakdowns across products, categories, and invoices',
    category: 'reports_vat',
    kind: 'tab',
    defaultEnabledFallback: false,
    defaultPlans: { silver: false, gold: true, platinum: true },
  },
  {
    key: 'module.vat_report',
    name: 'VAT Return & Audit Reports',
    description: 'Bahrain 10% NBR VAT output/input tax returns and compliance exports',
    category: 'reports_vat',
    kind: 'module',
    moduleId: 'vat_report',
    defaultEnabledFallback: false,
    defaultPlans: { silver: false, gold: true, platinum: true },
  },
  {
    key: 'module.audit_log',
    name: 'Audit Log & Compliance Trail',
    description: 'Complete activity audit history across stock, invoices, users, and deletions',
    category: 'reports_vat',
    kind: 'module',
    moduleId: 'audit_log',
    defaultEnabledFallback: false,
    defaultPlans: { silver: false, gold: true, platinum: true },
  },

  // 11. Item History & Adjustments
  {
    key: 'module.item_history_adjustment',
    name: 'Item History & Stock Adjustments',
    description: 'Complete chronological item movement ledger, FIFO batch trace, and stock quantity adjustments',
    category: 'item_history_adjustments',
    kind: 'module',
    moduleId: 'item_history_adjustment',
    defaultEnabledFallback: false,
    defaultPlans: { silver: false, gold: true, platinum: true },
  },

  // 12. Backup & Restore
  {
    key: 'module.backup',
    name: 'Backup & Cloud Sync Status',
    description: 'Monitor IndexedDB offline cache, PWA readiness, and Firebase cloud sync diagnostics',
    category: 'backup_restore',
    kind: 'module',
    moduleId: 'backup',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'action.backup_json_export_import',
    name: 'Full JSON Export & Backup Restore',
    description: 'Download full shop JSON archives and restore backup snapshots',
    category: 'backup_restore',
    kind: 'action',
    defaultEnabledFallback: false,
    defaultPlans: { silver: false, gold: false, platinum: true },
  },

  // 13. WhatsApp & Invoice Sharing (Granular Independent Controls)
  {
    key: 'module.reminder_hub',
    name: 'Reminder Message Hub',
    description: 'Individual customer WhatsApp & SMS-text reminder management for due balances, repair-ready alerts, and custom templates',
    category: 'whatsapp_sharing',
    kind: 'module',
    moduleId: 'reminder_hub',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'whatsapp.normal_text',
    name: 'Normal WhatsApp Text Message',
    description: 'Compose and open WhatsApp chats with formatted text summaries or text-only messages',
    category: 'whatsapp_sharing',
    kind: 'action',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'whatsapp.send_invoice',
    name: 'Send Invoice on WhatsApp',
    description: 'One-click "Send Invoice on WhatsApp" button across POS, Invoices, and Print Modal',
    category: 'whatsapp_sharing',
    kind: 'action',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'whatsapp.ctrl_v_png',
    name: 'Ctrl+V Invoice PNG Clipboard Attachment',
    description: 'Automatically render & copy clear Invoice PNG to clipboard for instant Ctrl+V paste in WhatsApp',
    category: 'whatsapp_sharing',
    kind: 'special',
    defaultEnabledFallback: false,
    defaultPlans: { silver: false, gold: true, platinum: true },
  },
  {
    key: 'whatsapp.pdf_image_attachment',
    name: 'PDF / Image Invoice Attachment',
    description: 'Generate and attach/download invoice PDF and PNG files when sharing via WhatsApp or Share',
    category: 'whatsapp_sharing',
    kind: 'action',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'whatsapp.custom_templates',
    name: 'WhatsApp Custom Message Templates',
    description: 'Configure and append Custom Message 1, Custom Message 2, Instagram, and Location links',
    category: 'whatsapp_sharing',
    kind: 'special',
    defaultEnabledFallback: false,
    defaultPlans: { silver: false, gold: false, platinum: true },
  },
  {
    key: 'special.whatsapp_cloud_api',
    name: 'Official Meta WhatsApp Cloud API Direct Send',
    description: 'Send invoice PDF attachments automatically via authorized Meta Graph Cloud API',
    category: 'whatsapp_sharing',
    kind: 'special',
    defaultEnabledFallback: false,
    defaultPlans: { silver: false, gold: false, platinum: true },
  },

  // 14. Advanced Tools
  {
    key: 'module.barcode_generator',
    name: 'Barcode Label Generator',
    description: 'Design and print custom product barcode & price sticker labels',
    category: 'advanced_tools',
    kind: 'module',
    moduleId: 'barcode_generator',
    defaultEnabledFallback: false,
    defaultPlans: { silver: false, gold: true, platinum: true },
  },
  {
    key: 'module.settings',
    name: 'Store, Print & Tax Settings',
    description: 'Manage shop profile, VAT configuration, printers, and WhatsApp preferences',
    category: 'advanced_tools',
    kind: 'module',
    moduleId: 'settings',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'module.users',
    name: 'Staff Users & Role Access',
    description: 'Manage shop staff accounts and role assignments',
    category: 'advanced_tools',
    kind: 'module',
    moduleId: 'users',
    defaultEnabledFallback: true,
    defaultPlans: { silver: true, gold: true, platinum: true },
  },
  {
    key: 'special.custom_branding_passcode',
    name: 'App Passcode & Window Security Lock',
    description: 'Configure 4-digit shop passcode screen lock security',
    category: 'advanced_tools',
    kind: 'special',
    defaultEnabledFallback: false,
    defaultPlans: { silver: false, gold: false, platinum: true },
  },
  {
    key: 'special.premium_invoice_themes',
    name: 'Premium Invoice Visual Themes',
    description: 'Customize advanced invoice visual themes and header branding palettes',
    category: 'advanced_tools',
    kind: 'special',
    defaultEnabledFallback: false,
    defaultPlans: { silver: false, gold: false, platinum: true },
  },
  // 15. Special Features (Gold & Platinum default, customizable per plan/shop)
  {
    key: 'special.auto_backend_whatsapp',
    name: 'Auto Backend WhatsApp Message (QR & Ctrl+P)',
    description: 'WhatsApp Backend QR Login, Quick Sent silent PNG dispatch, and PC Ctrl+P automatic background WhatsApp sending',
    category: 'special_features',
    kind: 'special',
    defaultEnabledFallback: false,
    defaultPlans: { silver: false, gold: true, platinum: true },
  },
  {
    key: 'special.email_message_pdf',
    name: 'Email Message (Silent Background PDF Delivery)',
    description: 'Silent background SMTP/Gmail App Password setup and Send Email (PDF) delivery for invoices, repairs, and purchase orders',
    category: 'special_features',
    kind: 'special',
    defaultEnabledFallback: false,
    defaultPlans: { silver: false, gold: true, platinum: true },
  },
];

// Maintainable dynamic registry supporting future feature registration without architectural changes
const dynamicFeatureRegistry = new Map<string, FeatureDefinition>();

for (const feat of BUILTIN_FEATURES) {
  dynamicFeatureRegistry.set(feat.key, feat);
}

/**
 * Registers a new (or updates an existing) feature in the central Feature Registry.
 * Makes the feature immediately available to Plan Management, Custom Plan Builder,
 * and Individual Shop Feature Overrides.
 */
export function registerFeature(definition: FeatureDefinition): FeatureDefinition {
  const cleanKey = (definition.key || '').trim();
  if (!cleanKey) {
    throw new Error('Feature key is required to register a feature.');
  }
  const normalized: FeatureDefinition = {
    ...definition,
    key: cleanKey,
  };
  dynamicFeatureRegistry.set(cleanKey, normalized);
  return normalized;
}

export function unregisterCustomFeature(key: string): boolean {
  const isBuiltin = BUILTIN_FEATURES.some((f) => f.key === key);
  if (isBuiltin) return false;
  return dynamicFeatureRegistry.delete(key);
}

export function getRegisteredFeatures(): FeatureDefinition[] {
  return Array.from(dynamicFeatureRegistry.values());
}

export function getFeatureByKey(key: string): FeatureDefinition | undefined {
  return dynamicFeatureRegistry.get(key);
}

export function getFeatureForModuleId(moduleId: ModuleId): FeatureDefinition | undefined {
  for (const feat of dynamicFeatureRegistry.values()) {
    if (feat.moduleId === moduleId) {
      return feat;
    }
  }
  return undefined;
}

export function getFeaturesGroupedByCategory(): Array<{
  category: FeatureCategoryMeta;
  features: FeatureDefinition[];
}> {
  const all = getRegisteredFeatures();
  return [...FEATURE_CATEGORIES]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((category) => ({
      category,
      features: all.filter((f) => f.category === category.id),
    }))
    .filter((group) => group.features.length > 0);
}
