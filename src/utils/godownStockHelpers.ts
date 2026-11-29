import { Godown, Product, StockTransferRecord } from '../types';

export const MAIN_SHOWROOM_ID = 'main_showroom';
export const MAIN_SHOWROOM_NAME = 'Main Showroom';

export interface LocationOption {
  id: string;
  name: string;
  isMainShowroom: boolean;
  status: 'active' | 'inactive';
  address?: string;
  contactDetails?: string;
}

export interface ProductLocationAvailability {
  locationId: string;
  locationName: string;
  isMainShowroom: boolean;
  status: 'active' | 'inactive';
  availableQty: number;
}

export function roundLocationQty(qty: number): number {
  const num = Number(qty);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Number(num.toFixed(3));
}

export function isMainShowroomId(locationId?: string | null): boolean {
  if (!locationId) return true;
  const clean = String(locationId).trim().toLowerCase();
  return (
    clean === '' ||
    clean === MAIN_SHOWROOM_ID ||
    clean === 'main_store' ||
    clean === 'main store' ||
    clean === 'main showroom' ||
    clean === 'showroom'
  );
}

/**
 * Returns the canonical list of locations for a shop:
 * Main Showroom always first, followed by shop godowns.
 */
export function getShopLocationOptions(
  godowns: Godown[] = [],
  options?: { activeOnly?: boolean; shopId?: string }
): LocationOption[] {
  const list: LocationOption[] = [
    {
      id: MAIN_SHOWROOM_ID,
      name: MAIN_SHOWROOM_NAME,
      isMainShowroom: true,
      status: 'active',
    },
  ];

  const seenIds = new Set<string>([MAIN_SHOWROOM_ID]);
  (godowns || []).forEach((g) => {
    if (!g || !g.id || seenIds.has(g.id)) return;
    if (options?.shopId && options.shopId !== 'all' && g.shopId && g.shopId !== options.shopId) {
      return;
    }
    const status = g.status === 'inactive' ? 'inactive' : 'active';
    if (options?.activeOnly && status !== 'active') return;
    seenIds.add(g.id);
    list.push({
      id: g.id,
      name: g.name,
      isMainShowroom: false,
      status,
      address: g.address,
      contactDetails: g.contactDetails,
    });
  });

  return list;
}

export function resolveLocationName(
  locationId: string | undefined,
  godowns: Godown[] = [],
  fallbackName?: string
): string {
  if (isMainShowroomId(locationId)) {
    return MAIN_SHOWROOM_NAME;
  }
  const match = (godowns || []).find((g) => g.id === locationId);
  if (match && match.name) return match.name;
  return fallbackName?.trim() || locationId || MAIN_SHOWROOM_NAME;
}

/**
 * Backward-compatible, zero-loss location stock resolution.
 * - Legacy products without `locationStocks` treat 100% of `product.stock` as belonging to `main_showroom`.
 * - Products with `locationStocks` preserve exact godown balances and reconcile any surplus/deficit onto `main_showroom`
 *   only when `locationStocks` is missing keys or mismatched with `product.stock` due to legacy edits.
 */
export function getProductLocationStocks(product: Pick<Product, 'stock' | 'quantity' | 'locationStocks'>): Record<string, number> {
  const totalProductStock = Math.max(0, roundLocationQty(Number(product.stock ?? product.quantity ?? 0) || 0));
  const rawMap = product.locationStocks;

  if (!rawMap || typeof rawMap !== 'object' || Object.keys(rawMap).length === 0) {
    return totalProductStock > 0 ? { [MAIN_SHOWROOM_ID]: totalProductStock } : { [MAIN_SHOWROOM_ID]: 0 };
  }

  const normalized: Record<string, number> = {};
  let nonMainSum = 0;

  Object.entries(rawMap).forEach(([locId, qty]) => {
    const cleanQty = Math.max(0, roundLocationQty(Number(qty) || 0));
    if (isMainShowroomId(locId)) {
      normalized[MAIN_SHOWROOM_ID] = roundLocationQty((normalized[MAIN_SHOWROOM_ID] || 0) + cleanQty);
    } else if (locId) {
      normalized[locId] = cleanQty;
      nonMainSum = roundLocationQty(nonMainSum + cleanQty);
    }
  });

  if (normalized[MAIN_SHOWROOM_ID] === undefined) {
    normalized[MAIN_SHOWROOM_ID] = 0;
  }

  const mapTotal = roundLocationQty(normalized[MAIN_SHOWROOM_ID] + nonMainSum);
  const diff = Number((totalProductStock - mapTotal).toFixed(3));

  if (Math.abs(diff) > 0.001) {
    if (diff > 0) {
      // Unattributed extra stock belongs safely to Main Showroom
      normalized[MAIN_SHOWROOM_ID] = roundLocationQty(normalized[MAIN_SHOWROOM_ID] + diff);
    } else if (mapTotal > 0) {
      // Scale/absorb negative discrepancy from Main Showroom first, then proportionally if needed
      const reduceAmount = Math.abs(diff);
      if (normalized[MAIN_SHOWROOM_ID] >= reduceAmount) {
        normalized[MAIN_SHOWROOM_ID] = roundLocationQty(normalized[MAIN_SHOWROOM_ID] - reduceAmount);
      } else {
        let remainingReduce = roundLocationQty(reduceAmount - normalized[MAIN_SHOWROOM_ID]);
        normalized[MAIN_SHOWROOM_ID] = 0;
        for (const locKey of Object.keys(normalized)) {
          if (locKey === MAIN_SHOWROOM_ID || remainingReduce <= 0) continue;
          const avail = normalized[locKey] || 0;
          const take = Math.min(avail, remainingReduce);
          normalized[locKey] = roundLocationQty(avail - take);
          remainingReduce = roundLocationQty(remainingReduce - take);
        }
      }
    }
  }

  return normalized;
}

export function getLocationAvailableQty(
  product: Pick<Product, 'stock' | 'quantity' | 'locationStocks'> | undefined | null,
  locationId?: string | null
): number {
  if (!product) return 0;
  const map = getProductLocationStocks(product);
  const targetId = isMainShowroomId(locationId) ? MAIN_SHOWROOM_ID : String(locationId);
  return Math.max(0, roundLocationQty(map[targetId] ?? 0));
}

export function getAllLocationsAvailabilityForProduct(
  product: Pick<Product, 'stock' | 'quantity' | 'locationStocks' | 'shopId'> | undefined | null,
  godowns: Godown[] = []
): ProductLocationAvailability[] {
  if (!product) return [];
  const map = getProductLocationStocks(product);
  const shopGodowns = (godowns || []).filter(
    (g) => !product.shopId || !g.shopId || g.shopId === product.shopId
  );

  const options = getShopLocationOptions(shopGodowns, { activeOnly: false });
  const listedIds = new Set<string>();
  const rows: ProductLocationAvailability[] = [];

  options.forEach((opt) => {
    listedIds.add(opt.id);
    rows.push({
      locationId: opt.id,
      locationName: opt.name,
      isMainShowroom: opt.isMainShowroom,
      status: opt.status,
      availableQty: Math.max(0, roundLocationQty(map[opt.id] ?? 0)),
    });
  });

  // Include any orphaned location key that still carries >0 stock so stock is never hidden
  Object.entries(map).forEach(([locId, qty]) => {
    if (!listedIds.has(locId) && qty > 0) {
      rows.push({
        locationId: locId,
        locationName: locId,
        isMainShowroom: false,
        status: 'inactive',
        availableQty: qty,
      });
    }
  });

  return rows;
}

/**
 * Applies a stock delta (+ or -) strictly to the specified location.
 * Prevents negative stock at that location and recalculates total product stock.
 */
export function applyLocationStockDelta(
  product: Pick<Product, 'name' | 'stock' | 'quantity' | 'locationStocks' | 'unit'>,
  locationId: string | undefined | null,
  delta: number
): {
  success: boolean;
  error?: string;
  previousLocationStock: number;
  newLocationStock: number;
  previousTotalStock: number;
  newTotalStock: number;
  locationStocks: Record<string, number>;
} {
  const targetId = isMainShowroomId(locationId) ? MAIN_SHOWROOM_ID : String(locationId);
  const currentMap = { ...getProductLocationStocks(product) };
  const prevTotal = roundLocationQty(
    Object.values(currentMap).reduce((sum, v) => sum + (Number(v) || 0), 0)
  );
  const prevLoc = currentMap[targetId] ?? 0;
  const rawNextLoc = Number((prevLoc + delta).toFixed(3));

  if (rawNextLoc < -0.0001) {
    return {
      success: false,
      error: `Insufficient stock for "${product.name}" in selected location (${prevLoc} ${product.unit || 'pcs'} available, requested ${Math.abs(delta)}).`,
      previousLocationStock: prevLoc,
      newLocationStock: prevLoc,
      previousTotalStock: prevTotal,
      newTotalStock: prevTotal,
      locationStocks: currentMap,
    };
  }

  const nextLoc = Math.max(0, roundLocationQty(rawNextLoc));
  currentMap[targetId] = nextLoc;

  const newTotal = roundLocationQty(
    Object.values(currentMap).reduce((sum, v) => sum + (Number(v) || 0), 0)
  );

  return {
    success: true,
    previousLocationStock: prevLoc,
    newLocationStock: nextLoc,
    previousTotalStock: prevTotal,
    newTotalStock: newTotal,
    locationStocks: currentMap,
  };
}

/**
 * Formats sequential transfer numbers cleanly per shop: e.g. TRF-2026-0001
 */
export function generateNextTransferNumber(
  existingTransfers: StockTransferRecord[] = [],
  shopId?: string
): string {
  const year = new Date().getFullYear();
  const scoped = shopId
    ? existingTransfers.filter((t) => !t.shopId || t.shopId === shopId)
    : existingTransfers;

  const maxSeq = scoped.reduce((max, t) => {
    const match = (t.transferNumber || '').match(/^TRF-\d{4}-(\d+)$/i);
    if (!match) return max;
    const seq = parseInt(match[1], 10);
    return Number.isFinite(seq) && seq > max ? seq : max;
  }, 0);

  let next = maxSeq + 1;
  let candidate = `TRF-${year}-${String(next).padStart(4, '0')}`;
  const used = new Set(scoped.map((t) => (t.transferNumber || '').toUpperCase()));
  while (used.has(candidate.toUpperCase())) {
    next += 1;
    candidate = `TRF-${year}-${String(next).padStart(4, '0')}`;
  }
  return candidate;
}
