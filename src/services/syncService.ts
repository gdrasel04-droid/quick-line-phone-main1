import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  deleteDoc,
  onSnapshot,
  Unsubscribe,
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../firebase';
import { storage } from './storage';
import { idbStorage, ShopSyncWatermark } from './idbStorage';
import { sanitizeForFirestore } from '../utils/firestoreSanitizer';
import {
  clearPendingPublicInvoices,
  collectAllKnownPublicInvoiceIds,
  flushPendingPublicInvoices,
  getPendingPublicInvoiceCountSync,
} from './publicInvoiceService';
import { clearAuditLogs } from '../utils/auditLogger';
import { ShopBranch, SubscriptionPlan } from '../types';
import {
  getTrustedNowMs,
  resolveShopLicenseInfo,
  updateTrustedServerClock,
} from '../utils/shopLicense';
import {
  buildShardedSnapshotPlan,
  cleanSyncScopeId,
  estimateFirestoreDocBytes,
  FIRESTORE_HARD_DOC_LIMIT_BYTES,
  getLegacySnapshotDocId,
  getManifestDocId,
  reassembleShardsToPayload,
  SHARD_SCHEMA_VERSION,
  ShardMetaEntry,
} from './shardedSync';

export interface SyncStatusState {
  isOnline: boolean;
  isSyncing: boolean;
  lastSyncTime: Date | null;
  lastPullTime: Date | null;
  lastManifestPublishedAt: string | null;
  hasPendingChanges: boolean;
  pendingQueueCount: number;
  sessionCloudReads: number;
  sessionCloudWrites: number;
  skippedRedundantReads: number;
  snapshotArchitecture: 'sharded_v2' | 'legacy_v1';
  schemaVersion: number;
  activeShardsCount: number;
  largestShardBytes: number;
  migratedLegacySnapshot: boolean;
  error: string | null;
}

export interface CleanResetResult {
  success: boolean;
  cloudCleared: boolean;
  localCleared: boolean;
  offlineOrUnauthenticatedSkippedCloud: boolean;
  deletedStoreSyncDocs: number;
  resetSequenceDocs: number;
  deletedPublicInvoices: number;
  deletedLegacySubDocs: number;
  clearedLocalKeys: number;
  verificationCounts: ReturnType<typeof storage.getCleanDataVerificationCounts>;
  error?: string;
}

type SyncListener = (state: SyncStatusState) => void;

const RETRY_BACKOFF_MS = [5000, 15000, 30000, 60000];
const MAX_SAFE_FIRESTORE_DOC_BYTES = FIRESTORE_HARD_DOC_LIMIT_BYTES - 120_000; // ~928 KB hard client guard
const SHARD_WRITE_CONCURRENCY = 4;
const SHARD_READ_CONCURRENCY = 4;

class SyncService {
  private isOnline: boolean = typeof navigator !== 'undefined' ? navigator.onLine : true;
  private isSyncing: boolean = false;
  private lastSyncTime: Date | null = null;
  private lastPullTime: Date | null = null;
  private lastManifestPublishedAt: string | null = null;
  private hasPendingChanges: boolean = false;
  private pendingQueueCount: number = 0;
  private sessionCloudReads: number = 0;
  private sessionCloudWrites: number = 0;
  private skippedRedundantReads: number = 0;
  private snapshotArchitecture: 'sharded_v2' | 'legacy_v1' = 'sharded_v2';
  private schemaVersion: number = SHARD_SCHEMA_VERSION;
  private activeShardsCount: number = 0;
  private largestShardBytes: number = 0;
  private migratedLegacySnapshot: boolean = false;
  private hasPendingSyncRequest: boolean = false;
  private pendingForcePull: boolean = false;
  private activeSyncPromise: Promise<{ success: boolean; error?: string }> | null = null;
  private error: string | null = null;
  private listeners: Set<SyncListener> = new Set();
  private debounceTimer: any = null;
  private retryTimer: any = null;
  private periodicTimer: any = null;
  private retryAttemptCount: number = 0;
  private isMergingFromCloud: boolean = false;
  private clientId: string = `client_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  private unsubscribeSnapshot: Unsubscribe | null = null;
  private unsubscribeGlobalSnapshot: Unsubscribe | null = null;
  private unsubscribeShopDoc: Unsubscribe | null = null;
  private unsubscribeSubscriptionPlans: Unsubscribe | null = null;
  private currentListenedShopId: string | null = null;
  private currentListenedShopDocId: string | null = null;
  private primedManifestScopes: Set<string> = new Set();
  private cachedOwnerIdByDoc: Map<string, string> = new Map();
  private remoteManifestShardIdsByScope: Map<string, Set<string>> = new Map();
  private inMemoryShardCache: Map<string, Record<string, any>> = new Map();
  private lastBootUid: string | null = null;
  private isResetting: boolean = false;

  constructor() {
    this.init();
  }

  private init() {
    // Restore persistent sync metadata synchronously from localStorage mirror
    try {
      const savedPending = localStorage.getItem('quickline_pending_sync_v1');
      if (savedPending === 'true') {
        this.hasPendingChanges = true;
      }
      const savedTime = localStorage.getItem('quickline_last_sync_time_v1');
      if (savedTime) {
        this.lastSyncTime = new Date(savedTime);
      }
      const savedArchRaw = localStorage.getItem('quickline_sync_arch_meta_v2');
      if (savedArchRaw) {
        const parsed = JSON.parse(savedArchRaw);
        if (parsed && typeof parsed === 'object') {
          this.activeShardsCount = Number(parsed.activeShardsCount) || 0;
          this.largestShardBytes = Number(parsed.largestShardBytes) || 0;
          this.lastManifestPublishedAt = parsed.lastManifestPublishedAt || null;
          this.migratedLegacySnapshot = Boolean(parsed.migratedLegacySnapshot);
        }
      }
    } catch {}

    // Hydrate durable pending queue & v2 shard watermarks from IndexedDB
    if (typeof window !== 'undefined') {
      void this.hydrateQueueStateFromIdb();

      window.addEventListener('online', () => {
        this.isOnline = true;
        this.error = null;
        this.retryAttemptCount = 0;
        this.clearRetryTimer();
        this.notify();
        this.setupRealtimeListeners();
        this.triggerSync(250);
        flushPendingPublicInvoices().catch(() => {});
      });

      window.addEventListener('offline', () => {
        this.isOnline = false;
        this.notify();
      });

      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible' && navigator.onLine) {
            this.isOnline = true;
            if (this.hasPendingChanges || this.pendingQueueCount > 0) {
              this.triggerSync(200);
              flushPendingPublicInvoices().catch(() => {});
            }
          }
        });
      }

      // Safety fallback check: sync every 60s only if online and pending changes exist
      this.periodicTimer = setInterval(() => {
        if (this.isOnline && !this.isSyncing && (this.hasPendingChanges || this.pendingQueueCount > 0)) {
          void this.syncWithFirebase();
        }
      }, 60000);
    }

    // Listen to local storage modifications
    storage.subscribe(() => {
      if (this.isMergingFromCloud || storage.isInternalHydrationActive()) return;
      const currentShop = storage.getActiveShopId() || 'branch_1';
      const clean = cleanSyncScopeId(currentShop);
      if (clean !== this.currentListenedShopId) {
        this.setupRealtimeListeners();
      }
      this.markPendingChange();
    });

    // Coordinate startup sync & listeners through Firebase Auth state without duplicate blind boot reads
    try {
      auth.onAuthStateChanged((user) => {
        if (user) {
          const isNewAuthSession = this.lastBootUid !== user.uid;
          this.lastBootUid = user.uid;
          if (this.isOnline) {
            setTimeout(() => {
              this.setupRealtimeListeners();
              if (isNewAuthSession || this.hasPendingChanges || this.pendingQueueCount > 0) {
                this.triggerSync(350);
              }
              flushPendingPublicInvoices().catch(() => {});
            }, 300);
          }
        } else {
          this.lastBootUid = null;
          this.cleanupRealtimeListeners();
        }
      });
    } catch {}

    this.setupRealtimeListeners();
  }

  private persistArchMetaMirror() {
    try {
      localStorage.setItem(
        'quickline_sync_arch_meta_v2',
        JSON.stringify({
          snapshotArchitecture: this.snapshotArchitecture,
          schemaVersion: this.schemaVersion,
          activeShardsCount: this.activeShardsCount,
          largestShardBytes: this.largestShardBytes,
          lastManifestPublishedAt: this.lastManifestPublishedAt,
          migratedLegacySnapshot: this.migratedLegacySnapshot,
        })
      );
    } catch {}
  }

  private updateDiagnosticsFromManifest(meta: {
    shardsMeta?: ShardMetaEntry[];
    maxShardEstimatedBytes?: number;
    publishedAt?: string | null;
    migratedLegacySnapshot?: boolean;
  }) {
    this.snapshotArchitecture = 'sharded_v2';
    this.schemaVersion = SHARD_SCHEMA_VERSION;
    if (Array.isArray(meta.shardsMeta)) {
      this.activeShardsCount = meta.shardsMeta.length;
      const maxBytes = meta.shardsMeta.reduce(
        (max, s) => Math.max(max, Number(s?.estimatedBytes) || 0),
        Number(meta.maxShardEstimatedBytes) || 0
      );
      this.largestShardBytes = maxBytes;
    } else if (typeof meta.maxShardEstimatedBytes === 'number') {
      this.largestShardBytes = Math.max(this.largestShardBytes, meta.maxShardEstimatedBytes);
    }
    if (meta.publishedAt) {
      this.lastManifestPublishedAt = meta.publishedAt;
    }
    if (meta.migratedLegacySnapshot !== undefined) {
      this.migratedLegacySnapshot = this.migratedLegacySnapshot || meta.migratedLegacySnapshot;
    }
    this.persistArchMetaMirror();
  }

  private async hydrateQueueStateFromIdb() {
    try {
      const [items, watermarks] = await Promise.all([
        idbStorage.getPendingSyncQueue(),
        idbStorage.getAllSyncWatermarks(),
      ]);
      const pubCount = getPendingPublicInvoiceCountSync();
      this.pendingQueueCount = items.length + pubCount;

      const activeShop = cleanSyncScopeId(storage.getActiveShopId() || 'branch_1');
      const activeWatermark =
        watermarks.find((w) => cleanSyncScopeId(w.shopId) === activeShop) || watermarks[0];
      if (activeWatermark) {
        if (activeWatermark.schemaVersion === 2) {
          this.snapshotArchitecture = 'sharded_v2';
          this.schemaVersion = 2;
        }
        if (typeof activeWatermark.activeShardsCount === 'number' && activeWatermark.activeShardsCount > 0) {
          this.activeShardsCount = activeWatermark.activeShardsCount;
        }
        if (typeof activeWatermark.largestShardBytes === 'number' && activeWatermark.largestShardBytes > 0) {
          this.largestShardBytes = activeWatermark.largestShardBytes;
        }
        if (activeWatermark.lastManifestPublishedAt) {
          this.lastManifestPublishedAt = activeWatermark.lastManifestPublishedAt;
        }
        if (activeWatermark.migratedLegacySnapshot) {
          this.migratedLegacySnapshot = true;
        }
      }

      if (items.length > 0) {
        this.hasPendingChanges = true;
        try {
          localStorage.setItem('quickline_pending_sync_v1', 'true');
        } catch {}
        if (this.isOnline && auth.currentUser && !this.isSyncing) {
          this.triggerSync(500);
        }
      }
      this.notify();
    } catch {
      // ignore hydration read errors
    }
  }

  private clearRetryTimer() {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private scheduleRetryWithBackoff() {
    this.clearRetryTimer();
    if (!this.isOnline) return;
    const delayMs =
      RETRY_BACKOFF_MS[Math.min(this.retryAttemptCount, RETRY_BACKOFF_MS.length - 1)];
    this.retryAttemptCount = Math.min(this.retryAttemptCount + 1, RETRY_BACKOFF_MS.length);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.isOnline && !this.isSyncing && (this.hasPendingChanges || this.pendingQueueCount > 0)) {
        void this.syncWithFirebase();
      }
    }, delayMs);
  }

  /**
   * Synchronizes trusted server UTC timestamp via HTTP Date header when online
   * so client OS clock tampering cannot bypass shop license expiration.
   */
  public async verifyServerClock(): Promise<number> {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined' && navigator.onLine) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);
        const resp = await fetch(window.location.origin || '/', {
          method: 'HEAD',
          cache: 'no-store',
          signal: controller.signal,
        });
        clearTimeout(timer);
        const dateHdr = resp.headers.get('date');
        if (dateHdr) {
          const parsedMs = Date.parse(dateHdr);
          if (Number.isFinite(parsedMs) && parsedMs > 1_700_000_000_000) {
            updateTrustedServerClock(parsedMs);
            return parsedMs;
          }
        }
      } catch {
        // Offline / CORS / timeout fallback relies on monotonic clock guard
      }
    }
    return getTrustedNowMs();
  }

  /**
   * Authoritatively fetches a single /shops/{shopId} document from Firestore
   * and applies its license and active metadata locally without altering business records.
   */
  public async fetchShopFromCloud(
    shopId: string,
    options?: { fromServer?: boolean }
  ): Promise<ShopBranch | null> {
    if (!shopId || shopId === 'all') return null;
    try {
      await this.verifyServerClock();
      const shopRef = doc(db, 'shops', shopId);
      let snap;
      if (options?.fromServer && (typeof navigator === 'undefined' || navigator.onLine)) {
        try {
          snap = await getDocFromServer(shopRef);
        } catch {
          snap = await getDoc(shopRef);
        }
      } else {
        snap = await getDoc(shopRef);
      }
      this.sessionCloudReads += 1;
      if (!snap.exists()) {
        return storage.getAllShopsRaw().find((s) => s.id === shopId) || null;
      }
      const data = snap.data() as Partial<ShopBranch>;
      this.isMergingFromCloud = true;
      try {
        storage.upsertShopFromCloud({ ...data, id: data.id || shopId });
      } finally {
        this.isMergingFromCloud = false;
      }
      return storage.getAllShopsRaw().find((s) => s.id === shopId) || null;
    } catch (err) {
      console.warn(`fetchShopFromCloud note for ${shopId}:`, err);
      return storage.getAllShopsRaw().find((s) => s.id === shopId) || null;
    }
  }

  /**
   * Cleans up active real-time Firestore manifest listeners on logout or shop switching.
   */
  public cleanupRealtimeListeners() {
    if (this.unsubscribeSnapshot) {
      try {
        this.unsubscribeSnapshot();
      } catch {}
      this.unsubscribeSnapshot = null;
    }
    if (this.unsubscribeGlobalSnapshot) {
      try {
        this.unsubscribeGlobalSnapshot();
      } catch {}
      this.unsubscribeGlobalSnapshot = null;
    }
    if (this.unsubscribeShopDoc) {
      try {
        this.unsubscribeShopDoc();
      } catch {}
      this.unsubscribeShopDoc = null;
    }
    if (this.unsubscribeSubscriptionPlans) {
      try {
        this.unsubscribeSubscriptionPlans();
      } catch {}
      this.unsubscribeSubscriptionPlans = null;
    }
    this.currentListenedShopId = null;
    this.currentListenedShopDocId = null;
    this.primedManifestScopes.clear();
  }

  /**
   * Reads only unseen/changed shards listed in a remote v2 manifest, reusing IndexedDB/memory cached shards
   * to avoid redundant Firestore reads, then reassembles the complete payload.
   */
  private async pullShardsFromManifest(
    targetScopeId: string,
    manifestData: Record<string, any>,
    options: { globalSubsetOnly?: boolean; protectLocalSettings: boolean; hasPendingLocalChanges: boolean }
  ): Promise<{ updated: boolean }> {
    const cleanScope = cleanSyncScopeId(targetScopeId);
    const payload = manifestData?.payload;
    if (!payload || payload.schemaVersion !== SHARD_SCHEMA_VERSION || !Array.isArray(payload.shardsMeta)) {
      return { updated: false };
    }

    const shardsMeta: ShardMetaEntry[] = payload.shardsMeta;
    const remoteShardIdSet = new Set(shardsMeta.map((s) => s.docId).filter(Boolean));
    this.remoteManifestShardIdsByScope.set(cleanScope, remoteShardIdSet);

    if (manifestData.ownerId) {
      this.cachedOwnerIdByDoc.set(getManifestDocId(targetScopeId), manifestData.ownerId);
    }

    this.updateDiagnosticsFromManifest({
      shardsMeta,
      maxShardEstimatedBytes: payload.maxShardEstimatedBytes,
      publishedAt: payload.publishedAt || manifestData.updatedAt || null,
    });

    const senderClientId = payload._syncMeta?.clientId;
    if (senderClientId && senderClientId === this.clientId) {
      return { updated: false };
    }

    const shardPayloads: Array<Record<string, any>> = [];
    const missingMeta: ShardMetaEntry[] = [];

    for (const meta of shardsMeta) {
      if (!meta?.docId) continue;
      const memHit = this.inMemoryShardCache.get(meta.docId);
      if (memHit) {
        shardPayloads.push(memHit);
        this.skippedRedundantReads += 1;
        continue;
      }
      const idbHit = await idbStorage.getCachedShard(meta.docId);
      if (idbHit) {
        this.inMemoryShardCache.set(meta.docId, idbHit);
        shardPayloads.push(idbHit);
        this.skippedRedundantReads += 1;
        continue;
      }
      missingMeta.push(meta);
    }

    // Fetch missing/changed shards in bounded concurrent batches
    for (let i = 0; i < missingMeta.length; i += SHARD_READ_CONCURRENCY) {
      const batch = missingMeta.slice(i, i + SHARD_READ_CONCURRENCY);
      const docs = await Promise.all(
        batch.map(async (meta) => {
          const ref = doc(db, 'store_sync', meta.docId);
          try {
            const snap = await getDoc(ref);
            this.sessionCloudReads += 1;
            return { meta, snap };
          } catch (err) {
            handleFirestoreError(err, OperationType.GET, `store_sync/${meta.docId}`);
          }
        })
      );

      for (const entry of docs) {
        const sData = entry.snap.exists() ? entry.snap.data() : null;
        const collections = sData?.payload?.collections;
        if (collections && typeof collections === 'object') {
          this.inMemoryShardCache.set(entry.meta.docId, collections);
          void idbStorage.saveCachedShard(cleanScope, entry.meta.docId, collections);
          shardPayloads.push(collections);
        }
      }
    }

    void idbStorage.pruneCachedShardsForScope(cleanScope, remoteShardIdSet);

    const reassembled = reassembleShardsToPayload(
      targetScopeId,
      shardPayloads,
      payload._syncMeta
    );

    const mergePayload = options.globalSubsetOnly
      ? {
          deleted_markers: reassembled.deleted_markers,
          branches: reassembled.branches,
          users: reassembled.users,
          product_categories: reassembled.product_categories,
          product_brands: reassembled.product_brands,
        }
      : reassembled;

    await idbStorage.saveSyncWatermark({
      key: `watermark_${cleanScope}`,
      shopId: targetScopeId,
      lastCloudUpdatedAt: manifestData.updatedAt || null,
      lastLocalRevision: storage.getLocalRevision(),
      lastSyncedRevision: storage.getLocalRevision(),
      lastSyncSuccessAt: new Date().toISOString(),
      ownerId: manifestData.ownerId || null,
      schemaVersion: SHARD_SCHEMA_VERSION,
      manifestRevision: Number(payload.revision) || 0,
      activeShardsCount: shardsMeta.length,
      largestShardBytes: Number(payload.maxShardEstimatedBytes) || 0,
      lastManifestPublishedAt: payload.publishedAt || manifestData.updatedAt || null,
      migratedLegacySnapshot: this.migratedLegacySnapshot,
      shardsMeta,
    });

    this.isMergingFromCloud = true;
    try {
      const result = storage.mergeFromCloud(mergePayload, {
        protectLocalSettings: options.protectLocalSettings,
        hasPendingLocalChanges: options.hasPendingLocalChanges,
      });
      return { updated: result.updated };
    } finally {
      this.isMergingFromCloud = false;
    }
  }

  /**
   * Publishes a scope ('branch_1', 'branch_2', or 'all') atomically as sharded v2 documents:
   * 1. Split data into deterministic shards strictly below ~750 KB.
   * 2. Skip rewriting shards whose immutable checksum-addressed docId is already committed remotely.
   * 3. Write ALL new/changed shards FIRST.
   * 4. Verify all shard sizes & writes succeeded, then atomically publish the manifest document.
   * 5. Clean up obsolete orphaned shards ONLY AFTER manifest write is verified committed.
   */
  private async pushShardedScope(params: {
    targetShopId: string;
    revision: number;
    ownerId: string;
    userEmail: string;
    nowIso: string;
  }): Promise<{ shardsCount: number; maxShardBytes: number }> {
    const { targetShopId, revision, ownerId, userEmail, nowIso } = params;
    const cleanScope = cleanSyncScopeId(targetShopId);
    const manifestDocId = getManifestDocId(targetShopId);

    const scopeData = storage.getShopDataForSync(targetShopId);
    const plan = buildShardedSnapshotPlan(targetShopId, scopeData, revision);

    // Pre-flight guard: verify every shard AND the manifest fit safely below Firestore's 1,048,576 byte limit
    for (const shard of plan.shards) {
      if (shard.estimatedBytes >= MAX_SAFE_FIRESTORE_DOC_BYTES) {
        throw new Error(
          `Shard ${shard.docId} estimated size (${shard.estimatedBytes} bytes) exceeds safe shard limit.`
        );
      }
    }

    const previousRemoteShardIds = this.remoteManifestShardIdsByScope.get(cleanScope);
    const shardsToWrite = previousRemoteShardIds
      ? plan.shards.filter((s) => !previousRemoteShardIds.has(s.docId))
      : plan.shards;

    // Step 1: Write all new/changed shards BEFORE updating manifest
    for (let i = 0; i < shardsToWrite.length; i += SHARD_WRITE_CONCURRENCY) {
      const batch = shardsToWrite.slice(i, i + SHARD_WRITE_CONCURRENCY);
      await Promise.all(
        batch.map(async (shard) => {
          const shardDoc = sanitizeForFirestore({
            id: shard.docId,
            shopId: targetShopId,
            ownerId,
            updatedByEmail: userEmail,
            updatedAt: nowIso,
            payload: {
              schemaVersion: SHARD_SCHEMA_VERSION,
              docType: 'shard',
              shopId: targetShopId,
              group: shard.group,
              part: shard.part,
              checksum: shard.checksum,
              revision,
              collections: shard.collections,
            },
          });

          const verifiedBytes = estimateFirestoreDocBytes(shardDoc, shard.docId);
          if (verifiedBytes >= FIRESTORE_HARD_DOC_LIMIT_BYTES) {
            throw new Error(
              `Shard ${shard.docId} serialized size (${verifiedBytes} bytes) exceeds Firestore 1 MB limit.`
            );
          }

          try {
            await setDoc(doc(db, 'store_sync', shard.docId), shardDoc);
            this.sessionCloudWrites += 1;
            this.inMemoryShardCache.set(shard.docId, shard.collections);
            void idbStorage.saveCachedShard(cleanScope, shard.docId, shard.collections);
          } catch (err) {
            handleFirestoreError(err, OperationType.WRITE, `store_sync/${shard.docId}`);
          }
        })
      );
    }

    // Cache skipped unchanged shard collections locally too
    for (const shard of plan.shards) {
      if (!this.inMemoryShardCache.has(shard.docId)) {
        this.inMemoryShardCache.set(shard.docId, shard.collections);
        void idbStorage.saveCachedShard(cleanScope, shard.docId, shard.collections);
      }
    }

    // Step 2: Write manifest ONLY AFTER all referenced shards succeeded
    const manifestDoc = sanitizeForFirestore({
      id: manifestDocId,
      shopId: targetShopId,
      ownerId,
      updatedByEmail: userEmail,
      updatedAt: nowIso,
      payload: {
        schemaVersion: SHARD_SCHEMA_VERSION,
        docType: 'manifest',
        shopId: targetShopId,
        revision,
        publishedAt: nowIso,
        totalShards: plan.totalShards,
        totalEstimatedBytes: plan.totalEstimatedBytes,
        maxShardEstimatedBytes: plan.maxShardEstimatedBytes,
        shardIds: plan.shards.map((s) => s.docId),
        shardsMeta: plan.shardsMeta,
        _syncMeta: {
          clientId: this.clientId,
          timestamp: Date.now(),
        },
      },
    });

    const manifestBytes = estimateFirestoreDocBytes(manifestDoc, manifestDocId);
    if (manifestBytes >= MAX_SAFE_FIRESTORE_DOC_BYTES) {
      throw new Error(
        `Manifest ${manifestDocId} size (${manifestBytes} bytes) unexpectedly exceeded safe limit.`
      );
    }

    try {
      await setDoc(doc(db, 'store_sync', manifestDocId), manifestDoc);
      this.sessionCloudWrites += 1;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `store_sync/${manifestDocId}`);
    }

    this.cachedOwnerIdByDoc.set(manifestDocId, ownerId);
    const activeSet = new Set(plan.shards.map((s) => s.docId));

    // Step 3: Prune obsolete orphaned shards ONLY AFTER manifest commit succeeds
    if (previousRemoteShardIds && previousRemoteShardIds.size > 0) {
      const obsoleteIds = Array.from(previousRemoteShardIds).filter((id) => !activeSet.has(id));
      for (const oldId of obsoleteIds) {
        try {
          await deleteDoc(doc(db, 'store_sync', oldId));
          this.sessionCloudWrites += 1;
          this.inMemoryShardCache.delete(oldId);
        } catch {
          // Best-effort orphan cleanup; never compromise an already committed manifest
        }
      }
    }

    this.remoteManifestShardIdsByScope.set(cleanScope, activeSet);
    void idbStorage.pruneCachedShardsForScope(cleanScope, activeSet);

    await idbStorage.saveSyncWatermark({
      key: `watermark_${cleanScope}`,
      shopId: targetShopId,
      lastCloudUpdatedAt: nowIso,
      lastLocalRevision: revision,
      lastSyncedRevision: revision,
      lastSyncSuccessAt: nowIso,
      ownerId,
      schemaVersion: SHARD_SCHEMA_VERSION,
      manifestRevision: revision,
      activeShardsCount: plan.totalShards,
      largestShardBytes: plan.maxShardEstimatedBytes,
      lastManifestPublishedAt: nowIso,
      migratedLegacySnapshot: this.migratedLegacySnapshot,
      shardsMeta: plan.shardsMeta,
    });

    this.updateDiagnosticsFromManifest({
      shardsMeta: plan.shardsMeta,
      maxShardEstimatedBytes: plan.maxShardEstimatedBytes,
      publishedAt: nowIso,
    });

    return {
      shardsCount: plan.totalShards,
      maxShardBytes: plan.maxShardEstimatedBytes,
    };
  }

  /**
   * Subscribes to real-time Firestore v2 manifest changes for the active shop (and manifest_all for Super Admin).
   */
  public setupRealtimeListeners() {
    if (typeof window === 'undefined') return;

    if (!auth.currentUser) {
      this.cleanupRealtimeListeners();
      return;
    }

    const activeShopId = storage.getActiveShopId() || 'branch_1';
    const cleanShopId = cleanSyncScopeId(activeShopId);
    const isSuper = storage.isSuperAdmin();
    const blockedLicense = !isSuper ? storage.getBlockedShopLicenseForUser() : null;

    // Real-time /shops/{shopId} listener stays active (even when expired/suspended)
    // so remote Super Admin renewal or suspension propagates immediately.
    if (cleanShopId !== 'all' && this.currentListenedShopDocId !== activeShopId) {
      if (this.unsubscribeShopDoc) {
        try {
          this.unsubscribeShopDoc();
        } catch {}
        this.unsubscribeShopDoc = null;
      }
      this.currentListenedShopDocId = activeShopId;
      try {
        const shopDocRef = doc(db, 'shops', activeShopId);
        this.unsubscribeShopDoc = onSnapshot(
          shopDocRef,
          (snap) => {
            this.sessionCloudReads += 1;
            if (!snap.exists()) return;
            const data = snap.data() as Partial<ShopBranch>;
            const prevInfo = storage.getShopLicenseInfo(activeShopId);
            this.isMergingFromCloud = true;
            try {
              storage.upsertShopFromCloud({ ...data, id: data.id || activeShopId });
            } finally {
              this.isMergingFromCloud = false;
            }
            const nextInfo = storage.getShopLicenseInfo(activeShopId);
            if (!isSuper && prevInfo.isBlocked && !nextInfo.isBlocked) {
              // Shop renewed remotely — automatically re-attach business sync listeners
              this.setupRealtimeListeners();
              this.triggerSync(150);
            } else if (!isSuper && !prevInfo.isBlocked && nextInfo.isBlocked) {
              // Shop expired/suspended remotely — detach store_sync listeners cleanly
              if (this.unsubscribeSnapshot) {
                try {
                  this.unsubscribeSnapshot();
                } catch {}
                this.unsubscribeSnapshot = null;
              }
              this.currentListenedShopId = null;
            }
          },
          (err) => {
            console.warn('Real-time shop license listener note:', err?.message || err);
          }
        );
      } catch (err) {
        console.warn('Shop doc listener setup note:', err);
      }
    }

    // Real-time /subscription_plans collection listener so Silver/Gold/Platinum/Custom plan edits
    // propagate live across all open sessions without requiring app reload.
    if (!this.unsubscribeSubscriptionPlans) {
      try {
        const plansColRef = collection(db, 'subscription_plans');
        this.unsubscribeSubscriptionPlans = onSnapshot(
          plansColRef,
          (snapshot) => {
            this.sessionCloudReads += 1;
            const cloudPlans: SubscriptionPlan[] = [];
            snapshot.forEach((docSnap) => {
              const d = docSnap.data() as SubscriptionPlan;
              if (d && (d.id || docSnap.id)) {
                cloudPlans.push({ ...d, id: d.id || docSnap.id });
              }
            });
            if (cloudPlans.length > 0) {
              this.isMergingFromCloud = true;
              try {
                storage.setSubscriptionPlansFromCloud(cloudPlans);
              } finally {
                this.isMergingFromCloud = false;
              }
            }
          },
          (err) => {
            console.warn('Real-time subscription_plans listener note:', err?.message || err);
          }
        );
      } catch (err) {
        console.warn('Subscription plans listener setup note:', err);
      }
    }

    if (blockedLicense) {
      if (this.unsubscribeSnapshot) {
        try {
          this.unsubscribeSnapshot();
        } catch {}
        this.unsubscribeSnapshot = null;
      }
      this.currentListenedShopId = null;
      return;
    }

    if (this.currentListenedShopId === cleanShopId && this.unsubscribeSnapshot) {
      return;
    }

    if (this.unsubscribeSnapshot) {
      try {
        this.unsubscribeSnapshot();
      } catch {}
      this.unsubscribeSnapshot = null;
    }
    if (this.unsubscribeGlobalSnapshot) {
      try {
        this.unsubscribeGlobalSnapshot();
      } catch {}
      this.unsubscribeGlobalSnapshot = null;
    }
    this.primedManifestScopes.clear();
    this.currentListenedShopId = cleanShopId;

    try {
      const shopManifestId = getManifestDocId(activeShopId);
      const shopManifestRef = doc(db, 'store_sync', shopManifestId);

      this.unsubscribeSnapshot = onSnapshot(
        shopManifestRef,
        async (snap) => {
          this.primedManifestScopes.add(cleanShopId);
          this.sessionCloudReads += 1;
          this.lastPullTime = new Date();

          if (!snap.exists()) {
            this.notify();
            return;
          }

          const data = snap.data();
          if (data?.ownerId) {
            this.cachedOwnerIdByDoc.set(shopManifestId, data.ownerId);
          }

          if (!data || !data.payload) {
            this.notify();
            return;
          }

          try {
            const res = await this.pullShardsFromManifest(activeShopId, data, {
              protectLocalSettings: this.hasPendingChanges,
              hasPendingLocalChanges: this.hasPendingChanges,
            });
            if (res.updated) {
              this.lastSyncTime = new Date();
              if (!this.hasPendingChanges && this.pendingQueueCount === 0) {
                try {
                  localStorage.setItem('quickline_last_sync_time_v1', this.lastSyncTime.toISOString());
                  localStorage.removeItem('quickline_pending_sync_v1');
                } catch {}
              }
            }
          } catch (err) {
            console.warn('Real-time sharded sync merge note:', err);
          }
          this.notify();
        },
        (error) => {
          console.warn('Real-time manifest listener note:', error?.message || error);
        }
      );

      // Only Super Admin is authorized to listen to global manifest_all
      if (storage.isSuperAdmin() && cleanShopId !== 'all') {
        const globalManifestRef = doc(db, 'store_sync', 'manifest_all');
        this.unsubscribeGlobalSnapshot = onSnapshot(
          globalManifestRef,
          async (snap) => {
            this.primedManifestScopes.add('all');
            this.sessionCloudReads += 1;

            if (!snap.exists()) return;
            const data = snap.data();
            if (data?.ownerId) {
              this.cachedOwnerIdByDoc.set('manifest_all', data.ownerId);
            }
            if (!data || !data.payload) return;

            try {
              const res = await this.pullShardsFromManifest('all', data, {
                globalSubsetOnly: true,
                protectLocalSettings: this.hasPendingChanges,
                hasPendingLocalChanges: this.hasPendingChanges,
              });
              if (res.updated) {
                this.notify();
              }
            } catch (err) {
              console.warn('Global real-time manifest listener note:', err);
            }
          },
          (error) => {
            console.warn('Global real-time manifest listener note:', error?.message || error);
          }
        );
      }
    } catch (setupErr) {
      console.warn('Real-time listener setup note:', setupErr);
    }
  }

  public subscribe(listener: SyncListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    const st = this.getState();
    this.listeners.forEach((fn) => {
      try {
        fn(st);
      } catch (e) {
        console.warn('Sync listener error:', e);
      }
    });
  }

  public getState(): SyncStatusState {
    const publicPending = getPendingPublicInvoiceCountSync();
    return {
      isOnline: this.isOnline,
      isSyncing: this.isSyncing,
      lastSyncTime: this.lastSyncTime,
      lastPullTime: this.lastPullTime,
      lastManifestPublishedAt: this.lastManifestPublishedAt,
      hasPendingChanges: this.hasPendingChanges,
      pendingQueueCount: Math.max(this.pendingQueueCount, publicPending),
      sessionCloudReads: this.sessionCloudReads,
      sessionCloudWrites: this.sessionCloudWrites,
      skippedRedundantReads: this.skippedRedundantReads,
      snapshotArchitecture: this.snapshotArchitecture,
      schemaVersion: this.schemaVersion,
      activeShardsCount: this.activeShardsCount,
      largestShardBytes: this.largestShardBytes,
      migratedLegacySnapshot: this.migratedLegacySnapshot,
      error: this.error,
    };
  }

  public markPendingChange(
    actionType: 'shop_mutation' | 'settings_update' | 'deletion' | 'full_sync' = 'shop_mutation',
    summary: string = 'Local shop record update'
  ) {
    if (this.isResetting) return;
    this.hasPendingChanges = true;
    const activeShopId = storage.getActiveShopId() || 'branch_1';
    const revision = storage.getLocalRevision();
    const nowIso = new Date().toISOString();
    const isCoalescedShopMutation = actionType === 'shop_mutation';
    const opId = isCoalescedShopMutation
      ? `pending_shop_mutation_${activeShopId}`
      : `op_${activeShopId}_${revision}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    this.pendingQueueCount = isCoalescedShopMutation
      ? Math.max(1, this.pendingQueueCount)
      : Math.max(1, this.pendingQueueCount + 1);
    try {
      localStorage.setItem('quickline_pending_sync_v1', 'true');
    } catch {}
    this.notify();

    // Persist operation durably in IndexedDB sync_queue so it survives full app restart offline
    void idbStorage
      .enqueueSyncOperation({
        id: opId,
        shopId: activeShopId,
        actionType,
        summary,
        revision,
        queuedAt: nowIso,
        updatedAt: nowIso,
        attempts: 0,
        status: 'pending',
      })
      .then(async () => {
        const queued = await idbStorage.getPendingSyncQueue();
        this.pendingQueueCount = queued.length + getPendingPublicInvoiceCountSync();
        this.notify();
      });

    if (this.isOnline) {
      this.triggerSync(500);
    }
  }

  public triggerSync(delayMs: number = 0, options?: { forcePull?: boolean }) {
    if (this.isResetting) return;
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (options?.forcePull) {
      this.pendingForcePull = true;
    }
    if (delayMs > 0) {
      this.debounceTimer = setTimeout(() => {
        const forcePull = this.pendingForcePull;
        this.pendingForcePull = false;
        void this.syncWithFirebase({ forcePull });
      }, delayMs);
    } else {
      const forcePull = this.pendingForcePull;
      this.pendingForcePull = false;
      void this.syncWithFirebase({ forcePull });
    }
  }

  /**
   * Backward-compatible helper: reads a legacy monolithic snapshot_{scope} document ONLY during migration
   * or when no v2 manifest exists yet, without deleting or overwriting the legacy recovery doc.
   */
  private async tryReadLegacySnapshotFallback(
    targetShopId: string,
    hadPendingChanges: boolean,
    globalSubsetOnly: boolean = false
  ): Promise<{ exists: boolean; ownerId?: string | null; migrated: boolean }> {
    const legacyDocId = getLegacySnapshotDocId(targetShopId);
    try {
      const legacySnap = await getDoc(doc(db, 'store_sync', legacyDocId));
      this.sessionCloudReads += 1;
      if (!legacySnap.exists()) {
        return { exists: false, migrated: false };
      }
      const data = legacySnap.data();
      const legacyOwner = data?.ownerId || null;
      if (data?.payload) {
        const senderClientId = data.payload?._syncMeta?.clientId;
        if (!senderClientId || senderClientId !== this.clientId) {
          this.isMergingFromCloud = true;
          try {
            const payloadToMerge = globalSubsetOnly
              ? {
                  deleted_markers: data.payload.deleted_markers,
                  branches: data.payload.branches,
                  users: data.payload.users,
                  product_categories: data.payload.product_categories,
                  product_brands: data.payload.product_brands,
                }
              : data.payload;
            storage.mergeFromCloud(payloadToMerge, {
              protectLocalSettings: hadPendingChanges,
              hasPendingLocalChanges: hadPendingChanges,
            });
          } finally {
            this.isMergingFromCloud = false;
          }
        }
      }
      this.migratedLegacySnapshot = true;
      return { exists: true, ownerId: legacyOwner, migrated: true };
    } catch (err) {
      console.warn(`Legacy fallback read note for ${legacyDocId}:`, err);
      return { exists: false, migrated: false };
    }
  }

  /**
   * Multi-device bi-directional sharded sync with Firestore:
   * - Never writes >1 MB documents; splits data atomically across deterministic sub-750KB shards + manifest v2.
   * - Consumes and acknowledges existing IndexedDB sync_queue items ONLY after manifest commits succeed.
   * - Preserves backward-compatible reads from legacy snapshot_{shopId} / snapshot_all if v2 manifest doesn't exist yet.
   */
  public async syncWithFirebase(options?: {
    forcePull?: boolean;
  }): Promise<{ success: boolean; error?: string }> {
    const forcePull = Boolean(options?.forcePull);

    if (this.isSyncing && this.activeSyncPromise) {
      this.hasPendingSyncRequest = true;
      if (forcePull) this.pendingForcePull = true;
      return await this.activeSyncPromise;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.isOnline = false;
      this.notify();
      return { success: false, error: 'Offline: Data saved locally in IndexedDB. Will sync when online.' };
    }

    if (!auth.currentUser) {
      return { success: false, error: 'Sign in required to sync with cloud database.' };
    }

    if (!storage.isSuperAdmin()) {
      await this.verifyServerClock();
      const blocked = storage.getBlockedShopLicenseForUser();
      if (blocked) {
        return {
          success: false,
          error: `Shop license ${blocked.statusLabel.toLowerCase()}. Cloud sync is paused until renewed by Super Admin.`,
        };
      }
    }

    this.isSyncing = true;
    this.error = null;
    this.notify();

    const queuedBeforeSync = await idbStorage.getPendingSyncQueue();
    const hadPendingChanges = this.hasPendingChanges || queuedBeforeSync.length > 0;
    let shopManifestExists = false;
    let globalManifestExists = false;
    let pullSuccessful = false;

    const syncWorker = async (): Promise<{ success: boolean; error?: string }> => {
      const activeShopId = storage.getActiveShopId() || 'branch_1';
      const cleanShopId = cleanSyncScopeId(activeShopId);
      const isSuper = storage.isSuperAdmin();

      const shopManifestId = getManifestDocId(activeShopId);
      const cachedShopWatermark: ShopSyncWatermark | null = await idbStorage.getSyncWatermark(cleanShopId);
      let existingOwnerId: string | null =
        this.cachedOwnerIdByDoc.get(shopManifestId) || cachedShopWatermark?.ownerId || null;
      let existingGlobalOwnerId: string | null =
        this.cachedOwnerIdByDoc.get('manifest_all') || null;

      const canSkipShopPull =
        !forcePull &&
        hadPendingChanges &&
        this.primedManifestScopes.has(cleanShopId) &&
        Boolean(existingOwnerId) &&
        this.remoteManifestShardIdsByScope.has(cleanShopId);

      // 1. PULL FROM FIRESTORE (v2 manifest + changed shards only, with legacy fallback for pre-migration scopes)
      try {
        if (canSkipShopPull) {
          pullSuccessful = true;
          shopManifestExists = true;
          this.skippedRedundantReads += 1;
        } else {
          const shopManifestRef = doc(db, 'store_sync', shopManifestId);
          const shopManifestSnap = await getDoc(shopManifestRef);
          this.sessionCloudReads += 1;
          this.lastPullTime = new Date();
          this.primedManifestScopes.add(cleanShopId);
          pullSuccessful = true;

          if (shopManifestSnap.exists()) {
            shopManifestExists = true;
            const mData = shopManifestSnap.data();
            if (mData) {
              existingOwnerId = mData.ownerId || existingOwnerId;
              await this.pullShardsFromManifest(activeShopId, mData, {
                protectLocalSettings: hadPendingChanges,
                hasPendingLocalChanges: hadPendingChanges,
              });
            }
          } else {
            // Backward compatibility: migrate cleanly from legacy monolithic snapshot_{shopId} if it exists
            const legacy = await this.tryReadLegacySnapshotFallback(activeShopId, hadPendingChanges, false);
            if (legacy.exists && legacy.ownerId && !existingOwnerId) {
              existingOwnerId = legacy.ownerId;
            }
          }
        }

        // Super Admin pulls global consolidated manifest_all (or migrates from snapshot_all if manifest_all doesn't exist)
        if (isSuper) {
          const canSkipGlobalPull =
            !forcePull &&
            hadPendingChanges &&
            this.primedManifestScopes.has('all') &&
            Boolean(existingGlobalOwnerId) &&
            this.remoteManifestShardIdsByScope.has('all');

          if (canSkipGlobalPull) {
            globalManifestExists = true;
            this.skippedRedundantReads += 1;
          } else {
            const globalManifestRef = doc(db, 'store_sync', 'manifest_all');
            const globalManifestSnap = await getDoc(globalManifestRef);
            this.sessionCloudReads += 1;
            this.primedManifestScopes.add('all');

            if (globalManifestSnap.exists()) {
              globalManifestExists = true;
              const gData = globalManifestSnap.data();
              if (gData) {
                existingGlobalOwnerId = gData.ownerId || existingGlobalOwnerId;
                await this.pullShardsFromManifest('all', gData, {
                  globalSubsetOnly: cleanShopId !== 'all',
                  protectLocalSettings: hadPendingChanges,
                  hasPendingLocalChanges: hadPendingChanges,
                });
              }
            } else {
              const legacyAll = await this.tryReadLegacySnapshotFallback(
                'all',
                hadPendingChanges,
                cleanShopId !== 'all'
              );
              if (legacyAll.exists && legacyAll.ownerId && !existingGlobalOwnerId) {
                existingGlobalOwnerId = legacyAll.ownerId;
              }
            }
          }
        }
      } catch (pullErr: any) {
        pullSuccessful = false;
        console.warn('Sync pull error:', pullErr?.message || pullErr);
        throw new Error(`Cloud read failed: ${pullErr?.message || 'Unable to verify cloud data'}`);
      }

      // 2. PUSH SHARDED V2 SNAPSHOTS TO FIRESTORE
      const shouldPush =
        pullSuccessful &&
        (hadPendingChanges || !shopManifestExists || (isSuper && !globalManifestExists));
      const revisionAtPushStart = storage.getLocalRevision();
      const pushSnapshotAtIso = new Date().toISOString();
      const pushedCleanScopes = new Set<string>();

      if (shouldPush && auth.currentUser) {
        const currentUid = auth.currentUser.uid;
        const ownerId = existingOwnerId || currentUid;
        const currentUserEmail = auth.currentUser.email || storage.getActiveUser()?.email || '';
        const nowIso = new Date().toISOString();

        const pendingShopIds = new Set<string>();
        if (cleanShopId !== 'all') {
          pendingShopIds.add(activeShopId);
        }
        for (const qItem of queuedBeforeSync) {
          if (qItem.shopId && qItem.shopId !== 'all') {
            pendingShopIds.add(qItem.shopId);
          } else if (!qItem.shopId && cleanShopId !== 'all') {
            pendingShopIds.add(activeShopId);
          }
        }
        if (pendingShopIds.size === 0 && cleanShopId === 'all') {
          pendingShopIds.add(storage.resolveNewItemShopId() || 'branch_1');
        }

        for (const pushShopId of pendingShopIds) {
          const scopeManifestId = getManifestDocId(pushShopId);
          const resolvedShopOwner = this.cachedOwnerIdByDoc.get(scopeManifestId) || ownerId;
          await this.pushShardedScope({
            targetShopId: pushShopId,
            revision: revisionAtPushStart,
            ownerId: resolvedShopOwner,
            userEmail: currentUserEmail,
            nowIso,
          });
          pushedCleanScopes.add(cleanSyncScopeId(pushShopId));
        }

        // Super Admin publishes global consolidated 'all' as sharded manifest_all (never monolithic snapshot_all)
        if (isSuper) {
          const resolvedGlobalOwner = existingGlobalOwnerId || ownerId;
          await this.pushShardedScope({
            targetShopId: 'all',
            revision: revisionAtPushStart,
            ownerId: resolvedGlobalOwner,
            userEmail: currentUserEmail,
            nowIso,
          });
          pushedCleanScopes.add('all');
        }
      }

      // Flush any queued offline public QR invoices in the background
      await flushPendingPublicInvoices();

      // Remove queuedBeforeSync items ONLY for scopes whose shard + manifest push succeeded,
      // while preserving any coalesced entry updated concurrently after pushSnapshotAtIso
      if (queuedBeforeSync.length > 0 && pushedCleanScopes.size > 0) {
        const currentLiveQueue = await idbStorage.getPendingSyncQueue();
        const liveById = new Map(currentLiveQueue.map((item) => [item.id, item]));

        const idsToClear = queuedBeforeSync
          .filter((item) => {
            const itemCleanScope = cleanSyncScopeId(item.shopId || activeShopId || 'branch_1');
            const scopeWasPushed =
              pushedCleanScopes.has(itemCleanScope) || pushedCleanScopes.has('all');
            if (!scopeWasPushed) return false;

            const liveItem = liveById.get(item.id);
            if (liveItem && liveItem.updatedAt && liveItem.updatedAt > pushSnapshotAtIso) {
              // Concurrent edit arrived while this upload was in flight — keep queued for next sync
              return false;
            }
            return (item.revision || 0) <= revisionAtPushStart || item.queuedAt <= pushSnapshotAtIso;
          })
          .map((item) => item.id);

        if (idsToClear.length > 0) {
          await idbStorage.removeSyncOperations(idsToClear);
        }
      }

      const remainingQueue = await idbStorage.getPendingSyncQueue();
      const remainingPublic = getPendingPublicInvoiceCountSync();
      this.pendingQueueCount = remainingQueue.length + remainingPublic;

      this.lastSyncTime = new Date();
      this.error = null;
      this.retryAttemptCount = 0;
      this.clearRetryTimer();

      if (!this.hasPendingSyncRequest && remainingQueue.length === 0) {
        this.hasPendingChanges = false;
        try {
          localStorage.removeItem('quickline_pending_sync_v1');
          localStorage.setItem('quickline_last_sync_time_v1', this.lastSyncTime.toISOString());
        } catch {}
      } else if (remainingQueue.length > 0) {
        this.hasPendingChanges = true;
      }

      this.persistArchMetaMirror();
      return { success: true };
    };

    const timeoutLimit = new Promise<{ success: boolean; error?: string }>((_, reject) =>
      setTimeout(() => reject(new Error('Cloud sync request timed out (>45000ms).')), 45000)
    );

    const executeSync = async (): Promise<{ success: boolean; error?: string }> => {
      try {
        return await Promise.race([syncWorker(), timeoutLimit]);
      } catch (err: any) {
        const errMsg = err?.message || 'Sync encountered a temporary cloud error.';
        console.warn('Firebase sync deferred:', errMsg);

        this.hasPendingChanges = true;
        this.error = errMsg;

        if (queuedBeforeSync.length > 0) {
          await idbStorage.markSyncQueueFailed(
            queuedBeforeSync.map((q) => q.id),
            errMsg
          );
          const refreshedQueue = await idbStorage.getPendingSyncQueue();
          this.pendingQueueCount = refreshedQueue.length + getPendingPublicInvoiceCountSync();
        }
        this.scheduleRetryWithBackoff();
        return { success: false, error: errMsg };
      } finally {
        this.isSyncing = false;
        this.activeSyncPromise = null;
        if (this.hasPendingSyncRequest) {
          this.hasPendingSyncRequest = false;
          this.hasPendingChanges = true;
          const nextForce = this.pendingForcePull;
          this.pendingForcePull = false;
          setTimeout(() => this.triggerSync(150, { forcePull: nextForce }), 1500);
        }
        this.notify();
      }
    };

    this.activeSyncPromise = executeSync();
    return await this.activeSyncPromise;
  }

  /**
   * Authoritatively deletes a shop and all associated sharded/legacy docs from central Firestore.
   */
  public async deleteShopFromCloud(shopId: string): Promise<{ success: boolean; error?: string }> {
    if (!shopId || shopId === 'branch_1') {
      return { success: false, error: 'Main branch cannot be deleted.' };
    }
    const cleanShopId = cleanSyncScopeId(shopId);

    try {
      const currentUserEmail = auth.currentUser?.email || storage.getActiveUser()?.email || '';
      const currentUid = auth.currentUser?.uid || 'super_admin';
      const nowIso = new Date().toISOString();

      try {
        await deleteDoc(doc(db, 'shops', shopId));
        this.sessionCloudWrites += 1;
      } catch (err) {
        console.warn('Note deleting shop doc:', err);
      }
      if (cleanShopId !== shopId) {
        try {
          await deleteDoc(doc(db, 'shops', cleanShopId));
        } catch {}
      }

      // Delete v2 manifest & shards for deleted branch
      const shopManifestId = getManifestDocId(shopId);
      try {
        const mSnap = await getDoc(doc(db, 'store_sync', shopManifestId));
        this.sessionCloudReads += 1;
        if (mSnap.exists()) {
          const shardIds: string[] = Array.isArray(mSnap.data()?.payload?.shardIds)
            ? mSnap.data()!.payload.shardIds
            : [];
          for (const sId of shardIds) {
            try {
              await deleteDoc(doc(db, 'store_sync', sId));
              this.sessionCloudWrites += 1;
              this.inMemoryShardCache.delete(sId);
            } catch {}
          }
          await deleteDoc(doc(db, 'store_sync', shopManifestId));
          this.sessionCloudWrites += 1;
        }
      } catch {}

      try {
        await deleteDoc(doc(db, 'store_sync', getLegacySnapshotDocId(shopId)));
        this.sessionCloudWrites += 1;
      } catch (err) {
        console.warn('Note deleting legacy shop snapshot doc:', err);
      }

      // Update global consolidated manifest_all via sharded sync
      await this.pushShardedScope({
        targetShopId: 'all',
        revision: storage.getLocalRevision(),
        ownerId: currentUid,
        userEmail: currentUserEmail,
        nowIso,
      });

      await idbStorage.clearSyncQueueForShop(shopId);
      const remainingQueue = await idbStorage.getPendingSyncQueue();
      this.pendingQueueCount = remainingQueue.length + getPendingPublicInvoiceCountSync();

      this.lastSyncTime = new Date();
      this.hasPendingChanges = remainingQueue.length > 0;
      try {
        if (!this.hasPendingChanges) {
          localStorage.removeItem('quickline_pending_sync_v1');
        }
        localStorage.setItem('quickline_last_sync_time_v1', this.lastSyncTime.toISOString());
      } catch {}
      this.notify();

      return { success: true };
    } catch (err: any) {
      const errMsg = err?.message || 'Failed to delete shop from cloud database.';
      console.warn('deleteShopFromCloud error:', errMsg);
      return { success: false, error: errMsg };
    }
  }

  /**
   * Authoritatively pushes a newly created or updated shop to central Firestore using sharded v2 sync.
   */
  public async pushShopToCloud(shop: any): Promise<{ success: boolean; error?: string }> {
    if (!shop || !shop.id) {
      return { success: false, error: 'Invalid shop data.' };
    }

    try {
      const currentUserEmail = auth.currentUser?.email || storage.getActiveUser()?.email || '';
      const currentUid = auth.currentUser?.uid || 'super_admin';
      const nowIso = new Date().toISOString();
      const revision = storage.getLocalRevision();

      // Build schema-validated shop document matching firestore.rules `isValidShopBranch`
      // Never persist sensitive plaintext `adminPassword` to /shops/{shopId}.
      const licInfo = resolveShopLicenseInfo(shop);
      const rawSettings = shop.settings && typeof shop.settings === 'object' ? { ...shop.settings } : undefined;
      if (rawSettings) {
        if (rawSettings.logoUrl && rawSettings.logo) delete rawSettings.logo;
        if (rawSettings.qrCodeUrl && rawSettings.qrCode) delete rawSettings.qrCode;
      }

      const shopPayload: Record<string, any> = {
        id: String(shop.id),
        name: String(shop.name || `Shop ${shop.id}`).slice(0, 120),
        location: String(shop.location || '').slice(0, 200),
        active: shop.active !== false,
        isMain: Boolean(shop.isMain),
        createdAt: String(shop.createdAt || nowIso.split('T')[0]).slice(0, 60),
        updatedAt: nowIso,
      };
      if (shop.phone) shopPayload.phone = String(shop.phone).slice(0, 50);
      if (shop.email) shopPayload.email = String(shop.email).slice(0, 200);
      if (shop.crNumber) shopPayload.crNumber = String(shop.crNumber).slice(0, 50);
      if (shop.vatNumber) shopPayload.vatNumber = String(shop.vatNumber).slice(0, 50);
      if (shop.adminEmail) shopPayload.adminEmail = String(shop.adminEmail).slice(0, 200);
      if (shop.adminName) shopPayload.adminName = String(shop.adminName).slice(0, 120);
      if (rawSettings) shopPayload.settings = rawSettings;

      // Persist explicit license fields when configured on shop (or leave unset for untouched legacy shops)
      if (
        shop.licenseType !== undefined ||
        shop.licenseExpiryDate !== undefined ||
        shop.licenseExpiresAtMs !== undefined ||
        shop.licenseStatusOverride !== undefined
      ) {
        shopPayload.licenseType = licInfo.licenseType;
        shopPayload.licenseStartDate = shop.licenseStartDate ?? licInfo.startDate ?? null;
        shopPayload.licenseExpiryDate =
          licInfo.licenseType === 'unlimited' ? null : (shop.licenseExpiryDate ?? licInfo.expiryDate ?? null);
        shopPayload.licenseDurationDays =
          licInfo.licenseType === 'unlimited' ? null : (shop.licenseDurationDays ?? licInfo.totalDurationDays ?? null);
        shopPayload.licenseExpiresAtMs =
          licInfo.licenseType === 'unlimited' ? null : (shop.licenseExpiresAtMs ?? licInfo.expiresAtMs ?? null);
        shopPayload.licenseStatusOverride = shop.licenseStatusOverride || 'active';
        shopPayload.licenseUpdatedAt = shop.licenseUpdatedAt || nowIso;
        if (shop.licenseUpdatedBy || currentUserEmail) {
          shopPayload.licenseUpdatedBy = String(shop.licenseUpdatedBy || currentUserEmail).slice(0, 200);
        }
        if (shop.licenseNotes !== undefined) {
          shopPayload.licenseNotes = String(shop.licenseNotes || '').slice(0, 500);
        }
      }

      // Persist subscription plan & individual shop feature overrides (additive)
      if (shop.subscriptionPlanId !== undefined) {
        shopPayload.subscriptionPlanId = String(shop.subscriptionPlanId).slice(0, 128);
      }
      if (shop.featureOverrides !== undefined) {
        shopPayload.featureOverrides = shop.featureOverrides || {};
      }
      if (shop.subscriptionUpdatedAt !== undefined) {
        shopPayload.subscriptionUpdatedAt = String(shop.subscriptionUpdatedAt).slice(0, 60);
      }
      if (shop.subscriptionUpdatedBy !== undefined || currentUserEmail) {
        shopPayload.subscriptionUpdatedBy = String(
          shop.subscriptionUpdatedBy || currentUserEmail
        ).slice(0, 200);
      }

      // Persist Part 3 Staff Account Limit configuration
      if (shop.staffLimitType !== undefined || shop.maxStaffLimit !== undefined) {
        shopPayload.staffLimitType = shop.staffLimitType || (typeof shop.maxStaffLimit === 'number' ? 'custom' : 'unlimited');
        shopPayload.maxStaffLimit =
          shopPayload.staffLimitType === 'unlimited'
            ? null
            : typeof shop.maxStaffLimit === 'number'
            ? shop.maxStaffLimit
            : null;
        if (shop.staffLimitUpdatedAt !== undefined) {
          shopPayload.staffLimitUpdatedAt = String(shop.staffLimitUpdatedAt).slice(0, 60);
        }
        if (shop.staffLimitUpdatedBy !== undefined || currentUserEmail) {
          shopPayload.staffLimitUpdatedBy = String(
            shop.staffLimitUpdatedBy || currentUserEmail
          ).slice(0, 200);
        }
      }

      const cleanShopDoc = sanitizeForFirestore(shopPayload);
      await setDoc(doc(db, 'shops', shop.id), cleanShopDoc, { merge: true });
      this.sessionCloudWrites += 1;

      await this.pushShardedScope({
        targetShopId: shop.id,
        revision,
        ownerId: currentUid,
        userEmail: currentUserEmail,
        nowIso,
      });

      await this.pushShardedScope({
        targetShopId: 'all',
        revision,
        ownerId: currentUid,
        userEmail: currentUserEmail,
        nowIso,
      });

      await idbStorage.clearSyncQueueForShop(shop.id);
      const remainingQueue = await idbStorage.getPendingSyncQueue();
      this.pendingQueueCount = remainingQueue.length + getPendingPublicInvoiceCountSync();

      this.lastSyncTime = new Date();
      this.hasPendingChanges = remainingQueue.length > 0;
      try {
        if (!this.hasPendingChanges) {
          localStorage.removeItem('quickline_pending_sync_v1');
        }
        localStorage.setItem('quickline_last_sync_time_v1', this.lastSyncTime.toISOString());
      } catch {}
      this.notify();

      return { success: true };
    } catch (err: any) {
      const errMsg = err?.message || 'Failed to push new shop to cloud database.';
      console.warn('pushShopToCloud error:', errMsg);
      return { success: false, error: errMsg };
    }
  }

  public async fetchSubscriptionPlansFromCloud(): Promise<SubscriptionPlan[]> {
    try {
      const snap = await getDocs(collection(db, 'subscription_plans'));
      this.sessionCloudReads += 1;
      const list: SubscriptionPlan[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as SubscriptionPlan;
        if (d && (d.id || docSnap.id)) {
          list.push({ ...d, id: d.id || docSnap.id });
        }
      });
      if (list.length > 0) {
        this.isMergingFromCloud = true;
        try {
          storage.setSubscriptionPlansFromCloud(list);
        } finally {
          this.isMergingFromCloud = false;
        }
      }
      return storage.getSubscriptionPlans();
    } catch (err) {
      console.warn('fetchSubscriptionPlansFromCloud note:', err);
      return storage.getSubscriptionPlans();
    }
  }

  public async pushSubscriptionPlanToCloud(
    plan: SubscriptionPlan
  ): Promise<{ success: boolean; error?: string }> {
    if (!plan || !plan.id) {
      return { success: false, error: 'Invalid subscription plan.' };
    }
    try {
      const cleanPlan = sanitizeForFirestore({
        id: String(plan.id).slice(0, 128),
        name: String(plan.name || plan.id).slice(0, 120),
        description: String(plan.description || '').slice(0, 500),
        tierType: plan.tierType === 'system' ? 'system' : 'custom',
        featureAccessPercentage: Number(plan.featureAccessPercentage || 50),
        features: plan.features || {},
        autoEnableNewFeatures: Boolean(plan.autoEnableNewFeatures),
        sortOrder: Number(plan.sortOrder ?? 10),
        createdAt: plan.createdAt || new Date().toISOString(),
        updatedAt: plan.updatedAt || new Date().toISOString(),
        updatedBy: plan.updatedBy || auth.currentUser?.email || 'Super Admin',
      });
      await setDoc(doc(db, 'subscription_plans', plan.id), cleanPlan);
      this.sessionCloudWrites += 1;
      this.triggerSync(150);
      return { success: true };
    } catch (err: any) {
      const errMsg = err?.message || 'Failed to sync subscription plan.';
      console.warn('pushSubscriptionPlanToCloud error:', errMsg);
      return { success: false, error: errMsg };
    }
  }

  public async deleteSubscriptionPlanFromCloud(
    planId: string
  ): Promise<{ success: boolean; error?: string }> {
    if (!planId) return { success: false, error: 'Missing plan ID.' };
    try {
      await deleteDoc(doc(db, 'subscription_plans', planId));
      this.sessionCloudWrites += 1;
      this.triggerSync(150);
      return { success: true };
    } catch (err: any) {
      const errMsg = err?.message || 'Failed to delete subscription plan from cloud.';
      console.warn('deleteSubscriptionPlanFromCloud error:', errMsg);
      return { success: false, error: errMsg };
    }
  }

  /**
   * Performs an active, measurable round-trip latency and connectivity check to Firebase Firestore.
   */
  public async testCloudConnection(): Promise<{
    success: boolean;
    latencyMs?: number;
    error?: string;
    timestamp: string;
  }> {
    const startTime = Date.now();
    const nowIso = new Date().toLocaleString();

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return {
        success: false,
        error: 'Device is offline. Please check your internet connection.',
        timestamp: nowIso,
      };
    }

    try {
      const targetDocRef = doc(db, 'test', 'connection');
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Cloud response timed out (>8000ms)')), 8000)
      );

      try {
        await Promise.race([getDoc(targetDocRef), timeoutPromise]);
        this.sessionCloudReads += 1;
      } catch (firstErr: any) {
        if (firstErr?.message?.includes('offline') || firstErr?.message?.includes('timed out')) {
          await new Promise((r) => setTimeout(r, 300));
          await Promise.race([getDoc(targetDocRef), timeoutPromise]);
          this.sessionCloudReads += 1;
        } else {
          throw firstErr;
        }
      }

      const latencyMs = Math.max(1, Date.now() - startTime);
      const info = {
        success: true,
        latencyMs,
        timestamp: nowIso,
      };

      try {
        localStorage.setItem('quickline_last_cloud_test_v1', JSON.stringify(info));
      } catch {}

      return info;
    } catch (err: any) {
      const latencyMs = Date.now() - startTime;
      const errMsg = err?.message || 'Failed to connect to Firebase Firestore.';
      const info = {
        success: false,
        latencyMs,
        error: errMsg,
        timestamp: nowIso,
      };
      try {
        localStorage.setItem('quickline_last_cloud_test_v1', JSON.stringify(info));
      } catch {}
      return info;
    }
  }

  public getLastTestInfo(): { success: boolean; latencyMs?: number; error?: string; timestamp: string } | null {
    try {
      const raw = localStorage.getItem('quickline_last_cloud_test_v1');
      if (raw) return JSON.parse(raw);
    } catch {}
    return null;
  }

  /**
   * Executes a complete clean business data reset across Firestore, IndexedDB (including sync_queue),
   * localStorage, sessionStorage, and in-memory state while preserving Firebase config, auth accounts,
   * Super Admin access, shop registration/settings, custom roles, and subscription plans.
   */
  public async performCompleteCloudAndLocalReset(
    onProgress?: (step: string) => void
  ): Promise<CleanResetResult> {
    const authEmail = (auth.currentUser?.email || '').trim().toLowerCase();
    const isAllowed =
      storage.isSuperAdmin() ||
      authEmail === 'gdrasel04@gmail.com' ||
      authEmail === 'vrsstar8767@gmail.com';

    if (!isAllowed) {
      return {
        success: false,
        cloudCleared: false,
        localCleared: false,
        offlineOrUnauthenticatedSkippedCloud: false,
        deletedStoreSyncDocs: 0,
        resetSequenceDocs: 0,
        deletedPublicInvoices: 0,
        deletedLegacySubDocs: 0,
        clearedLocalKeys: 0,
        verificationCounts: storage.getCleanDataVerificationCounts(),
        error: 'Unauthorized: Complete Clean Data Reset is restricted to Super Admin accounts.',
      };
    }

    this.isResetting = true;
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    this.clearRetryTimer();
    this.cleanupRealtimeListeners();

    let deletedStoreSyncDocs = 0;
    let resetSequenceDocs = 0;
    let deletedPublicInvoices = 0;
    let deletedLegacySubDocs = 0;
    let cloudCleared = false;
    let offlineOrUnauthenticatedSkippedCloud = false;
    let cloudError: string | undefined;

    try {
      const knownPublicInvoiceIds = await collectAllKnownPublicInvoiceIds(
        storage.getState().sales || []
      );
      const existingBranches = storage.getAllShopsRaw();

      const canTouchCloud =
        Boolean(auth.currentUser) &&
        (typeof navigator === 'undefined' || navigator.onLine);

      if (canTouchCloud && auth.currentUser) {
        try {
          // 1. Delete ALL store_sync documents (manifest_*, shard_*, snapshot_*)
          onProgress?.('Clearing Firebase Firestore store_sync snapshots & shards...');
          let storeSyncSnap;
          try {
            storeSyncSnap = await getDocs(collection(db, 'store_sync'));
            this.sessionCloudReads += 1;
          } catch (err) {
            handleFirestoreError(err, OperationType.LIST, 'store_sync');
          }

          if (storeSyncSnap && storeSyncSnap.docs.length > 0) {
            const docs = storeSyncSnap.docs;
            for (let i = 0; i < docs.length; i += 8) {
              const batch = docs.slice(i, i + 8);
              await Promise.all(
                batch.map(async (d) => {
                  try {
                    await deleteDoc(doc(db, 'store_sync', d.id));
                    this.sessionCloudWrites += 1;
                    deletedStoreSyncDocs += 1;
                  } catch (err) {
                    handleFirestoreError(err, OperationType.DELETE, `store_sync/${d.id}`);
                  }
                })
              );
            }
          }

          // 2. Reset all store_sequences invoice counters cleanly (rules allow create/update, not delete)
          onProgress?.('Resetting Firestore invoice sequences...');
          try {
            const seqSnap = await getDocs(collection(db, 'store_sequences'));
            this.sessionCloudReads += 1;
            const nowIso = new Date().toISOString();
            for (const seqDoc of seqSnap.docs) {
              const seqData = seqDoc.data() || {};
              const cleanSeq = sanitizeForFirestore({
                id: seqDoc.id,
                shopId: String(seqData.shopId || 'branch_1'),
                ownerId: auth.currentUser.uid,
                prefix: String(seqData.prefix || 'INV'),
                lastSeq: 1000,
                updatedAt: nowIso,
              });
              try {
                await setDoc(doc(db, 'store_sequences', seqDoc.id), cleanSeq, { merge: false });
                this.sessionCloudWrites += 1;
                resetSequenceDocs += 1;
              } catch (err) {
                handleFirestoreError(err, OperationType.WRITE, `store_sequences/${seqDoc.id}`);
              }
            }
          } catch (err) {
            handleFirestoreError(err, OperationType.LIST, 'store_sequences');
          }

          // 3. Delete all known public_invoices documents
          if (knownPublicInvoiceIds.length > 0) {
            onProgress?.(`Removing ${knownPublicInvoiceIds.length} public QR invoice receipt(s)...`);
            for (let i = 0; i < knownPublicInvoiceIds.length; i += 8) {
              const batch = knownPublicInvoiceIds.slice(i, i + 8);
              await Promise.all(
                batch.map(async (pubId) => {
                  try {
                    await deleteDoc(doc(db, 'public_invoices', pubId));
                    this.sessionCloudWrites += 1;
                    deletedPublicInvoices += 1;
                  } catch (err: any) {
                    const msg = String(err?.message || '').toLowerCase();
                    if (msg.includes('permission') || msg.includes('insufficient')) {
                      handleFirestoreError(err, OperationType.DELETE, `public_invoices/${pubId}`);
                    }
                  }
                })
              );
            }
          }

          // 4. Best-effort wipe of any legacy business subcollections under registered /shops/{shopId}/...
          onProgress?.('Checking legacy shop subcollections...');
          const legacySubcollections = [
            'products',
            'product_imei',
            'purchases',
            'sales',
            'customers',
            'suppliers',
            'repairs',
            'expenses',
            'payments',
            'invoices',
            'stock_movements',
            'godowns',
            'stock_transfers',
          ];
          for (const branch of existingBranches) {
            if (!branch?.id) continue;
            for (const subcol of legacySubcollections) {
              try {
                const subSnap = await getDocs(collection(db, 'shops', branch.id, subcol));
                this.sessionCloudReads += 1;
                for (const subDoc of subSnap.docs) {
                  await deleteDoc(doc(db, 'shops', branch.id, subcol, subDoc.id));
                  this.sessionCloudWrites += 1;
                  deletedLegacySubDocs += 1;
                }
              } catch {
                // Subcollection may be unused or inaccessible; skip gracefully
              }
            }
          }

          cloudCleared = true;
        } catch (err: any) {
          cloudError = err?.message || 'Cloud Firestore cleanup failed.';
        }
      } else {
        offlineOrUnauthenticatedSkippedCloud = true;
      }

      // 5. Wipe all IndexedDB stores (including pending sync_queue & sync_meta), audit logs, public queues & localStorage
      onProgress?.('Clearing IndexedDB stores, pending sync queue, and local caches...');
      clearAuditLogs();
      clearPendingPublicInvoices();
      await idbStorage.clearAllDataForCleanReset();

      onProgress?.('Resetting all in-memory & localStorage business collections...');
      const localReset = storage.executeCleanBusinessDataReset({ suppressSyncEnqueue: true });
      await storage.flushIndexedDB();

      // Clear all SyncService in-memory caches and reset pending queue flags
      this.inMemoryShardCache.clear();
      this.remoteManifestShardIdsByScope.clear();
      this.primedManifestScopes.clear();
      this.cachedOwnerIdByDoc.clear();
      this.hasPendingChanges = false;
      this.hasPendingSyncRequest = false;
      this.pendingForcePull = false;
      this.pendingQueueCount = 0;
      this.retryAttemptCount = 0;
      this.activeShardsCount = 0;
      this.largestShardBytes = 0;
      this.migratedLegacySnapshot = false;
      this.lastManifestPublishedAt = null;
      this.lastSyncTime = null;
      this.lastPullTime = null;
      this.error = cloudError || null;

      if (typeof localStorage !== 'undefined') {
        try {
          localStorage.removeItem('quickline_pending_sync_v1');
          localStorage.removeItem('quickline_sync_arch_meta_v2');
          localStorage.removeItem('quickline_pending_public_invoices_v1');
          localStorage.removeItem('quickline_last_sync_time_v1');
        } catch {}
      }

      await idbStorage.refreshDiagnostics();

      const verificationCounts = storage.getCleanDataVerificationCounts();
      const overallSuccess =
        localReset.success &&
        verificationCounts.totalBusinessRecords === 0 &&
        (!canTouchCloud || cloudCleared);

      return {
        success: overallSuccess,
        cloudCleared,
        localCleared: localReset.success,
        offlineOrUnauthenticatedSkippedCloud,
        deletedStoreSyncDocs,
        resetSequenceDocs,
        deletedPublicInvoices,
        deletedLegacySubDocs,
        clearedLocalKeys: localReset.clearedLocalKeys,
        verificationCounts,
        error: cloudError,
      };
    } finally {
      this.isResetting = false;
      this.setupRealtimeListeners();
      this.notify();
    }
  }
}

export const syncService = new SyncService();
