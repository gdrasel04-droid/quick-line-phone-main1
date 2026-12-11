/**
 * QUICK BILL — Single-Shop & Exclusive Firebase Project Configuration
 *
 * Configures QUICK BILL to run cleanly as a Single-Shop ERP (`branch_1` — Quick Line Phone)
 * connected exclusively to Firebase project `spherical-minutia-pcbh2`
 * (database: `ai-studio-quicklinephonepo-a7240f14-d0ab-47d0-87a5-2dd67366de60`),
 * while preserving all internal `shopId` scoping, Firestore security boundaries,
 * Subscription Plans & Feature Registry, and backend multi-shop readiness for future expansion.
 */

export interface AppModeConfig {
  readonly primaryShopId: string;
  readonly primaryShopName: string;
  readonly superAdminEmail: string;
  readonly singleShopUiConversionEnabled: boolean;
  readonly preparedForSingleShop: boolean;
  readonly maxExtraShopSlots: number;
}

export const APP_MODE_CONFIG: AppModeConfig = {
  primaryShopId: 'branch_1',
  primaryShopName: 'Quick Line Phone',
  superAdminEmail: 'gdrasel04@gmail.com',
  singleShopUiConversionEnabled: false,
  preparedForSingleShop: false,
  maxExtraShopSlots: 10,
};
