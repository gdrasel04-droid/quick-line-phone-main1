import {
  CustomRole,
  ModuleId,
  RoleCrudPermissions,
  RoleSpecialPermissions,
  StaffRolePresetId,
  UserRole,
} from '../types';

export interface ModuleTabOption {
  id: string;
  label: string;
}

export interface ModuleCatalogEntry {
  id: ModuleId;
  label: string;
  group: string;
  tabs?: ModuleTabOption[];
}

export const MODULE_CATALOG_FOR_ROLES: ModuleCatalogEntry[] = [
  { id: 'dashboard', label: 'Dashboard', group: 'Sales & POS' },
  { id: 'pos', label: 'Sales / POS Terminal', group: 'Sales & POS' },
  { id: 'salesmen', label: 'Field Sales / Agents', group: 'Sales & POS' },
  { id: 'invoices', label: 'Invoices & Receipts', group: 'Sales & POS' },
  {
    id: 'inventory',
    label: 'Inventory & Stock',
    group: 'Inventory & Purchases',
    tabs: [
      { id: 'all_products', label: 'All Products' },
      { id: 'mobile_phones', label: 'Mobile Phones' },
      { id: 'accessories', label: 'Accessories' },
      { id: 'spare_parts', label: 'Spare Parts' },
      { id: 'low_stock', label: 'Low Stock Alerts' },
      { id: 'out_of_stock', label: 'Out of Stock' },
      { id: 'godowns', label: 'Godowns / Warehouses' },
      { id: 'stock_transfer', label: 'Stock Transfer' },
      { id: 'item_history_adjustment', label: 'History & Adjustment' },
    ],
  },
  { id: 'imei', label: 'IMEI Management', group: 'Inventory & Purchases' },
  { id: 'accessories', label: 'Accessories Inventory', group: 'Inventory & Purchases' },
  { id: 'purchases', label: 'Purchase & PO', group: 'Inventory & Purchases' },
  { id: 'quick_purchase', label: 'Quick Purchase', group: 'Inventory & Purchases' },
  {
    id: 'consignment',
    label: 'Consignment Stock',
    group: 'Inventory & Purchases',
    tabs: [
      { id: 'tracking', label: 'Live Tracking' },
      { id: 'receive', label: 'Receive Consignment' },
      { id: 'statement', label: 'Supplier Statements' },
      { id: 'settlements', label: 'Settlements' },
      { id: 'logs', label: 'Audit Logs' },
    ],
  },
  { id: 'barcode_generator', label: 'Barcode Generator', group: 'Inventory & Purchases' },
  { id: 'price_stock_checker', label: 'Price & IMEI Checker', group: 'Inventory & Purchases' },
  {
    id: 'item_history_adjustment',
    label: 'Item History & Adjustments',
    group: 'Inventory & Purchases',
    tabs: [
      { id: 'stock_adjustment', label: 'Stock Adjustment' },
      { id: 'movement_history', label: 'Movement History' },
    ],
  },
  { id: 'repairs', label: 'Repair Management', group: 'Repairs & CRM' },
  { id: 'warranty_lookup', label: 'Warranty Lookup', group: 'Repairs & CRM' },
  { id: 'customers', label: 'Customers', group: 'Repairs & CRM' },
  {
    id: 'reminder_hub',
    label: 'Reminder Message Hub',
    group: 'Repairs & CRM',
    tabs: [
      { id: 'all', label: 'All Customers' },
      { id: 'due_partial', label: 'Due & Partial' },
      { id: 'repairs', label: 'Repairs Ready' },
      { id: 'invoices', label: 'Invoices' },
    ],
  },
  { id: 'suppliers', label: 'Suppliers', group: 'Repairs & CRM' },
  {
    id: 'customers_parties',
    label: 'Customers & Parties',
    group: 'Repairs & CRM',
    tabs: [
      { id: 'customers', label: 'Customers' },
      { id: 'suppliers', label: 'Suppliers & Parties' },
      { id: 'ledger_advances', label: 'Ledger & Advances' },
    ],
  },
  { id: 'cash_bank', label: 'Cash & Bank', group: 'Finance & Accounting' },
  {
    id: 'business_transactions',
    label: 'Business Transactions',
    group: 'Finance & Accounting',
  },
  { id: 'expenses', label: 'Expenses', group: 'Finance & Accounting' },
  {
    id: 'payments',
    label: 'Payments & Due Book',
    group: 'Finance & Accounting',
    tabs: [
      { id: 'all', label: 'All Ledger Vouchers' },
      { id: 'customers', label: 'Customer Dues' },
      { id: 'suppliers', label: 'Supplier Payables' },
    ],
  },
  {
    id: 'owner_handover',
    label: 'Owner Handover',
    group: 'Finance & Accounting',
    tabs: [
      { id: 'overview', label: 'Handover Summary' },
      { id: 'purchases', label: 'Manual Purchases' },
      { id: 'expenses', label: 'Other Expenses' },
      { id: 'history', label: 'Completed History' },
    ],
  },
  {
    id: 'reports',
    label: 'Reports & P&L',
    group: 'Reports & Tax',
    tabs: [
      { id: 'analytics', label: 'Analytics Overview' },
      { id: 'sales', label: 'Sales Report' },
      { id: 'purchases', label: 'Purchases Report' },
      { id: 'inventory', label: 'Inventory Valuation' },
      { id: 'customer_due', label: 'Customer Dues' },
      { id: 'supplier_due', label: 'Supplier Payables' },
      { id: 'party_ledger', label: 'Party Ledger (Khata)' },
      { id: 'godown_valuation_dead_stock', label: 'Multi-Godown & Dead Stock' },
      { id: 'godown_reports', label: 'Godown Report' },
      { id: 'repairs', label: 'Repairs Report' },
      { id: 'imei', label: 'IMEI Report' },
    ],
  },
  { id: 'vat_report', label: 'VAT Report & Return', group: 'Reports & Tax' },
  { id: 'audit_log', label: 'Audit Log & Compliance', group: 'Reports & Tax' },
  {
    id: 'settings',
    label: 'Shop Settings',
    group: 'Administration',
    tabs: [
      { id: 'shop_details', label: 'Shop Details' },
      { id: 'print_settings', label: 'Print Settings' },
      { id: 'whatsapp_settings', label: 'WhatsApp Settings' },
      { id: 'vat_settings', label: 'VAT Settings' },
      { id: 'card_fee_settings', label: 'Card POS Fee' },
      { id: 'other_settings', label: 'Other Settings' },
    ],
  },
  { id: 'users', label: 'User Management', group: 'Administration' },
  { id: 'backup', label: 'Backup & Restore', group: 'Administration' },
];

export const ALL_STAFF_SELECTABLE_MODULES: ModuleId[] = MODULE_CATALOG_FOR_ROLES.map((m) => m.id);

export const SPECIAL_PERMISSION_DEFINITIONS: Array<{
  key: keyof RoleSpecialPermissions;
  label: string;
  description: string;
}> = [
  {
    key: 'viewProfitAndCost',
    label: 'View Profit & Buy Cost',
    description: 'View purchase cost, batch cost, net profit margins, and P&L earnings',
  },
  {
    key: 'editProductPricesAndStock',
    label: 'Edit Product Prices & Stock',
    description: 'Edit item prices, update catalog cost, or execute stock adjustments & transfers',
  },
  {
    key: 'deleteInvoicesOrRecords',
    label: 'Delete Invoices / Records',
    description: 'Void or delete sales invoices and permanent business records',
  },
  {
    key: 'modifyShopSettings',
    label: 'Modify Shop Settings',
    description: 'Save changes in Store Profile, VAT, Print, Card Fee, and WhatsApp Settings',
  },
  {
    key: 'exportRestoreBackups',
    label: 'Export / Restore Backups',
    description: 'Export full JSON backups and import/restore database snapshots',
  },
];

export interface StaffRolePresetDefinition {
  presetId: Exclude<StaffRolePresetId, 'custom'>;
  name: string;
  legacyRole: Exclude<UserRole, 'super_admin' | 'admin'>;
  description: string;
  allowedModules: ModuleId[];
  allowedTabs: Partial<Record<ModuleId, string[]>>;
  actions: RoleCrudPermissions;
  special: RoleSpecialPermissions;
}

export const STAFF_ROLE_PRESETS: StaffRolePresetDefinition[] = [
  {
    presetId: 'shop_manager',
    name: 'Shop Manager',
    legacyRole: 'manager',
    description:
      'Manages stock, purchases, repairs, customer dues, invoices, and operational reporting (excludes backups & factory reset).',
    allowedModules: [
      'dashboard',
      'pos',
      'salesmen',
      'inventory',
      'imei',
      'accessories',
      'purchases',
      'quick_purchase',
      'consignment',
      'barcode_generator',
      'customers',
      'suppliers',
      'customers_parties',
      'repairs',
      'warranty_lookup',
      'price_stock_checker',
      'cash_bank',
      'business_transactions',
      'expenses',
      'payments',
      'invoices',
      'reports',
      'item_history_adjustment',
      'vat_report',
      'audit_log',
      'owner_handover',
      'reminder_hub',
    ],
    allowedTabs: {},
    actions: { view: true, create: true, edit: true, delete: false },
    special: {
      viewProfitAndCost: true,
      editProductPricesAndStock: true,
      deleteInvoicesOrRecords: false,
      modifyShopSettings: false,
      exportRestoreBackups: false,
    },
  },
  {
    presetId: 'cashier_pos',
    name: 'Cashier / POS Operator',
    legacyRole: 'cashier',
    description:
      'Front-counter POS checkout, thermal receipt printing, customer registration, price/warranty checks, and invoice lookup.',
    allowedModules: [
      'dashboard',
      'pos',
      'customers',
      'customers_parties',
      'warranty_lookup',
      'price_stock_checker',
      'invoices',
      'reminder_hub',
    ],
    allowedTabs: {},
    actions: { view: true, create: true, edit: false, delete: false },
    special: {
      viewProfitAndCost: false,
      editProductPricesAndStock: false,
      deleteInvoicesOrRecords: false,
      modifyShopSettings: false,
      exportRestoreBackups: false,
    },
  },
  {
    presetId: 'salesman_field',
    name: 'Salesman / Field Staff',
    legacyRole: 'salesman',
    description:
      'Field invoicing, POS checkout, customer lookup, warranty checks, and salesman cash handover tracking.',
    allowedModules: [
      'dashboard',
      'salesmen',
      'pos',
      'customers',
      'customers_parties',
      'warranty_lookup',
      'price_stock_checker',
      'invoices',
      'reminder_hub',
    ],
    allowedTabs: {},
    actions: { view: true, create: true, edit: false, delete: false },
    special: {
      viewProfitAndCost: false,
      editProductPricesAndStock: false,
      deleteInvoicesOrRecords: false,
      modifyShopSettings: false,
      exportRestoreBackups: false,
    },
  },
  {
    presetId: 'repair_technician',
    name: 'Repair Technician',
    legacyRole: 'technician',
    description:
      'Dedicated repair job ticketing, diagnostics, spare parts usage, warranty verification, and customer repair status updates.',
    allowedModules: [
      'dashboard',
      'repairs',
      'warranty_lookup',
      'price_stock_checker',
      'customers',
      'reminder_hub',
    ],
    allowedTabs: {},
    actions: { view: true, create: true, edit: true, delete: false },
    special: {
      viewProfitAndCost: false,
      editProductPricesAndStock: false,
      deleteInvoicesOrRecords: false,
      modifyShopSettings: false,
      exportRestoreBackups: false,
    },
  },
  {
    presetId: 'inventory_purchase_clerk',
    name: 'Inventory & Purchase Clerk',
    legacyRole: 'manager',
    description:
      'Handles inventory catalog, IMEI intake, accessories, supplier purchase orders, consignment, barcode labels, and stock adjustments.',
    allowedModules: [
      'dashboard',
      'inventory',
      'imei',
      'accessories',
      'purchases',
      'quick_purchase',
      'consignment',
      'barcode_generator',
      'price_stock_checker',
      'item_history_adjustment',
      'suppliers',
    ],
    allowedTabs: {},
    actions: { view: true, create: true, edit: true, delete: false },
    special: {
      viewProfitAndCost: false,
      editProductPricesAndStock: true,
      deleteInvoicesOrRecords: false,
      modifyShopSettings: false,
      exportRestoreBackups: false,
    },
  },
  {
    presetId: 'accounts_audit',
    name: 'Accounts & Audit',
    legacyRole: 'manager',
    description:
      'Accesses Cash & Bank, Expenses, Payments & Due Book, Invoices, Reports & P&L, VAT Report, Audit Log, and Owner Handover.',
    allowedModules: [
      'dashboard',
      'cash_bank',
      'expenses',
      'payments',
      'invoices',
      'reports',
      'vat_report',
      'audit_log',
      'owner_handover',
      'customers',
      'suppliers',
      'customers_parties',
      'reminder_hub',
    ],
    allowedTabs: {},
    actions: { view: true, create: true, edit: true, delete: false },
    special: {
      viewProfitAndCost: true,
      editProductPricesAndStock: false,
      deleteInvoicesOrRecords: false,
      modifyShopSettings: false,
      exportRestoreBackups: false,
    },
  },
];

export function getPresetDefinition(
  presetId?: StaffRolePresetId | null
): StaffRolePresetDefinition | undefined {
  if (!presetId || presetId === 'custom') return undefined;
  return STAFF_ROLE_PRESETS.find((p) => p.presetId === presetId);
}

export function getDefaultPresetIdForLegacyRole(role: UserRole): StaffRolePresetId {
  switch (role) {
    case 'manager':
      return 'shop_manager';
    case 'technician':
      return 'repair_technician';
    case 'salesman':
      return 'salesman_field';
    case 'cashier':
    default:
      return 'cashier_pos';
  }
}

export function getLegacyRoleForPresetId(
  presetId?: StaffRolePresetId | null,
  fallbackRole?: UserRole
): Exclude<UserRole, 'super_admin' | 'admin'> {
  const preset = getPresetDefinition(presetId);
  if (preset) return preset.legacyRole;
  if (
    fallbackRole === 'manager' ||
    fallbackRole === 'cashier' ||
    fallbackRole === 'technician' ||
    fallbackRole === 'salesman'
  ) {
    return fallbackRole;
  }
  return 'cashier';
}

export function inferLegacyRoleFromCustomPermissions(
  role: Pick<CustomRole, 'allowedModules' | 'actions' | 'special' | 'basePresetId'>
): Exclude<UserRole, 'super_admin' | 'admin'> {
  if (role.basePresetId && role.basePresetId !== 'custom') {
    const preset = getPresetDefinition(role.basePresetId);
    if (preset) return preset.legacyRole;
  }
  const mods = new Set(role.allowedModules || []);
  if (
    role.actions?.edit ||
    mods.has('purchases') ||
    mods.has('quick_purchase') ||
    mods.has('inventory') ||
    mods.has('reports') ||
    mods.has('vat_report') ||
    mods.has('cash_bank')
  ) {
    return 'manager';
  }
  if (mods.has('repairs') && !mods.has('pos')) return 'technician';
  if (mods.has('salesmen') && !mods.has('purchases')) return 'salesman';
  return 'cashier';
}

export function buildEmptyCustomRoleDraft(
  basePresetId?: StaffRolePresetId
): {
  name: string;
  description: string;
  allowedModules: ModuleId[];
  allowedTabs: Partial<Record<ModuleId, string[]>>;
  actions: RoleCrudPermissions;
  special: RoleSpecialPermissions;
} {
  const preset = getPresetDefinition(basePresetId);
  if (preset) {
    return {
      name: '',
      description: preset.description,
      allowedModules: [...preset.allowedModules],
      allowedTabs: { ...preset.allowedTabs },
      actions: { ...preset.actions },
      special: { ...preset.special },
    };
  }
  return {
    name: '',
    description: '',
    allowedModules: ['dashboard', 'pos'],
    allowedTabs: {},
    actions: { view: true, create: false, edit: false, delete: false },
    special: {
      viewProfitAndCost: false,
      editProductPricesAndStock: false,
      deleteInvoicesOrRecords: false,
      modifyShopSettings: false,
      exportRestoreBackups: false,
    },
  };
}

export function sanitizeCustomRole(raw: Partial<CustomRole> & { id?: string; shopId?: string }): CustomRole | null {
  if (!raw || !raw.id || !raw.shopId) return null;
  const cleanName = String(raw.name || '').trim().slice(0, 80);
  if (!cleanName) return null;
  const validModuleSet = new Set<ModuleId>(ALL_STAFF_SELECTABLE_MODULES);
  const allowedModules = Array.isArray(raw.allowedModules)
    ? Array.from(new Set(raw.allowedModules.filter((m): m is ModuleId => validModuleSet.has(m))))
    : [];

  const allowedTabs: Partial<Record<ModuleId, string[]>> = {};
  if (raw.allowedTabs && typeof raw.allowedTabs === 'object') {
    for (const mod of allowedModules) {
      const entry = MODULE_CATALOG_FOR_ROLES.find((m) => m.id === mod);
      const rawTabList = raw.allowedTabs[mod];
      if (entry?.tabs && Array.isArray(rawTabList)) {
        const validTabIds = new Set(entry.tabs.map((t) => t.id));
        const cleanedTabs = Array.from(
          new Set(rawTabList.filter((t) => typeof t === 'string' && validTabIds.has(t)))
        );
        if (cleanedTabs.length > 0 && cleanedTabs.length < entry.tabs.length) {
          allowedTabs[mod] = cleanedTabs;
        }
      }
    }
  }

  return {
    id: String(raw.id),
    shopId: String(raw.shopId),
    name: cleanName,
    description: String(raw.description || '').trim().slice(0, 300),
    basePresetId: raw.basePresetId || 'custom',
    allowedModules,
    allowedTabs,
    actions: {
      view: raw.actions?.view !== false,
      create: Boolean(raw.actions?.create),
      edit: Boolean(raw.actions?.edit),
      delete: Boolean(raw.actions?.delete),
    },
    special: {
      viewProfitAndCost: Boolean(raw.special?.viewProfitAndCost),
      editProductPricesAndStock: Boolean(raw.special?.editProductPricesAndStock),
      deleteInvoicesOrRecords: Boolean(raw.special?.deleteInvoicesOrRecords),
      modifyShopSettings: Boolean(raw.special?.modifyShopSettings),
      exportRestoreBackups: Boolean(raw.special?.exportRestoreBackups),
    },
    createdAt: raw.createdAt || new Date().toISOString(),
    updatedAt: raw.updatedAt || new Date().toISOString(),
    ...(raw.createdBy ? { createdBy: String(raw.createdBy).slice(0, 200) } : {}),
    ...(raw.updatedBy ? { updatedBy: String(raw.updatedBy).slice(0, 200) } : {}),
  };
}
