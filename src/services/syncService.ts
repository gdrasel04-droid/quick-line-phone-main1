import {
  collection,
  doc,
  documentId,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  setDoc,
  deleteDoc,
  onSnapshot,
  orderBy,
  query,
  limit,
  startAfter,
  writeBatch,
  Unsubscribe,
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../firebase';
import firebaseConfig from '../../firebase-applet-config.json';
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

export const CLEAN_RESET_CHECKPOINT_KEY = 'quickline_clean_reset_checkpoint_v1';

export type CleanResetStageId =
  | 'auth_check'
  | 'store_sync_snapshots'
  | 'store_sync_shards'
  | 'public_invoices'
  | 'store_sequences'
  | 'legacy_shop_subcollections'
  | 'local_and_queue_cleanup'
  | 'verification';

export type CleanResetStageStatus = 'pending' | 'running' | 'completed' | 'failed' | 'skipped';

export interface CleanResetStageInfo {
  id: CleanResetStageId;
  label: string;
  status: CleanResetStageStatus;
  completedUnits: number;
  totalUnits: number | null;
  detail?: string;
  error?: string;
  currentPage?: number;
  docsFoundInPage?: number;
  remainingUnits?: number | null;
}

export interface CleanResetCheckpoint {
  version: 1;
  resetId: string;
  startedAt: string;
  updatedAt: string;
  initiatedByEmail: string;
  completed: boolean;
  failedStage: CleanResetStageId | null;
  lastError: string | null;
  lastErrorCode?: string | null;
  offlineOrUnauthenticatedSkippedCloud: boolean;
  completedStages: CleanResetStageId[];
  knownShopScopes: string[];
  checkedSnapshotIds: string[];
  knownShardIds: string[];
  initialKnownShardCount: number;
  deletedStoreSyncSnapshotCount: number;
  deletedStoreSyncShardCount: number;
  storeSyncSweepDone: boolean;
  lastStoreSyncCursorId?: string | null;
  storeSyncPageNumber?: number;
  lastPageDocsFound?: number;
  remainingPublicInvoiceIds: string[];
  initialPublicInvoiceCount: number;
  deletedPublicInvoicesCount: number;
  resetSequenceIds: string[];
  sequencesDone: boolean;
  checkedLegacySubcollections: string[];
  deletedLegacySubDocsCount: number;
  initialPendingQueueCount: number;
  clearedLocalKeys: number;
}

export interface CleanResetProgress {
  resetId: string;
  isRunning: boolean;
  currentStage: CleanResetStageId;
  message: string;
  stages: CleanResetStageInfo[];
  checkpoint: CleanResetCheckpoint;
  currentPage?: number;
  docsFoundInPage?: number;
  deletedCount?: number;
  remainingCount?: number | null;
  errorCode?: string | null;
  errorDetail?: string | null;
}

export interface StoreSyncResetOps {
  getSnapshotDoc: (docId: string) => Promise<{ exists: boolean; data: any }>;
  deleteDocById: (docId: string) => Promise<void>;
  fetchStoreSyncPage: (
    cursorDocId: string | null,
    pageSize: number,
    signal?: AbortSignal
  ) => Promise<Array<{ id: string }>>;
  deleteStoreSyncBatch: (docIds: string[], signal?: AbortSignal) => Promise<void>;
  verifyStoreSyncEmpty: (signal?: AbortSignal) => Promise<boolean>;
}

export interface CleanResetOptions {
  restartFresh?: boolean;
  onProgress?: (progress: CleanResetProgress) => void;
  onStepText?: (step: string) => void;
  __debugFailAtStage?: CleanResetStageId;
  __debugForceCloudActive?: boolean;
  __debugStoreSyncOps?: Partial<StoreSyncResetOps>;
  __debugRetryDelaysMs?: number[];
  __debugOpTimeoutMs?: number;
  __debugSkipCloudStages4To6?: boolean;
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
  failedStage?: CleanResetStageId | null;
  errorCode?: string | null;
  checkpointPreserved?: boolean;
  resumedFromCheckpoint?: boolean;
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
  private activeResetPromise: Promise<CleanResetResult> | null = null;
  private activeResetProgress: CleanResetProgress | null = null;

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

      if (items.length > 0 && !this.hasIncompleteCleanResetCheckpoint()) {
        this.hasPendingChanges = true;
        try {
          localStorage.setItem('quickline_pending_sync_v1', 'true');
        } catch {}
        if (this.isOnline && auth.currentUser && !this.isSyncing && !this.isResetting) {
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
    if (this.isResetting || this.hasIncompleteCleanResetCheckpoint()) {
      this.cleanupRealtimeListeners();
      return;
    }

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
    if (this.isResetting || this.hasIncompleteCleanResetCheckpoint()) return;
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
    if (this.isResetting || this.hasIncompleteCleanResetCheckpoint()) return;
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (options?.forcePull) {
      this.pendingForcePull = true;
    }
    if (delayMs > 0) {
      this.debounceTimer = setTimeout(() => {
        if (this.isResetting || this.hasIncompleteCleanResetCheckpoint()) return;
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
    if (this.isResetting || this.hasIncompleteCleanResetCheckpoint()) {
      return {
        success: false,
        error: 'Sync paused while Complete Clean Data Reset is active or waiting to resume from checkpoint.',
      };
    }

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
        if (!this.isResetting && !this.hasIncompleteCleanResetCheckpoint()) {
          this.scheduleRetryWithBackoff();
        }
        return { success: false, error: errMsg };
      } finally {
        this.isSyncing = false;
        this.activeSyncPromise = null;
        if (this.hasPendingSyncRequest && !this.isResetting && !this.hasIncompleteCleanResetCheckpoint()) {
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

  private async withTimeout<T>(
    promise: Promise<T>,
    timeoutMs: number,
    label: string,
    abortController?: AbortController
  ): Promise<T> {
    let timer: any = null;
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          try {
            abortController?.abort();
          } catch {}
          const err: any = new Error(
            `${label} timed out after ${Math.round(timeoutMs / 1000)}s. Progress has been saved — you can safely resume from the last checkpoint.`
          );
          err.code = 'timeout';
          reject(err);
        }, timeoutMs);
      });
      return await Promise.race([promise, timeoutPromise]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  public getCleanResetCheckpoint(): CleanResetCheckpoint | null {
    if (typeof localStorage === 'undefined') return null;
    try {
      const raw = localStorage.getItem(CLEAN_RESET_CHECKPOINT_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as CleanResetCheckpoint;
      if (!parsed || parsed.version !== 1 || !parsed.resetId) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  public hasIncompleteCleanResetCheckpoint(): boolean {
    const cp = this.getCleanResetCheckpoint();
    return Boolean(cp && !cp.completed);
  }

  public discardCleanResetCheckpoint(): void {
    if (this.isResetting) return;
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.removeItem(CLEAN_RESET_CHECKPOINT_KEY);
      } catch {}
    }
    this.activeResetProgress = null;
    this.notify();
  }

  private saveCleanResetCheckpoint(cp: CleanResetCheckpoint): void {
    cp.updatedAt = new Date().toISOString();
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(CLEAN_RESET_CHECKPOINT_KEY, JSON.stringify(cp));
      } catch {}
    }
  }

  private clearCleanResetCheckpoint(): void {
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.removeItem(CLEAN_RESET_CHECKPOINT_KEY);
      } catch {}
    }
  }

  private classifyCleanResetFirestoreError(
    err: any,
    stage: CleanResetStageId,
    context: string
  ): {
    code: string;
    message: string;
    retryable: boolean;
  } {
    const rawCode = String(err?.code || '').trim().toLowerCase();
    const rawMsg = String(err?.message || err || 'Unknown Firestore error');
    const lowerMsg = rawMsg.toLowerCase();
    const authEmail = auth.currentUser?.email || 'not signed in';

    const resolvedCode =
      rawCode ||
      (lowerMsg.includes('permission-denied') || lowerMsg.includes('permission') || lowerMsg.includes('insufficient')
        ? 'permission-denied'
        : lowerMsg.includes('unauthenticated')
        ? 'unauthenticated'
        : lowerMsg.includes('resource-exhausted') || lowerMsg.includes('quota')
        ? 'resource-exhausted'
        : lowerMsg.includes('failed-precondition')
        ? 'failed-precondition'
        : lowerMsg.includes('deadline-exceeded')
        ? 'deadline-exceeded'
        : lowerMsg.includes('unavailable')
        ? 'unavailable'
        : lowerMsg.includes('timed out') || lowerMsg.includes('timeout')
        ? 'timeout'
        : lowerMsg.includes('aborted')
        ? 'aborted'
        : lowerMsg.includes('network') || lowerMsg.includes('offline')
        ? 'network-error'
        : 'firestore-error');

    if (resolvedCode === 'permission-denied' || resolvedCode === 'unauthenticated') {
      return {
        code: resolvedCode,
        retryable: false,
        message: `[${resolvedCode}] Firestore refused ${context} at stage "${stage}" (signed in as: ${authEmail}). Super Admin email ("vrsstar8767@gmail.com" / "gdrasel04@gmail.com") and valid document IDs (^[a-zA-Z0-9_-]{1,128}$) are required by firestore.rules. Details: ${rawMsg}`,
      };
    }
    if (resolvedCode === 'resource-exhausted') {
      return {
        code: resolvedCode,
        retryable: false,
        message: `[resource-exhausted] Firestore quota/rate limit reached during ${context} at stage "${stage}". Progress is saved at checkpoint; wait for quota reset and Resume. Details: ${rawMsg}`,
      };
    }
    if (resolvedCode === 'failed-precondition') {
      return {
        code: resolvedCode,
        retryable: false,
        message: `[failed-precondition] Firestore query/cache precondition error during ${context} at stage "${stage}". Close any extra open QUICK BILL tabs and click Resume. Details: ${rawMsg}`,
      };
    }
    if (
      resolvedCode === 'unavailable' ||
      resolvedCode === 'deadline-exceeded' ||
      resolvedCode === 'timeout' ||
      resolvedCode === 'aborted' ||
      resolvedCode === 'cancelled' ||
      resolvedCode === 'internal' ||
      resolvedCode === 'network-error'
    ) {
      return {
        code: resolvedCode,
        retryable: true,
        message: `[${resolvedCode}] Transient network/Firestore error during ${context} at stage "${stage}". Progress is saved; you can safely Resume. Details: ${rawMsg}`,
      };
    }

    return {
      code: resolvedCode,
      retryable: false,
      message: `[${resolvedCode}] Error during ${context} at stage "${stage}": ${rawMsg}`,
    };
  }

  private async runCleanResetOpWithRetry<T>(
    op: (signal: AbortSignal) => Promise<T>,
    options: {
      stage: CleanResetStageId;
      context: string;
      timeoutMs: number;
      retryDelaysMs?: number[];
      onRetry?: (attempt: number, maxAttempts: number, code: string, msg: string) => void;
    }
  ): Promise<T> {
    const delays = options.retryDelaysMs ?? [1500];
    const maxAttempts = delays.length + 1;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const controller = new AbortController();
      try {
        return await this.withTimeout(op(controller.signal), options.timeoutMs, options.context, controller);
      } catch (err: any) {
        try {
          controller.abort();
        } catch {}
        const classified = this.classifyCleanResetFirestoreError(err, options.stage, options.context);
        if (!classified.retryable || attempt >= maxAttempts) {
          const finalErr: any = new Error(classified.message);
          finalErr.code = classified.code;
          throw finalErr;
        }
        const waitMs = delays[attempt - 1] ?? 1500;
        options.onRetry?.(attempt, maxAttempts, classified.code, classified.message);
        await new Promise((r) => setTimeout(r, waitMs));
      }
    }
    throw new Error(`Operation failed after ${maxAttempts} attempts: ${options.context}`);
  }

  private buildResetStagesFromCheckpoint(
    cp: CleanResetCheckpoint,
    runningStage: CleanResetStageId | null,
    activeDetail?: string
  ): CleanResetStageInfo[] {
    const legacySubCount = 13;
    const totalLegacyChecks = Math.max(cp.knownShopScopes.filter((s) => s !== 'all').length, 1) * legacySubCount;
    const totalSnapshotCandidates = Math.max(cp.knownShopScopes.length * 2, cp.checkedSnapshotIds.length);
    const cloudSkipped = cp.offlineOrUnauthenticatedSkippedCloud;
    const knownRemainingShards = cp.knownShardIds.length > 0 ? cp.knownShardIds.length : null;
    const pageInfo =
      (cp.storeSyncPageNumber || 0) > 0
        ? `Page ${cp.storeSyncPageNumber}${cp.lastPageDocsFound ? ` (${cp.lastPageDocsFound} in page)` : ''}`
        : '';
    const shardDefaultDetail = [
      `${cp.deletedStoreSyncShardCount} doc(s) deleted`,
      pageInfo,
      knownRemainingShards !== null ? `${knownRemainingShards} known remaining` : '',
      cp.lastStoreSyncCursorId ? `cursor: ${cp.lastStoreSyncCursorId}` : '',
    ]
      .filter(Boolean)
      .join(' • ');

    const defs: Array<{
      id: CleanResetStageId;
      label: string;
      completedUnits: number;
      totalUnits: number | null;
      defaultDetail?: string;
      currentPage?: number;
      docsFoundInPage?: number;
      remainingUnits?: number | null;
    }> = [
      {
        id: 'auth_check',
        label: 'Auth & Super Admin Permissions Check',
        completedUnits: cp.completedStages.includes('auth_check') ? 1 : 0,
        totalUnits: 1,
        defaultDetail: cloudSkipped
          ? 'Offline / no Firebase session — cloud wipe deferred, local wipe proceeds'
          : cp.completedStages.includes('auth_check')
          ? 'Verified Super Admin session & Firestore connectivity'
          : undefined,
      },
      {
        id: 'store_sync_snapshots',
        label: 'Clear Firestore Manifests & Legacy Snapshots',
        completedUnits: cp.checkedSnapshotIds.length,
        totalUnits: totalSnapshotCandidates,
        defaultDetail: `${cp.deletedStoreSyncSnapshotCount} manifest/snapshot doc(s) deleted`,
      },
      {
        id: 'store_sync_shards',
        label: 'Clear Firestore store_sync Shards (Paginated Batches)',
        completedUnits: cp.deletedStoreSyncShardCount,
        totalUnits: cp.storeSyncSweepDone
          ? cp.deletedStoreSyncShardCount
          : cp.initialKnownShardCount > 0
          ? Math.max(cp.initialKnownShardCount, cp.deletedStoreSyncShardCount)
          : null,
        defaultDetail: shardDefaultDetail,
        currentPage: cp.storeSyncPageNumber || 0,
        docsFoundInPage: cp.lastPageDocsFound || 0,
        remainingUnits: cp.storeSyncSweepDone ? 0 : knownRemainingShards,
      },
      {
        id: 'public_invoices',
        label: 'Delete Public QR Invoice Snapshots',
        completedUnits: cp.deletedPublicInvoicesCount,
        totalUnits: cp.initialPublicInvoiceCount,
        defaultDetail: `${cp.deletedPublicInvoicesCount} / ${cp.initialPublicInvoiceCount} removed`,
        remainingUnits: cp.remainingPublicInvoiceIds.length,
      },
      {
        id: 'store_sequences',
        label: 'Reset Firestore Invoice Sequences',
        completedUnits: cp.resetSequenceIds.length,
        totalUnits: cp.sequencesDone ? cp.resetSequenceIds.length : null,
        defaultDetail: `${cp.resetSequenceIds.length} sequence counter(s) reset to 1000`,
      },
      {
        id: 'legacy_shop_subcollections',
        label: 'Sweep Legacy /shops Subcollections',
        completedUnits: cp.checkedLegacySubcollections.length,
        totalUnits: totalLegacyChecks,
        defaultDetail: `${cp.deletedLegacySubDocsCount} legacy sub-doc(s) deleted`,
      },
      {
        id: 'local_and_queue_cleanup',
        label: 'Clear IndexedDB, Pending Sync Queue & Browser Caches',
        completedUnits: cp.completedStages.includes('local_and_queue_cleanup') ? 1 : 0,
        totalUnits: 1,
        defaultDetail: cp.completedStages.includes('local_and_queue_cleanup')
          ? `${cp.initialPendingQueueCount} queued ops & ${cp.clearedLocalKeys} local keys cleared`
          : undefined,
      },
      {
        id: 'verification',
        label: 'Verify Zero Business Records & Clean Cloud State',
        completedUnits: cp.completedStages.includes('verification') ? 1 : 0,
        totalUnits: 1,
        defaultDetail: cp.completedStages.includes('verification')
          ? 'Verified 0 business records and 0 pending operations'
          : undefined,
      },
    ];

    const cloudStageSet = new Set<CleanResetStageId>([
      'store_sync_snapshots',
      'store_sync_shards',
      'public_invoices',
      'store_sequences',
      'legacy_shop_subcollections',
    ]);

    return defs.map((d) => {
      let status: CleanResetStageStatus = 'pending';
      if (cp.completedStages.includes(d.id)) {
        status = cloudSkipped && cloudStageSet.has(d.id) ? 'skipped' : 'completed';
      } else if (runningStage === d.id) {
        status = 'running';
      } else if (cp.failedStage === d.id) {
        status = 'failed';
      }

      return {
        id: d.id,
        label: d.label,
        status,
        completedUnits: d.completedUnits,
        totalUnits: d.totalUnits,
        detail: runningStage === d.id && activeDetail ? activeDetail : d.defaultDetail,
        error: cp.failedStage === d.id ? cp.lastError || undefined : undefined,
        currentPage: d.currentPage,
        docsFoundInPage: d.docsFoundInPage,
        remainingUnits: d.remainingUnits,
      };
    });
  }

  public getCleanResetProgressSnapshot(checkpointOverride?: CleanResetCheckpoint | null): CleanResetProgress | null {
    if (this.activeResetProgress && this.isResetting) {
      return this.activeResetProgress;
    }
    const cp = checkpointOverride ?? this.getCleanResetCheckpoint();
    if (!cp) return null;
    const currentStage: CleanResetStageId =
      cp.failedStage ||
      (['auth_check', 'store_sync_snapshots', 'store_sync_shards', 'public_invoices', 'store_sequences', 'legacy_shop_subcollections', 'local_and_queue_cleanup', 'verification'].find(
        (s) => !cp.completedStages.includes(s as CleanResetStageId)
      ) as CleanResetStageId) ||
      'verification';

    return {
      resetId: cp.resetId,
      isRunning: this.isResetting,
      currentStage,
      message: cp.lastError
        ? `Paused at ${currentStage}: ${cp.lastError}`
        : cp.completed
        ? 'Clean Data Reset verified complete.'
        : `Ready to resume from stage: ${currentStage}`,
      stages: this.buildResetStagesFromCheckpoint(cp, this.isResetting ? currentStage : null),
      checkpoint: cp,
      currentPage: cp.storeSyncPageNumber || 0,
      docsFoundInPage: cp.lastPageDocsFound || 0,
      deletedCount: cp.deletedStoreSyncShardCount,
      remainingCount: cp.knownShardIds.length > 0 ? cp.knownShardIds.length : null,
      errorCode: cp.lastErrorCode || null,
      errorDetail: cp.lastError || null,
    };
  }

  public isCleanResetRunning(): boolean {
    return this.isResetting;
  }

  /**
   * Executes a resumable, checkpointed, paginated clean business data reset across Firestore,
   * IndexedDB (including sync_queue), localStorage, sessionStorage, and in-memory state.
   */
  public async performCompleteCloudAndLocalReset(
    onProgressOrOptions?: ((step: string) => void) | CleanResetOptions
  ): Promise<CleanResetResult> {
    if (this.activeResetPromise) {
      return await this.activeResetPromise;
    }

    const opts: CleanResetOptions =
      typeof onProgressOrOptions === 'function'
        ? { onStepText: onProgressOrOptions }
        : onProgressOrOptions || {};

    const authEmail = (auth.currentUser?.email || '').trim().toLowerCase();
    const localEmail = (storage.getActiveUser()?.email || '').trim().toLowerCase();
    const isAllowed =
      storage.isSuperAdmin() ||
      authEmail === 'gdrasel04@gmail.com' ||
      authEmail === 'vrsstar8767@gmail.com' ||
      localEmail === 'gdrasel04@gmail.com' ||
      localEmail === 'vrsstar8767@gmail.com';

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
        failedStage: 'auth_check',
        error: 'Unauthorized: Complete Clean Data Reset is restricted to Super Admin accounts.',
      };
    }

    const runner = async (): Promise<CleanResetResult> => {
      this.isResetting = true;
      if (this.debounceTimer) {
        clearTimeout(this.debounceTimer);
        this.debounceTimer = null;
      }
      this.clearRetryTimer();
      this.cleanupRealtimeListeners();
      if (this.activeSyncPromise) {
        await Promise.race([
          this.activeSyncPromise.catch(() => {}),
          new Promise((r) => setTimeout(r, 2500)),
        ]);
      }

      let checkpoint = !opts.restartFresh ? this.getCleanResetCheckpoint() : null;
      const resumedFromCheckpoint = Boolean(checkpoint && !checkpoint.completed);

      if (!checkpoint || checkpoint.completed || opts.restartFresh) {
        const existingBranches = storage.getAllShopsRaw();
        const activeShopId = storage.getActiveShopId() || 'branch_1';
        const scopeSet = new Set<string>(['all', cleanSyncScopeId(activeShopId), 'branch_1']);
        existingBranches.forEach((b) => {
          if (b?.id) {
            scopeSet.add(b.id);
            scopeSet.add(cleanSyncScopeId(b.id));
          }
        });
        const knownPublicIds = await collectAllKnownPublicInvoiceIds(
          storage.getState().sales || []
        );
        const queuedOps = await idbStorage.getPendingSyncQueue().catch(() => []);
        const initialQueueCount = Math.max(
          this.pendingQueueCount,
          queuedOps.length + getPendingPublicInvoiceCountSync()
        );

        checkpoint = {
          version: 1,
          resetId: `reset_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          startedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          initiatedByEmail: authEmail || localEmail || 'super_admin',
          completed: false,
          failedStage: null,
          lastError: null,
          offlineOrUnauthenticatedSkippedCloud: false,
          completedStages: [],
          knownShopScopes: Array.from(scopeSet),
          checkedSnapshotIds: [],
          knownShardIds: [],
          initialKnownShardCount: 0,
          deletedStoreSyncSnapshotCount: 0,
          deletedStoreSyncShardCount: 0,
          storeSyncSweepDone: false,
          lastStoreSyncCursorId: null,
          storeSyncPageNumber: 0,
          lastPageDocsFound: 0,
          lastErrorCode: null,
          remainingPublicInvoiceIds: knownPublicIds,
          initialPublicInvoiceCount: knownPublicIds.length,
          deletedPublicInvoicesCount: 0,
          resetSequenceIds: [],
          sequencesDone: false,
          checkedLegacySubcollections: [],
          deletedLegacySubDocsCount: 0,
          initialPendingQueueCount: initialQueueCount,
          clearedLocalKeys: 0,
        };
      } else {
        // Safely normalize existing checkpoints created before cursor tracking fields were added
        checkpoint.failedStage = null;
        checkpoint.lastError = null;
        checkpoint.lastErrorCode = null;
        if (checkpoint.lastStoreSyncCursorId === undefined) {
          checkpoint.lastStoreSyncCursorId = null;
        }
        if (typeof checkpoint.storeSyncPageNumber !== 'number') {
          checkpoint.storeSyncPageNumber = 0;
        }
        // If prior attempts timed out before committing any shard batch, keep page counter clean at 0 (Page #1 next)
        if (
          checkpoint.deletedStoreSyncShardCount === 0 &&
          !checkpoint.lastStoreSyncCursorId &&
          checkpoint.storeSyncPageNumber > 0
        ) {
          checkpoint.storeSyncPageNumber = 0;
        }
        if (typeof checkpoint.lastPageDocsFound !== 'number') {
          checkpoint.lastPageDocsFound = 0;
        }
        if (
          checkpoint.offlineOrUnauthenticatedSkippedCloud &&
          Boolean(auth.currentUser) &&
          (typeof navigator === 'undefined' || navigator.onLine)
        ) {
          checkpoint.offlineOrUnauthenticatedSkippedCloud = false;
          checkpoint.completedStages = checkpoint.completedStages.filter(
            (s) =>
              s !== 'auth_check' &&
              s !== 'store_sync_snapshots' &&
              s !== 'store_sync_shards' &&
              s !== 'public_invoices' &&
              s !== 'store_sequences' &&
              s !== 'legacy_shop_subcollections' &&
              s !== 'verification'
          );
        }
      }

      this.saveCleanResetCheckpoint(checkpoint);

      const opTimeoutMs = opts.__debugOpTimeoutMs ?? 20000;
      const retryDelaysMs = opts.__debugRetryDelaysMs;

      const projectId = firebaseConfig.projectId;
      const databaseId = firebaseConfig.firestoreDatabaseId || '(default)';
      const dbResourcePath = `projects/${projectId}/databases/${databaseId}`;
      const restDocsBase = `https://firestore.googleapis.com/v1/${dbResourcePath}/documents`;

      const mapRestStatusToCode = (httpStatus: number, rpcStatus?: string): string => {
        const st = String(rpcStatus || '').toUpperCase();
        if (httpStatus === 403 || st === 'PERMISSION_DENIED') return 'permission-denied';
        if (httpStatus === 401 || st === 'UNAUTHENTICATED') return 'unauthenticated';
        if (httpStatus === 429 || st === 'RESOURCE_EXHAUSTED') return 'resource-exhausted';
        if (st === 'FAILED_PRECONDITION') return 'failed-precondition';
        if (httpStatus === 503 || st === 'UNAVAILABLE') return 'unavailable';
        if (httpStatus === 504 || st === 'DEADLINE_EXCEEDED') return 'deadline-exceeded';
        if (st === 'ABORTED') return 'aborted';
        if (st === 'INVALID_ARGUMENT') return 'invalid-argument';
        if (st === 'NOT_FOUND') return 'not-found';
        return st ? st.toLowerCase().replace(/_/g, '-') : 'firestore-error';
      };

      const fetchStoreSyncIdsViaRest = async (
        cursorDocId: string | null,
        pageSize: number,
        signal?: AbortSignal
      ): Promise<{ supported: boolean; ids: string[] }> => {
        if (!auth.currentUser || typeof fetch !== 'function') {
          return { supported: false, ids: [] };
        }
        const idToken = await auth.currentUser.getIdToken();
        if (!idToken) return { supported: false, ids: [] };

        const structuredQuery: Record<string, any> = {
          from: [{ collectionId: 'store_sync' }],
          select: { fields: [{ fieldPath: '__name__' }] },
          orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }],
          limit: pageSize,
        };
        if (cursorDocId) {
          structuredQuery.startAt = {
            values: [
              {
                referenceValue: `${dbResourcePath}/documents/store_sync/${cursorDocId}`,
              },
            ],
            before: false,
          };
        }

        const resp = await fetch(`${restDocsBase}:runQuery`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${idToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ structuredQuery }),
          signal,
        });

        if (!resp.ok) {
          let errPayload: any = null;
          try {
            errPayload = await resp.json();
          } catch {}
          const errObj = Array.isArray(errPayload) ? errPayload[0]?.error : errPayload?.error;
          const mappedCode = mapRestStatusToCode(resp.status, errObj?.status);
          if (
            mappedCode === 'permission-denied' ||
            mappedCode === 'unauthenticated' ||
            mappedCode === 'resource-exhausted' ||
            mappedCode === 'failed-precondition' ||
            mappedCode === 'unavailable' ||
            mappedCode === 'deadline-exceeded' ||
            mappedCode === 'aborted'
          ) {
            const restErr: any = new Error(errObj?.message || `Firestore REST HTTP ${resp.status}`);
            restErr.code = mappedCode;
            throw restErr;
          }
          return { supported: false, ids: [] };
        }

        const rows = await resp.json();
        const docPrefix = `${dbResourcePath}/documents/store_sync/`;
        const ids: string[] = [];
        if (Array.isArray(rows)) {
          for (const row of rows) {
            const docName = row?.document?.name;
            if (typeof docName === 'string') {
              if (docName.startsWith(docPrefix)) {
                ids.push(docName.slice(docPrefix.length));
              } else if (docName.includes('/store_sync/')) {
                const seg = docName.split('/store_sync/').pop();
                if (seg) ids.push(seg);
              }
            }
          }
        }
        return { supported: true, ids };
      };

      const deleteDocsViaRestCommit = async (
        collectionName: string,
        docIds: string[],
        signal?: AbortSignal
      ): Promise<boolean> => {
        if (!auth.currentUser || typeof fetch !== 'function') return false;
        const idToken = await auth.currentUser.getIdToken();
        if (!idToken) return false;

        const writes = docIds.map((id) => ({
          delete: `${dbResourcePath}/documents/${collectionName}/${id}`,
        }));

        const resp = await fetch(`${restDocsBase}:commit`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${idToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ writes }),
          signal,
        });

        if (!resp.ok) {
          let errPayload: any = null;
          try {
            errPayload = await resp.json();
          } catch {}
          const errObj = errPayload?.error;
          const mappedCode = mapRestStatusToCode(resp.status, errObj?.status);
          const restErr: any = new Error(errObj?.message || `Firestore REST commit HTTP ${resp.status}`);
          restErr.code = mappedCode;
          throw restErr;
        }
        return true;
      };

      const storeSyncOps: StoreSyncResetOps = {
        getSnapshotDoc: async (docId: string) => {
          const snap = await getDocFromServer(doc(db, 'store_sync', docId));
          return { exists: snap.exists(), data: snap.exists() ? snap.data() : null };
        },
        deleteDocById: async (docId: string) => {
          await deleteDoc(doc(db, 'store_sync', docId));
        },
        fetchStoreSyncPage: async (
          cursorDocId: string | null,
          pageSize: number,
          signal?: AbortSignal
        ) => {
          // 1. Primary path: Firestore REST ID-only :runQuery (downloads 0 KB of shard payload, real AbortController)
          try {
            const restRes = await fetchStoreSyncIdsViaRest(cursorDocId, pageSize, signal);
            if (restRes.supported) {
              return restRes.ids.map((id) => ({ id }));
            }
          } catch (restErr: any) {
            if (signal?.aborted) {
              const abortErr: any = new Error('Firestore server page fetch aborted on timeout');
              abortErr.code = 'timeout';
              throw abortErr;
            }
            const code = String(restErr?.code || '');
            if (
              code === 'permission-denied' ||
              code === 'unauthenticated' ||
              code === 'resource-exhausted' ||
              code === 'failed-precondition'
            ) {
              throw restErr;
            }
            // Transport/CORS/400 issues fall through to minimal limit(1) getDocsFromServer query
            console.warn('REST ID-only store_sync query fallback to SDK limit(1):', restErr?.message || restErr);
          }

          // 2. Fallback path: smallest possible SDK server query (limit(1)) with deterministic orderBy(documentId())
          const sdkLimit = Math.max(1, Math.min(pageSize, 1));
          const q = cursorDocId
            ? query(
                collection(db, 'store_sync'),
                orderBy(documentId()),
                startAfter(cursorDocId),
                limit(sdkLimit)
              )
            : query(collection(db, 'store_sync'), orderBy(documentId()), limit(sdkLimit));
          const snap = await getDocsFromServer(q);
          return snap.docs.map((d) => ({ id: d.id }));
        },
        deleteStoreSyncBatch: async (docIds: string[], signal?: AbortSignal) => {
          const batch = writeBatch(db);
          docIds.forEach((id) => batch.delete(doc(db, 'store_sync', id)));
          try {
            // Bound SDK writeBatch commit so a stalled local persistence queue falls back cleanly to REST :commit
            await this.withTimeout(
              batch.commit(),
              Math.min(opTimeoutMs, 10000),
              `SDK writeBatch delete (${docIds.length} doc(s))`
            );
          } catch (sdkErr: any) {
            const code = String(sdkErr?.code || '').toLowerCase();
            if (
              code === 'permission-denied' ||
              code === 'unauthenticated' ||
              code === 'resource-exhausted'
            ) {
              throw sdkErr;
            }
            const restCommitted = await deleteDocsViaRestCommit('store_sync', docIds, signal);
            if (!restCommitted) {
              throw sdkErr;
            }
          }
        },
        verifyStoreSyncEmpty: async (signal?: AbortSignal) => {
          try {
            const restRes = await fetchStoreSyncIdsViaRest(null, 1, signal);
            if (restRes.supported) {
              return restRes.ids.length === 0;
            }
          } catch (restErr: any) {
            if (signal?.aborted) {
              const abortErr: any = new Error('Firestore empty verification aborted on timeout');
              abortErr.code = 'timeout';
              throw abortErr;
            }
            const code = String(restErr?.code || '');
            if (
              code === 'permission-denied' ||
              code === 'unauthenticated' ||
              code === 'resource-exhausted'
            ) {
              throw restErr;
            }
          }
          const snap = await getDocsFromServer(
            query(collection(db, 'store_sync'), orderBy(documentId()), limit(1))
          );
          return snap.empty;
        },
        ...(opts.__debugStoreSyncOps || {}),
      };

      const emitProgress = (
        stageId: CleanResetStageId,
        message: string,
        detail?: string,
        running: boolean = true,
        overrides?: {
          currentPage?: number;
          docsFoundInPage?: number;
        }
      ) => {
        const activePage = overrides?.currentPage ?? (checkpoint!.storeSyncPageNumber || 0);
        const activeDocsFound = overrides?.docsFoundInPage ?? (checkpoint!.lastPageDocsFound || 0);
        const progress: CleanResetProgress = {
          resetId: checkpoint!.resetId,
          isRunning: running,
          currentStage: stageId,
          message,
          stages: this.buildResetStagesFromCheckpoint(checkpoint!, running ? stageId : null, detail),
          checkpoint: { ...checkpoint! },
          currentPage: activePage,
          docsFoundInPage: activeDocsFound,
          deletedCount: checkpoint!.deletedStoreSyncShardCount,
          remainingCount: checkpoint!.knownShardIds.length > 0 ? checkpoint!.knownShardIds.length : null,
          errorCode: checkpoint!.lastErrorCode || null,
          errorDetail: checkpoint!.lastError || null,
        };
        this.activeResetProgress = progress;
        opts.onStepText?.(message);
        opts.onProgress?.(progress);
      };

      const markStageCompleted = (stageId: CleanResetStageId) => {
        if (!checkpoint!.completedStages.includes(stageId)) {
          checkpoint!.completedStages.push(stageId);
        }
        checkpoint!.failedStage = null;
        checkpoint!.lastError = null;
        checkpoint!.lastErrorCode = null;
        this.saveCleanResetCheckpoint(checkpoint!);
      };

      let currentStage: CleanResetStageId = 'auth_check';
      let localResetSuccess = checkpoint.completedStages.includes('local_and_queue_cleanup');
      const validFirestoreIdRegex = /^[a-zA-Z0-9_-]{1,128}$/;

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

      try {
        // STAGE 1: Auth & Super Admin Permissions Check
        currentStage = 'auth_check';
        if (!checkpoint.completedStages.includes('auth_check')) {
          emitProgress('auth_check', 'Verifying Super Admin permissions and Firebase connection...');
          if (opts.__debugFailAtStage === 'auth_check') {
            throw new Error('Simulated auth_check failure');
          }

          const isOnlineNow = typeof navigator === 'undefined' || navigator.onLine;
          const signedInUser = auth.currentUser;

          if (!opts.__debugForceCloudActive && (!isOnlineNow || !signedInUser)) {
            checkpoint.offlineOrUnauthenticatedSkippedCloud = true;
            markStageCompleted('auth_check');
            emitProgress(
              'auth_check',
              'Offline or unauthenticated — cloud cleanup skipped; proceeding with local & queue cleanup.'
            );
          } else {
            if (signedInUser) {
              await this.withTimeout(
                signedInUser.getIdToken(true),
                10000,
                'Firebase Auth token verification'
              );
              await this.withTimeout(
                getDocFromServer(doc(db, 'test', 'connection')).catch((err: any) => {
                  const msg = String(err?.message || '').toLowerCase();
                  if (msg.includes('offline') || msg.includes('unavailable') || msg.includes('network')) {
                    throw err;
                  }
                  return null;
                }),
                10000,
                'Firestore connectivity probe'
              );
            }
            checkpoint.offlineOrUnauthenticatedSkippedCloud = false;
            markStageCompleted('auth_check');
          }
        }

        const canTouchCloud =
          opts.__debugForceCloudActive ||
          (!checkpoint.offlineOrUnauthenticatedSkippedCloud &&
            Boolean(auth.currentUser) &&
            (typeof navigator === 'undefined' || navigator.onLine));

        if (canTouchCloud && (auth.currentUser || opts.__debugForceCloudActive)) {
          // STAGE 2: Targeted deletion of store_sync manifests & legacy snapshots (extracts shardIds + shardsMeta[].docId)
          currentStage = 'store_sync_snapshots';
          if (!checkpoint.completedStages.includes('store_sync_snapshots')) {
            if (opts.__debugFailAtStage === 'store_sync_snapshots') {
              throw new Error('Simulated store_sync_snapshots failure');
            }
            const candidateIds: string[] = [];
            for (const scope of checkpoint.knownShopScopes) {
              const mId = getManifestDocId(scope);
              const lId = getLegacySnapshotDocId(scope);
              if (!candidateIds.includes(mId)) candidateIds.push(mId);
              if (!candidateIds.includes(lId)) candidateIds.push(lId);
            }
            for (const docId of candidateIds) {
              if (checkpoint.checkedSnapshotIds.includes(docId)) continue;
              emitProgress(
                'store_sync_snapshots',
                `Checking & clearing snapshot/manifest ${docId} (${checkpoint.checkedSnapshotIds.length}/${candidateIds.length})...`,
                `${checkpoint.deletedStoreSyncSnapshotCount} deleted`
              );

              const snapRes = await this.runCleanResetOpWithRetry(
                async () => {
                  const res = await storeSyncOps.getSnapshotDoc(docId);
                  this.sessionCloudReads += 1;
                  return res;
                },
                {
                  stage: 'store_sync_snapshots',
                  context: `reading store_sync/${docId}`,
                  timeoutMs: opTimeoutMs,
                  retryDelaysMs,
                }
              );

              if (snapRes.exists && snapRes.data) {
                const discoveredShardIds: string[] = [];
                if (Array.isArray(snapRes.data.shardIds)) {
                  for (const id of snapRes.data.shardIds) {
                    if (typeof id === 'string') discoveredShardIds.push(id);
                  }
                }
                if (Array.isArray(snapRes.data.shardsMeta)) {
                  for (const sm of snapRes.data.shardsMeta) {
                    const sId =
                      typeof sm?.docId === 'string'
                        ? sm.docId
                        : typeof sm?.shardId === 'string'
                        ? sm.shardId
                        : '';
                    if (sId) discoveredShardIds.push(sId);
                  }
                }
                for (const sId of discoveredShardIds) {
                  if (validFirestoreIdRegex.test(sId) && !checkpoint.knownShardIds.includes(sId)) {
                    checkpoint.knownShardIds.push(sId);
                    checkpoint.initialKnownShardCount = Math.max(
                      checkpoint.initialKnownShardCount,
                      checkpoint.knownShardIds.length
                    );
                  }
                }
                if (discoveredShardIds.length > 0) {
                  this.saveCleanResetCheckpoint(checkpoint);
                }

                await this.runCleanResetOpWithRetry(
                  async () => {
                    await storeSyncOps.deleteDocById(docId);
                    this.sessionCloudWrites += 1;
                  },
                  {
                    stage: 'store_sync_snapshots',
                    context: `deleting store_sync/${docId}`,
                    timeoutMs: opTimeoutMs,
                    retryDelaysMs,
                  }
                );
                checkpoint.deletedStoreSyncSnapshotCount += 1;
              }

              checkpoint.checkedSnapshotIds.push(docId);
              this.saveCleanResetCheckpoint(checkpoint);
            }
            markStageCompleted('store_sync_snapshots');
          }

          // STAGE 3: Reliable cursor-paginated server deletion of store_sync shards
          currentStage = 'store_sync_shards';
          if (!checkpoint.completedStages.includes('store_sync_shards')) {
            if (opts.__debugFailAtStage === 'store_sync_shards') {
              throw new Error('Simulated store_sync_shards failure');
            }

            const deleteBatchWithDiagnosis = async (
              docIds: string[],
              pageLabel: string,
              advanceCursorOnPartialProbe: boolean
            ): Promise<void> => {
              const invalidIds = docIds.filter((id) => !validFirestoreIdRegex.test(id));
              if (invalidIds.length > 0) {
                const err: any = new Error(
                  `[permission-denied] Document ID "${invalidIds[0]}" in store_sync fails firestore.rules isValidId pattern (^[a-zA-Z0-9_-]{1,128}$).`
                );
                err.code = 'permission-denied';
                throw err;
              }

              try {
                await this.runCleanResetOpWithRetry(
                  async (signal) => {
                    await storeSyncOps.deleteStoreSyncBatch(docIds, signal);
                    this.sessionCloudWrites += docIds.length;
                  },
                  {
                    stage: 'store_sync_shards',
                    context: `committing delete batch (${docIds.length} docs: ${docIds.join(', ')}) on ${pageLabel}`,
                    timeoutMs: opTimeoutMs,
                    retryDelaysMs,
                    onRetry: (attempt, maxAttempts, code) => {
                      emitProgress(
                        'store_sync_shards',
                        `${pageLabel}: transient error (${code}), retrying batch (${attempt}/${maxAttempts})...`,
                        `Retrying ${docIds.length} doc(s)`
                      );
                    },
                  }
                );
              } catch (batchErr: any) {
                if (batchErr?.code === 'permission-denied' && docIds.length > 1) {
                  // Pinpoint exact failing doc without skipping any failed doc
                  for (const id of docIds) {
                    try {
                      await this.withTimeout(
                        storeSyncOps.deleteDocById(id),
                        opTimeoutMs,
                        `Probing delete store_sync/${id}`
                      );
                      this.sessionCloudWrites += 1;
                      checkpoint!.deletedStoreSyncShardCount += 1;
                      checkpoint!.knownShardIds = checkpoint!.knownShardIds.filter((k) => k !== id);
                      if (advanceCursorOnPartialProbe) {
                        checkpoint!.lastStoreSyncCursorId = id;
                      }
                      this.saveCleanResetCheckpoint(checkpoint!);
                    } catch (singleErr: any) {
                      const classified = this.classifyCleanResetFirestoreError(
                        singleErr,
                        'store_sync_shards',
                        `deleting store_sync/${id} (${pageLabel})`
                      );
                      const exactErr: any = new Error(classified.message);
                      exactErr.code = classified.code;
                      throw exactErr;
                    }
                  }
                }
                throw batchErr;
              }
            };

            // 3A: Direct batch deletion of known shard IDs discovered in Stage 2 (no payload download!)
            while (checkpoint.knownShardIds.length > 0) {
              const batchIds = checkpoint.knownShardIds.slice(0, 4);
              checkpoint.lastPageDocsFound = batchIds.length;
              emitProgress(
                'store_sync_shards',
                `Deleting known shard batch (${batchIds.length} docs, ${checkpoint.deletedStoreSyncShardCount} deleted, ${checkpoint.knownShardIds.length} known remaining)...`,
                `${checkpoint.deletedStoreSyncShardCount} deleted • ${checkpoint.knownShardIds.length} known remaining`
              );

              await deleteBatchWithDiagnosis(batchIds, 'known shards', false);

              checkpoint.knownShardIds = checkpoint.knownShardIds.slice(batchIds.length);
              checkpoint.deletedStoreSyncShardCount += batchIds.length;
              this.saveCleanResetCheckpoint(checkpoint);
              await new Promise((r) => setTimeout(r, 15));
            }

            // 3B: Direct server cursor-paginated sweep (REST ID-only primary + getDocsFromServer limit(1) fallback)
            if (!checkpoint.storeSyncSweepDone) {
              const PAGE_SIZE = 2;
              const MAX_SWEEP_PAGES = 1000;
              let cursorDocId: string | null = checkpoint.lastStoreSyncCursorId ?? null;
              let completedPages: number = checkpoint.storeSyncPageNumber ?? 0;
              let sweepIterations = 0;

              while (sweepIterations < MAX_SWEEP_PAGES) {
                sweepIterations += 1;
                const activePageNumber = completedPages + 1;

                emitProgress(
                  'store_sync_shards',
                  `Fetching store_sync server page ${activePageNumber}${cursorDocId ? ` (after ${cursorDocId})` : ''} • ${checkpoint.deletedStoreSyncShardCount} deleted...`,
                  `Page ${activePageNumber} fetching • ${checkpoint.deletedStoreSyncShardCount} deleted`,
                  true,
                  { currentPage: activePageNumber, docsFoundInPage: 0 }
                );

                let pageDocs: Array<{ id: string }>;
                try {
                  pageDocs = await this.runCleanResetOpWithRetry(
                    async (signal) => {
                      const docs = await storeSyncOps.fetchStoreSyncPage(
                        cursorDocId,
                        PAGE_SIZE,
                        signal
                      );
                      this.sessionCloudReads += 1;
                      return docs;
                    },
                    {
                      stage: 'store_sync_shards',
                      context: `fetching store_sync server page ${activePageNumber}${cursorDocId ? ` after ${cursorDocId}` : ''}`,
                      timeoutMs: opTimeoutMs,
                      retryDelaysMs,
                      onRetry: (attempt, maxAttempts, code) => {
                        emitProgress(
                          'store_sync_shards',
                          `Page ${activePageNumber} read hit ${code} — retrying (${attempt}/${maxAttempts})...`,
                          `Retrying page ${activePageNumber}`,
                          true,
                          { currentPage: activePageNumber, docsFoundInPage: 0 }
                        );
                      },
                    }
                  );
                } catch (fetchErr: any) {
                  const errCode = String(fetchErr?.code || '').toLowerCase();
                  // Deleted or invalid cursor recovery: verify from start so remaining docs are NEVER skipped
                  if (cursorDocId !== null && (errCode === 'not-found' || errCode === 'invalid-argument')) {
                    cursorDocId = null;
                    checkpoint.lastStoreSyncCursorId = null;
                    this.saveCleanResetCheckpoint(checkpoint);
                    continue;
                  }
                  throw fetchErr;
                }

                checkpoint.lastPageDocsFound = pageDocs.length;

                if (pageDocs.length === 0) {
                  if (cursorDocId !== null) {
                    // Verify from the beginning of store_sync that no earlier docs remain
                    emitProgress(
                      'store_sync_shards',
                      `Verifying store_sync is completely empty from collection start...`,
                      `Page ${activePageNumber}: 0 docs • verifying collection empty`,
                      true,
                      { currentPage: activePageNumber, docsFoundInPage: 0 }
                    );
                    const isCollectionEmpty = await this.runCleanResetOpWithRetry(
                      async (signal) => {
                        const empty = await storeSyncOps.verifyStoreSyncEmpty(signal);
                        this.sessionCloudReads += 1;
                        return empty;
                      },
                      {
                        stage: 'store_sync_shards',
                        context: 'verifying empty store_sync collection from start',
                        timeoutMs: opTimeoutMs,
                        retryDelaysMs,
                      }
                    );

                    if (!isCollectionEmpty) {
                      cursorDocId = null;
                      checkpoint.lastStoreSyncCursorId = null;
                      this.saveCleanResetCheckpoint(checkpoint);
                      continue;
                    }
                  }

                  checkpoint.storeSyncSweepDone = true;
                  checkpoint.lastStoreSyncCursorId = null;
                  checkpoint.lastPageDocsFound = 0;
                  checkpoint.storeSyncPageNumber = completedPages;
                  this.saveCleanResetCheckpoint(checkpoint);
                  break;
                }

                const pageIds = pageDocs.map((d) => d.id);
                if (cursorDocId && (pageIds.includes(cursorDocId) || pageIds.some((id) => id <= cursorDocId!))) {
                  throw new Error(
                    `Pagination cursor stall on page ${activePageNumber}: startAfter("${cursorDocId}") returned non-advancing ID (${pageIds.join(', ')}).`
                  );
                }

                emitProgress(
                  'store_sync_shards',
                  `Page ${activePageNumber}: found ${pageIds.length} doc(s), deleting batch (${checkpoint.deletedStoreSyncShardCount} deleted so far)...`,
                  `Page ${activePageNumber}: ${pageIds.length} found • ${checkpoint.deletedStoreSyncShardCount} deleted`,
                  true,
                  { currentPage: activePageNumber, docsFoundInPage: pageIds.length }
                );

                await deleteBatchWithDiagnosis(pageIds, `page ${activePageNumber}`, true);

                // Advance cursor & confirmed page count ONLY AFTER confirmed batch commit success
                cursorDocId = pageIds[pageIds.length - 1];
                completedPages = activePageNumber;
                checkpoint.lastStoreSyncCursorId = cursorDocId;
                checkpoint.storeSyncPageNumber = completedPages;
                checkpoint.deletedStoreSyncShardCount += pageIds.length;
                checkpoint.lastPageDocsFound = pageIds.length;
                checkpoint.lastErrorCode = null;
                checkpoint.lastError = null;
                this.saveCleanResetCheckpoint(checkpoint);

                emitProgress(
                  'store_sync_shards',
                  `Page ${activePageNumber} cleared (${pageIds.length} deleted, total ${checkpoint.deletedStoreSyncShardCount} deleted).`,
                  `Page ${activePageNumber}: ${pageIds.length} deleted • Total: ${checkpoint.deletedStoreSyncShardCount}`,
                  true,
                  { currentPage: activePageNumber, docsFoundInPage: pageIds.length }
                );
                await new Promise((r) => setTimeout(r, 15));
              }

              if (!checkpoint.storeSyncSweepDone) {
                throw new Error(
                  `store_sync sweep reached safety limit (${MAX_SWEEP_PAGES} pages) at cursor "${cursorDocId}". Click Resume to continue.`
                );
              }
            }

            markStageCompleted('store_sync_shards');
          }

          if (opts.__debugSkipCloudStages4To6) {
            markStageCompleted('public_invoices');
            markStageCompleted('store_sequences');
            markStageCompleted('legacy_shop_subcollections');
          } else {
            // STAGE 4: Delete known public_invoices in bounded batches
            currentStage = 'public_invoices';
            if (!checkpoint.completedStages.includes('public_invoices')) {
              if (opts.__debugFailAtStage === 'public_invoices') {
                throw new Error('Simulated public_invoices failure');
              }
              while (checkpoint.remainingPublicInvoiceIds.length > 0) {
                const batchIds = checkpoint.remainingPublicInvoiceIds
                  .slice(0, 5)
                  .filter((id) => validFirestoreIdRegex.test(id));
                const rawCount = Math.min(5, checkpoint.remainingPublicInvoiceIds.length);

                emitProgress(
                  'public_invoices',
                  `Removing public QR invoice snapshots (${checkpoint.deletedPublicInvoicesCount}/${checkpoint.initialPublicInvoiceCount})...`,
                  `${checkpoint.deletedPublicInvoicesCount} / ${checkpoint.initialPublicInvoiceCount} deleted`
                );

                if (batchIds.length > 0) {
                  await this.runCleanResetOpWithRetry(
                    async (signal) => {
                      const batch = writeBatch(db);
                      batchIds.forEach((pubId) => batch.delete(doc(db, 'public_invoices', pubId)));
                      try {
                        await this.withTimeout(
                          batch.commit(),
                          Math.min(opTimeoutMs, 10000),
                          `Deleting ${batchIds.length} public_invoices docs`
                        );
                      } catch (sdkErr: any) {
                        const code = String(sdkErr?.code || '').toLowerCase();
                        if (
                          code === 'permission-denied' ||
                          code === 'unauthenticated' ||
                          code === 'resource-exhausted'
                        ) {
                          throw sdkErr;
                        }
                        const restCommitted = await deleteDocsViaRestCommit('public_invoices', batchIds, signal);
                        if (!restCommitted) throw sdkErr;
                      }
                      this.sessionCloudWrites += batchIds.length;
                      checkpoint!.deletedPublicInvoicesCount += batchIds.length;
                    },
                    {
                      stage: 'public_invoices',
                      context: `deleting ${batchIds.length} public_invoices doc(s)`,
                      timeoutMs: opTimeoutMs,
                      retryDelaysMs,
                    }
                  );
                }

                checkpoint.remainingPublicInvoiceIds =
                  checkpoint.remainingPublicInvoiceIds.slice(rawCount);
                this.saveCleanResetCheckpoint(checkpoint);
                await new Promise((r) => setTimeout(r, 10));
              }
              markStageCompleted('public_invoices');
            }

            // STAGE 5: Reset store_sequences with cursor pagination
            currentStage = 'store_sequences';
            if (!checkpoint.completedStages.includes('store_sequences')) {
              if (opts.__debugFailAtStage === 'store_sequences') {
                throw new Error('Simulated store_sequences failure');
              }
              if (!checkpoint.sequencesDone) {
                let lastSeqDoc: any = null;
                let pageIdx = 0;
                const nowIso = new Date().toISOString();

                while (pageIdx < 100) {
                  pageIdx += 1;
                  emitProgress(
                    'store_sequences',
                    `Resetting Firestore invoice sequences (page ${pageIdx}, ${checkpoint.resetSequenceIds.length} reset)...`,
                    `${checkpoint.resetSequenceIds.length} sequence(s) reset`
                  );

                  const seqQ = lastSeqDoc
                    ? query(
                        collection(db, 'store_sequences'),
                        orderBy(documentId()),
                        startAfter(lastSeqDoc),
                        limit(25)
                      )
                    : query(
                        collection(db, 'store_sequences'),
                        orderBy(documentId()),
                        limit(25)
                      );

                  const seqSnap = await this.runCleanResetOpWithRetry(
                    async () => {
                      const s = await getDocsFromServer(seqQ);
                      this.sessionCloudReads += 1;
                      return s;
                    },
                    {
                      stage: 'store_sequences',
                      context: `listing store_sequences page ${pageIdx}`,
                      timeoutMs: opTimeoutMs,
                      retryDelaysMs,
                    }
                  );

                  if (!seqSnap || seqSnap.empty) {
                    checkpoint.sequencesDone = true;
                    this.saveCleanResetCheckpoint(checkpoint);
                    break;
                  }

                  const pendingDocs = seqSnap.docs.filter(
                    (d) => !checkpoint!.resetSequenceIds.includes(d.id)
                  );

                  if (pendingDocs.length > 0) {
                    const batch = writeBatch(db);
                    for (const seqDoc of pendingDocs) {
                      const seqData = seqDoc.data() || {};
                      const cleanSeq = sanitizeForFirestore({
                        id: seqDoc.id,
                        shopId: String(seqData.shopId || 'branch_1'),
                        ownerId: auth.currentUser?.uid || 'super_admin',
                        prefix: String(seqData.prefix || 'INV'),
                        lastSeq: 1000,
                        updatedAt: nowIso,
                      });
                      batch.set(doc(db, 'store_sequences', seqDoc.id), cleanSeq, { merge: false });
                    }
                    try {
                      await this.withTimeout(
                        batch.commit(),
                        12000,
                        `Resetting ${pendingDocs.length} invoice sequence(s)`
                      );
                      this.sessionCloudWrites += pendingDocs.length;
                      pendingDocs.forEach((d) => {
                        if (!checkpoint!.resetSequenceIds.includes(d.id)) {
                          checkpoint!.resetSequenceIds.push(d.id);
                        }
                      });
                      this.saveCleanResetCheckpoint(checkpoint);
                    } catch (err) {
                      handleFirestoreError(
                        err,
                        OperationType.WRITE,
                        `store_sequences/${pendingDocs[0].id}`
                      );
                    }
                  }

                  if (seqSnap.docs.length < 25) {
                    checkpoint.sequencesDone = true;
                    this.saveCleanResetCheckpoint(checkpoint);
                    break;
                  }
                  lastSeqDoc = seqSnap.docs[seqSnap.docs.length - 1];
                }
              }
              markStageCompleted('store_sequences');
            }

            // STAGE 6: Bounded concurrent sweep of legacy /shops/{branchId}/{subcol}
            currentStage = 'legacy_shop_subcollections';
          if (!checkpoint.completedStages.includes('legacy_shop_subcollections')) {
            if (opts.__debugFailAtStage === 'legacy_shop_subcollections') {
              throw new Error('Simulated legacy_shop_subcollections failure');
            }
            const branchIds = Array.from(
              new Set(
                [
                  'branch_1',
                  ...storage
                    .getAllShopsRaw()
                    .map((b) => b?.id)
                    .filter((id): id is string => Boolean(id)),
                ]
              )
            );
            const tasks: Array<{ branchId: string; subcol: string; key: string }> = [];
            for (const branchId of branchIds) {
              for (const subcol of legacySubcollections) {
                const key = `${branchId}::${subcol}`;
                if (!checkpoint.checkedLegacySubcollections.includes(key)) {
                  tasks.push({ branchId, subcol, key });
                }
              }
            }

            for (let i = 0; i < tasks.length; i += 4) {
              const chunk = tasks.slice(i, i + 4);
              emitProgress(
                'legacy_shop_subcollections',
                `Checking legacy shop subcollections (${checkpoint.checkedLegacySubcollections.length}/${checkpoint.checkedLegacySubcollections.length + tasks.length - i})...`,
                `${checkpoint.deletedLegacySubDocsCount} legacy doc(s) deleted`
              );

              await Promise.all(
                chunk.map(async ({ branchId, subcol, key }) => {
                  try {
                    let subPage = 0;
                    while (subPage < 20) {
                      subPage += 1;
                      const subSnap = await this.withTimeout(
                        getDocs(query(collection(db, 'shops', branchId, subcol), limit(25))),
                        10000,
                        `Sweeping shops/${branchId}/${subcol}`
                      );
                      this.sessionCloudReads += 1;
                      if (!subSnap || subSnap.empty) break;

                      const batch = writeBatch(db);
                      subSnap.docs.forEach((d) => batch.delete(d.ref));
                      await this.withTimeout(
                        batch.commit(),
                        12000,
                        `Deleting shops/${branchId}/${subcol} batch`
                      );
                      this.sessionCloudWrites += subSnap.docs.length;
                      checkpoint!.deletedLegacySubDocsCount += subSnap.docs.length;
                      if (subSnap.docs.length < 25) break;
                    }
                  } catch {
                    // Unused or inaccessible legacy subcollections are skipped gracefully
                  } finally {
                    if (!checkpoint!.checkedLegacySubcollections.includes(key)) {
                      checkpoint!.checkedLegacySubcollections.push(key);
                    }
                  }
                })
              );

              this.saveCleanResetCheckpoint(checkpoint);
            }
            markStageCompleted('legacy_shop_subcollections');
          }
          }
        } else {
          // Offline / unauthenticated: mark cloud stages skipped cleanly while preserving ability to re-run online later
          for (const stage of [
            'store_sync_snapshots',
            'store_sync_shards',
            'public_invoices',
            'store_sequences',
            'legacy_shop_subcollections',
          ] as CleanResetStageId[]) {
            if (!checkpoint.completedStages.includes(stage)) {
              checkpoint.completedStages.push(stage);
            }
          }
          this.saveCleanResetCheckpoint(checkpoint);
        }

        // STAGE 7: Wipe IndexedDB stores, pending sync_queue, audit logs, public queues & localStorage
        currentStage = 'local_and_queue_cleanup';
        if (opts.__debugFailAtStage === 'local_and_queue_cleanup') {
          throw new Error('Simulated local_and_queue_cleanup failure');
        }
        emitProgress(
          'local_and_queue_cleanup',
          'Clearing IndexedDB stores, pending sync queue, audit logs & browser caches...'
        );
        clearAuditLogs();
        clearPendingPublicInvoices();
        await this.withTimeout(
          idbStorage.clearAllDataForCleanReset(),
          12000,
          'Clearing IndexedDB stores'
        );

        const localReset = storage.executeCleanBusinessDataReset({ suppressSyncEnqueue: true });
        localResetSuccess = localReset.success;
        checkpoint.clearedLocalKeys = localReset.clearedLocalKeys;
        await this.withTimeout(storage.flushIndexedDB(), 12000, 'Flushing clean empty state to IndexedDB');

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
        this.error = null;

        if (typeof localStorage !== 'undefined') {
          try {
            localStorage.removeItem('quickline_pending_sync_v1');
            localStorage.removeItem('quickline_sync_arch_meta_v2');
            localStorage.removeItem('quickline_pending_public_invoices_v1');
            localStorage.removeItem('quickline_last_sync_time_v1');
          } catch {}
        }

        await this.withTimeout(
          idbStorage.refreshDiagnostics(),
          8000,
          'Refreshing IndexedDB diagnostics'
        );
        markStageCompleted('local_and_queue_cleanup');

        // STAGE 8: Verify all business record counts === 0 & cloud store_sync empty
        currentStage = 'verification';
        if (opts.__debugFailAtStage === 'verification') {
          throw new Error('Simulated verification failure');
        }
        emitProgress(
          'verification',
          'Verifying zero business records, zero pending sync operations & clean Firestore...'
        );

        const verificationCounts = storage.getCleanDataVerificationCounts();
        if (verificationCounts.totalBusinessRecords !== 0) {
          throw new Error(
            `Verification failed: ${verificationCounts.totalBusinessRecords} local business record(s) still remain.`
          );
        }

        const remainingQueue = await idbStorage.getPendingSyncQueue().catch(() => []);
        if (remainingQueue.length > 0 || getPendingPublicInvoiceCountSync() > 0) {
          throw new Error(
            `Verification failed: ${remainingQueue.length + getPendingPublicInvoiceCountSync()} pending sync item(s) still remain.`
          );
        }

        if (canTouchCloud) {
          const isStoreSyncEmpty = await this.runCleanResetOpWithRetry(
            async (signal) => {
              const empty = await storeSyncOps.verifyStoreSyncEmpty(signal);
              this.sessionCloudReads += 1;
              return empty;
            },
            {
              stage: 'verification',
              context: 'verifying Firestore store_sync is empty',
              timeoutMs: opTimeoutMs,
              retryDelaysMs,
            }
          );
          if (!isStoreSyncEmpty) {
            // Re-open store_sync_shards stage so Resume sweeps any leftovers
            checkpoint.completedStages = checkpoint.completedStages.filter(
              (s) => s !== 'store_sync_shards' && s !== 'verification'
            );
            checkpoint.storeSyncSweepDone = false;
            checkpoint.lastStoreSyncCursorId = null;
            throw new Error(
              'Verification detected remaining store_sync document(s) in Firestore. Click Resume to clear remaining docs.'
            );
          }
        }

        checkpoint.completed = true;
        markStageCompleted('verification');
        emitProgress(
          'verification',
          'Complete Clean Data Reset verified: 0 business records & 0 pending sync ops.',
          'Verified clean',
          false
        );
        this.clearCleanResetCheckpoint();

        return {
          success: localResetSuccess,
          cloudCleared: canTouchCloud,
          localCleared: localResetSuccess,
          offlineOrUnauthenticatedSkippedCloud: checkpoint.offlineOrUnauthenticatedSkippedCloud,
          deletedStoreSyncDocs:
            checkpoint.deletedStoreSyncSnapshotCount + checkpoint.deletedStoreSyncShardCount,
          resetSequenceDocs: checkpoint.resetSequenceIds.length,
          deletedPublicInvoices: checkpoint.deletedPublicInvoicesCount,
          deletedLegacySubDocs: checkpoint.deletedLegacySubDocsCount,
          clearedLocalKeys: checkpoint.clearedLocalKeys,
          verificationCounts,
          failedStage: null,
          errorCode: null,
          checkpointPreserved: false,
          resumedFromCheckpoint,
        };
      } catch (err: any) {
        const errCode = String(err?.code || '') || this.classifyCleanResetFirestoreError(err, currentStage, currentStage).code;
        const errMsg = err?.message || `Clean reset failed during stage "${currentStage}".`;
        checkpoint.failedStage = currentStage;
        checkpoint.lastError = errMsg;
        checkpoint.lastErrorCode = errCode;
        checkpoint.completed = false;
        this.saveCleanResetCheckpoint(checkpoint);
        this.error = errMsg;
        emitProgress(currentStage, `Paused at ${currentStage}: ${errMsg}`, errMsg, false);

        return {
          success: false,
          cloudCleared: false,
          localCleared: localResetSuccess,
          offlineOrUnauthenticatedSkippedCloud: checkpoint.offlineOrUnauthenticatedSkippedCloud,
          deletedStoreSyncDocs:
            checkpoint.deletedStoreSyncSnapshotCount + checkpoint.deletedStoreSyncShardCount,
          resetSequenceDocs: checkpoint.resetSequenceIds.length,
          deletedPublicInvoices: checkpoint.deletedPublicInvoicesCount,
          deletedLegacySubDocs: checkpoint.deletedLegacySubDocsCount,
          clearedLocalKeys: checkpoint.clearedLocalKeys,
          verificationCounts: storage.getCleanDataVerificationCounts(),
          failedStage: currentStage,
          errorCode: errCode,
          checkpointPreserved: true,
          resumedFromCheckpoint,
          error: errMsg,
        };
      } finally {
        this.isResetting = false;
        this.activeResetPromise = null;
        if (!this.hasIncompleteCleanResetCheckpoint()) {
          this.setupRealtimeListeners();
        }
        this.notify();
      }
    };

    this.activeResetPromise = runner();
    return await this.activeResetPromise;
  }
}

export const syncService = new SyncService();
