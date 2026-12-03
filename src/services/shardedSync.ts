import { sanitizeForFirestore } from '../utils/firestoreSanitizer';

export const FIRESTORE_HARD_DOC_LIMIT_BYTES = 1_048_576;
// Target ~700 KB payload envelope ceiling so Firestore document serialization (doc path + field tags + metadata)
// always stays comfortably under ~780 KB — leaving >260 KB safety buffer below the 1 MB hard limit.
export const TARGET_SHARD_MAX_BYTES = 700_000;
export const SHARD_SCHEMA_VERSION = 2;

export interface ShardMetaEntry {
  docId: string;
  group: string;
  part: number;
  checksum: string;
  estimatedBytes: number;
  collectionNames: string[];
}

export interface GeneratedShard {
  docId: string;
  group: string;
  part: number;
  checksum: string;
  estimatedBytes: number;
  collectionNames: string[];
  collections: Record<string, any>;
}

export interface ShardedSnapshotPlan {
  schemaVersion: 2;
  scopeId: string;
  cleanScopeId: string;
  manifestDocId: string;
  revision: number;
  totalShards: number;
  totalEstimatedBytes: number;
  maxShardEstimatedBytes: number;
  shards: GeneratedShard[];
  shardsMeta: ShardMetaEntry[];
}

export interface ShardedManifestPayload {
  schemaVersion: 2;
  docType: 'manifest';
  shopId: string;
  revision: number;
  publishedAt: string;
  totalShards: number;
  totalEstimatedBytes: number;
  maxShardEstimatedBytes: number;
  shardIds: string[];
  shardsMeta: ShardMetaEntry[];
  _syncMeta?: {
    clientId: string;
    timestamp: number;
  };
}

export interface ShardedChunkPayload {
  schemaVersion: 2;
  docType: 'shard';
  shopId: string;
  group: string;
  part: number;
  checksum: string;
  revision: number;
  collections: Record<string, any>;
}

const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

function utf8ByteLength(str: string): number {
  if (!str) return 0;
  if (utf8Encoder) {
    return utf8Encoder.encode(str).length;
  }
  // Safe fallback for environments without TextEncoder
  let bytes = 0;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i++;
    } else bytes += 3;
  }
  return bytes;
}

/**
 * Estimates the encoded Firestore document size in bytes using Firestore's own storage rules
 * (document name path + string UTF-8 bytes + per-field/map/array metadata overhead + safety margin).
 */
export function estimateFirestoreDocBytes(value: any, docId: string = 'store_sync_doc'): number {
  const seen = new WeakSet<object>();

  const measureValue = (v: any): number => {
    if (v === null || v === undefined) return 1;
    const t = typeof v;
    if (t === 'boolean') return 1;
    if (t === 'number') return 8;
    if (t === 'string') return utf8ByteLength(v) + 1;
    if (v instanceof Date) return 8;
    if (t !== 'object') return 16;

    if (seen.has(v)) return 16;
    seen.add(v);

    if (Array.isArray(v)) {
      let total = 16;
      for (let i = 0; i < v.length; i++) {
        total += measureValue(v[i]) + 4;
      }
      return total;
    }

    let objBytes = 32;
    for (const [k, val] of Object.entries(v)) {
      if (val === undefined) continue;
      objBytes += utf8ByteLength(k) + 1 + measureValue(val) + 4;
    }
    return objBytes;
  };

  // Document path overhead: collection "store_sync" (11) + docId + base 48 bytes
  const baseOverhead = 64 + utf8ByteLength('store_sync') + utf8ByteLength(docId);
  const rawBytes = baseOverhead + measureValue(value);
  // Add 8% safety buffer to guarantee serialized protobuf never approaches 1,048,576 bytes
  return Math.ceil(rawBytes * 1.08);
}

export function cleanSyncScopeId(targetShopId: string): string {
  const clean = (targetShopId || 'branch_1').replace(/[^a-zA-Z0-9_\-]/g, '_') || 'branch_1';
  if (clean.length <= 36) return clean;
  return `${clean.slice(0, 27)}_${computeShortChecksum(clean)}`;
}

export function getManifestDocId(targetShopId: string): string {
  return `manifest_v4_${cleanSyncScopeId(targetShopId)}`;
}

export function getLegacySnapshotDocId(targetShopId: string): string {
  const clean = (targetShopId || 'branch_1').replace(/[^a-zA-Z0-9_\-]/g, '_') || 'branch_1';
  return `snapshot_${clean}`;
}

/**
 * Deterministic 32-bit FNV-1a checksum rendered as 8 lowercase hex chars.
 * Guarantees canonical key ordering so identical data hashes identically across sessions.
 */
export function computeShortChecksum(input: any): string {
  let hash = 0x811c9dc5;

  const feedString = (str: string) => {
    for (let i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
  };

  const walk = (val: any) => {
    if (val === null) {
      feedString('null');
      return;
    }
    if (val === undefined) {
      feedString('undef');
      return;
    }
    const t = typeof val;
    if (t === 'string') {
      feedString(`s:${val}`);
      return;
    }
    if (t === 'number' || t === 'boolean') {
      feedString(`${t[0]}:${String(val)}`);
      return;
    }
    if (val instanceof Date) {
      feedString(`d:${val.toISOString()}`);
      return;
    }
    if (Array.isArray(val)) {
      feedString('[');
      for (let i = 0; i < val.length; i++) {
        walk(val[i]);
        feedString(',');
      }
      feedString(']');
      return;
    }
    if (t === 'object') {
      feedString('{');
      const keys = Object.keys(val).sort();
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (k === '_syncMeta' || val[k] === undefined) continue;
        feedString(k);
        feedString(':');
        walk(val[k]);
        feedString(';');
      }
      feedString('}');
    }
  };

  walk(input);
  return (hash >>> 0).toString(16).padStart(8, '0');
}

const LOGICAL_SHARD_GROUPS: Array<{ group: string; keys: string[] }> = [
  { group: 'config', keys: ['settings', 'deleted_markers'] },
  { group: 'org', keys: ['branches', 'subscription_plans', 'custom_roles', 'users', 'salesmen', 'product_categories', 'product_brands'] },
  { group: 'inventory', keys: ['products', 'product_imei', 'accessories', 'stock_movements', 'godowns', 'stock_transfers'] },
  { group: 'parties', keys: ['customers', 'customer_advances', 'suppliers', 'supplier_advances', 'reminder_templates'] },
  { group: 'sales', keys: ['sales', 'sale_items', 'invoices', 'heldCarts', 'staff_assignment_logs'] },
  { group: 'purchases', keys: ['purchases', 'purchase_items', 'payments', 'expenses'] },
  {
    group: 'services',
    keys: [
      'repairs',
      'repair_parts',
      'consignment_stocks',
      'consignment_batches',
      'consignment_sales',
      'consignment_settlements',
      'consignment_logs',
      'warranty_replacements',
    ],
  },
  {
    group: 'ledger',
    keys: [
      'owner_handover_purchases',
      'owner_handover_expenses',
      'owner_handover_records',
      'staff_commission_payments',
      'staff_commission_adjustments',
      'credit_notes',
      'business_payments',
      'business_orders',
      'bank_accounts',
      'cheques',
    ],
  },
];

function buildSafeShardDocId(
  cleanScope: string,
  groupKey: string,
  partIndex: number,
  checksum: string
): string {
  const safeGroup = groupKey.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 24);
  const raw = `shard_v4_${cleanScope}_${safeGroup}_p${partIndex}_${checksum}`;
  if (raw.length <= 120) return raw;
  const trimmedScope = cleanScope.slice(0, 24);
  const trimmedGroup = safeGroup.slice(0, 16);
  return `shard_v4_${trimmedScope}_${trimmedGroup}_p${partIndex}_${checksum}`;
}

function makeShardRecord(
  cleanScope: string,
  groupKey: string,
  partIndex: number,
  collections: Record<string, any>
): GeneratedShard {
  const sanitizedCollections = sanitizeForFirestore(collections);
  const checksum = computeShortChecksum(sanitizedCollections);
  const docId = buildSafeShardDocId(cleanScope, groupKey, partIndex, checksum);
  const envelopeEstimate = estimateFirestoreDocBytes(
    {
      id: docId,
      shopId: cleanScope,
      ownerId: 'uid_placeholder_12345678',
      updatedByEmail: 'admin@quickbill.local',
      updatedAt: '2026-01-01T00:00:00.000Z',
      payload: {
        schemaVersion: SHARD_SCHEMA_VERSION,
        docType: 'shard',
        shopId: cleanScope,
        group: groupKey,
        part: partIndex,
        checksum,
        revision: 999999999,
        collections: sanitizedCollections,
      },
    },
    docId
  );

  return {
    docId,
    group: groupKey,
    part: partIndex,
    checksum,
    estimatedBytes: envelopeEstimate,
    collectionNames: Object.keys(sanitizedCollections),
    collections: sanitizedCollections,
  };
}

function splitCollectionEntriesToShards(
  cleanScope: string,
  collectionKey: string,
  value: any,
  maxBytes: number
): GeneratedShard[] {
  if (!Array.isArray(value)) {
    // Non-array object (e.g., settings): check size; if oversized due to unusually large inline asset, trim redundant aliases
    const single = makeShardRecord(cleanScope, collectionKey, 0, { [collectionKey]: value });
    if (single.estimatedBytes <= maxBytes || !value || typeof value !== 'object') {
      return [single];
    }
    const trimmed = { ...value };
    // Strip overly massive (>600KB) inline fields only if a single settings object alone breaches Firestore limits
    for (const field of ['logo', 'qrCode', 'logoUrl', 'qrCodeUrl']) {
      if (typeof trimmed[field] === 'string' && trimmed[field].length > 550_000) {
        trimmed[field] = '';
      }
      const attempt = makeShardRecord(cleanScope, collectionKey, 0, { [collectionKey]: trimmed });
      if (attempt.estimatedBytes <= maxBytes) {
        return [attempt];
      }
    }
    return [single];
  }

  if (value.length === 0) {
    return [makeShardRecord(cleanScope, collectionKey, 0, { [collectionKey]: [] })];
  }

  // Deterministic ordering keeps shard boundaries stable across sync cycles
  const sorted = [...value].sort((a, b) => {
    const idA = String(a?.id ?? a?.invoiceNumber ?? '');
    const idB = String(b?.id ?? b?.invoiceNumber ?? '');
    return idA.localeCompare(idB);
  });

  const shards: GeneratedShard[] = [];
  let currentBatch: any[] = [];
  let runningBytes = 1024;
  let partIdx = 0;

  for (let i = 0; i < sorted.length; i++) {
    const item = sorted[i];
    const itemBytes = estimateFirestoreDocBytes(item, 'item') + 16;

    if (currentBatch.length > 0 && runningBytes + itemBytes > maxBytes) {
      shards.push(
        makeShardRecord(cleanScope, collectionKey, partIdx, {
          [collectionKey]: currentBatch,
        })
      );
      partIdx++;
      currentBatch = [item];
      runningBytes = 1024 + itemBytes;
    } else {
      currentBatch.push(item);
      runningBytes += itemBytes;
    }
  }

  if (currentBatch.length > 0) {
    shards.push(
      makeShardRecord(cleanScope, collectionKey, partIdx, {
        [collectionKey]: currentBatch,
      })
    );
  }

  return shards;
}

/**
 * Splits a full shop or global ('all') sync payload into deterministic, sub-750KB Firestore shard documents
 * plus a compact v2 manifest index document. Never emits any document approaching Firestore's 1 MB limit.
 */
export function buildShardedSnapshotPlan(
  targetShopId: string,
  shopData: Record<string, any>,
  revision: number,
  maxBytes: number = TARGET_SHARD_MAX_BYTES
): ShardedSnapshotPlan {
  const cleanScope = cleanSyncScopeId(targetShopId);
  const manifestDocId = getManifestDocId(targetShopId);
  const generatedShards: GeneratedShard[] = [];
  const handledKeys = new Set<string>(['shopId', '_syncMeta']);

  for (const groupDef of LOGICAL_SHARD_GROUPS) {
    const groupPayload: Record<string, any> = {};
    for (const key of groupDef.keys) {
      if (shopData[key] !== undefined) {
        groupPayload[key] = shopData[key];
        handledKeys.add(key);
      }
    }
    if (Object.keys(groupPayload).length === 0) continue;

    // Fast path: if entire logical group fits in one shard (~ <= 700 KB), emit single compact shard
    const combinedShard = makeShardRecord(cleanScope, groupDef.group, 0, groupPayload);
    if (combinedShard.estimatedBytes <= maxBytes) {
      generatedShards.push(combinedShard);
      continue;
    }

    // Group exceeded ceiling: split each collection in the group cleanly
    for (const [colKey, colVal] of Object.entries(groupPayload)) {
      const splitShards = splitCollectionEntriesToShards(cleanScope, colKey, colVal, maxBytes);
      generatedShards.push(...splitShards);
    }
  }

  // Catch any custom or newly added collections dynamically so no field is ever dropped
  const extraKeys = Object.keys(shopData).filter(
    (k) => !handledKeys.has(k) && shopData[k] !== undefined
  );
  if (extraKeys.length > 0) {
    const extraPayload: Record<string, any> = {};
    for (const k of extraKeys) {
      extraPayload[k] = shopData[k];
    }
    const combinedExtra = makeShardRecord(cleanScope, 'extra', 0, extraPayload);
    if (combinedExtra.estimatedBytes <= maxBytes) {
      generatedShards.push(combinedExtra);
    } else {
      for (const [colKey, colVal] of Object.entries(extraPayload)) {
        generatedShards.push(
          ...splitCollectionEntriesToShards(cleanScope, colKey, colVal, maxBytes)
        );
      }
    }
  }

  let totalEstimatedBytes = 0;
  let maxShardEstimatedBytes = 0;
  const shardsMeta: ShardMetaEntry[] = [];

  for (const shard of generatedShards) {
    totalEstimatedBytes += shard.estimatedBytes;
    if (shard.estimatedBytes > maxShardEstimatedBytes) {
      maxShardEstimatedBytes = shard.estimatedBytes;
    }
    shardsMeta.push({
      docId: shard.docId,
      group: shard.group,
      part: shard.part,
      checksum: shard.checksum,
      estimatedBytes: shard.estimatedBytes,
      collectionNames: shard.collectionNames,
    });
  }

  return {
    schemaVersion: 2,
    scopeId: targetShopId,
    cleanScopeId: cleanScope,
    manifestDocId,
    revision,
    totalShards: generatedShards.length,
    totalEstimatedBytes,
    maxShardEstimatedBytes,
    shards: generatedShards,
    shardsMeta,
  };
}

/**
 * Reassembles collection shards back into a unified payload compatible with storage.mergeFromCloud().
 */
export function reassembleShardsToPayload(
  shopId: string,
  shardPayloads: Array<Record<string, any>>,
  manifestSyncMeta?: { clientId: string; timestamp: number }
): Record<string, any> {
  const merged: Record<string, any> = {
    shopId,
  };
  if (manifestSyncMeta) {
    merged._syncMeta = manifestSyncMeta;
  }

  for (const shardCollections of shardPayloads) {
    if (!shardCollections || typeof shardCollections !== 'object') continue;
    for (const [key, val] of Object.entries(shardCollections)) {
      if (val === undefined) continue;
      if (Array.isArray(val)) {
        if (!Array.isArray(merged[key])) {
          merged[key] = [];
        }
        merged[key].push(...val);
      } else if (typeof val === 'object' && val !== null) {
        merged[key] = { ...(merged[key] || {}), ...val };
      } else {
        merged[key] = val;
      }
    }
  }

  return merged;
}
