/**
 * QUICK BILL — Single-Shop & Safe Reset Preparation Configuration (Phase 2A)
 *
 * Preserves all internal `shopId` scoping, Firestore security boundaries,
 * 55+ Feature Registry definitions, and multi-shop architecture for future phases,
 * while establishing single-shop metadata and the Phase 4 Fresh Start specification.
 */

export interface AppModeConfig {
  readonly primaryShopId: string;
  readonly primaryShopName: string;
  readonly superAdminEmail: string;
  /** Phase 2A keeps existing multi-shop UI intact until Phase 2B conversion approval. */
  readonly singleShopUiConversionEnabled: boolean;
  /** Marks codebase as prepared for single-shop target (`branch_1` — Quick Line Phone). */
  readonly preparedForSingleShop: boolean;
}

export const APP_MODE_CONFIG: AppModeConfig = {
  primaryShopId: 'branch_1',
  primaryShopName: 'Quick Line Phone',
  superAdminEmail: 'gdrasel04@gmail.com',
  singleShopUiConversionEnabled: false,
  preparedForSingleShop: true,
};

export interface SafeResetStageChecklistItem {
  readonly id: string;
  readonly title: string;
  readonly scope: 'cloud' | 'auth' | 'local' | 'verification';
  readonly preservesSuperAdminAndCode: boolean;
}

/**
 * Blueprint checklist for the future approved Phase 2B / Fresh Start Reset.
 * Defining this here does NOT execute any reset or delete any data in Phase 2A.
 */
export const SAFE_FRESH_START_PREPARATION_PLAN: readonly SafeResetStageChecklistItem[] = [
  {
    id: 'verify_super_admin_only',
    title: 'Verify active Super Admin session (gdrasel04@gmail.com) & keep reset lock engaged',
    scope: 'auth',
    preservesSuperAdminAndCode: true,
  },
  {
    id: 'wipe_store_sync_v1_v2',
    title: 'Delete all Firestore store_sync manifests, shards, and legacy snapshots in bounded batches',
    scope: 'cloud',
    preservesSuperAdminAndCode: true,
  },
  {
    id: 'wipe_public_invoices_and_sequences',
    title: 'Delete all public_invoices QR snapshots and reset store_sequences counters',
    scope: 'cloud',
    preservesSuperAdminAndCode: true,
  },
  {
    id: 'wipe_legacy_shops_users_roles',
    title: 'Delete legacy /shops, non-Super-Admin /users, /custom_roles, and obsolete business collections',
    scope: 'cloud',
    preservesSuperAdminAndCode: true,
  },
  {
    id: 'clear_local_idb_queues_tombstones',
    title: 'Clear IndexedDB stores, legacy 641 sync_queue ops, 447 tombstones, and business localStorage keys',
    scope: 'local',
    preservesSuperAdminAndCode: true,
  },
  {
    id: 'initialize_clean_single_shop_state',
    title: 'Initialize clean Quick Line Phone (branch_1) structure with Super Admin preserved and 0 demo records',
    scope: 'verification',
    preservesSuperAdminAndCode: true,
  },
];
